import * as Cesium from "cesium";
import { closestToSegment, heightAt, moveAlong, type Triangle } from "./triangle";

const MIN_FLOOR_NORMAL = Math.cos(Cesium.Math.toRadians(50)); // steeper is a wall, a Dutch roof is just walkable
const MIN_SIDEWAYS = 0.3; // a surface that pushes less sideways than this is a ceiling
const MAX_PUSH = 0.1; // m per step, leaving a building by its wall is a slide and not a jump
const MAX_ROUNDS = 5; // being pushed out of one wall can be into another
const TOUCHING = 0.001; // m
const IN_WALL = 0.02; // m, so close that rounding decides on which side of the wall the walker is

/** The upright shape of the walker, above the point where the feet are */
export interface Capsule {
	radius: number;
	/** Bottom of the shape. Everything below is stepped onto and not walked into. */
	bottom: number;
	top: number;
}

/** Whether a point on a triangle is cut away, and so isn't there for the walker */
type IsClipped<T> = (triangle: T, point: Cesium.Cartesian3) => boolean;

interface Contact {
	/** Unit length, the way out */
	direction: Cesium.Cartesian3;
	depth: number;
}

/**
 * Inside means that the first thing overhead is seen from behind: the roof, from below. The
 * underside of a bridge and the ceiling of a modelled room face down, so those aren't inside.
 */
export function isInsideBuilding(
	triangles: Array<Triangle>,
	feet: Cesium.Cartesian3,
	reach: number
): boolean {
	let lowest = Infinity;
	let isInside = false;
	for (const triangle of triangles) {
		const height = heightAt(triangle, feet.x, feet.y);
		if (height === undefined || height <= feet.z + reach || height >= lowest) continue;
		lowest = height;
		isInside = triangle.normal.z > 0;
	}
	return isInside;
}

/** Height of the highest surface to stand on that is at most `reach` above a point. */
export function findFloor<T extends Triangle>(
	triangles: Array<T>,
	point: Cesium.Cartesian3,
	reach: number,
	isClipped: IsClipped<T>
): number | undefined {
	const isInside = isInsideBuilding(triangles, point, reach);
	let floor: number | undefined;

	for (const triangle of triangles) {
		if (Math.abs(triangle.normal.z) < MIN_FLOOR_NORMAL) continue;
		if (isInside && triangle.normal.z < 0) continue;
		const height = heightAt(triangle, point.x, point.y);
		if (height === undefined || height > point.z + reach) continue;
		if (floor !== undefined && height <= floor) continue;
		if (!isClipped(triangle, new Cesium.Cartesian3(point.x, point.y, height))) floor = height;
	}

	return floor;
}

/**
 * Moves the feet out of walls. The velocity loses the part that goes into a wall and keeps the
 * rest, so walking into a wall at an angle slides along it.
 *
 * @param upright Only push sideways, for a walker who is held up by the floor
 * @returns How deep the walker is still in a wall, in meters. More than nothing in a gap that is too narrow.
 */
export function pushOut<T extends Triangle>(
	triangles: Array<T>,
	feet: Cesium.Cartesian3,
	velocity: Cesium.Cartesian3,
	capsule: Capsule,
	upright: boolean,
	isClipped: IsClipped<T>
): number {
	// From the inside a building doesn't hold anyone back, so there is always a way out
	const isInside = isInsideBuilding(triangles, feet, capsule.bottom);
	let budget = MAX_PUSH;
	let deepest = 0;

	for (let round = 0; round < MAX_ROUNDS && budget > 0; round++) {
		deepest = 0;
		for (const triangle of triangles) {
			const touch = findContact(triangle, feet, capsule, isInside, isClipped);
			if (!touch) continue;
			const contact = upright ? makeSideways(touch) : touch;
			deepest = Math.max(deepest, contact?.depth ?? touch.depth);
			if (!contact) continue; // a low ceiling, there is no way but back

			const push = Math.min(contact.depth, budget);
			budget -= push;
			moveAlong(feet, contact.direction, push);
			const inward = Cesium.Cartesian3.dot(velocity, contact.direction);
			if (inward < 0) moveAlong(velocity, contact.direction, -inward);
		}
		if (deepest === 0) break;
	}

	return deepest;
}

const bottom = new Cesium.Cartesian3();
const top = new Cesium.Cartesian3();
const onTriangle = new Cesium.Cartesian3();
const onAxis = new Cesium.Cartesian3();

function findContact<T extends Triangle>(
	triangle: T,
	{ x, y, z }: Cesium.Cartesian3,
	{ radius, ...capsule }: Capsule,
	isInside: boolean,
	isClipped: IsClipped<T>
): Contact | undefined {
	Cesium.Cartesian3.fromElements(x, y, z + capsule.bottom + radius, bottom);
	Cesium.Cartesian3.fromElements(x, y, z + capsule.top - radius, top);

	// Most triangles are ruled out by the distance to their plane
	const fromBottom = distanceToPlane(triangle, bottom);
	const fromTop = distanceToPlane(triangle, top);
	if (Math.min(fromBottom, fromTop) > radius) return undefined;
	if (Math.max(fromBottom, fromTop) < -radius) return undefined;

	closestToSegment(triangle, bottom, top, onTriangle, onAxis);
	const distance = Cesium.Cartesian3.distance(onTriangle, onAxis);
	const depth = radius - distance;
	if (depth <= TOUCHING) return undefined;
	if (isInside && distanceToPlane(triangle, onAxis) < 0) return undefined;
	if (isClipped(triangle, onTriangle)) return undefined;

	const direction = Cesium.Cartesian3.clone(triangle.normal);
	if (distance > IN_WALL) {
		Cesium.Cartesian3.subtract(onAxis, onTriangle, direction);
		Cesium.Cartesian3.divideByScalar(direction, distance, direction);
	}
	return { direction, depth };
}

/** The same contact for someone who can't go up or down. Undefined for a ceiling. */
function makeSideways({ direction, depth }: Contact): Contact | undefined {
	const sideways = Math.hypot(direction.x, direction.y);
	if (sideways < MIN_SIDEWAYS) return undefined;
	return {
		direction: new Cesium.Cartesian3(direction.x / sideways, direction.y / sideways, 0),
		depth: depth / sideways
	};
}

function distanceToPlane({ a, normal }: Triangle, point: Cesium.Cartesian3): number {
	return (point.x - a.x) * normal.x + (point.y - a.y) * normal.y + (point.z - a.z) * normal.z;
}
