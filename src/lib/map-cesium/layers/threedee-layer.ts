import { type Writable, writable, get, type Unsubscriber } from "svelte/store";
import * as Cesium from "cesium";
import { CustomLayerControl } from "$lib/map-core/custom-layer-control";
import type { LayerConfig } from "$lib/map-core/layer-config";

import LayerControlHeight from "$lib/components/layer-controls/LayerControlHeight/LayerControlHeight.svelte";
import LayerControlTheme from "$lib/components/layer-controls/LayerControlTheme/LayerControlTheme.svelte";
import LayerControlClip from "$lib/components/layer-controls/LayerControlClip/LayerControlClip.svelte";
import LayerControlPointCloudFilter from "$lib/components/layer-controls/LayerControlPointCloud/LayerControlPointCloudFilter.svelte";

import type { Map } from "../map";
import { ClipSlider } from "../../components/layer-controls/LayerControlClip/clip-slider";
import { PrimitiveLayer } from "./primitive-layer";
import { getCameraPositionFromBoundingSphere } from "../utils/layer-utils";


export class ThreedeeLayer extends PrimitiveLayer {
	public tilesetHeight: Writable<number>;
	public isPointCloud: boolean = false;
	private POINT_SIZE: number = 10;
	private heightControl: CustomLayerControl | undefined;
	private themeControl: CustomLayerControl | undefined;
	public clipControl: CustomLayerControl | undefined;
	public pointCloudFilterControl: CustomLayerControl | undefined;
	private alpha: number;
	private unsubscribers: Array<Unsubscriber> = [];

	// Distance analysis: center to measure from, on/off and the three ring distances in meters
	public selectedCenter: Writable<Cesium.Cartesian3 | undefined> = writable(undefined);
	public distanceActive: Writable<boolean> = writable(false);
	public distanceRings: Writable<[number, number, number]> = writable([100, 300, 600]);
	private blendBeforeDistance: { mode: Cesium.Cesium3DTileColorBlendMode; amount: number } | undefined;

	constructor(map: Map, config: LayerConfig) {
		super(map, config);
		this.tilesetHeight = writable<number>(0);
		this.alpha = this.getOpacity(get(this.opacity));
	}

	protected startLoading(): void {
		this.createLayer();
	}

	// Called from opacity subscriber in layer.ts
	public opacityChanged(opacity: number): void {
		this.alpha = this.getOpacity(opacity);
		if (this.source) {
			this.updateStyles();
		}
	}

	// Input is percentage (100 = opaque), output is cleaned and normalized to 0-1
	private getOpacity(opacity: number | undefined): number {
		if (opacity === undefined) return 1;
		opacity = opacity / 100;
		return opacity > 1 ? 1 : opacity < 0 ? 0 : opacity;
	}

	private addListeners(): void {
		this.unsubscribers.push(
			this.tilesetHeight.subscribe(h => {
				this.setHeight(h);
			}),
			this.map.options.use3DMode.subscribe((b) => {
				if (!this.source) return;
				this.config.cameraPosition = getCameraPositionFromBoundingSphere(this.source.boundingSphere, b);
			}),
			this.distanceRings.subscribe((rings) => {
				if (!get(this.distanceActive)) return;
				this.source?.customShader?.setUniform("u_rings", new Cesium.Cartesian3(rings[0], rings[1], rings[2]));
				this.map.refresh();
			}),
			this.selectedCenter.subscribe((c) => {
				if (!get(this.distanceActive)) return;
				if (c) this.setDistanceShader(c);
				else this.toggleDistance(false);
			})
		);
	}

	public addToMap(): void {
		super.addToMap();
		this.addListeners();
	}
	public removeFromMap(): void {
		this.unsubscribers.forEach(unsub => unsub());
		super.removeFromMap();
	}
	
