import * as Cesium from "cesium";
import type { ShaderExtension } from "../voxel-shader";

/** The finest cells of an ellipsoid-shaped voxel tileset: a regular
 * longitude/latitude grid, in radians. */
export type CellGrid = { lon0: number; lat0: number; dLon: number; dLat: number };

/** A line vertex, in degrees. */
export type LonLat = { lon: number; lat: number };

const { radii } = Cesium.Ellipsoid.WGS84;

/** Metres per radian: the ellipsoid's mean radius, (2a + b) / 3. One radius
 *  for longitude and latitude is within 0.7% of the ellipsoid's, plenty for a
 *  curtain hundreds of metres wide. */
const EARTH_RADIUS = (2 * radii.x + radii.z) / 3;

/** Half the curtain thickness in metres, a uniform so the thickness slider
 *  never recompiles the shader. */
export const CURTAIN_HALF_WIDTH = "u_curtainHalfWidth";

/**
 * The leaf cells of an ellipsoid (region) tileset: the octree halves every
 * tile per level, so the finest level has dimensions * 2^(levels - 1) cells
 * across the bounds. Null for other shapes.
 */
export function leafCellGrid(provider: Cesium.Cesium3DTilesVoxelProvider): CellGrid | null {
	const { shape, dimensions, availableLevels, minBounds, maxBounds } = provider;

	if (shape !== Cesium.VoxelShapeType.ELLIPSOID || !minBounds || !maxBounds || !availableLevels) {
		return null;
	}

	const split = 2 ** (availableLevels - 1);

	return {
		lon0: minBounds.x,
		lat0: minBounds.y,
		dLon: (maxBounds.x - minBounds.x) / (dimensions.x * split),
		dLat: (maxBounds.y - minBounds.y) / (dimensions.y * split)
	};
}

/** North–south size of a finest-level cell in metres, rounded to whole metres. */
export function cellSize(grid: CellGrid): number {
	return Math.max(1, Math.round(grid.dLat * EARTH_RADIUS));
}

/**
 * GLSL for the cross-section curtain: keeps only the voxels within
 * u_curtainHalfWidth of the line, measured horizontally so the curtain runs
 * the full depth (and the subsurface exaggeration, which stretches along the
 * vertical, doesn't change it). Everything is measured in longitude/latitude,
 * where the line's segments are straight. CustomShader has no array
 * uniforms, so the vertices are baked in as a constant array. Returns the
 * half width uniform, a file-scope `helper` and a per-fragment `guard`. The
 * uniform is declared even without a line, so it can always be set; the GLSL
 * is empty for a line of fewer than two points.
 *
 * The distance is taken from the centre of the cell a sample lies in, so whole cells are kept or dropped rather than the curtain
 * slicing through them. Coarser LOD tiles, drawn far from the camera or
 * while the finer ones load, are still cut at leaf-cell resolution:
 *
 *   leaf tile, 100 m cells    coarse LOD tile, 800 m cells
 *   +--+--+--+--+--+          +--------------+
 *   |  |##|##|  |  |          |    ##        |
 *   +--+--+--+--+--+          +--------------+
 *   whole cells kept          one cell, but only the 100 m
 *                             strip under the line survives
 *
 * Snapping to the right cell size needs the sample's LOD level, which
 * CustomShader doesn't expose (Cesium keeps it in sampleData.tileCoords.w).
 */
