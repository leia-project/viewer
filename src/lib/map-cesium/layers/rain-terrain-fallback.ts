import * as Cesium from "cesium";

type FrameImage = HTMLImageElement | ImageBitmap;

interface RainTerrainOptions {
	scene: Cesium.Scene;
	sw: [number, number];
	ne: [number, number];
	gridStep: Cesium.Cartesian2;
	terrain: FrameImage;
	terrainMin: number;
	terrainMax: number;
	classMapping: object;
}

export function rainGridTriangles(lonSteps: number, latSteps: number): Uint32Array {
	const triangles = new Uint32Array(6 * lonSteps * latSteps);
	const stride = latSteps + 1;
	let offset = 0;
	for (let i = 0; i < lonSteps; i++) {
		for (let j = 0; j < latSteps; j++) {
			const sw = i * stride + j;
			const se = sw + stride;
			const nw = sw + 1;
			const ne = se + 1;
			triangles[offset++] = sw;
			triangles[offset++] = se;
			triangles[offset++] = ne;
			triangles[offset++] = sw;
			triangles[offset++] = ne;
			triangles[offset++] = nw;
		}
	}
	return triangles;
}

function glslFloat(value: number): string {
	return Number.isInteger(value) ? `${value}.0` : String(value);
}

export class RainTerrainFallback {
	public readonly material: Cesium.Material;
	public readonly vertexShader: string;
	public readonly fragmentShader = `
		in vec2 v_rainUV;

		void main() {
			vec4 rgba = rainColor(v_rainUV);
			if (rgba.a <= 0.0) discard;
			out_FragColor = rgba;
		}
	`;

	private readonly depthByCode = new Map<number, number>();
	private readonly origin: Cesium.Cartesian3;
	private deactivate?: () => void;
	private pixelContext?: CanvasRenderingContext2D;