	private async createLayer(): Promise<void> {

		const tileset = await Cesium.Cesium3DTileset.fromUrl(this.config.settings["url"], {
			shadows:
				this.config.settings["shadows"] === false
					? Cesium.ShadowMode.DISABLED
					: Cesium.ShadowMode.ENABLED,
			backFaceCulling: true,
			showOutline: false,
			cullRequestsWhileMovingMultiplier: 600,
			maximumScreenSpaceError: this.config.settings["maximumScreenSpaceError"] ?? 16
		});

		this.source = tileset;

		if(!this.source) {
			return;
		}

		if (this.config.settings["enableHeightControl"]) {
			this.heightControl = new CustomLayerControl();
			this.heightControl.component = LayerControlHeight;
			this.heightControl.props = { height: this.tilesetHeight };
			this.addCustomControl(this.heightControl);
		}

		if (this.config.settings["themes"]) {
			const themes = this.config.settings["themes"];

			const themeSelectedCondition = this.getThemeConditionSelected();
			for (let i = 0; i < themes.length; i++) {
				themes[i].conditions.unshift(themeSelectedCondition);
			}

			this.themeControl = new CustomLayerControl();
			this.themeControl.component = LayerControlTheme;
			this.themeControl.props = { layer: this, themes: themes, defaultTheme: this.config.settings["defaultTheme"] };
			this.addCustomControl(this.themeControl);
		}

		if (this.config.settings["enableClipping"]) {
			this.clipControl = new CustomLayerControl();
			this.clipControl.component = LayerControlClip;
			this.clipControl.props = {
				clipSlider: new ClipSlider(this, this.map)
			};
			this.addCustomControl(this.clipControl);
		}

		//@ts-ignore
		this.isPointCloud = tileset.root?._header?.content?.uri?.includes(".pnts");

		this.setPointCloudAttenuation(get(this.map.options.pointCloudAttenuation));
		this.setPointCloudAttenuationMaximum(get(this.map.options.pointCloudAttenuationMaximum));
		this.setPointCloudAttenuationGeometricErrorScale(get(this.map.options.pointCloudAttenuationErrorScale));
		this.setPointCloudAttenuationBaseResolution(get(this.map.options.pointCloudAttenuationBaseResolution));

		// this.setPointCloudEdl(get(this.map.options.pointCloudEDL));
		// this.setPointCloudEdlStrength(get(this.map.options.pointCloudEDLStrength));
		// this.setPointCloudEdlRadius(get(this.map.options.pointCloudEDLRadius));

		if (this.isPointCloud) {
			if (this.config.settings["filter"]) {
				this.pointCloudFilterControl = new CustomLayerControl();
				this.pointCloudFilterControl.component = LayerControlPointCloudFilter;
				this.pointCloudFilterControl.props = {
					classMapping: this.config.settings.filter.classMapping,
					layer: this
				};
				this.addCustomControl(this.pointCloudFilterControl);
			}
		}

		if (!this.config.cameraPosition) {
			this.config.cameraPosition = getCameraPositionFromBoundingSphere(tileset.boundingSphere);
		}

		if (this.config.settings.tilesetHeight) {
			this.tilesetHeight.set(this.config.settings.tilesetHeight);
		}

		this.applyStyles();
		this.onTilesetLoaded(tileset);
	}

	/** Hook for subclasses to configure the tileset once it has finished loading. */
	protected onTilesetLoaded(_tileset: Cesium.Cesium3DTileset): void {}

	private applyStyles(): void {
		if (this.isPointCloud) {
			this.setPointCloudStyle();
		} else if (this.config.settings.defaultTheme) {
			this.applyThemeByName(this.config.settings.defaultTheme);
		} else {
			this.setTheme(this.getEmptyTheme());
		}
		this.map.refresh();
	}

	private updateStyles(): void {
		if (this.isPointCloud) {
			this.updatePointCloudStyle();
		} else if (this.config.settings.defaultTheme) {
			this.applyThemeByName(this.config.settings.defaultTheme);
		} else {
			this.setTheme(this.getEmptyTheme());
		}
		this.map.refresh();
	}

	public getEmptyTheme(): Cesium.Cesium3DTileStyle {
		const style = {
			color: {
				conditions: [
					this.getThemeConditionSelected(),
					["'true'", `color("white", ${this.alpha})`]
				]
			}
		}
		return new Cesium.Cesium3DTileStyle(style);
	}

	public getThemeConditionSelected(): Array<string> {
		const selectedColor = get(this.map.featureInfo.selectedFeatureColor);
		const selectedPropperty = this.map.featureInfoHandler.selectedProperty;
		return [`\${${selectedPropperty}} === 'true'`, `color("${selectedColor}", ${this.alpha})`];
	}

