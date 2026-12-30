import * as Cesium from "cesium";

export interface Triangle {
	a: Cesium.Cartesian3;
	b: Cesium.Cartesian3;
	c: Cesium.Cartesian3;
	/** Unit length, pointing out of the building when the model is wound correctly */
	normal: Cesium.Cartesian3;
}

const { dot, subtract, add, multiplyByScalar, clone } = Cesium.Cartesian3;

export function createTriangle(
	a: Cesium.Cartesian3,
	b: Cesium.Cartesian3,
	c: Cesium.Cartesian3
): Triangle | undefined {
	const ab = subtract(b, a, new Cesium.Cartesian3());
	const ac = subtract(c, a, new Cesium.Cartesian3());
	const normal = Cesium.Cartesian3.cross(ab, ac, new Cesium.Cartesian3());
	const length = Cesium.Cartesian3.magnitude(normal);
	if (!(length > 1e-8)) return undefined; // no surface or no valid numbers, so nothing to bump into

	return { a, b, c, normal: Cesium.Cartesian3.divideByScalar(normal, length, normal) };
}

/** Height of the triangle right above or below a point, undefined when the point is beside it. */
export function heightAt({ a, b, c, normal }: Triangle, x: number, y: number): number | undefined {
	if (Math.abs(normal.z) < 1e-6) return undefined; // vertical

	const side = (p: Cesium.Cartesian3, q: Cesium.Cartesian3) =>
		(q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
	const ab = side(a, b);
	const bc = side(b, c);
	const ca = side(c, a);
	const inside = (ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0);

	return inside ? a.z - (normal.x * (x - a.x) + normal.y * (y - a.y)) / normal.z : undefined;
}

const ab = new Cesium.Cartesian3();
const ac = new Cesium.Cartesian3();
const toPoint = new Cesium.Cartesian3();

/** Closest point on a triangle, see Ericson, Real-Time Collision Detection, 5.1.5. */
function closestOnTriangle(
	{ a, b, c }: Triangle,
	point: Cesium.Cartesian3,
	result: Cesium.Cartesian3
): Cesium.Cartesian3 {
	subtract(b, a, ab);
	subtract(c, a, ac);

	subtract(point, a, toPoint);
	const d1 = dot(ab, toPoint);
	const d2 = dot(ac, toPoint);
	if (d1 <= 0 && d2 <= 0) return clone(a, result);

	subtract(point, b, toPoint);
	const d3 = dot(ab, toPoint);
	const d4 = dot(ac, toPoint);
	if (d3 >= 0 && d4 <= d3) return clone(b, result);

	subtract(point, c, toPoint);
	const d5 = dot(ab, toPoint);
	const d6 = dot(ac, toPoint);
	if (d6 >= 0 && d5 <= d6) return clone(c, result);

	const along = (v: number, w: number) => {
		result.x = a.x + ab.x * v + ac.x * w;
		result.y = a.y + ab.y * v + ac.y * w;
		result.z = a.z + ab.z * v + ac.z * w;
		return result;
	};

	const vc = d1 * d4 - d3 * d2;
	if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(d1 / (d1 - d3), 0);
	const vb = d5 * d2 - d1 * d6;
	if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(0, d2 / (d2 - d6));
	const va = d3 * d6 - d5 * d4;
	if (va <= 0 && d4 >= d3 && d5 >= d6) {
		const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
		return along(1 - w, w);
	}

	const sum = va + vb + vc;
	return along(vb / sum, vc / sum);
}

/**
 * Closest points between a triangle and a vertical line segment. Going back and forth
 * between two convex shapes always ends at their closest points, for walls and floors
 * after one round.
 */
export function closestToSegment(
	triangle: Triangle,
	bottom: Cesium.Cartesian3,
	top: Cesium.Cartesian3,
	onTriangle: Cesium.Cartesian3,
	onSegment: Cesium.Cartesian3
): void {
	Cesium.Cartesian3.midpoint(bottom, top, onSegment);
	for (let i = 0; i < 4; i++) {
		closestOnTriangle(triangle, onSegment, onTriangle);
		const z = Cesium.Math.clamp(onTriangle.z, bottom.z, top.z);
		if (Math.abs(z - onSegment.z) < 1e-4) break;
		onSegment.z = z;
	}
}

/** point + direction * distance */
export function moveAlong(
	point: Cesium.Cartesian3,
	direction: Cesium.Cartesian3,
	distance: number
): Cesium.Cartesian3 {
	return add(point, multiplyByScalar(direction, distance, toPoint), point);
}