	constructor(private readonly options: RainTerrainOptions) {
		for (const [key, depth] of Object.entries(options.classMapping)) {
			const code = Number(key);
			if (!Number.isInteger(code) || code < 0 || code > 255 || typeof depth !== "number" || !Number.isFinite(depth) || depth < 0) {
				throw new Error(`Invalid rain depth class: ${key}`);
			}
			this.depthByCode.set(code, depth);
		}
		const maxDepth = Math.max(...this.depthByCode.values());
		if (!(maxDepth > 0)) throw new Error("The rain depth mapping has no positive classes");

		const { sw, ne } = options;
		const lon = Cesium.Math.toRadians((sw[0] + ne[0]) / 2);
		const lat = Cesium.Math.toRadians((sw[1] + ne[1]) / 2);
		const span = new Cesium.Cartesian2(Cesium.Math.toRadians(ne[0] - sw[0]), Cesium.Math.toRadians(ne[1] - sw[1]));
		this.origin = Cesium.Cartesian3.fromRadians(lon, lat);
		const radial = new Cesium.Cartesian3(Math.cos(lon), Math.sin(lon), 0);
		const east = new Cesium.Cartesian3(-Math.sin(lon), Math.cos(lon), 0);
		const rho = Cesium.Cartesian3.dot(this.origin, radial);
		const cosLat = Math.cos(lat);
		const sinLat = Math.sin(lat);
		const normalLength = rho / cosLat;
		const radius = Cesium.Ellipsoid.WGS84.maximumRadius;
		const radiusRatio = (radius / Cesium.Ellipsoid.WGS84.minimumRadius) ** 2;
		const extent = 0.5 * radius * Math.hypot(span.x, span.y) + 5000;
		const cases = Array.from(this.depthByCode, ([code, depth]) => `case ${code}: return ${glslFloat(depth)};`).join("\n");

		this.material = new Cesium.Material({
			fabric: {
				uniforms: {
					u_progress: 0,
					u_terrain: Cesium.Material.DefaultImageId,
					u_flood_slot_1: Cesium.Material.DefaultImageId,
					u_flood_slot_2: Cesium.Material.DefaultImageId,
					u_flood_slot_3: Cesium.Material.DefaultImageId,
					u_flood_slot_4: Cesium.Material.DefaultImageId,
					u_flood_t1: 1,
					u_flood_t2: 1,
					u_vertical_exaggeration: 1,
					u_alpha: 0,
					u_gridStep: options.gridStep,
					u_cameraDelta: new Cesium.Cartesian3(),
					u_span: span,
					u_radial: radial,
					u_east: east
				},
				source: `
					float rainDecode(float pixel) {
						switch (int(round(pixel * 255.0))) {
							${cases}
							default: return 0.0;
						}
					}

					float rainReadFrame(float slot, vec2 uv) {
						if (slot == 1.0) return rainDecode(texture(u_flood_slot_1, uv).r);
						if (slot == 2.0) return rainDecode(texture(u_flood_slot_2, uv).r);
						if (slot == 3.0) return rainDecode(texture(u_flood_slot_3, uv).r);
						return rainDecode(texture(u_flood_slot_4, uv).r);
					}

					float rainDepth(vec2 uv) {
						return mix(rainReadFrame(u_flood_t1, uv), rainReadFrame(u_flood_t2, uv), u_progress);
					}

					float rainHeight(vec2 uv) {
						float elevation = mix(${glslFloat(options.terrainMin)}, ${glslFloat(options.terrainMax)}, texture(u_terrain, uv).r);
						return elevation + rainDepth(uv) * u_vertical_exaggeration;
					}

					vec4 rainColor(vec2 uv) {
						if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) || texture(u_terrain, uv).r == 0.0) {
							return vec4(0.0);
						}
						float depth = rainDepth(uv);
						float alpha = depth > 0.0 ? min((floor(depth * 10.0) + 1.0) * 0.2, 1.0) * u_alpha : 0.0;
						vec3 blue = mix(vec3(0.522, 0.631, 0.737), vec3(0.0, 0.0, 0.400), depth / ${glslFloat(maxDepth)});
						return vec4(czm_gammaCorrect(blue), alpha);
					}

					float rainMeshHeight(vec2 uv) {
						// Interpolate the same SW-NE split as the rendered grid, not the full-resolution height image.
						vec2 grid = uv / u_gridStep;
						vec2 sw = floor(grid) * u_gridStep;
						vec2 f = fract(grid);
						float hSW = rainHeight(sw);
						float hNE = rainHeight(sw + u_gridStep);
						if (f.x >= f.y) {
							return (1.0 - f.x) * hSW + (f.x - f.y) * rainHeight(sw + vec2(u_gridStep.x, 0.0)) + f.y * hNE;
						}
						return (1.0 - f.y) * hSW + (f.y - f.x) * rainHeight(sw + vec2(0.0, u_gridStep.y)) + f.x * hNE;
					}

					float rainLocalAngle(float tangent) {
						// The angles within the regional bounds are small. GPU atan error here can shift a raster texel.
						float t2 = tangent * tangent;
						return tangent * (1.0 - t2 / 3.0 + t2 * t2 / 5.0);
					}

					czm_material czm_getMaterial(czm_materialInput inputMaterial) {
						czm_material result = czm_getDefaultMaterial(inputMaterial);
						result.alpha = 0.0;
						// Cesium can enable translucency support while still drawing an opaque globe at 100%.
						#ifdef TRANSLUCENT
							return result;
						#endif
						if (czm_sceneMode != czm_sceneMode3D || u_alpha <= 0.0) return result;

						// Work relative to the scenario centre to avoid subtracting two rounded ECEF positions.
						vec3 delta = u_cameraDelta - czm_inverseViewRotation * inputMaterial.positionToEyeEC;
						if (dot(delta, delta) > ${glslFloat(extent * extent)}) return result;

						float x = dot(delta, u_radial);
						float y = dot(delta, u_east);
						float r = length(vec2(${glslFloat(rho)} + x, y));
						float longitude = rainLocalAngle(y / (${glslFloat(rho)} + x));
						float dr = x + y * y / (r + ${glslFloat(rho)} + x) - inputMaterial.height * ${glslFloat(cosLat)};
						float dz = (delta.z - inputMaterial.height * ${glslFloat(sinLat)}) * ${glslFloat(radiusRatio)};
						float latitude = rainLocalAngle(
							(${glslFloat(cosLat)} * dz - ${glslFloat(sinLat)} * dr) /
							(${glslFloat(normalLength)} + ${glslFloat(sinLat)} * dz + ${glslFloat(cosLat)} * dr)
						);
						vec2 uv = vec2(longitude, latitude) / u_span + 0.5;
						vec4 rgba = rainColor(uv);
						if (rgba.a > 0.0 && inputMaterial.height >= rainMeshHeight(uv)) {
							result.diffuse = rgba.rgb;
							result.alpha = rgba.a;
						}
						return result;
					}
				`
			},
			translucent: true,
			minificationFilter: Cesium.TextureMinificationFilter.NEAREST,
			magnificationFilter: Cesium.TextureMagnificationFilter.NEAREST
		});

		this.vertexShader = `
			in vec3 position3DHigh;
			in vec3 position3DLow;
			in vec2 st;
			in float batchId;
			out vec2 v_rainUV;

			${this.material.shaderSource}

			void main() {
				vec4 p = czm_computePosition();
				if (czm_sceneMode == czm_sceneMode3D) {
					vec3 normal = normalize((position3DHigh + position3DLow) * vec3(1.0, 1.0, ${glslFloat(radiusRatio)}));
					p.xyz += normal * rainHeight(st);
				}
				v_rainUV = st;
				gl_Position = czm_modelViewProjectionRelativeToEye * p;
			}
		`;
	}

