import * as Cesium from "cesium";

const MAX_JUMP = 5; // m, more than this from one spot to the next is suspicious
const SAME_AREA = 50; // m
const JUMP_DELAY = 250; // ms, tiles that come into view take a few frames to be requested

/**
 * Height of the terrain while moving over it. When Cesium loads new tiles it shows, and measures,
 * a coarse tile for a moment. That can be hundreds of meters off: a walker would fall through the
 * ground. So a sudden jump only counts when it lasts and the tiles are loaded.
 */
export class Terrain {
	private readonly lastPosition = new Cesium.Cartesian3();
	private lastHeight: number | undefined;
	private jumpedAt: number | undefined;

	constructor(private readonly globe: Cesium.Globe) {}

	/** Meters above the ellipsoid, undefined while it is loading */
	public getHeight(position: Cesium.Cartesian3): number | undefined {
		const height = this.globe.getHeight(Cesium.Cartographic.fromCartesian(position));
		if (height === undefined) return undefined;

		if (this.isJump(position, height)) {
			this.jumpedAt ??= performance.now();
			const isLasting = performance.now() - this.jumpedAt > JUMP_DELAY;
			if (!isLasting || !this.globe.tilesLoaded) return undefined;
		}
		this.jumpedAt = undefined;
		Cesium.Cartesian3.clone(position, this.lastPosition);
		this.lastHeight = height;
		return height;
	}

	private isJump(position: Cesium.Cartesian3, height: number): boolean {
		if (this.lastHeight === undefined) return false;
		const isNear = Cesium.Cartesian3.distance(position, this.lastPosition) < SAME_AREA;
		return isNear && Math.abs(height - this.lastHeight) > MAX_JUMP;
	}
}
