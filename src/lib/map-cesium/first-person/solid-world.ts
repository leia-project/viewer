import * as Cesium from "cesium";
import { isClipped } from "./clipping";
import { findFloor, isInsideBuilding, pushOut, type Capsule } from "./collision";
import { findSolidModels, readSolidMesh, type SolidMesh, type SolidModel } from "./solid-meshes";
import type { Terrain } from "./terrain";
import { createTriangle, type Triangle } from "./triangle";

const NEARBY = 6; // m around the walker in which triangles are tested
const REFRESH_DISTANCE = 2; // m, well within NEARBY
const REFRESH_INTERVAL = 500; // ms, for tiles that finish loading while standing still
const TERRAIN_REUSE = 0.25; // m, asking Cesium for the terrain height takes longer than all the rest

interface NearbyTriangle extends Triangle {
	source: SolidMesh["source"];
}

/**
 * What a walker can stand on and bump into: the terrain and the loaded buildings.
 *
 * Buildings are copied from the GPU once per tile, after which every test is arithmetic on
 * the few triangles close by. Asking Cesium instead (`scene.pickFromRay`) draws the scene again
 * for every ray and waits for the result, several times per frame.
 *
 * Points are in the local frame: meters around the walker, x east, y north, z up. It moves along
 * with `update()`, so convert with `toLocal()` and `toWorld()` and don't keep local points.
 */
export class SolidWorld {
	private readonly meshes = new WeakMap<
		Cesium.Model,
		{ matrix: Cesium.Matrix4; mesh: SolidMesh }
	>();
	private exaggeration = 1;
	private nearby: Array<NearbyTriangle> = [];

	private readonly center = new Cesium.Cartesian3();
	private readonly localToWorld = new Cesium.Matrix4();
	private readonly worldToLocal = new Cesium.Matrix4();
	private lastRefresh = -Infinity;
	/** Last answer of Cesium in this frame */
	private lastTerrain: { point: Cesium.Cartesian3; height: number | undefined } | undefined;
	private hasWarned = false;

	constructor(
		private readonly scene: Cesium.Scene,
		private readonly terrain: Terrain,
		private readonly solidBuildings: boolean
	) {}

	/**
	 * Call every frame, before testing around a position. Reads at most one new tile per call to keep the
	 * frame rate steady, or all of them with `complete`, for a position far away.
	 */
	public update(position: Cesium.Cartesian3, complete = false): void {
		this.lastTerrain = undefined;
		const now = performance.now();
		const isRecent = now - this.lastRefresh < REFRESH_INTERVAL;
		const isClose = Cesium.Cartesian3.distance(position, this.center) < REFRESH_DISTANCE;
		if (isRecent && isClose && !complete) return;

		this.lastRefresh = now;
		Cesium.Cartesian3.clone(position, this.center);
		Cesium.Transforms.eastNorthUpToFixedFrame(position, undefined, this.localToWorld);
		Cesium.Matrix4.inverseTransformation(this.localToWorld, this.worldToLocal);
		this.nearby = this.solidBuildings
			? this.getMeshes(position, complete).flatMap((mesh) => this.getNearbyTriangles(mesh))
			: [];
	}

	public toLocal(world: Cesium.Cartesian3, result = new Cesium.Cartesian3()): Cesium.Cartesian3 {
		return Cesium.Matrix4.multiplyByPoint(this.worldToLocal, world, result);
	}

	public toWorld(local: Cesium.Cartesian3, result = new Cesium.Cartesian3()): Cesium.Cartesian3 {
		return Cesium.Matrix4.multiplyByPoint(this.localToWorld, local, result);
	}

	/**
	 * Height of the highest thing to stand on that is at most `reach` above a point, whatever
	 * the depth. -Infinity where the terrain is cut away, undefined while it is still loading.
	 */
	public getFloor(point: Cesium.Cartesian3, reach: number): number | undefined {
		const terrain = this.getTerrain(point);
		const surface = findFloor(this.nearby, point, reach, this.isClipped);
		return surface === undefined ? terrain : Math.max(surface, terrain ?? -Infinity);
	}