	public applyThemeByName(themeName: string): void {
		const theme = this.getThemeById(themeName);
		if (!theme) {
			this.setTheme(this.getEmptyTheme());
			return;
		}

		const style = new Cesium.Cesium3DTileStyle({
			defines: theme.defines,
			color: {
				conditions: theme.conditions
			}
		});
		this.setTheme(style);
	}

	public setTheme(style: Cesium.Cesium3DTileStyle): void {
		this.source.style = style;
	}

	public getThemeById(themeId: string): any {
		if (this.config.settings["themes"]) {
			const themes = this.config.settings["themes"];
			for (let i = 0; i < themes.length; i++) {
				if (themes[i].title === themeId) {
					return themes[i];
				}
			}
		}

		return undefined;
	}

	private setHeight(height: number) {
		if (height === undefined || !this.source) {
			return;
		}

		const cartographic = Cesium.Cartographic.fromCartesian(
			this.source.boundingSphere.center
		);

		const offset = Cesium.Cartesian3.fromRadians(
			cartographic.longitude,
			cartographic.latitude,
			height
		);

		const surface = Cesium.Cartesian3.fromRadians(
			cartographic.longitude,
			cartographic.latitude,
			0.0
		);

		const translation = Cesium.Cartesian3.subtract(
			offset,
			surface,
			new Cesium.Cartesian3()
		);

		this.source.modelMatrix = Cesium.Matrix4.fromTranslation(translation);
		this.map.refresh();
	}

	public setPointCloudStyle(): void {
		if(!this.source) return;
		this.source.style = new Cesium.Cesium3DTileStyle({
			pointSize: this.config.settings.style?.pointSize ?? this.POINT_SIZE,
			show: true,
			color: "${COLOR} * rgba(255, 255, 255, " + this.alpha + ")", // Adds opacity but keeps color
		});
	}

	public updatePointCloudStyle(): void {
		if(!this.source) return;
		if (this.source.style) {
			this.source.style = new Cesium.Cesium3DTileStyle({
				//@ts-ignore
				pointSize: this.source.style.pointSize._expression,
				//@ts-ignore
				show: this.source.style.show._expression,
				color: "${COLOR} * rgba(255, 255, 255, " + this.alpha + ")", // Adds opacity but keeps color
			});
		}
	}

	public filterPointCloudClasses(ids: Array<string>): void {
		if(!this.source) return;

		var showConditions = ids.map(id => {return `\${feature['${this.config.settings.filter.filterAttribute}']} === ` + id})
		let style = {
			show: ids.length > 0 ? showConditions.join(' || ') : 'false',
			pointSize: this.config.settings.style?.pointSize ?? this.POINT_SIZE,
			color: "${COLOR} * rgba(255, 255, 255, " + this.alpha + ")"
		}
		this.source.style = new Cesium.Cesium3DTileStyle(style);
	}

	public setPointCloudAttenuation(value: boolean): void {
		if(!this.source) return;
		this.source.pointCloudShading.attenuation = value;
	}

	public setPointCloudAttenuationMaximum(value: number): void {
		if(!this.source) return;
		// @ts-ignore
		this.source.pointCloudShading.maximumAttenuation = this.checkZero(value);
	}

	public setPointCloudAttenuationGeometricErrorScale(value: number): void {
		if(!this.source) return;
		this.source.pointCloudShading.geometricErrorScale = value;
	}

	public setPointCloudAttenuationBaseResolution(value: number): void {
		if(!this.source) return;
		// @ts-ignore
		this.source.pointCloudShading.baseResolution = this.checkZero(value);
	}

	public setPointCloudEdl(value: boolean): void {
		if(!this.source) return;
		this.source.pointCloudShading.eyeDomeLighting = value;
	}

	public setPointCloudEdlStrength(value: number): void {
		if(!this.source) return;
		this.source.pointCloudShading.eyeDomeLightingStrength = value;
	}

	public setPointCloudEdlRadius(value: number): void {
		if(!this.source) return;
		this.source.pointCloudShading.eyeDomeLightingRadius = value;
	}

	private checkZero(value: number) {
		return parseFloat(value.toString()) <= 0.0 ? undefined : value;
	}

