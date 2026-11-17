import * as Cesium from "cesium";

/** The finest cells of an ellipsoid-shaped voxel tileset: a regular
 * longitude/latitude grid, in radians. */
export type CellGrid = { lon0: number; lat0: number; dLon: number; dLat: number };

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

/**
 * GLSL for the cross-section curtain: keeps only the voxels within
 * u_curtainHalfWidth of the line, measured horizontally so the curtain runs
 * the full depth (and the subsurface exaggeration, which stretches along the
 * vertical, doesn't change it). CustomShader has no array uniforms, so the
 * segments are baked in. Returns a file-scope `helper` and a per-fragment
 * `guard`; both empty without a line.
 *
 * With a cell grid the distance is taken from the centre of the cell a
 * sample lies in, so whole cells are kept or dropped rather than the curtain
 * slicing through them. Coarser LOD tiles are still cut at leaf-cell
 * resolution until the finer tiles load:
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
	line: Array<Cesium.Cartesian3> | null,
	grid: CellGrid | null
): { helper: string; guard: string } {
	if (!line || line.length < 2) {
		return { helper: "", guard: "" };
	}

	const glslFloat = (n: number) => n.toPrecision(12);
	const glslVec3 = (point: Cesium.Cartesian3) =>
		`vec3(${point.x.toFixed(2)}, ${point.y.toFixed(2)}, ${point.z.toFixed(2)})`;
	const segments = line
		.slice(0, -1)
		.map(
			(start, i) =>
				`nearest = min(nearest, curtainDistance(samplePositionWC, ${glslVec3(start)}, ${glslVec3(line[i + 1])}));`
		)
		.join("\n\t\t\t\t\t");

	const { radii } = Cesium.Ellipsoid.WGS84;
	const equatorialRadius = radii.x;
	const eccentricitySquared = 1 - (radii.z * radii.z) / (radii.x * radii.x);
	const oneMinusE2 = glslFloat(1 - eccentricitySquared);

	const cellCentre = grid
		? `
				// The centre of the cell positionWC lies in, on the ellipsoid: its
				// geodetic lon/lat snapped to the leaf grid. The WGS84 surface normal
				// points along (x, y, z / (1 - e²)), and its direction is exactly the
				// geodetic lat/lon, with no iteration.
				vec3 curtainCellCentre(vec3 positionWC) {
					vec3 surfaceNormal = normalize(vec3(positionWC.xy, positionWC.z / ${oneMinusE2}));
					float lon = atan(surfaceNormal.y, surfaceNormal.x);
					float lat = asin(surfaceNormal.z);
					float lonCell = floor((lon - ${glslFloat(grid.lon0)}) / ${glslFloat(grid.dLon)});
					float latCell = floor((lat - ${glslFloat(grid.lat0)}) / ${glslFloat(grid.dLat)});
					lon = ${glslFloat(grid.lon0)} + (lonCell + 0.5) * ${glslFloat(grid.dLon)};
					lat = ${glslFloat(grid.lat0)} + (latCell + 0.5) * ${glslFloat(grid.dLat)};
					// Geodetic lon/lat at height 0 back to ECEF.
					float primeVerticalRadius = ${glslFloat(equatorialRadius)} / sqrt(1.0 - ${glslFloat(eccentricitySquared)} * sin(lat) * sin(lat));

					return primeVerticalRadius * vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), ${oneMinusE2} * sin(lat));
				}`
		: "";

	// Horizontal distance from a sample to the segment start-end. Both are
	// flattened onto the horizontal plane at the sample (their component
	// along the local up is removed), so depth doesn't count:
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
				float curtainDistance(vec3 samplePosition, vec3 start, vec3 end) {
					vec3 up = normalize(samplePosition);
					vec3 segment = (end - start) - dot(end - start, up) * up;
					vec3 toSample = (samplePosition - start) - dot(samplePosition - start, up) * up;
					// 1e-6 guards a zero-length segment (a duplicated vertex).
					float along = clamp(dot(toSample, segment) / max(dot(segment, segment), 1e-6), 0.0, 1.0);
					return length(toSample - along * segment);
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
					vec3 samplePositionWC = (czm_inverseView * vec4(cellMidEC, 1.0)).xyz;
					${grid ? "samplePositionWC = curtainCellCentre(samplePositionWC);" : ""}
					float nearest = 1e20;
					${segments}
					if (nearest > u_curtainHalfWidth) {
					  material.alpha = 0.0;
						return;
					}`;

	return { helper, guard };
}
