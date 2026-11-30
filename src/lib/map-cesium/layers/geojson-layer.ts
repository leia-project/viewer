import { get, writable, type Unsubscriber, type Writable } from "svelte/store";
import * as Cesium from "cesium";
//import * as Shapefile from 'shapefile';
import { CustomLayerControl } from "$lib/map-core/custom-layer-control";
import type { LayerConfig } from "$lib/map-core/layer-config";

import type { Map } from "../map";
import { CesiumLayer } from "./cesium-layer";
import { getCameraPositionFromBoundingSphere } from "../utils/layer-utils";
import { getCartesian2 } from "../utils/geo-utils";
import LayerControlGeoJson from "$lib/components/layer-controls/LayerControlGeoJSON/LayerControlGeoJSON.svelte";
import { convertBillboardsToPoints } from "./geojson-points";

interface GeoJSON {
	type: string;
	name: string;
	crs: {
		type: string;
		properties: {
			name: string;
		};
	};
	features: [
		{
			type: string;
			properties: {
				[propertyName: string]: any;
			};
			geometry: {
				type: string;
				coordinates: Array<any>;
			};
		}
	];
}

export interface GeoJSONpropertySummary {
	propertyName: string;
	propertyType: string;
	propertyValues?: Array<string>;
	range?: {
		min: number;
		max: number;
	};
}

export type GeoJSONlegend = Array<{ color: string; label: string }>;

export class GeoJsonLayer extends CesiumLayer<Cesium.GeoJsonDataSource> {
	private url: string;
	private fileType: string;
	public data: object | undefined;
	public loaded: Promise<void> | undefined = undefined;
	private layerControl!: CustomLayerControl;
	private availableProperties: Array<GeoJSONpropertySummary> = [];
	/** Reactive mirror of availableProperties, published once the (async) load
	 * finishes scanning. Control ui binds to this so the style options appear then,
	 * rather than capturing an empty list when the control mounts. */
	public availablePropertiesStore: Writable<Array<GeoJSONpropertySummary>> = writable([]);
	private hatchConditions: { [key: string]: string | number | Array<string | number> };
	private boundingSphere: Cesium.BoundingSphere | undefined;

	private defaultColorPoint: Cesium.Color = Cesium.Color.BLUE;
	private defaultColorLine: Cesium.ColorMaterialProperty = new Cesium.ColorMaterialProperty(
		Cesium.Color.GREEN
	);
	public defaultColorPolygon: Cesium.ColorMaterialProperty = new Cesium.ColorMaterialProperty(
		Cesium.Color.ORANGE
	);
	private colorUnselected: Cesium.ColorMaterialProperty = new Cesium.ColorMaterialProperty(
		Cesium.Color.LIGHTGREY
	);
	private defaultLineWidth: number = 3;
	private alpha: number = 1.0;
	private rainfallPolygonColor: Cesium.ColorMaterialProperty = new Cesium.ColorMaterialProperty(Cesium.Color.LIGHTBLUE.withAlpha(0.5));
	private hoveredPolygonColour: Cesium.ColorMaterialProperty = new Cesium.ColorMaterialProperty(Cesium.Color.fromBytes(50, 120, 200, 180))
	private polygonOutlineColor: Cesium.ConstantProperty = new Cesium.ConstantProperty(Cesium.Color.LIGHTBLUE.withAlpha(0.5));

	public colorGradientStart: Cesium.Color = Cesium.Color.BLUE;
	public colorGradientEnd: Cesium.Color = Cesium.Color.RED;
	private readonly classMapping: Record<string, Cesium.Color> | undefined;
	private forceRandomColors: boolean = false;
	public style: Writable<string> = writable("default");
	public styleType: Writable<string> = writable();
	public legend: Writable<GeoJSONlegend> = writable();
	public maxLengthLegend: number = 50;

	public extrusionSliderMin: number;
	public extrusionSliderMax: number;
	public extrusionSliderStep: number;
	public extrusionSliderHeight: Writable<number> = writable(0);
	public extrusionSliderLabel: string;

	private unsubscribers: Array<Unsubscriber> = [];

	public clampToGround: boolean;

	public tools: Array<string>;

	public activeFeature: Writable<any | undefined> = writable(undefined);
	private clickedEntity: Cesium.Entity | undefined;
	private featureItems: Array<{ entity: Cesium.Entity; feature: any }> = [];
	private entityFeatureLookup: WeakMap<Cesium.Entity, any> = new WeakMap();
	private highlightedMaterials: WeakMap<Cesium.Entity, Cesium.MaterialProperty> = new WeakMap();
	private highlightedOutlineColors: WeakMap<Cesium.Entity, Cesium.Property | undefined> = new WeakMap();
	// Set when features are loaded through loadFeatures(); highlight colors are then driven by callback properties
	private useHighlightMaterials: boolean = false;
	private currentHovered: any | undefined;
	private currentActive: any | undefined;
	private pendingMouseMove: any | undefined;
	private mouseMoveFrame: number | undefined;

