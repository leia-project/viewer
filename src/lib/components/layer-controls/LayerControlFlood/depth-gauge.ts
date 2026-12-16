import { get, writable, type Writable } from "svelte/store";
import * as Cesium from "cesium";
import type { Map } from "$lib/map-cesium/map";
import { MapMeasurementFloodDepth } from "./map-measurement-flood-depth";


export class DepthGauge {

	private map: Map;
	private measurements: Array<MapMeasurementFloodDepth> = [];
	private measurementId: number;
	private movingPoint: Cesium.Entity | undefined;
	private previousAnimateState: boolean = false;
	private rasterReadFailed = false;
	public isDisabled: Writable<boolean> = writable(true);

	//TODO: for some reason turboclicking auto-zooms to the point. No idea why.
	private leftClickHandle = (m: any) => {
		if (get(this.isDisabled)) return;
		const location = this.getCartesian2(m);
		if (this.sampleRainDepth) {
			const points = this.pickRainDepth(location);
			if (points) {
				const measurement = this.addMeasurement();
				measurement.addPoint(points.water);
				measurement.addPoint(points.ground);
			}
		} else {
			this.createFloodMeasurement(location);
		}
	}

	private moveHandle = (m: any) => {
		if (this.sampleRainDepth) {
			const points = !get(this.isDisabled) && this.pickRainDepth(this.getCartesian2(m));
			if (points) this.movePointTo(points.water);
			else this.removeMovingPoint();
			return;
		}
		const picked = this.map.viewer.scene.pick(m);
		if (picked?.primitive?.type === "flood") {
			this.drawPointMove(this.getCartesian2(m));
		} else if (this.movingPoint != undefined) {
			this.removeMovingPoint();
		}
	}

	constructor(map: Map, private readonly sampleRainDepth?: (position: Cesium.Cartographic) => number | undefined) {
		this.map = map;
		this.measurementId = 0;

		// Subscribe to camera position changes
		this.map.viewer.scene.camera.changed.addEventListener(() => {
			const cameraDistanceToGround = this.getCameraDistanceToGround();
			this.isDisabled.set(cameraDistanceToGround > 1000); // 1km zoom level or closer needed
		});
	}

	// Adapted from hannah at https://community.cesium.com/t/get-users-current-zoom-level/3946
	private getCameraDistanceToGround(): number {
		let cameraPositionWC = this.map.viewer.scene.camera.positionWC;
		let ellipsoidPosition = this.map.viewer.scene.globe.ellipsoid.scaleToGeodeticSurface(cameraPositionWC);
		let cameraDistanceToGround = Cesium.Cartesian3.magnitude(Cesium.Cartesian3.subtract(cameraPositionWC, ellipsoidPosition, new Cesium.Cartesian3()));
		return cameraDistanceToGround;
	}

	private getCartesian2(m: any): Cesium.Cartesian2 {
		return new Cesium.Cartesian2(m.x, m.y);
	}

	private removeMovingPoint(): void {
		if (!this.movingPoint) return;
		this.map.viewer.entities.remove(this.movingPoint);
		this.movingPoint = undefined;
	}

	private addMovingPoint(position: Cesium.Cartesian3): void {
		this.movingPoint = this.map.viewer.entities.add({
			position: position,
			point: {
				show: true,
				color: Cesium.Color.BLUE,
				pixelSize: 10,
				outlineColor: Cesium.Color.BLACK,
				outlineWidth: 1
			}
		});
	}

	private drawPointMove(location: Cesium.Cartesian2): void {
		const picked = this.map.viewer.scene.pickPosition(location);
		if (picked) this.movePointTo(picked);
	}

	private movePointTo(position: Cesium.Cartesian3): void {
		if (!this.movingPoint) this.addMovingPoint(position);
		else this.movingPoint.position = new Cesium.ConstantPositionProperty(position);
	}

	private pickRainDepth(location: Cesium.Cartesian2): { ground: Cesium.Cartesian3; water: Cesium.Cartesian3 } | undefined {
		if (this.rasterReadFailed) return;
		const { scene } = this.map.viewer;
		const ray = scene.camera.getPickRay(location);
		const ground = ray && scene.globe.pick(ray, scene);
		if (!ground) return;
		const position = Cesium.Cartographic.fromCartesian(ground);
		let depth: number | undefined;
		try {
			depth = this.sampleRainDepth?.(position);
		} catch (error) {
			console.error("Could not read the rain depth gauge raster", error);
			this.rasterReadFailed = true;
			return;
		}
		if (!depth) return;
		position.height += depth;
		return { ground, water: Cesium.Cartographic.toCartesian(position) };
	}

	private createFloodMeasurement(location: Cesium.Cartesian2): void {
		const picked = this.map.viewer.scene.pickPosition(location);
		const measurement = this.addMeasurement();
		measurement.addPoint(picked);

		// Add point on terrain
		let pickedCartographic = Cesium.Cartographic.fromCartesian(picked);
		Cesium.sampleTerrainMostDetailed(this.map.viewer.terrainProvider, [pickedCartographic]).then((result) => {
			measurement.addPoint(Cesium.Cartographic.toCartesian(result[0]));
		});
	}

	private addMeasurement(): MapMeasurementFloodDepth {
		const newMeasurement = new MapMeasurementFloodDepth(this.measurementId, this.map);
		this.measurements.push(newMeasurement);
		this.measurementId++;
		return newMeasurement;
	}

	public activate(): void {
		this.map.on("mouseLeftClick", this.leftClickHandle);
		this.map.on("mouseMove", this.moveHandle);
		this.previousAnimateState = get(this.map.options.animate);
		this.map.options.animate.set(true);
	}

	public deactivate() {
		this.map.off("mouseLeftClick", this.leftClickHandle);
		this.map.off("mouseMove", this.moveHandle);
		// remove all measurements
		this.measurements.forEach((measurement) => {
			measurement?.remove();
		});
		this.measurementId = 0;
		this.removeMovingPoint();
		this.map.options.animate.set(this.previousAnimateState);

		this.map.refresh();
	}
	
}