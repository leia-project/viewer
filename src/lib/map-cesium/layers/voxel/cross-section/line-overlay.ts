import * as Cesium from "cesium";
import type { Map } from "$lib/map-cesium/map";
import {
	type Handle,
	type LineEvent,
	type LineState,
	lineVertices,
	MAX_VERTICES,
	midpoint,
	nearestHandle,
	needsGround,
	needsHandles,
	type Vertex
} from "./line";

const LINE_COLOR = Cesium.Color.CYAN;
const DRAFT_COLOR = Cesium.Color.YELLOW;

const ALWAYS_ON_TOP = { depthTest: { enabled: false }, depthRange: { near: 0, far: 0 } };
const ON_TOP = { disableDepthTestDistance: Number.POSITIVE_INFINITY };
const DOT = { pixelSize: 8, color: Cesium.Color.WHITE, outlineColor: LINE_COLOR, outlineWidth: 2 };
/** A midpoint handle while editing: smaller and see-through, a vertex to be. */
const MIDPOINT_DOT = {
	pixelSize: 6,
	color: Cesium.Color.WHITE.withAlpha(0.7),
	outlineColor: LINE_COLOR,
	outlineWidth: 1
};

/** The ground under a screen position: terrain first, the bare ellipsoid
 *  when the ray misses the globe. Undefined when it looks at the sky. Voxels
 *  and tiles are ignored, so the line stays on the surface. */
function pickGround(scene: Cesium.Scene, position: Cesium.Cartesian2): Vertex | undefined {
	const ray = scene.camera.getPickRay(position);
	const cartesian =
		(ray && scene.globe.pick(ray, scene)) ?? scene.camera.pickEllipsoid(position);

	if (!cartesian) {
		return undefined;
	}

	const carto = Cesium.Cartographic.fromCartesian(cartesian);

	return {
		lon: Cesium.Math.toDegrees(carto.longitude),
		lat: Cesium.Math.toDegrees(carto.latitude),
		height: carto.height
	};
}

const isEditable = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/**
 * Turns Cesium's pointer events and the Escape and Enter keys into line
 * events, whatever the mode: what an event means is up to lineReducer. The
 * ground and the handles under the pointer are only looked up while the
 * state needs them. Returns the removal.
 */
