import type { Map } from "$lib/map-cesium/map";
import { LayerConfig } from "$lib/map-core/layer-config";
import type { GeoJsonLayer } from "$lib/map-cesium/layers/geojson-layer";
import type { FloodLayer } from "$lib/map-cesium/layers/flood-layer";
import { get, writable, type Writable } from "svelte/store";
import { LayerConfigGroup } from "$lib/map-core/layer-config-group";
 
 
export interface RainfallToolSettings {
    scenariosBaseUrl: string;
    regionsUrl: string;
    rainTerrainFallback?: boolean;
};
 
export interface Region {
    type: string;
    geometry: {
        type: string;
        coordinates: Array<number>;
    };
    properties: {
        fid: number;
        naam: string;
        scenarios: Array<string>;
    };
};
 
export class RainfallLayerController {
 
    private map: Map;
    public activeRegion: Writable<Region | undefined>;
    public selectedScenario: Writable<string | undefined> = writable(undefined);
 
    public time: Writable<number> = writable(0);
    public minTime: Writable<number> = writable(0);
    public maxTime: Writable<number> = writable(1);
    public stepInterval: Writable<number> = writable(0.05);
 
    public layerConfigGroup: LayerConfigGroup = new LayerConfigGroup("rainfall", "Rainfall");
    public geoJsonLayer: GeoJsonLayer;
    public rainfallLayer: FloodLayer;
 
    constructor(map: Map, settings: RainfallToolSettings, activeRegion: Writable<Region | undefined>, selectedScenario: Writable<string | undefined>) {
        this.map = map;
        this.activeRegion = activeRegion;
        this.selectedScenario = selectedScenario;
        this.map.layerLibrary.addLayerConfigGroup(this.layerConfigGroup);
        this.geoJsonLayer = this.addGeoJsonLayer();
        this.rainfallLayer = this.addFloodLayer(settings);
 
        this.activeRegion.subscribe(() => {
            this.selectedScenario.set(undefined);
            this.rainfallLayer?.clear();
            this.time.set(0);
        });
 
        this.selectedScenario.subscribe((scenario) => {
            const region = get(this.activeRegion);
            if (region && scenario) {
                this.loadNewScenario(region, scenario);
            }
        });
    }
 
    public showAll(): void {
        this.geoJsonLayer?.visible.set(true);
        this.rainfallLayer?.visible.set(true);
    }
 
    public addRegions(regions: Array<Region>): void {
        this.geoJsonLayer?.loadFeatures(regions);
    }
 
    public async loadNewScenario(region: Region, scenario: string): Promise<void> {
        if (this.rainfallLayer) {
            this.rainfallLayer.loadRainfallScenario(region, scenario).then(() => {
                const numberOfSteps = this.rainfallLayer.source?.waterLevels.length;
                this.maxTime.set(numberOfSteps);
            });
        }
    }
 
    private addGeoJsonLayer(): GeoJsonLayer {
        const layerConfig = new LayerConfig({
            id: "rain_regions",
            title: "Rain Regions",
            type: "geojson",
            groupId: this.layerConfigGroup.id,
            isBackground: false,
            defaultOn: false,
            defaultAddToManager: true,
            settings: {},
            disablePopup: true
        });
        this.map.layerLibrary.addLayerConfig(layerConfig);
        layerConfig.added.set(true);
        const layer = get(this.map.layers).find((l) => l.id === layerConfig.id) as GeoJsonLayer;
        if (layer) {
            layer.activeStore = this.activeRegion;
        }
        return layer;
    }
 
    private addFloodLayer(settings: RainfallToolSettings): FloodLayer {
        const layerConfig = new LayerConfig({
            id: "flood_layer_rainfall",
            type: "flood",
            title: "Flood layer",
            groupId: this.layerConfigGroup.id,
            legendUrl: "",
            isBackground: false,
            defaultAddToManager: true,
            defaultOn: false,
            transparent: true,
            opacity: 20,
            settings: {
                resolution: 50,
                url: settings.scenariosBaseUrl,
                rainTerrainFallback: settings.rainTerrainFallback === true
            }
        });
        this.map.layerLibrary.addLayerConfig(layerConfig);
        layerConfig.added.set(true);
        const floodLayer = get(this.map.layers).find((l) => l.id === layerConfig.id) as FloodLayer;
        floodLayer.time = this.time;
        return floodLayer;
    }
}
 