	private _features: Array<any> = [];

	private outlines: Cesium.CustomDataSource | undefined;
	private outlineColor: Cesium.Color = Cesium.Color.BLACK;
	private outlineWidth: number = 5;

	public hoveredFeature: Writable<any> = writable(undefined);



	constructor(map: Map, config: LayerConfig, data: object | undefined = undefined) {
		super(map, config);
		this.data = data;
		this.url = this.config.settings.url ?? undefined;
		this.fileType = this.config.type ?? "geojson";
		this.source = new Cesium.GeoJsonDataSource(this.config.id);
		this.classMapping = this.buildClassMapping(this.config.settings.classMapping);
		if (this.config.settings["style"] && typeof this.config.settings["style"] === "string") {
			this.style.set(this.config.settings["style"]);
		} else if (typeof this.config.settings["style"] === "object") {
			this.style.set("custom");
		}
		this.hatchConditions = this.config.settings.hatchConditions ?? {};
		config.transparent = true;
		this.alpha = this.getOpacity(this.config.opacity);
		this.addControl();

		// Add tools based on config.json
		this.tools = this.config.settings.tools ? Object.keys(this.config.settings.tools) : [];

		this.extrusionSliderMin = this.config.settings.tools?.extrude?.slider_min ?? 0;
		this.extrusionSliderMax = this.config.settings.tools?.extrude?.slider_max ?? 10;
		this.extrusionSliderStep = this.config.settings.tools?.extrude?.slider_step ?? 1;
		this.extrusionSliderHeight.set(this.config.settings.tools?.extrude?.slider_default ?? 0);
		this.extrusionSliderLabel = this.config.settings.tools?.extrude?.slider_label ?? undefined;

		this.clampToGround = this.config.settings.clampToGround ?? true;

		if (this.config.settings.style?.pointColor) {
			this.defaultColorPoint = Cesium.Color.fromCssColorString(
				this.config.settings.style.pointColor
			);
		}
	}

	set activeStore(value: Writable<any>) {
		this.activeFeature = value;
	}

	public async loadFeatures(features: Array<any>): Promise<void> {
		this._features = features;
		const featureCollection = {
			type: "FeatureCollection",
			features: features
		};

		await this.source.load(featureCollection, {
			fill: this.rainfallPolygonColor.getValue().color,
			markerSymbol: '',
			clampToGround: this.clampToGround
		});

		this.outlineWidth = 1;
		this.addOutlines()
		this.buildFeatureItems();
		this.useHighlightMaterials = true;
		this.applyHighlightMaterials();
		this.loaded = Promise.resolve();
		if (!this.config.cameraPosition) this.setDefaultCameraPosition();
		this.source.show = true;
		get(this.visible) ? this.show() : this.hide();
		this.map.refresh();
		this.zoomToLayer();
	}

	public zoomToLayer(): void {
		if (this.config.cameraPosition) this.map.flyTo(this.config.cameraPosition);
	}
	
	private buildFeatureItems(): void {
		this.featureItems = [];
		this.entityFeatureLookup = new WeakMap();
		const entities = this.source.entities.values;
		let entityIndex = 0;
		for (const feature of this._features) {
			const count = this.getEntityCountForFeature(feature);
			for (let j = 0; j < count && entityIndex < entities.length; j++) {
				this.featureItems.push({
					entity: entities[entityIndex],
					feature: feature
				});
				this.entityFeatureLookup.set(entities[entityIndex], feature);
				entityIndex++;
			}
		}
	}

	/**
	 * Gives every polygon a color driven by a CallbackProperty. A non-constant color is pushed to the
	 * GPU as a per-instance attribute, whereas assigning a new material forces Cesium to re-tessellate
	 * the (ground clamped) polygon, which makes hover/selection highlighting slow for large polygons.
	 */
	private applyHighlightMaterials(): void {
		const baseColor = this.rainfallPolygonColor.getValue(Cesium.JulianDate.now()).color as Cesium.Color;
		for (const item of this.featureItems) {
			if (!item.entity.polygon) continue;
			const feature = item.feature;
			const scratch = new Cesium.Color();
			const colorCallback = new Cesium.CallbackProperty(() => {
				const isHoveredOrActive = feature === this.currentHovered || feature === this.currentActive;
				return isHoveredOrActive
					? Cesium.Color.clone(Cesium.Color.TRANSPARENT, scratch)
					: baseColor.withAlpha(baseColor.alpha * this.alpha, scratch);
			}, false);
			item.entity.polygon.material = new Cesium.ColorMaterialProperty(colorCallback);
		}
		this.map.refresh();
	}