	async addShader(tileset: Cesium.Cesium3DTileset): Promise<void> {
        const customShader = new Cesium.CustomShader({
			mode: Cesium.CustomShaderMode.MODIFY_MATERIAL,
			lightingModel: Cesium.LightingModel.PBR,
			uniforms: {
				model_vector: {
					type: Cesium.UniformType.VEC3,
					value: tileset.root.boundingSphere.center
				}
			},
			varyings: {
				v_selectedColor: Cesium.VaryingType.VEC3,
				v_normal: Cesium.VaryingType.VEC3,
			},
			vertexShaderText: `
			vec3 vectorProjection(vec3 A, vec3 B) {
				float dotProduct = dot(A, B);
				float lengthSquared = dot(B, B);
				vec3 projection = (dotProduct / lengthSquared) * B;
				return projection;
			}
			
			void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput) {
				vec3 height = vectorProjection(vsInput.attributes.positionMC, model_vector);

				if(height.y > -6.2) {
					v_selectedColor = vec3(1, 0.6784, 0.2);	
				} else {
					v_selectedColor = vec3(0.70196, 0.41961, 0.0);
				}
			}
			`,
			fragmentShaderText: `
			void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
				//vec3 lightDir = normalize(vec3(1.0, 1.0, 1.0));
            	//float diff = max(dot(v_normal, lightDir), 0.0);
            	//vec3 diffuse = diff * v_selectedColor;

            	material.diffuse = v_selectedColor;
            	material.alpha = 1.0;
			}
			`
		});

        tileset.customShader = customShader;
    }

	// Colors the tileset by horizontal distance to the center: red, yellow, green and blue beyond the last ring
	public setDistanceShader(center: Cesium.Cartesian3): void {
		if (!this.source) return;
		const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(center, new Cesium.Cartesian3());
		const r = get(this.distanceRings);

		this.source.customShader = new Cesium.CustomShader({
			uniforms: {
				u_center: { type: Cesium.UniformType.VEC3, value: center },
				u_up: { type: Cesium.UniformType.VEC3, value: up },
				u_rings: { type: Cesium.UniformType.VEC3, value: new Cesium.Cartesian3(r[0], r[1], r[2]) }
			},
			fragmentShaderText: `
		void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
			vec3 d = fsInput.attributes.positionWC - u_center;
			d -= dot(d, u_up) * u_up;
			float dist = length(d);
			vec3 c = dist < u_rings.x ? vec3(0.85, 0.12, 0.16)
			       : dist < u_rings.y ? vec3(0.99, 0.82, 0.23)
			       : dist < u_rings.z ? vec3(0.14, 0.63, 0.28)
			       :                    vec3(0.06, 0.20, 0.65);
			material.diffuse = c;
		}`
		});

		// A theme is multiplied with the colours of the shader by default, which makes them dark and hard to read.
		// While the analysis is on, only its own colours are shown.
		if (!this.blendBeforeDistance) {
			this.blendBeforeDistance = { mode: this.source.colorBlendMode, amount: this.source.colorBlendAmount };
		}
		this.source.colorBlendMode = Cesium.Cesium3DTileColorBlendMode.MIX;
		this.source.colorBlendAmount = 0;
		this.map.refresh();
	}

	public clearDistanceShader(): void {
		if (!this.source) return;
		this.source.customShader = undefined;
		if (this.blendBeforeDistance) {
			this.source.colorBlendMode = this.blendBeforeDistance.mode;
			this.source.colorBlendAmount = this.blendBeforeDistance.amount;
			this.blendBeforeDistance = undefined;
		}
		this.map.refresh();
	}

	public toggleDistance(on: boolean): void {
		const center = get(this.selectedCenter);
		if (on && center) {
			this.setDistanceShader(center);
			this.distanceActive.set(true);
		} else {
			this.clearDistanceShader();
			this.distanceActive.set(false);
		}
	}

	// Hides the parts of the tileset inside these areas, so placed buildings can replace what stands there
	public setClipAreas(areas: Array<Array<Cesium.Cartesian3>>): void {
		if (!this.source) return;

		if (!this.source.clippingPolygons) {
			this.source.clippingPolygons = new Cesium.ClippingPolygonCollection();
		}

		const clipping = this.source.clippingPolygons;
		clipping.removeAll();
		for (const positions of areas) {
			if (positions.length >= 3) {
				clipping.add(new Cesium.ClippingPolygon({ positions: positions }));
			}
		}
		this.map.refresh();
	}
}
