import * as Cesium from "cesium";
import FlyCamera from "./fly-camera";

import { FeatureInfoHandler } from "./feature-info-handler";
import { get } from "svelte/store";
import { MapCore } from "$lib/map-core/map-core";
import { LayerConfig } from "$lib/map-core/layer-config";
import { FeatureInfoRequestOptions } from "$lib/map-core/feature-info/feature-info-request-options";
import { Location } from "$lib/map-core/location";
import { MouseLocation } from "$lib/map-core/mouse-location";
import { CameraLocation } from "$lib/map-core/camera-location";
import { Layer } from "$lib/map-core/layer";
import { FeatureInfo } from "$lib/map-core/feature-info/feature-info";

import { CesiumLayerFactory } from "./cesium-layer-factory";
import { MapOptions } from "./map-options";

import type { CesiumLayer } from "./layers/cesium-layer";
import { ClipHandler } from "./clip";

const MIN_CAMERA_HEIGHT = 2;

export class Map extends MapCore {
	public viewer!: Cesium.Viewer;
	public camera!: Cesium.Camera;
	public options: MapOptions;
	public clipHandler: ClipHandler;
	public featureInfoHandler!: FeatureInfoHandler;

	public flyCamera: FlyCamera | undefined; // Do not remove
	private layerFactory: CesiumLayerFactory;

	constructor(reload: boolean = false) {
		super();

		this.options = new MapOptions(this);
		this.layerFactory = new CesiumLayerFactory();
		this.clipHandler = new ClipHandler(this);
		this.configLoaded.subscribe((loaded) => {
			this.handleConfig(loaded);
		});
		if (reload) {
			setTimeout(() => {this.dispatch('reload', reload)}, 0) ;
		}
	}

	private handleConfig(loaded: boolean) {
		if (!loaded) {
			return;
		}
		
		const cesiumSettings = this.toolSettings.find((t: { id: string }) => t.id === "cesium");
		if (cesiumSettings) {
			this.options.loadFromConfig(cesiumSettings.settings);
		}

		if (this.viewerSettings.terrain) {
			this.addTerrainProvider(this.viewerSettings.terrain);
		}

		this.options.initCameraMode(this.config);
		this.options.initTerrainProvider();

		this.home();
	}

	protected async queryFeatureInfo(options: FeatureInfoRequestOptions): Promise<FeatureInfo[]> {
		return await this.featureInfoHandler.queryFeatureInfo(options);
	}

	public addLayer(config: LayerConfig): Layer {
		const layer = this.layerFactory.convert(this, config);
		if(!layer) {
			throw Error(`Error: Unable to add layer ${config.title}`);
		}

		return layer;
	}

	public removeLayer(layer: CesiumLayer<unknown>): void {
		layer.removeFromMap();
		this.refresh();
	}

	public initialize(container: HTMLElement, addDefaultBaselayer = false): void {
		this.container = container;
		this.viewer = this.createViewer(container, addDefaultBaselayer);
		this.camera = this.viewer.camera;
		this.viewer.forceResize();

		this.featureInfoHandler = new FeatureInfoHandler(this);

		if (!this.startPosition) {
			this.startPosition = new CameraLocation(
				6.599192,
				53.298561,
				412.5886013073694,
				329,
				-29.189434822434666,
				0
			);
		}

		setTimeout(() => {
			this.setReady();
		}, 1000);
	}

	public resetNorth(): void {
		const pos = this.getPosition();
		pos.heading = 0;

		this.flyTo(pos);
	}

	public zoomIn(): void {
		this.viewer?.scene.camera.zoomIn(this.getCameraZoomChange());
		this.refresh();
	}

	public zoomOut(): void {
		this.viewer?.scene.camera.zoomOut(this.getCameraZoomChange());
		this.refresh();
	}

	/** Moves the camera straight up or down along the ellipsoid normal, by a fraction of its current height. */
	public adjustHeight(factor: number): void {
		const cartographic = Cesium.Cartographic.fromCartesian(this.camera.positionWC);
		if (!cartographic) return;

		let distance = Math.max(Math.abs(cartographic.height), MIN_CAMERA_HEIGHT) * factor;
		if (cartographic.height + distance < MIN_CAMERA_HEIGHT) {
			distance = MIN_CAMERA_HEIGHT - cartographic.height;
		}
		if (distance === 0) return;

		const normal = this.viewer.scene.globe.ellipsoid.geodeticSurfaceNormal(
			this.camera.positionWC,
			new Cesium.Cartesian3()
		);
		if (!normal) return;

		this.camera.move(normal, distance);
		this.refresh();
	}

	public adjustHeading(degrees: number): void {
		this.setOrientation(
			Cesium.Math.toDegrees(this.camera.heading) + degrees,
			Cesium.Math.toDegrees(this.camera.pitch)
		);
	}