	private getEntityCountForFeature(feature: any): number {
		if (!feature.geometry) return 1;
		switch (feature.geometry.type) {
			case 'MultiPolygon':
			case 'MultiLineString':
			case 'MultiPoint':
				return feature.geometry.coordinates.length;
			case 'GeometryCollection':
				return feature.geometry.geometries.length;
			default:
				return 1;
		}
	}

	private getFeatureFromMouseLocation(m: any): any | undefined {
		return this.getFeatureAndEntityFromMouseLocation(m)?.feature;
	}

	private getFeatureAndEntityFromMouseLocation(m: any): { feature: any; entity: Cesium.Entity } | undefined {
		const location = getCartesian2(m);
		if (!location) return undefined;
		const picked = this.map.viewer.scene.pick(location);
		if (!picked?.id) return undefined;
		const entity = picked.id as Cesium.Entity;
		if (!this.source.entities.contains(entity)) return undefined;
		const feature = this.entityFeatureLookup.get(entity);
		if (!feature) return undefined;
		return { feature: feature, entity: entity };
	}

	// scene.pick renders an offscreen pick pass, so only pick once per animation frame
	private moveHandle = (m: any) => {
		this.pendingMouseMove = m;
		if (this.mouseMoveFrame !== undefined) return;
		this.mouseMoveFrame = requestAnimationFrame(() => {
			this.mouseMoveFrame = undefined;
			const feature = this.getFeatureFromMouseLocation(this.pendingMouseMove);
			if (feature !== get(this.hoveredFeature)) this.hoveredFeature.set(feature);
			this.map.container.style.cursor = feature ? "pointer" : "default";
		});
	}

	private leftClickHandle = (m: any) => {
		const result = this.getFeatureAndEntityFromMouseLocation(m);
		if (result && result.feature !== get(this.activeFeature)) {
			this.clickedEntity = result.entity;
			this.activeFeature.set(result.feature);
		}
	}

	private addMouseEvents(): void {
		this.map.on("mouseLeftClick", this.leftClickHandle);
		this.map.on("mouseMove", this.moveHandle);
	}

	private removeMouseEvents(): void {
		this.map.off("mouseLeftClick", this.leftClickHandle);
		this.map.off("mouseMove", this.moveHandle);
		if (this.mouseMoveFrame !== undefined) cancelAnimationFrame(this.mouseMoveFrame);
		this.mouseMoveFrame = undefined;
	}

	private addListeners(): void {
		this.unsubscribers.forEach((unsubscriber) => unsubscriber());
		this.unsubscribers = [];
		this.unsubscribers.push(
			this.hoveredFeature.subscribe((feature) => {
				this.currentHovered = feature;
				if (this.useHighlightMaterials) {
					this.map.refresh();
					return;
				}
				this.updatePolygonHighlights();
			}),
			this.activeFeature.subscribe((feature) => {
				this.currentActive = feature;
				if (!this.useHighlightMaterials) this.updatePolygonHighlights();
				this.map.refresh();
				if (feature) {
					const entities = this.featureItems.filter(i => i.feature === feature).map(i => i.entity);
					if (entities.length > 0) {
						const target = this.clickedEntity && entities.includes(this.clickedEntity)
							? this.clickedEntity
							: undefined;
						this.flyToFeature(target, entities);
					}
				}
				this.clickedEntity = undefined;
			}),
			this.style.subscribe((property: string) => {
				if (property && this.loaded) this.setStyle(property);
			}),
			this.extrusionSliderHeight.subscribe((value: number) => {
				if (this.loaded && this.config.settings.tools?.extrude) this.setExtrusion(value);
			}),
			this.map.options.use3DMode.subscribe((b) => {
				if (!this.source || !this.boundingSphere) return;
				this.config.cameraPosition = getCameraPositionFromBoundingSphere(this.boundingSphere, b);
			})
		);
	}

	public async addToMap(): Promise<void> {
		// Lazy loading: only fetch/parse data once the layer has been activated
		if (!this.loadInitiated || !this.source) return;
		if (!this.loaded && this.url) this.loaded = this.loadData();
		await this.loaded;
		await this.map.viewer.dataSources.add(this.source);
		this.addListeners();
		this.addMouseEvents();
		this.setAvailableProperties();
		this.setStyle(get(this.style));
		get(this.visible) ? this.show() : this.hide();
		if (this.config.settings["dragDropped"]) this.zoomTo();
	}