export function installLineInput(
	scene: Cesium.Scene,
	overlay: LineOverlay,
	line: { state: () => LineState; dispatch: (event: LineEvent) => void }
): () => void {
	const { canvas } = scene;
	const events = new Cesium.ScreenSpaceEventHandler(canvas);
	const { state, dispatch } = line;
	const handleAt = (position: Cesium.Cartesian2) =>
		needsHandles(state()) ? overlay.handleAt(position) : undefined;

	events.setInputAction((e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
		const current = state();

		if (!needsGround(current)) {
			return;
		}

		// Ignore the second click of a double click, which lands on the vertex the first one added.
		const handle = overlay.handleAt(e.position);

		if (handle?.kind === "vertex" && handle.index === lineVertices(current).length - 1) {
			return;
		}

		const point = pickGround(scene, e.position);

		if (point) {
			dispatch({ type: "click", point });
		}
	}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

	events.setInputAction(() => {
		dispatch({ type: "doubleClick" });
	}, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

	events.setInputAction((e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
		dispatch({ type: "rightClick", handle: handleAt(e.position) });
	}, Cesium.ScreenSpaceEventType.RIGHT_CLICK);

	events.setInputAction((e: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
		dispatch({ type: "pointerDown", handle: handleAt(e.position) });
	}, Cesium.ScreenSpaceEventType.LEFT_DOWN);

	events.setInputAction(() => {
		dispatch({ type: "pointerUp" });
	}, Cesium.ScreenSpaceEventType.LEFT_UP);

	events.setInputAction((e: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
		if (needsGround(state())) {
			dispatch({ type: "pointerMove", point: pickGround(scene, e.endPosition) });

			return;
		}

		if (needsHandles(state())) {
			dispatch({ type: "hover", handle: overlay.handleAt(e.endPosition) });
		}
	}, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

	const onKey = (e: KeyboardEvent) => {
		if (e.defaultPrevented || isEditable(e.target)) {
			return;
		}

		if (e.key === "Escape" || e.key === "Enter") {
			dispatch({ type: "key", key: e.key });
		}
	};
	window.addEventListener("keydown", onKey);

	return () => {
		events.destroy();
		window.removeEventListener("keydown", onKey);
	};
}

const toCartesian = (v: Vertex) => Cesium.Cartesian3.fromDegrees(v.lon, v.lat, v.height);

/** One primitive of a polyline that is never hidden by the globe or the voxels. */
function createLinePrimitive(
	positions: Array<Cesium.Cartesian3>,
	width: number,
	color: Cesium.Color
): Cesium.Primitive {
	return new Cesium.Primitive({
		geometryInstances: new Cesium.GeometryInstance({
			geometry: new Cesium.PolylineGeometry({
				positions,
				width,
				arcType: Cesium.ArcType.GEODESIC,
				vertexFormat: Cesium.PolylineColorAppearance.VERTEX_FORMAT
			}),
			attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(color) }
		}),
		appearance: new Cesium.PolylineColorAppearance({
			translucent: false,
			renderState: ALWAYS_ON_TOP
		}),
		asynchronous: false
	});
}

/** The line on the globe: straight segments between the vertices at their
 *  picked ground heights, a dot per vertex, and a lighter draft stretch to
 *  the pointer while drawing. Drawn on top of everything, so it isn't draped
 *  on the terrain in between. */
export class LineOverlay {
	private map: Map;
	private vertices: ReadonlyArray<Vertex> = [];
	private editing = false;

	// One parent, so showing, hiding and removing the overlay is one call.
	// Lines ignore depth, so the last drawn wins: the dots' collection is added
	// after the lines', so the dots stay on top.
	private collection: Cesium.PrimitiveCollection;
	private lines: Cesium.PrimitiveCollection;
	private points: Cesium.PointPrimitiveCollection;
	private line: Cesium.Primitive | undefined;
	private draft: Cesium.Primitive | undefined;
	private handleScratch = new Cesium.Cartesian2();

	constructor(map: Map) {
		this.map = map;
		this.collection = map.viewer.scene.primitives.add(new Cesium.PrimitiveCollection());
		this.lines = this.collection.add(new Cesium.PrimitiveCollection());
		this.points = this.collection.add(new Cesium.PointPrimitiveCollection());
	}

	public setVertices(vertices: ReadonlyArray<Vertex>): void {
		this.vertices = vertices;
		this.drawDots();
		this.line = this.replaceLine(this.line, vertices.map(toCartesian), 3, LINE_COLOR);
	}

	public setDraft(from: Vertex | undefined, to: Vertex | undefined): void {
		this.draft = this.replaceLine(
			this.draft,
			from && to ? [toCartesian(from), toCartesian(to)] : [],
			2,
			DRAFT_COLOR
		);
	}

	/** Shows or hides the midpoint handles. */
	public setEditing(editing: boolean): void {
		this.editing = editing;
		this.drawDots();
	}

	/** Follows the voxel layer's visibility. */
	public setShown(shown: boolean): void {
		this.collection.show = shown;
		this.map.refresh();
	}

	/** The handle at a screen position (nearestHandle); midpoints only exist
	 *  while editing. Tested in screen space, so no pick pass has to render
	 *  the voxels. */
	public handleAt(position: Cesium.Cartesian2): Handle | undefined {
		const { scene } = this.map.viewer;
		const vertices = this.vertices;
		const distanceTo = (v: Vertex) => {
			const at = Cesium.SceneTransforms.worldToWindowCoordinates(
				scene,
				toCartesian(v),
				this.handleScratch
			);

			return at ? Cesium.Cartesian2.distance(at, position) : Infinity;
		};
		const midpoints = this.showsMidpoints
			? vertices.slice(1).map((v, i) => midpoint(vertices[i], v))
			: [];

		return nearestHandle(vertices.map(distanceTo), midpoints.map(distanceTo));
	}

	/** Removing the parent destroys the lines and dots with it. */
	public destroy(): void {
		this.map.viewer.scene.primitives.remove(this.collection);
		this.map.refresh();
	}

	/** Midpoints pull out a new vertex, so there are none on a full line. */
	private get showsMidpoints(): boolean {
		return this.editing && this.vertices.length < MAX_VERTICES;
	}

	/** Swaps `current` for a polyline through `positions`; none with fewer than two. */
	private replaceLine(
		current: Cesium.Primitive | undefined,
		positions: Array<Cesium.Cartesian3>,
		width: number,
		color: Cesium.Color
	): Cesium.Primitive | undefined {
		if (current) {
			this.lines.remove(current);
		}

		this.map.refresh();

		return positions.length >= 2
			? this.lines.add(createLinePrimitive(positions, width, color))
			: undefined;
	}

	private drawDots(): void {
		this.points.removeAll();

		for (const v of this.vertices) {
			this.points.add({ position: toCartesian(v), ...DOT, ...ON_TOP });
		}

		// draw midpoints when editing
		if (this.showsMidpoints) {
			for (let i = 1; i < this.vertices.length; i++) {
				const position = toCartesian(midpoint(this.vertices[i - 1], this.vertices[i]));
				this.points.add({ position, ...MIDPOINT_DOT, ...ON_TOP });
			}
		}

		this.map.refresh();
	}
}