	public setVisible(visible: boolean): void {
		if (!visible) {
			this.deactivate?.();
			this.deactivate = undefined;
			return;
		}
		if (this.deactivate) return;
		const { scene } = this.options;
		const previousMaterial = scene.globe.material;
		const cameraDelta = new Cesium.Cartesian3();
		const updateCamera = () => {
			Cesium.Cartesian3.subtract(scene.camera.positionWC, this.origin, cameraDelta);
			this.material.uniforms.u_cameraDelta = cameraDelta;
		};
		updateCamera();
		const removeListener = scene.preRender.addEventListener(updateCamera);
		scene.globe.material = this.material;
		this.deactivate = () => {
			removeListener();
			if (scene.globe.material === this.material) scene.globe.material = previousMaterial;
		};
	}

	public sampleDepth(position: Cesium.Cartographic, lower: FrameImage, upper: FrameImage, progress: number): number | undefined {
		const { sw, ne, terrain } = this.options;
		const lon = Cesium.Math.toDegrees(position.longitude);
		const lat = Cesium.Math.toDegrees(position.latitude);
		const u = (lon - sw[0]) / (ne[0] - sw[0]);
		const v = (lat - sw[1]) / (ne[1] - sw[1]);
		if (u < 0 || u > 1 || v < 0 || v > 1 || this.readPixel(terrain, u, v) === 0) return;
		const first = this.depthByCode.get(this.readPixel(lower, u, v)) ?? 0;
		const second = lower === upper ? first : this.depthByCode.get(this.readPixel(upper, u, v)) ?? 0;
		const depth = Cesium.Math.lerp(first, second, progress);
		return depth > 0 ? depth : undefined;
	}

	private readPixel(image: FrameImage, u: number, v: number): number {
		if (!this.pixelContext) {
			const canvas = document.createElement("canvas");
			canvas.width = canvas.height = 1;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!context) throw new Error("Could not read the rain depth raster: 2D canvas is unavailable");
			this.pixelContext = context;
		}
		const x = Math.min(image.width - 1, Math.floor(u * image.width));
		const y = image.height - 1 - Math.min(image.height - 1, Math.floor(v * image.height));
		this.pixelContext.clearRect(0, 0, 1, 1);
		this.pixelContext.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
		return this.pixelContext.getImageData(0, 0, 1, 1).data[0];
	}

	public destroy(): void {
		this.setVisible(false);
		this.material.destroy();
	}
}