	public adjustPitch(degrees: number): void {
		// In 2D mode the camera must stay top-down
		if (!get(this.options.use3DMode)) return;

		this.setOrientation(
			Cesium.Math.toDegrees(this.camera.heading),
			Cesium.Math.clamp(Cesium.Math.toDegrees(this.camera.pitch) + degrees, -89.9, 89.9)
		);
	}

	private setOrientation(heading: number, pitch: number): void {
		this.camera.setView({
			orientation: {
				heading: Cesium.Math.toRadians(heading),
				pitch: Cesium.Math.toRadians(pitch),
				roll: 0.0
			}
		});
		this.refresh();
	}

	public flyTo(position: CameraLocation): void {
		// In 2D mode the camera must stay top-down, so ignore any tilt from the target position
		const pitch = get(this.options.use3DMode) ? position.pitch : -89.9;
		this.camera?.flyTo({
			destination: Cesium.Cartesian3.fromDegrees(position.x, position.y, position.z),
			orientation: {
				heading: Cesium.Math.toRadians(position.heading),
				pitch: Cesium.Math.toRadians(pitch),
				roll: 0.0
			},
			duration: position.duration
		});
	}

	public getPosition(): CameraLocation {
		const camPosition = Cesium.Cartographic.fromCartesian(this.camera.position);
		const camHeading = this.camera.heading * Cesium.Math.DEGREES_PER_RADIAN;
		const camPitch = this.camera.pitch * Cesium.Math.DEGREES_PER_RADIAN;

		const position = new CameraLocation(
			(camPosition.longitude / Math.PI) * 180,
			(camPosition.latitude / Math.PI) * 180,
			camPosition.height,
			camHeading,
			camPitch,
			1.5
		);
		return position;
	}

	getContainer(): HTMLElement {
		return this.container;
	}

	public lookAt(targetPosition: Cesium.Cartesian3): void {
		var cameraPosition = this.camera.position.clone();
		var direction = Cesium.Cartesian3.subtract(
			targetPosition,
			cameraPosition,
			new Cesium.Cartesian3()
		);
		direction = Cesium.Cartesian3.normalize(direction, direction);
		this.camera.direction = direction;

		// get an "approximate" up vector, which in this case we want to be something like the geodetic surface normal.
		var approxUp = Cesium.Cartesian3.normalize(
			cameraPosition,
			new Cesium.Cartesian3()
		);

		// cross viewdir with approxUp to get a right normal
		var right = Cesium.Cartesian3.cross(
			direction,
			approxUp,
			new Cesium.Cartesian3()
		);
		right = Cesium.Cartesian3.normalize(right, right);
		this.camera.right = right;

		// cross right with view dir to get an orthonormal up
		var up = Cesium.Cartesian3.cross(
			right,
			direction,
			new Cesium.Cartesian3()
		);
		up = Cesium.Cartesian3.normalize(up, up);
		this.camera.up = up;
	}

	/*
	* When loading an old config the terrain provider is set to map config and not cesium
	* support old config by passing terrain provider to options.
	*/
	private async addTerrainProvider(settings: any): Promise<void> {
		if (!settings["url"]) {
			return;
		}

		const url = settings["url"];
		const requestVertexNormals = settings["requestVertexNormals"] !== undefined ? settings["requestVertexNormals"] : true;

		this.options.addTerrainProvider({ title: "", url: url, vertexNormals: requestVertexNormals })
	}

