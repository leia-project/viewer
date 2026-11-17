/** A line vertex in degrees, with the ellipsoidal ground height in metres. */
export interface Vertex {
	lon: number;
	lat: number;
	height: number;
}

/** What the pointer is over while editing: a vertex, or the midpoint of the
 *  segment after vertex `index`, where a new vertex can be pulled out. */
export interface Handle {
	kind: "vertex" | "midpoint";
	index: number;
}

/** A handle being held: the vertices with the held one moved, and whether
 *  anything changed, so a plain click on a vertex commits nothing. */
interface Drag {
	index: number;
	vertices: ReadonlyArray<Vertex>;
	changed: boolean;
}

/** `viewing` and `editing` always have at least two vertices. */
export type LineState =
	| { mode: "empty" }
	| { mode: "drawing"; vertices: ReadonlyArray<Vertex>; cursor?: Vertex | undefined }
	| { mode: "viewing"; vertices: ReadonlyArray<Vertex> }
	| {
			mode: "editing";
			vertices: ReadonlyArray<Vertex>;
			drag?: Drag | undefined;
			hover?: Handle | undefined;
	  };

/** What the user did. Positions come resolved: the ground under the pointer,
 *  or the handle under it while editing. */
export type LineEvent =
	| { type: "draw" }
	| { type: "edit" }
	| { type: "done" }
	| { type: "clear" }
	| { type: "click"; point: Vertex }
	| { type: "doubleClick" }
	| { type: "rightClick"; handle?: Handle | undefined }
	| { type: "pointerDown"; handle?: Handle | undefined }
	| { type: "pointerMove"; point?: Vertex | undefined }
	| { type: "pointerUp" }
	| { type: "hover"; handle?: Handle | undefined }
	| { type: "key"; key: "Escape" | "Enter" };

export const EMPTY: LineState = { mode: "empty" };

/** Halfway along a segment; close enough to the geodesic for a handle. */
export const midpoint = (a: Vertex, b: Vertex): Vertex => ({
	lon: (a.lon + b.lon) / 2,
	lat: (a.lat + b.lat) / 2,
	height: (a.height + b.height) / 2
});

/** Every segment is a distance test per ray-march sample in the curtain
 *  shader, so a line is held to this many vertices. */
export const MAX_VERTICES = 30;

const sameHandle = (a: Handle | undefined, b: Handle | undefined) =>
	a?.kind === b?.kind && a?.index === b?.index;

/** A drawn line is kept once it has a segment. */
const finishDrawing = (vertices: ReadonlyArray<Vertex>): LineState =>
	vertices.length >= 2 ? { mode: "viewing", vertices } : EMPTY;

/**
 * The next state. A state is returned as is when an event means nothing in
 * it, and the vertices array is only replaced when the line changes, so what
 * follows the committed line (the curtain shader) is left alone.
 */
export function lineReducer(state: LineState, event: LineEvent): LineState {
	switch (event.type) {
		case "draw": {
			return { mode: "drawing", vertices: [] };
		}
		case "clear": {
			return EMPTY;
		}
		case "edit": {
			return state.mode === "viewing" ? { mode: "editing", vertices: state.vertices } : state;
		}
		case "done": {
			if (state.mode === "drawing") {
				return finishDrawing(state.vertices);
			}

			return state.mode === "editing" ? { mode: "viewing", vertices: state.vertices } : state;
		}
		case "click": {
			if (state.mode !== "drawing") {
				return state;
			}

			const vertices = [...state.vertices, event.point];

			// The last vertex the line can take finishes it.
			return vertices.length >= MAX_VERTICES ? finishDrawing(vertices) : { ...state, vertices };
		}
		case "doubleClick": {
			return state.mode === "drawing" ? finishDrawing(state.vertices) : state;
		}
		case "rightClick": {
			if (state.mode === "drawing") {
				return finishDrawing(state.vertices);
			}

			// Right-click on a vertex removes it, down to two.
			const { handle } = event;

			if (
				state.mode !== "editing" ||
				state.drag ||
				handle?.kind !== "vertex" ||
				state.vertices.length <= 2
			) {
				return state;
			}

			return { mode: "editing", vertices: state.vertices.filter((_, i) => i !== handle.index) };
		}
		case "pointerDown": {
			const { handle } = event;

			if (state.mode !== "editing" || state.drag || !handle) {
				return state;
			}

			if (handle.kind === "vertex") {
				return {
					...state,
					drag: { index: handle.index, vertices: state.vertices, changed: false }
				};
			}

			if (state.vertices.length >= MAX_VERTICES) {
				return state;
			}

			// A midpoint pulls out a new vertex, which is a change already.
			const vertices = state.vertices.toSpliced(
				handle.index + 1,
				0,
				midpoint(state.vertices[handle.index], state.vertices[handle.index + 1])
			);

			return { ...state, drag: { index: handle.index + 1, vertices, changed: true } };
		}
		case "pointerMove": {
			if (state.mode === "drawing") {
				return { ...state, cursor: event.point };
			}

			if (state.mode !== "editing" || !state.drag || !event.point) {
				return state;
			}

			const { drag } = state;

			return {
				...state,
				drag: { ...drag, vertices: drag.vertices.with(drag.index, event.point), changed: true }
			};
		}
		case "pointerUp": {
			if (state.mode !== "editing" || !state.drag) {
				return state;
			}

			return {
				mode: "editing",
				vertices: state.drag.changed ? state.drag.vertices : state.vertices
			};
		}
		case "hover": {
			if (state.mode !== "editing" || state.drag || sameHandle(state.hover, event.handle)) {
				return state;
			}

			return { ...state, hover: event.handle };
		}
		case "key": {
			return keyPressed(state, event.key);
		}
	}
}