	/** See `pushOut()` in collision.ts */
	public pushOut(
		feet: Cesium.Cartesian3,
		velocity: Cesium.Cartesian3,
		capsule: Capsule,
		upright: boolean
	): number {
		return pushOut(this.nearby, feet, velocity, capsule, upright, this.isClipped);
	}

	/** See `isInsideBuilding()` in collision.ts */
	public isInsideBuilding(feet: Cesium.Cartesian3, reach: number): boolean {
		return isInsideBuilding(this.nearby, feet, reach);
	}

	private readonly isClipped = ({ source }: NearbyTriangle, point: Cesium.Cartesian3): boolean =>
		isClipped(source, this.toWorld(point));

	private getTerrain(point: Cesium.Cartesian3): number | undefined {
		const last = this.lastTerrain;
		if (last && Math.hypot(point.x - last.point.x, point.y - last.point.y) < TERRAIN_REUSE) {
			return last.height;
		}
		const height = this.readTerrain(point);
		this.lastTerrain = { point: Cesium.Cartesian3.clone(point), height };
		return height;
	}

	private readTerrain(point: Cesium.Cartesian3): number | undefined {
		const world = this.toWorld(point);
		if (isClipped(this.scene.globe, world)) return -Infinity;
		const height = this.terrain.getHeight(world);
		if (height === undefined) return undefined;
		return point.z + height - Cesium.Cartographic.fromCartesian(world).height;
	}

	private getMeshes(position: Cesium.Cartesian3, complete: boolean): Array<SolidMesh> {
		const { verticalExaggeration } = this.scene;
		const isStretched = verticalExaggeration !== this.exaggeration;
		this.exaggeration = verticalExaggeration;
		const meshes: Array<SolidMesh> = [];
		let mayRead = true;

		for (const solid of findSolidModels(this.scene, position, NEARBY)) {
			const { model } = solid;
			if (isStretched) this.meshes.delete(model);
			let known = this.meshes.get(model);
			// The height of a layer and the place of a building can change
			if (!known || !Cesium.Matrix4.equals(known.matrix, model.modelMatrix)) {
				if (!mayRead) {
					this.lastRefresh = -Infinity; // read the next one in the next frame
					continue;
				}
				mayRead = complete;
				known = { matrix: Cesium.Matrix4.clone(model.modelMatrix), mesh: this.read(solid) };
				this.meshes.set(model, known);
			}
			meshes.push(known.mesh);
		}

		return meshes;
	}

	private read(solid: SolidModel): SolidMesh {
		try {
			return readSolidMesh(solid, this.scene);
		} catch (error) {
			// Without WebGL 2 the triangles can't be read back. Walking over the terrain still works.
			if (!this.hasWarned) console.warn("Unable to make a 3D layer solid for walking", error);
			this.hasWarned = true;
			const identity = Cesium.Matrix4.IDENTITY;
			return {
				positions: new Float32Array(),
				toWorld: identity,
				toMesh: identity,
				source: solid.source
			};
		}
	}

	/** The triangles in a column around the walker, high and low because a fall can be deep. */
	private getNearbyTriangles({
		positions,
		toWorld,
		toMesh,
		source
	}: SolidMesh): Array<NearbyTriangle> {
		const { x, y } = Cesium.Matrix4.multiplyByPoint(toMesh, this.center, new Cesium.Cartesian3());
		const toLocal = Cesium.Matrix4.multiply(this.worldToLocal, toWorld, new Cesium.Matrix4());
		const corner = (index: number) => {
			const point = Cesium.Cartesian3.unpack(positions as unknown as number[], index);
			return Cesium.Matrix4.multiplyByPoint(toLocal, point, point);
		};
		const isOutside = (a: number, b: number, c: number, middle: number) =>
			(a < middle - NEARBY && b < middle - NEARBY && c < middle - NEARBY) ||
			(a > middle + NEARBY && b > middle + NEARBY && c > middle + NEARBY);
		const result: Array<NearbyTriangle> = [];

		for (let i = 0; i < positions.length; i += 9) {
			if (isOutside(positions[i], positions[i + 3], positions[i + 6], x)) continue;
			if (isOutside(positions[i + 1], positions[i + 4], positions[i + 7], y)) continue;

			const triangle = createTriangle(corner(i), corner(i + 3), corner(i + 6));
			if (triangle) result.push({ ...triangle, source });
		}

		return result;
	}
}
