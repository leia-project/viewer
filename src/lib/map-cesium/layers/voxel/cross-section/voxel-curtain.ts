import { get, writable, type Writable } from "svelte/store";
import type * as Cesium from "cesium";
import type { Map } from "$lib/map-cesium/map";
import type { ShaderExtension } from "../voxel-shader";
import type { Vertex } from "./line";
import { VoxelCrossSection } from "./voxel-cross-section";
import {
	type CellGrid,
	cellSize,
	curtainExtent,
	curtainShaderParts,
	curtainTip,
	leafCellGrid
} from "./curtain-shader";

/** Bounds of the curtain thickness slider, in metres. */
export type ThicknessRange = { min: number; max: number; step: number };

/** Curtain thickness in cells: the curtain is cut to whole cells, so the
 * slider steps by one cell. */
const CURTAIN_CELLS = { min: 1, default: 2, max: 20 };

/**
 * The voxels kept around a drawn cross-section line: every cell within half
 * the thickness of it. Holds the line, the thickness and the tileset's cell
 * grid, and answers what the layer needs to cut its primitive to them; the
 * layer combines that with its own clipping and shader.
 */
export class VoxelCurtain {
	public readonly crossSection: VoxelCrossSection;
	/** Width of the curtain in metres */
	public readonly thickness: Writable<number>;
	/** Slider bounds for the thickness, in whole cells */
	public readonly thicknessRange: ThicknessRange;
	private readonly grid: CellGrid;

	/** The curtain is cut to whole cells of a longitude/latitude grid, which
	 * only ellipsoid tilesets have, so null for other shapes. */
	public static fromProvider(map: Map, provider: Cesium.Cesium3DTilesVoxelProvider): VoxelCurtain | null {
		const grid = leafCellGrid(provider);

		return grid ? new VoxelCurtain(map, grid) : null;
	}

	private constructor(map: Map, grid: CellGrid) {
		const cell = cellSize(grid);

		this.grid = grid;
		this.thicknessRange = { min: CURTAIN_CELLS.min * cell, max: CURTAIN_CELLS.max * cell, step: cell };
		this.thickness = writable(CURTAIN_CELLS.default * cell);
		this.crossSection = new VoxelCrossSection(map);
	}

	/** The line the voxels are cut along, empty while there is none */
	private get line(): ReadonlyArray<Vertex> {
		return get(this.crossSection.committed) ?? [];
	}

	public get halfWidth(): number {
		return get(this.thickness) / 2;
	}

	/** The line is baked into the GLSL, so a new line needs a new shader. */
	public shaderParts(): ShaderExtension {
		return curtainShaderParts(this.line, this.grid, this.halfWidth);
	}

	/** Longitude/latitude box holding every kept cell, null without a line */
	public extent(): Cesium.Rectangle | null {
		return curtainExtent(this.line, this.halfWidth, this.grid);
	}

	/** Just past the curtain's far end, null without a line */
	public tip(): Cesium.Cartographic | null {
		return curtainTip(this.line, this.halfWidth, this.grid);
	}

	public setShown(on: boolean): void {
		this.crossSection.setShown(on);
	}

	public destroy(): void {
		this.crossSection.destroy();
	}
}
