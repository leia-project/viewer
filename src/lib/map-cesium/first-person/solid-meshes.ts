import * as Cesium from "cesium";

/** Triangles of one model in meters around its center: x east, y north, z up */
export interface SolidMesh {
	/** Nine numbers per triangle */
	positions: Float32Array;
	toWorld: Cesium.Matrix4;
	toMesh: Cesium.Matrix4;
	/** Where the triangles come from, for its clipping */
	source: Cesium.Cesium3DTileset | Cesium.Model;
}

export interface SolidModel {
	model: Cesium.Model;
	source: SolidMesh["source"];
}

/**
 * What Cesium has at runtime but leaves out of its typings. This file is the only place that
 * uses it. Checked with Cesium 1.141: test walking into a building after an upgrade.
 */
interface ModelPrimitive {
	attributes: Array<{ semantic: string; count: number }>;
	outlineCoordinates?: { count: number };
	indices?: object;
	primitiveType: number;
}
interface ModelReader {
	forEachPrimitive(
		model: Cesium.Model,
		options: object,
		callback: (
			runtimePrimitive: unknown,
			primitive: ModelPrimitive,
			instances: Array<{ transform: Cesium.Matrix4 }>
		) => void
	): void;
	readAttributeAsTypedArray(attribute: object): ArrayLike<number>;
	readIndicesAsTriangleIndicesTypedArray(indices: object, type: number): ArrayLike<number>;
}
type TileContent = Cesium.Cesium3DTileContent & {
	_model?: Cesium.Model;
	innerContents?: Array<TileContent>;
};
type Tile = Cesium.Cesium3DTile & {
	children: Array<Tile>;
	content?: TileContent;
	contentReady: boolean;
	hasEmptyContent: boolean;
	refine: number;
};

const { ModelReader } = Cesium as unknown as { ModelReader?: ModelReader };
const REFINE_ADD = 0;
const TRIANGLES = 4; // up to TRIANGLE_FAN, 6. Lower are points and lines.

/** Every loaded 3D Tiles model and placed model within `range` meters, in the detail that is loaded. */
export function findSolidModels(
	scene: Cesium.Scene,
	position: Cesium.Cartesian3,
	range: number
): Array<SolidModel> {
	const found: Array<SolidModel> = [];
	if (!ModelReader) return found;

	const isNear = (sphere: Cesium.BoundingSphere) =>
		Cesium.Cartesian3.distance(sphere.center, position) <= sphere.radius + range;

	const addContent = (content: TileContent | undefined, source: Cesium.Cesium3DTileset) => {
		if (content?._model?.ready) found.push({ model: content._model, source });
		content?.innerContents?.forEach((inner) => addContent(inner, source));
	};

	/** Returns false when a part of the tile isn't loaded yet */
	const addTile = (tile: Tile, tileset: Cesium.Cesium3DTileset): boolean => {
		if (!isNear(tile.boundingSphere)) return true;

		const before = found.length;
		let complete = tile.children.length > 0;
		for (const child of tile.children) complete = addTile(child, tileset) && complete;

		const hasModel = tile.contentReady && !tile.hasEmptyContent;
		if (tile.refine === REFINE_ADD) {
			if (hasModel) addContent(tile.content, tileset);
			return tile.contentReady;
		}
		if (complete) return true;
		if (hasModel) {
			// The detailed tiles are still loading, so this is what the user sees
			found.length = before;
			addContent(tile.content, tileset);
		}
		return tile.contentReady;
	};

	// The tiles are walked here and not taken from the rendered ones: those are only the tiles in
	// view, and walking backwards should not end inside a building either
	for (let i = 0; i < scene.primitives.length; i++) {
		const primitive = scene.primitives.get(i);
		if (!primitive?.show) continue;
		if (primitive instanceof Cesium.Cesium3DTileset) {
			if (primitive.root) addTile(primitive.root as Tile, primitive);
		} else if (primitive instanceof Cesium.Model && primitive.ready) {
			if (isNear(primitive.boundingSphere)) found.push({ model: primitive, source: primitive });
		}
	}

	return found;
}

/** Copies the triangles of a model out of the GPU. Takes a few milliseconds, so do it once per model. */
export function readSolidMesh({ model, source }: SolidModel, scene: Cesium.Scene): SolidMesh {
	const center = model.boundingSphere.center;
	const toWorld = Cesium.Transforms.eastNorthUpToFixedFrame(center);
	const toMesh = Cesium.Matrix4.inverseTransformation(toWorld, new Cesium.Matrix4());
	const parts: Array<Float32Array> = [];

	ModelReader?.forEachPrimitive(model, {}, (_runtime, primitive, instances) => {
		const attribute = primitive.attributes.find(({ semantic }) => semantic === "POSITION");
		if (!attribute || primitive.primitiveType < TRIANGLES) return;

		// Cesium adds vertices to draw the edges of buildings (CESIUM_primitive_outline), but leaves the
		// old count on the attribute. Without the new one the triangles with those vertices are lost.
		const count = primitive.outlineCoordinates?.count ?? attribute.count;
		const vertices = ModelReader.readAttributeAsTypedArray({ ...attribute, count });
		const indices = primitive.indices
			? ModelReader.readIndicesAsTriangleIndicesTypedArray(
					primitive.indices,
					primitive.primitiveType
				)
			: Uint32Array.from({ length: vertices.length / 3 }, (_, i) => i);
		for (const { transform } of instances) {
			parts.push(transformTriangles(vertices, indices, multiply(toMesh, transform)));
		}
	});

	const positions = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		positions.set(part, offset);
		offset += part.length;
	}
	exaggerate(positions, Cesium.Cartographic.fromCartesian(center).height, scene);

	return { positions, toWorld, toMesh, source };
}

function multiply(left: Cesium.Matrix4, right: Cesium.Matrix4): Cesium.Matrix4 {
	return Cesium.Matrix4.multiply(left, right, new Cesium.Matrix4());
}

function transformTriangles(
	vertices: ArrayLike<number>,
	indices: ArrayLike<number>,
	transform: Cesium.Matrix4
): Float32Array {
	const result = new Float32Array(indices.length * 3);
	const point = new Cesium.Cartesian3();
	// A mirrored model has its front and back swapped
	const rotation = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
	const isMirrored = Cesium.Matrix3.determinant(rotation) < 0;

	for (let i = 0; i < indices.length; i++) {
		const corner = i % 3;
		const index = indices[isMirrored && corner > 0 ? i + 3 - 2 * corner : i];
		point.x = vertices[index * 3];
		point.y = vertices[index * 3 + 1];
		point.z = vertices[index * 3 + 2];
		Cesium.Matrix4.multiplyByPoint(transform, point, point);
		Cesium.Cartesian3.pack(point, result as unknown as number[], i * 3);
	}
	return result;
}

/** Cesium stretches models on the GPU, so the copied triangles need the same */
function exaggerate(positions: Float32Array, centerHeight: number, scene: Cesium.Scene): void {
	const { verticalExaggeration: factor, verticalExaggerationRelativeHeight: pivot } = scene;
	if (factor === 1) return;
	for (let i = 2; i < positions.length; i += 3) {
		positions[i] = pivot + (centerHeight + positions[i] - pivot) * factor - centerHeight;
	}
}
