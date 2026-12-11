import { derived, get, type Readable, type Unsubscriber, writable, type Writable } from "svelte/store";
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

/** The cross-section being drawn or edited, across all voxel layers. One at a
 *  time: starting another finishes it, so map clicks go to a single line. */
let active: VoxelCrossSection | null = null;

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
	/** Ends the session while the line is drawn or edited, see {@link startSession}. */
	private endSessionHook: (() => void) | undefined;

	constructor(map: Map) {
		this.map = map;
		this.overlay = new LineOverlay(map);

		// Primitive values, so these only notify when they actually change.
		const editing = derived(this.line, (s) => s.mode === "editing");
		const busy = derived(this.line, (s) => s.mode === "drawing" || s.mode === "editing");

		// Svelte treats every object as changed, so the vertex arrays are compared
		// by identity instead: the reducer keeps the same array while the line is
		// unchanged, so pointer moves that change nothing are skipped.
		let shown: ReadonlyArray<Vertex> | undefined;
		let committed: ReadonlyArray<Vertex> | undefined;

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
			editing.subscribe((on) => this.overlay.setEditing(on)),
			busy.subscribe((on) => (on ? this.startSession() : this.endSession()))
		);
	}

	/**
	 * While the line is drawn or edited, and only then, it takes the map's
	 * input: pointer and key events, left clicks, the cursor and, while a
	 * handle is held, the camera. Viewing or empty, a line ignores all input.
	 */
	private startSession(): void {
		if (this.endSessionHook) {
			return;
		}

		// Ended directly rather than through its done(): Svelte defers a store
		// set made while subscribers run, so its cleanup would come after ours
		// and reset the cursor.
		const previous = active;
		active = this;

		if (previous && previous !== this) {
			previous.endSession();
			previous.done();
		}

		const { scene } = this.map.viewer;
		const removeInput = installLineInput(scene, this.overlay, {
			state: () => get(this.line),
			dispatch: (event) => this.dispatch(event)
		});
		// The clicks place and move vertices, so feature info and the like
		// shouldn't answer them too.
		const releaseClicks = this.map.captureClicks();
		const unsubscribers = [
			// The camera stands still while a handle is held.
			derived(this.line, isDragging).subscribe((held) => {
				scene.screenSpaceCameraController.enableInputs = !held;
			}),
			derived(this.line, cursorFor).subscribe((cursor) => {
				scene.canvas.style.cursor = cursor;
			})
		];

		this.endSessionHook = () => {
			removeInput();
			releaseClicks();

			for (const unsubscribe of unsubscribers) {
				unsubscribe();
			}

			scene.screenSpaceCameraController.enableInputs = true;
			scene.canvas.style.cursor = "";
		};
	}

	/** Gives the input back; nothing without a session. */
	private endSession(): void {
		this.endSessionHook?.();
		this.endSessionHook = undefined;

		if (active === this) {
			active = null;
		}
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
		this.endSession();

		for (const unsubscribe of this.unsubscribers) {
			unsubscribe();
		}
		this.unsubscribers = [];

		this.overlay.destroy();
	}
}
