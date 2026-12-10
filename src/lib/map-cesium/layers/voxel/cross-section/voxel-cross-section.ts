import {
	derived,
	get,
	type Readable,
	readonly,
	type Unsubscriber,
	writable,
	type Writable
} from "svelte/store";
import type { Map } from "$lib/map-cesium/map";
import {
	committedLine,
	draftSegment,
	EMPTY,
	isDragging,
	type LineEvent,
	lineReducer,
	type LineState,
	shownVertices,
	type Vertex
} from "./line";
import { installLineInput, LineOverlay } from "./line-overlay";

const active: Writable<VoxelCrossSection | null> = writable(null);

/** The cross-section being drawn or edited, across all voxel layers. One at a
 *  time: starting another finishes it, so map clicks go to a single line. */
export const activeCrossSection: Readable<VoxelCrossSection | null> = readonly(active);

const cursorFor = (state: LineState): string => {
	if (state.mode === "drawing") {
		return "crosshair";
	}

	if (state.mode !== "editing") {
		return "";
	}

	if (state.drag) {
		return "grabbing";
	}

	// Over a handle: show what a press would do.
	return state.hover ? (state.hover.kind === "vertex" ? "grab" : "copy") : "";
};

/**
 * A vertical cross-section through a voxel layer along a drawn line
 */
export class VoxelCrossSection {
	public line: Writable<LineState> = writable(EMPTY);
	public mode: Readable<LineState["mode"]> = derived(this.line, (s) => s.mode);
	/** The line the voxels are cut along; none while it is drawn. Only
	 *  notifies when it changes, during a drag that is on release. */
	public committed: Readable<ReadonlyArray<Vertex> | undefined>;

	private map: Map;
	private overlay: LineOverlay;
	private unsubscribers: Array<Unsubscriber> = [];

	constructor(map: Map) {
		this.map = map;

		const { scene } = map.viewer;
		this.overlay = new LineOverlay(map);
		const removeInput = installLineInput(scene, this.overlay, {
			state: () => get(this.line),
			dispatch: (event) => this.dispatch(event)
		});

		// Primitive values, so these only notify when they actually change.
		const dragging = derived(this.line, isDragging);
		const editing = derived(this.line, (s) => s.mode === "editing");
		const busy = derived(this.line, (s) => s.mode === "drawing" || s.mode === "editing");
		const cursor = derived(this.line, cursorFor);

		// Svelte treats every object as changed, so the vertex arrays are compared
		// by identity instead: the reducer keeps the same array while the line is
		// unchanged, so pointer moves that change nothing are skipped.
		let shown: ReadonlyArray<Vertex> | undefined;
		let committed: ReadonlyArray<Vertex> | undefined;
		let releaseClicks: (() => void) | undefined;

		this.committed = derived<Readable<LineState>, ReadonlyArray<Vertex> | undefined>(
			this.line,
			(state, set) => {
				const vertices = committedLine(state);

				if (vertices !== committed) {
					committed = vertices;
					set(vertices);
				}
			},
			undefined
		);

		this.unsubscribers.push(
			removeInput,

			// The line on the globe, which follows a dragged vertex as it moves.
			this.line.subscribe((state) => {
				const vertices = shownVertices(state);

				if (vertices !== shown) {
					shown = vertices;
					this.overlay.setVertices(vertices);
				}
			}),
			this.line.subscribe((state) => {
				const draft = draftSegment(state);
				this.overlay.setDraft(draft?.[0], draft?.[1]);
			}),
			// The camera stands still while a handle is held.
			dragging.subscribe((held) => {
				scene.screenSpaceCameraController.enableInputs = !held;
			}),
			editing.subscribe((on) => this.overlay.setEditing(on)),
			busy.subscribe((on) => {
				if (on) {
					active.set(this);
					// The clicks place and move vertices, so feature info and the
					// like shouldn't answer them too.
					releaseClicks ??= map.captureClicks();
				} else {
					releaseClicks?.();
					releaseClicks = undefined;

					if (get(active) === this) {
						active.set(null);
					}
				}
			}),
			active.subscribe((current) => {
				if (current && current !== this) {
					this.done();
				}
			}),
			cursor.subscribe((value) => {
				scene.canvas.style.cursor = value;
			})
		);
	}

	/** Svelte stores re-notify on every set of an object, so only a state the
	 *  reducer actually changed is set; pointer events arrive constantly. */
	public dispatch(event: LineEvent): void {
		const state = get(this.line);
		const next = lineReducer(state, event);

		if (next !== state) {
			this.line.set(next);
		}
	}

	public draw(): void {
		this.dispatch({ type: "draw" });
	}

	public edit(): void {
		this.dispatch({ type: "edit" });
	}

	public done(): void {
		this.dispatch({ type: "done" });
	}

	/** Drops the line and the curtain, or abandons the one being drawn. */
	public clear(): void {
		this.dispatch({ type: "clear" });
	}

	/** A hidden layer's line can't be drawn or edited blind, so hiding finishes it. */
	public setShown(on: boolean): void {
		if (!on) {
			this.done();
		}

		this.overlay.setShown(on);
	}

	public destroy(): void {
		this.clear();

		for (const unsubscribe of this.unsubscribers) {
			unsubscribe();
		}
		this.unsubscribers = [];

		this.overlay.destroy();
		this.map.viewer.scene.screenSpaceCameraController.enableInputs = true;
		this.map.viewer.scene.canvas.style.cursor = "";
	}
}