	protected startLoading(): Promise<void> {
		return this.addToMap();
	}

	public removeFromMap(): void {
		this.removeControl();
		this.unsubscribers.forEach((unsub) => unsub());
		this.removeMouseEvents();
		this.availableProperties = [];
		this.availablePropertiesStore.set([]);
		this.featureItems = [];
		this.source.entities.removeAll();
		this.outlines?.entities.removeAll();
		this.map.viewer.dataSources.remove(this.source, true);
	}

	public show(): void {
		if (!this.loaded) return;
		this.source.show = true;
		if (this.outlines) this.outlines.show = true;
		this.map.refresh();
	}

	public hide(): void {
		if (!this.loaded) return;
		this.source.show = false;
		if (this.outlines) this.outlines.show = false;
		this.map.refresh();
	}

	private async loadData(): Promise<void> {
		if (this.loaded) return;

		let geojson: any;
		if (this.url) {
			if (this.fileType === "shapefile") {
				// geojson = await Shapefile.read(this.url);
				console.log("Shapefile not supported yet");
			} else {
				const request = await fetch(this.url);
				geojson = await request.json();
			}
		} else {
			geojson = this.data ?? "";
		}

		await this.source.load(geojson, {
			fill: this.config.settings.style?.fill
				? Cesium.Color.fromCssColorString(this.config.settings.style.fill)
				: undefined,
			markerSymbol: "",
			clampToGround: this.clampToGround
		});

		this._features = geojson.features ?? [];
		this.buildFeatureItems();

		if (!this.config.cameraPosition) this.setDefaultCameraPosition();

		// workaround for outlines, which Cesium does not render correctly
		if (this.config.settings.style?.stroke) {
			if (this.config.settings.style?.strokeWidth) {
				this.outlineWidth = this.config.settings.style.strokeWidth ?? this.defaultLineWidth;
			}
			if (this.config.settings.style?.stroke) {
				this.outlineColor = Cesium.Color.fromCssColorString(this.config.settings.style.stroke);
			}
			this.addOutlines();
		}

		this.convertPoints();
	}

	/**
	 * With `style.pointSize`, point features become circles in the layer's point colour
	 * and outline. `clampToTerrain` pins them to the terrain provider only, so they stay
	 * on the ground next to 3D Tiles layers; otherwise `clampToGround` applies.
	 */
	private convertPoints(): void {
		const style = this.config.settings.style;
		if (typeof style !== "object" || style.pointSize == null) {
			return;
		}

		const getHeightReference = () => {
			if (this.config.settings.clampToTerrain) {
				return Cesium.HeightReference.CLAMP_TO_TERRAIN;
			}
			if (this.clampToGround) {
				return Cesium.HeightReference.CLAMP_TO_GROUND;
			}
			return Cesium.HeightReference.NONE;
		};

		convertBillboardsToPoints(this.source, {
			pixelSize: style.pointSize,
			color: this.defaultColorPoint.withAlpha(this.alpha),
			outlineColor: this.outlineColor.withAlpha(this.alpha),
			outlineWidth: style.stroke ? this.outlineWidth : 0,
			heightReference: getHeightReference()
		});
	}

	private setAvailableProperties(): void {
		// When settings.styleableProperties is set, only those properties are offered
		// in the styling dropdown (in the given order). Otherwise every property is
		// listed, sorted alphabetically. Curating this avoids meaningless options like
		// bro_id and raw date strings that would explode into hundreds of categories.
		const allowed: Array<string> | undefined = this.config.settings.styleableProperties;

		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			const properties = entity.properties?.getValue(this.map.viewer.clock.currentTime);
			for (const property in properties) {
				if (allowed && !allowed.includes(property)) continue;
				const propertyValue = properties[property];
				const propertyType = typeof propertyValue;
				const idx = this.availableProperties.findIndex((p) => p.propertyName === property);

				if (propertyType === "number") {
					this.addNumberProperty(property, propertyValue, idx);
				} else if (propertyType === "string") {
					this.addStringProperty(property, propertyValue, idx);
				}
			}
		}
		this.availableProperties.forEach((p) => p.propertyValues?.sort());
		if (allowed) {
			// Preserve the curated config order.
			this.availableProperties.sort(
				(a, b) => allowed.indexOf(a.propertyName) - allowed.indexOf(b.propertyName)
			);
		} else {
			// Sort everything alphabetically:
			this.availableProperties.sort((a, b) => {
				let x = a.propertyName.toLowerCase();
				let y = b.propertyName.toLowerCase();
				if (x < y) return -1;
				if (x > y) return 1;
				return 0;
			});
		}