/** Escape abandons a line being drawn, drops a drag, or ends editing; Enter
 *  finishes a line or ends editing. Neither means anything otherwise. */
function keyPressed(state: LineState, key: "Escape" | "Enter"): LineState {
	switch (state.mode) {
		case "drawing": {
			return key === "Escape" ? EMPTY : finishDrawing(state.vertices);
		}
		case "editing": {
			return key === "Escape" && state.drag
				? { mode: "editing", vertices: state.vertices }
				: { mode: "viewing", vertices: state.vertices };
		}
		case "empty":
		case "viewing": {
			return state;
		}
	}
}

// ── Selectors ──────────────────────────────────────────────────────────────

/** The line the curtain is cut along, once there is one. */
export const committedLine = (state: LineState) =>
	state.mode === "viewing" || state.mode === "editing" ? state.vertices : undefined;

/** One array for "no vertices", so selectors compare equal while empty. */
const NO_VERTICES: ReadonlyArray<Vertex> = [];

/** The vertices of the line being drawn or the committed one. */
export const lineVertices = (state: LineState): ReadonlyArray<Vertex> =>
	state.mode === "empty" ? NO_VERTICES : state.vertices;

/** What the globe shows: a held handle's line while it is dragged. */
export const shownVertices = (state: LineState): ReadonlyArray<Vertex> =>
	state.mode === "editing" && state.drag ? state.drag.vertices : lineVertices(state);

export const isDragging = (state: LineState) =>
	state.mode === "editing" && state.drag !== undefined;

/** The stretch from the last vertex to the pointer while drawing. */
export function draftSegment(state: LineState): [Vertex, Vertex] | undefined {
	if (state.mode !== "drawing" || !state.cursor) {
		return undefined;
	}

	const last = state.vertices.at(-1);

	return last && [last, state.cursor];
}

/** Whether input needs the ground under the pointer: picking it costs a
 *  pass over the scene, so it is only done while it means something. */
export const needsGround = (state: LineState) => state.mode === "drawing" || isDragging(state);

/** Whether input needs the handle under the pointer. */
export const needsHandles = (state: LineState) => state.mode === "editing";

/** Pixels around a vertex or midpoint handle that still grab it. */
const HANDLE_RADIUS = 10;

/**
 * The handle within HANDLE_RADIUS of the pointer, from the screen distances
 * to each vertex and each midpoint: the nearest, and a vertex over a
 * midpoint, which only exist while editing.
 */
export function nearestHandle(
	vertexDistances: ReadonlyArray<number>,
	midpointDistances: ReadonlyArray<number>
): Handle | undefined {
	const nearest = (kind: Handle["kind"], distances: ReadonlyArray<number>) => {
		let best: Handle | undefined;
		let bestDistance = Infinity;

		distances.forEach((d, index) => {
			if (d <= HANDLE_RADIUS && d < bestDistance) {
				best = { kind, index };
				bestDistance = d;
			}
		});

		return best;
	};

	return nearest("vertex", vertexDistances) ?? nearest("midpoint", midpointDistances);
}
