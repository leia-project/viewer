import * as Cesium from "cesium";

interface Clippable {
	clippingPlanes?: Cesium.ClippingPlaneCollection;
	clippingPolygons?: Cesium.ClippingPolygonCollection;
	/** Not in Cesium's typings: what the planes of a tileset or model are relative to */
	clippingPlanesOriginMatrix?: Cesium.Matrix4;
}

const outlines = new WeakMap<Cesium.ClippingPolygon, Array<Cesium.Cartographic>>();

/** Whether a position is cut away by the clipping of a globe, tileset or model, and so isn't visible. */
export function isClipped(owner: Clippable, position: Cesium.Cartesian3): boolean {
	return isClippedByPlanes(owner, position) || isClippedByPolygons(owner, position);
}

function isClippedByPlanes(owner: Clippable, position: Cesium.Cartesian3): boolean {
	const planes = owner.clippingPlanes;
	if (!planes?.enabled || planes.length === 0) return false;

	const origin = owner.clippingPlanesOriginMatrix ?? Cesium.Matrix4.IDENTITY;
	const toWorld = Cesium.Matrix4.multiply(origin, planes.modelMatrix, new Cesium.Matrix4());
	const toPlanes = Cesium.Matrix4.inverse(toWorld, new Cesium.Matrix4());
	const point = Cesium.Matrix4.multiplyByPoint(toPlanes, position, new Cesium.Cartesian3());

	const isBehind = (index: number) => {
		const { normal, distance } = planes.get(index);
		return Cesium.Cartesian3.dot(normal, point) + distance < 0;
	};
	const indices = Array.from({ length: planes.length }, (_, i) => i);
	return planes.unionClippingRegions ? indices.some(isBehind) : indices.every(isBehind);
}

function isClippedByPolygons(owner: Clippable, position: Cesium.Cartesian3): boolean {
	const polygons = owner.clippingPolygons;
	if (!polygons?.enabled || polygons.length === 0) return false;

	const point = Cesium.Cartographic.fromCartesian(position);
	let isInside = false;
	for (let i = 0; i < polygons.length && !isInside; i++) {
		isInside = contains(getOutline(polygons.get(i)), point);
	}
	return isInside !== polygons.inverse;
}

function getOutline(polygon: Cesium.ClippingPolygon): Array<Cesium.Cartographic> {
	let outline = outlines.get(polygon);
	if (!outline) {
		outline = polygon.positions.map((corner) => Cesium.Cartographic.fromCartesian(corner));
		outlines.set(polygon, outline);
	}
	return outline;
}

function contains(outline: Array<Cesium.Cartographic>, point: Cesium.Cartographic): boolean {
	let inside = false;
	outline.forEach((p, i) => {
		const q = outline[(i + 1) % outline.length];
		if (p.latitude > point.latitude === q.latitude > point.latitude) return;
		const share = (point.latitude - p.latitude) / (q.latitude - p.latitude);
		if (point.longitude < p.longitude + share * (q.longitude - p.longitude)) inside = !inside;
	});
	return inside;
}