		this.availablePropertiesStore.set([...this.availableProperties]);
	}

	private addNumberProperty(property: string, propertyValue: number, idx: number): void {
		if (idx < 0) {
			this.availableProperties.push({
				propertyName: property,
				propertyType: "number",
				range: {
					min: propertyValue,
					max: propertyValue
				}
			});
		} else {
			const range = this.availableProperties[idx].range;
			if (range) {
				if (propertyValue < range.min) {
					range.min = propertyValue;
				}
				if (propertyValue > range.max) {
					range.max = propertyValue;
				}
				this.availableProperties[idx].range = range;
			}
		}
	}

	private addStringProperty(property: string, propertyValue: string, idx: number): void {
		if (idx < 0) {
			this.availableProperties.push({
				propertyName: property,
				propertyValues: [propertyValue],
				propertyType: "string"
			});
		} else {
			if (!this.availableProperties[idx].propertyValues?.includes(propertyValue)) {
				this.availableProperties[idx].propertyValues?.push(propertyValue);
			}
		}
	}

	public setStyle(property: string): void {
		if (this.useHighlightMaterials) {
			this.map.refresh();
			return;
		}
		this.restorePolygonHighlights();
		this.defaultColorPolygon = new Cesium.ColorMaterialProperty(
			this.defaultColorPolygon
				.getValue(this.map.viewer.clock.currentTime)
				.color.withAlpha(this.alpha)
		);
		if (property === "default") {
			this.setDefaultStyle();
			this.legend.set([]);
			this.updatePolygonHighlights();
			return;
		}
		if (property === "custom") {
			this.setCustomStyle();
			this.legend.set([]);
			this.updatePolygonHighlights();
			return;
		}
		const prop = this.availableProperties.find(p => p.propertyName === property);
		if (!prop) {
			this.updatePolygonHighlights();
			return;
		}
		if (prop.propertyType !== "string") this.forceRandomColors = false;
		if (prop.propertyType === "number") {
			const min = prop.range?.min;
			const max = prop.range?.max;
			if (!min || !max) {
				this.updatePolygonHighlights();
				return;
			}
			this.setNumberStyle(prop, min, max);
			this.makeNumberLegend(min, max, 10);
			this.styleType.set("number");
		} else if (prop.propertyType === "string") {
			this.setStringStyle(prop);
			this.styleType.set("string");
		}
		this.updatePolygonHighlights();
	}

	private restorePolygonHighlights(): void {
		for (const item of this.featureItems) {
			const polygon = item.entity.polygon;
			if (!polygon) continue;

			if (this.highlightedMaterials.has(item.entity)) {
				polygon.material = this.highlightedMaterials.get(item.entity)!;
				this.highlightedMaterials.delete(item.entity);
			}
			if (this.highlightedOutlineColors.has(item.entity)) {
				polygon.outlineColor = this.highlightedOutlineColors.get(item.entity);
				this.highlightedOutlineColors.delete(item.entity);
			}
		}
	}

	private updatePolygonHighlights(): void {
		const active = get(this.activeFeature);
		for (const item of this.featureItems) {
			const polygon = item.entity.polygon;
			if (!polygon) continue;

			const isHoveredOrActive = item.feature === this.currentHovered || item.feature === active;
			if (isHoveredOrActive) {
				if (!this.highlightedMaterials.has(item.entity)) {
					this.highlightedMaterials.set(item.entity, polygon.material);
					this.highlightedOutlineColors.set(item.entity, polygon.outlineColor);
				}
				polygon.material = new Cesium.ColorMaterialProperty(Cesium.Color.TRANSPARENT);
				polygon.outlineColor = this.polygonOutlineColor;
			} else {
				if (this.highlightedMaterials.has(item.entity)) {
					polygon.material = this.highlightedMaterials.get(item.entity)!;
					this.highlightedMaterials.delete(item.entity);
				}
				if (this.highlightedOutlineColors.has(item.entity)) {
					polygon.outlineColor = this.highlightedOutlineColors.get(item.entity);
					this.highlightedOutlineColors.delete(item.entity);
				}
			}
		}
		this.map.refresh();
	}

	// Re-applies a string style with fresh random colors, ignoring any configured classMapping.
	public randomizeStyle(property: string): void {
		this.forceRandomColors = true;
		this.setStyle(property);
		this.forceRandomColors = false;
	}

	/**
	 * Render now and again after the next frame: clamped points pick up a restyle
	 * a frame late, so with requestRenderMode a single render leaves stale colours
	 * until the camera moves.
	 */
	private refreshAfterRestyle(): void {
		this.map.refresh();
		const scene = this.map.viewer.scene;
		const unlisten = scene.postRender.addEventListener(() => {
			unlisten();
			this.map.refresh();
		});
	}

	private setDefaultStyle(): void {
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			if (entity.point) {
				entity.point.color = new Cesium.ConstantProperty(
					this.defaultColorPoint.withAlpha(this.alpha)
				);
			} else if (entity.polyline) {
				entity.polyline.material = this.defaultColorLine;
			} else if (entity.polygon) {
				const colorProp = entity.properties?.fill
					? new Cesium.ColorMaterialProperty(
							Cesium.Color.fromCssColorString(entity.properties?.fill.getValue()).withAlpha(
								this.alpha
							)
						)
					: this.defaultColorPolygon;
				this.setPolygonMaterial(entity, colorProp);
			}
		}
		this.refreshAfterRestyle();
	}

	private setCustomStyle(): void {
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			if (entity.point)
				entity.point.color = new Cesium.ConstantProperty(
					this.defaultColorPoint.withAlpha(this.alpha)
				);
			else if (entity.polyline) {
				entity.polyline.material = this.defaultColorLine;
			} else if (entity.polygon) {
				const colorProp = this.config.settings.style?.fill
					? new Cesium.ColorMaterialProperty(
							Cesium.Color.fromCssColorString(this.config.settings.style.fill).withAlpha(this.alpha)
						)
					: this.defaultColorPolygon;
				this.setPolygonMaterial(entity, colorProp);
			}
		}
		this.refreshAfterRestyle();
	}

	private setPolygonMaterial(
		polygonEntity: Cesium.Entity,
		colorProp: Cesium.ColorMaterialProperty
	): void {
		/*
		const polygonPositions = polygon.hierarchy?.getValue(this.map.viewer.clock.currentTime)?.positions;
		const polygonLatitudes = polygonPositions?.map((p: Cesium.Cartesian3) => Cesium.Cartographic.fromCartesian(p).latitude);
		const polygonHeight = Math.abs(Math.max(...polygonLatitudes) - Math.min(...polygonLatitudes)) * 360 / Math.PI * 111;
		*/
		if (!polygonEntity.polygon) return;
		const isHatched = Object.entries(this.hatchConditions).some(([key, value]) => {
			const propertyValue = polygonEntity.properties?.getValue(this.map.viewer.clock.currentTime)[
				key
			];
			return propertyValue === value || (Array.isArray(value) && value.includes(propertyValue));
		});
		let material: Cesium.MaterialProperty = colorProp;
		if (isHatched) {
			material = new Cesium.StripeMaterialProperty({
				evenColor: colorProp.color,
				oddColor: new Cesium.Color(0.0, 0.0, 0.0, 0.0),
				repeat: 40
			});
		}
		polygonEntity.polygon.material = material;
		polygonEntity.polygon.perPositionHeight = new Cesium.ConstantProperty(!this.clampToGround);
		polygonEntity.polygon.classificationType = new Cesium.ConstantProperty(
			Cesium.ClassificationType.BOTH
		);
	}

	private setNumberStyle(property: GeoJSONpropertySummary, min: number, max: number): void {
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			let styledColor: Cesium.ColorMaterialProperty | undefined;
			const value = entity.properties?.getValue(this.map.viewer.clock.currentTime)[
				property.propertyName
			];
			if (typeof value === "number") {
				const color = new Cesium.Color();
				Cesium.Color.lerp(
					this.colorGradientStart,
					this.colorGradientEnd,
					(value - min) / (max - min),
					color
				);
				styledColor = new Cesium.ColorMaterialProperty(color.withAlpha(this.alpha));
			}
			const newColor = styledColor ?? this.colorUnselected;
			if (entity.point) {
				entity.point.color = newColor.color;
			} else if (entity.polyline) {
				entity.polyline.material = newColor;
			} else if (entity.polygon) {
				this.setPolygonMaterial(entity, newColor);
			}
		}
		this.refreshAfterRestyle();
	}

	private makeNumberLegend(min: number, max: number, steps: number = 10): void {
		/// if abs max value is lower than {steps}, then steps === Ceil(abs max value)
		const stepSize = (max - min) / steps;
		const decimals = stepSize < 0.1 ? 2 : stepSize < 1 ? 1 : 0;
		const decimalOperator = 10 ** decimals;
		const legend: GeoJSONlegend = [];
		for (let i = 0; i < steps; i++) {
			let stepColor = new Cesium.Color();
			Cesium.Color.lerp(
				this.colorGradientStart,
				this.colorGradientEnd,
				(i * stepSize) / (max - min),
				stepColor
			);
			const label = `${Math.round((min + i * stepSize) * decimalOperator) / decimalOperator} - ${Math.round((min + (i + 1) * stepSize) * decimalOperator) / decimalOperator}`;
			legend.push({ color: stepColor.toCssColorString(), label: label });
		}
		this.legend.set(legend);
	}

	private setStringStyle(property: GeoJSONpropertySummary): GeoJSONlegend | undefined {
		// Make legend
		if (!property.propertyValues) return;
		// Fixed palette per value from settings.styleColors[propertyName]; values not in
		// the map fall back to a (darkened) random colour so the map never breaks.
		const colorMap: Record<string, string> | undefined =
			this.config.settings.styleColors?.[property.propertyName];
		const legend: GeoJSONlegend = [];
		for (let i = 0; i < property.propertyValues.length; i++) {
			const value = property.propertyValues[i];
			const cssColor = colorMap?.[value]
				? colorMap[value]
				: this.getStringStyleColor(property.propertyName, value).toCssColorString();
			legend.push({ color: cssColor, label: value });
			if (i > this.maxLengthLegend - 2) break;
		}
		// Color entities according to legend
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			let styledColor: Cesium.ColorMaterialProperty | undefined;
			const value = entity.properties?.getValue(this.map.viewer.clock.currentTime)[
				property.propertyName
			];
			if (typeof value === "string") {
				const idx = property.propertyValues?.indexOf(value);
				if (idx > -1 && legend[idx]) {
					styledColor = new Cesium.ColorMaterialProperty(
						Cesium.Color.fromCssColorString(legend[idx].color).withAlpha(this.alpha)
					);
				}
			}
			const newColor = styledColor ?? this.colorUnselected;
			if (entity.point) entity.point.color = newColor.color;
			else if (entity.polyline) entity.polyline.material = newColor;
			else if (entity.polygon) this.setPolygonMaterial(entity, newColor);
		}
		// Update
		this.legend.set(legend);
		this.refreshAfterRestyle();
	}

	private getStringStyleColor(propertyName: string, value: string): Cesium.Color {
		const configuredStyle = this.config.settings.style;
		const hasClassMapping = !!this.classMapping;
		const shouldUseClassMapping =
			!this.forceRandomColors &&
			hasClassMapping &&
			typeof configuredStyle === "string" &&
			configuredStyle === get(this.style) &&
			configuredStyle === propertyName;
		const classMappedColor = shouldUseClassMapping ? this.classMapping?.[value] : undefined;
		if (classMappedColor) {
			return classMappedColor;
		}

		const color = Cesium.Color.fromRandom({ alpha: 1.0 });
		// Make sure color is not too bright.
		if (color.red + color.green + color.blue > 2.0) {
			color.red = color.red / 2;
			color.green = color.green / 2;
			color.blue = color.blue / 2;
		}

		return color;
	}

	private buildClassMapping(raw: unknown): Record<string, Cesium.Color> | undefined {
		if (!raw || typeof raw !== "object") return undefined;
		const classMapping: Record<string, Cesium.Color> = {};

		for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
			if (typeof value !== "string") continue;
			const parsedColor = Cesium.Color.fromCssColorString(value);
			if (parsedColor) classMapping[key] = parsedColor;
		}

		return Object.keys(classMapping).length > 0 ? classMapping : undefined;
	}

	private addOutlines(): void {
		this.outlines = new Cesium.CustomDataSource(this.config.id + "_outlines");
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			if (entity.polygon) {
				const zIndex = new Cesium.ConstantProperty(i);
				entity.polygon.zIndex = zIndex;
				this.outlines.entities.add({
					polyline: {
						positions: entity.polygon.hierarchy?.getValue(this.map.viewer.clock.currentTime)
							?.positions,
						clampToGround: this.clampToGround,
						material: this.outlineColor,
						width: new Cesium.ConstantProperty(this.outlineWidth),
						zIndex: zIndex
					}
				});
			}
		}
		this.map.viewer.dataSources.add(this.outlines);
	}

	private updateOutlineOpacity(): void {
		const outlineColor = this.outlineColor.withAlpha(this.alpha);
		for (const entity of this.source.entities.values) {
			if (entity.point) {
				entity.point.outlineColor = new Cesium.ConstantProperty(outlineColor);
			}
		}
		if (!this.outlines) {
			return;
		}
		const newColor = new Cesium.ColorMaterialProperty(outlineColor);
		const entities = this.outlines.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			if (entity.polyline) entity.polyline.material = newColor;
		}
	}

	private addControl(): void {
		this.layerControl = new CustomLayerControl();
		this.layerControl.component = LayerControlGeoJson;
		this.layerControl.props = {
			layer: this,
			properties: this.availablePropertiesStore,
			defaultStyle: get(this.style) === "custom" ? "custom" : "default",
			propertyLabels: this.config.settings.propertyLabels ?? {}
		};
		this.addCustomControl(this.layerControl);
	}

	private removeControl(): void {
		this.removeCustomControl(this.layerControl);
	}

	public opacityChanged(opacity: number): void {
		this.alpha = opacity > 100 ? 1.0 : opacity < 0 ? 0 : opacity / 100;
		if (this.source) {
			this.setStyle(get(this.style));
			this.updateOutlineOpacity();
			this.map.refresh();
		}
	}

	public getOpacity(opacity: number | undefined): number {
		if (opacity === undefined) return 1.0;
		opacity = opacity / 100;
		return opacity > 1 ? 1.0 : opacity < 0 ? 0 : opacity;
	}

	public zoomTo(): void {
		this.map.viewer.flyTo(this.source);
	}

	private setDefaultCameraPosition(): void {
		if (!this.source) return;
		const vertices: Array<number> = [];
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			if (entity.point || entity.billboard) {
				const position = entity.position?.getValue(this.map.viewer.clock.currentTime);
				if (position) {
					vertices.push(position.x);
					vertices.push(position.y);
					vertices.push(position.z);
				}
			}
			if (entity.polyline) {
				const positions = entity.polyline.positions?.getValue(this.map.viewer.clock.currentTime);
				for (let j = 0; j < positions.length; j++) {
					vertices.push(positions[j].x);
					vertices.push(positions[j].y);
					vertices.push(positions[j].z);
				}
			} else if (entity.polygon) {
				const hierarchy = entity.polygon.hierarchy?.getValue(this.map.viewer.clock.currentTime);
				const positions = hierarchy.positions;
				for (let j = 0; j < positions.length; j++) {
					vertices.push(positions[j].x);
					vertices.push(positions[j].y);
					vertices.push(positions[j].z);
				}
			}
		}
		if (vertices.length === 0) return;
		this.boundingSphere = Cesium.BoundingSphere.fromVertices(vertices, Cesium.Cartesian3.ZERO, 3);
		this.config.cameraPosition = getCameraPositionFromBoundingSphere(this.boundingSphere);
	}

	public setExtrusion(height: number): void {
		this.outlines?.entities.removeAll();
		const entities = this.source.entities.values;
		for (let i = 0; i < entities.length; i++) {
			const entity = entities[i];
			if (entity.polygon) {
				// calculate mean height of entity
				const polygonPositions = entity.polygon.hierarchy?.getValue(
					this.map.viewer.clock.currentTime
				)?.positions;
				const polygonHeights = polygonPositions?.map(
					(p: Cesium.Cartesian3) => Cesium.Cartographic.fromCartesian(p).height
				);
				const meanHeight =
					polygonHeights?.reduce((a: number, b: number) => a + b) / polygonHeights.length;

				entity.polygon.extrudedHeight = new Cesium.ConstantProperty(meanHeight + height);
				// polygon styling
				entity.polygon.outline = new Cesium.ConstantProperty(true);
				entity.polygon.outlineColor = new Cesium.ConstantProperty(this.outlineColor);
				entity.polygon.outlineWidth = new Cesium.ConstantProperty(this.outlineWidth);
			}
		}
		this.map.refresh();
	}

	public flyToFeature(_clickedEntity: Cesium.Entity | undefined, allEntities: Cesium.Entity[]): void {
		if (allEntities.length === 0) return;

		// Always compute combined bounding sphere from all entities (entire MultiPolygon)
		const allPositions: Cesium.Cartesian3[] = [];
		for (const entity of allEntities) {
			if (entity.polygon) {
				const hierarchy = entity.polygon.hierarchy?.getValue(this.map.viewer.clock.currentTime);
				if (hierarchy) allPositions.push(...hierarchy.positions);
			}
		}
		if (allPositions.length > 0) {
			const boundingSphere = Cesium.BoundingSphere.fromPoints(allPositions);
			const range = boundingSphere.radius * 2.5;
			this.map.viewer.camera.flyToBoundingSphere(boundingSphere, {
				duration: 0.5,
				offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-60), range)
			});
		} else {
			this.map.viewer.flyTo(allEntities[0], {
				duration: 0.5,
				offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-60), 0)
			});
		}
	}
}