export function curtainShaderParts(
	line: ReadonlyArray<LonLat>,
	grid: CellGrid,
	halfWidth: number
): ShaderExtension {
	const uniforms = {
		[CURTAIN_HALF_WIDTH]: { type: Cesium.UniformType.FLOAT, value: halfWidth }
	};

	if (line.length < 2) {
		return { uniforms, helper: "", guard: "" };
	}

	const glslFloat = (n: number) => n.toPrecision(12);
	const glslVec2 = (x: number, y: number) => `vec2(${glslFloat(x)}, ${glslFloat(y)})`;
	const vertices = line
		.map((v) => glslVec2(Cesium.Math.toRadians(v.lon), Cesium.Math.toRadians(v.lat)))
		.join(", ");

	const cellCentre = `
				// The centre of the leaf cell a longitude/latitude lies in.
				vec2 curtainCellCentre(vec2 lonLat) {
					vec2 origin = ${glslVec2(grid.lon0, grid.lat0)};
					vec2 size = ${glslVec2(grid.dLon, grid.dLat)};

					return origin + (floor((lonLat - origin) / size) + 0.5) * size;
				}`;

	// Horizontal distance from a sample to the segment start-end, on a flat
	// map around the sample, in metres:
	//
	//                                    * sample
	//                                   /|
	//                                  / |
	//                     toSample    /  | distance
	//                                /   |
	//                               /    |
	//                              /     |
	//                       start o------+------------o end
	//                             |along |
	//                             |---- segment ------|
	//
	// along is the fraction of segment where the sample projects onto it,
	// clamped to [0, 1], so past either end the distance is to that
	// endpoint. Seen from above each segment keeps a stadium shape, which
	// gives the curtain its rounded ends:
	//
	//                  .-------------------.
	//                 (  o---------------o  )
	//                  '-------------------'
	const helper = `
				const int CURTAIN_VERTEX_COUNT = ${line.length};
				const vec2 CURTAIN_LINE[CURTAIN_VERTEX_COUNT] = vec2[](${vertices});
				const float EQUATORIAL_RADIUS = ${glslFloat(radii.x)};
				const float ECCENTRICITY_SQUARED = ${glslFloat(1 - (radii.z * radii.z) / (radii.x * radii.x))};

				float curtainDistance(vec2 sampleLonLat, vec2 start, vec2 end, vec2 metresPerRadian) {
					vec2 segment = (end - start) * metresPerRadian;
					vec2 toSample = (sampleLonLat - start) * metresPerRadian;
					// 1e-6 guards a zero-length segment (a duplicated vertex).
					float along = clamp(dot(toSample, segment) / max(dot(segment, segment), 1e-6), 0.0, 1.0);
					return length(toSample - along * segment);
				}

				// Geodetic longitude/latitude of an ECEF position. The first latitude is
				// exact at height 0 but metres off at exaggerated depths, so one Bowring
				// step corrects it for the height.
				vec2 curtainLonLat(vec3 positionWC) {
					float p = length(positionWC.xy);
					float lat = atan(positionWC.z, p * (1.0 - ECCENTRICITY_SQUARED));
					float primeVerticalRadius = EQUATORIAL_RADIUS / sqrt(1.0 - ECCENTRICITY_SQUARED * sin(lat) * sin(lat));
					float height = p / cos(lat) - primeVerticalRadius;
					lat = atan(positionWC.z, p * (1.0 - ECCENTRICITY_SQUARED * primeVerticalRadius / (primeVerticalRadius + height)));

					return vec2(atan(positionWC.y, positionWC.x), lat);
				}${cellCentre}`;

	// The sample sits where the ray enters its cell, on a face, so it is
	// ambiguous which cell it belongs to; halfway along the ray's stretch
	// through the cell (x, cellMidEC) is safely inside it:
	//
	//  eye - - - - - - ray - - - - - - - - - - - - - ->
	//                    +---------------------+---------------------+
	//            entryEC o----------x----------|                     |
	//                    +---------------------+---------------------+
	//                    | <- travelDistance ->|
	//
	// With a perspective camera every ray starts at the eye, so
	// normalize(entryEC) is the ray direction. ECEF in float32 is good to
	// about half a metre, far below a 100 m cell.
	const guard = `
					vec3 entryEC = fsInput.attributes.positionEC;
					vec3 cellMidEC = entryEC + normalize(entryEC) * (0.5 * fsInput.voxel.travelDistance);
					vec2 sampleLonLat = curtainCellCentre(curtainLonLat((czm_inverseView * vec4(cellMidEC, 1.0)).xyz));

					// A radian of longitude shrinks towards the poles.
					vec2 metresPerRadian = ${glslFloat(EARTH_RADIUS)} * vec2(cos(sampleLonLat.y), 1.0);
					float nearest = 1e20;
					for (int i = 0; i < CURTAIN_VERTEX_COUNT - 1; i++) {
						nearest = min(nearest, curtainDistance(sampleLonLat, CURTAIN_LINE[i], CURTAIN_LINE[i + 1], metresPerRadian));
					}

					if (nearest > ${CURTAIN_HALF_WIDTH}) {
					  material.alpha = 0.0;
						return;
					}`;

	return { uniforms, helper, guard };
}

/**
 * The box holding every cell the curtain keeps: the line's vertices widened
 * by the half width plus a cell, since a cell is kept whole. Segments are
 * straight in longitude/latitude, so they stay within their vertices' box.
 * Clipping to it lets rays skip the hidden volume; a see-through sample
 * doesn't end a ray.
 */
export function curtainExtent(
	line: ReadonlyArray<LonLat>,
	halfWidth: number,
	grid: CellGrid
): Cesium.Rectangle | null {
	if (line.length < 2) {
		return null;
	}

	const lons = line.map((v) => Cesium.Math.toRadians(v.lon));
	const lats = line.map((v) => Cesium.Math.toRadians(v.lat));
	const south = Math.min(...lats);
	const north = Math.max(...lats);

	const latMargin = halfWidth / EARTH_RADIUS + grid.dLat;
	// Taken where a radian of longitude is shortest, so it errs wide.
	const widestLat = Math.max(Math.abs(south), Math.abs(north)) + latMargin;
	const lonMargin = halfWidth / (EARTH_RADIUS * Math.cos(widestLat)) + grid.dLon;

	return new Cesium.Rectangle(
		Math.min(...lons) - lonMargin,
		south - latMargin,
		Math.max(...lons) + lonMargin,
		north + latMargin
	);
}

/**
 * Just past the curtain's rounded far end: beyond the last vertex along the
 * last segment, by the half width plus a cell, so a marker placed there
 * stands clear of the kept cells. Measured on a flat map around the end, as
 * the shader measures, so the tip follows the same straight segment.
 */
export function curtainTip(
	line: ReadonlyArray<LonLat>,
	halfWidth: number,
	grid: CellGrid
): Cesium.Cartographic | null {
	const end = line.at(-1);
	const before = line.at(-2);

	if (!end || !before) {
		return null;
	}

	const lon = Cesium.Math.toRadians(end.lon);
	const lat = Cesium.Math.toRadians(end.lat);
	// A radian of longitude shrinks towards the poles.
	const metresPerLon = EARTH_RADIUS * Math.cos(lat);
	const east = (lon - Cesium.Math.toRadians(before.lon)) * metresPerLon;
	const north = (lat - Cesium.Math.toRadians(before.lat)) * EARTH_RADIUS;
	const length = Math.hypot(east, north);

	// Identical vertices give no heading to go on.
	if (length === 0) {
		return new Cesium.Cartographic(lon, lat);
	}

	const beyond = (halfWidth + grid.dLat * EARTH_RADIUS) / length;

	return new Cesium.Cartographic(lon + (east * beyond) / metresPerLon, lat + (north * beyond) / EARTH_RADIUS);
}