	private createViewer(container: HTMLElement, addDefaultBaselayer: boolean): Cesium.Viewer {
		// @ts-ignore
		Cesium.Ion.defaultAccessToken = undefined;

		const viewer = new Cesium.Viewer(container, {
			requestRenderMode: true,
			timeline: false,
			animation: false,
			baseLayerPicker: false,
			homeButton: false,
			navigationHelpButton: false,
			vrButton: false,
			fullscreenButton: false,
			sceneModePicker: false,
			geocoder: false,
			// @ts-ignore
			imageryProvider: false, //https://community.cesium.com/t/invalid-access-token-when-not-using-ion/7563/5
			infoBox: false,
			msaaSamples: 1,
			contextOptions: {
				webgl: {preserveDrawingBuffer: true}
			}
			
		});

		if (addDefaultBaselayer) {
			this.addLayer(this.getDefaultLayerConfig());
		}

		viewer.clock.shouldAnimate = get(this.options.animate);
		viewer.scene.debugShowFramesPerSecond = get(this.options.fpsCounter);

		if (addDefaultBaselayer === false) {
			viewer.imageryLayers.removeAll();
		}

		// shadow settings
		viewer.shadows = get(this.options.shadows);
		viewer.terrainShadows = Cesium.ShadowMode.ENABLED;
		viewer.shadowMap.maximumDistance = 1200;
		viewer.shadowMap.fadingEnabled = false;
		viewer.shadowMap.darkness = 0.65; // higher is less dark

		// resolution settings
		viewer.resolutionScale = get(this.options.resolutionScale);
		viewer.useBrowserRecommendedResolution = false;

		// sky, rendering settings
		viewer.scene.globe.baseColor = Cesium.Color.WHITE;
		if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = get(this.options.skyAtmosphere);
		viewer.scene.fog.enabled = get(this.options.fog);
		//viewer.scene.fog.density = 0.005;

		viewer.scene.highDynamicRange = get(this.options.highDynamicRange);
		viewer.scene.postProcessStages.fxaa.enabled = get(this.options.fxaa);
		viewer.scene.msaaSamples = get(this.options.msaa);

		// Enable going subsurface
		viewer.scene.screenSpaceCameraController.enableCollisionDetection = get(this.options.enableCollisionDetection);

		// Set sun position
		const date = new Date();
		date.setUTCFullYear(2022, 7, 10);
		date.setUTCHours(13, 0, 0, 0);
		viewer.clock.currentTime = Cesium.JulianDate.fromDate(date);

		viewer.scene.globe.maximumScreenSpaceError = get(this.options.maximumScreenSpaceError);
		viewer.scene.globe.enableLighting = get(this.options.lighting);
		viewer.scene.globe.showGroundAtmosphere = get(this.options.groundAtmosphere);
		viewer.scene.globe.depthTestAgainstTerrain = true;
		viewer.scene.globe.translucency.enabled = true;

		// Disable default double click zoom
		viewer.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

		//viewer.clock.onTick.addEventListener((clock) => this._update(clock));
		//viewer.scene.globe.terrainExaggeration = 50;
		//this._addSilhouette(viewer)

		//viewer.scene.globe.translucency.frontFaceAlphaByDistance.nearValue = 0.5;
		//viewer.scene.globe.translucency.frontFaceAlphaByDistance.farValue = 0.5;

		return viewer;
	}

	private getDefaultLayerConfig(): LayerConfig {
		const config = new LayerConfig({id: "default_layer", title: "Luchtfoto 2021", defaultOn: true, defaultAddToManager: true});
		config.isBackground = true;
		config.settings = {
			url: "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0?request=GetCapabilities&service=wmts",
			featureName: "2021_orthoHR",
			contentType: "image/png"
		};

		return config;
	}

	public addFlyCamera(): void {
		if (this.flyCamera == null) {
			this.flyCamera = new FlyCamera(this.viewer);
		}
	}

	public refresh(): void {
		if (this.viewer) this.viewer.scene.requestRender()
	}

	private getCameraZoomChange() {
		const cameraPosition = this.viewer.scene.camera.positionWC;
		const ellipsoidPosition =
			this.viewer.scene.globe.ellipsoid.scaleToGeodeticSurface(cameraPosition);
		const distance = Cesium.Cartesian3.magnitude(
			Cesium.Cartesian3.subtract(cameraPosition, ellipsoidPosition, new Cesium.Cartesian3())
		);
		return distance / 2;
	}

	screenToLonLat(location: MouseLocation): Location {
		var ray = this.viewer.camera.getPickRay(new Cesium.Cartesian2(location.x, location.y));
		if (!ray) {
			throw new Error("Unable to raycast to mouse position");
		}

		var position = this.viewer.scene.globe.pick(ray, this.viewer.scene);
		if (position) {
			var cartographic = Cesium.Ellipsoid.WGS84.cartesianToCartographic(position);
			return new Location(Cesium.Math.toDegrees(cartographic.longitude), Cesium.Math.toDegrees(cartographic.latitude), cartographic.height);
		}

		throw new Error("Unable to get location from map");
	}

	protected subscribeMouseMove(trigger: (m: MouseLocation) => void): void {
		this.viewer?.cesiumWidget.screenSpaceEventHandler.setInputAction((e: any) => {
			trigger(new MouseLocation(e.endPosition.x, e.endPosition.y));
		}, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
	}

	protected subscribeMouseLeftClick(trigger: (m: MouseLocation) => void): void {
		this.viewer?.cesiumWidget.screenSpaceEventHandler.setInputAction((e: any) => {
			trigger(new MouseLocation(e.position.x, e.position.y));
		}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
	}

	protected subscribeMouseRightClick(trigger: (m: MouseLocation) => void): void {
		this.viewer?.cesiumWidget.screenSpaceEventHandler.setInputAction((e: any) => {
			trigger(new MouseLocation(e.position.x, e.position.y));
		}, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
	}
}
