import type { Map } from "./map";
import * as Cesium from "cesium";
import { FeatureInfo } from "$lib/map-core/feature-info/feature-info";
import { FeatureInfoRequestOptions } from "$lib/map-core/feature-info/feature-info-request-options";
import { FeatureInfoRecord } from "$lib/map-core/feature-info/feature-info-record";
import { MvtLayer } from "./layers/mvt-layer";
import { isClickThrough } from "./click-through";
import { escapeHtml } from "$lib/app/sanitize";
import { get } from "svelte/store";


export class FeatureInfoHandler {
    public readonly selectedProperty: string = "cesium_selected";
    public selected3DTileFeature : Cesium.Cesium3DTileFeature | undefined;
    /** World position of the last 3D Tiles pick, for tools that anchor to it (e.g. borehole depth scale). */
    public selectedFeaturePosition : Cesium.Cartesian3 | undefined;

    private selected: Cesium.Entity | undefined;
    private scratchColor!: Cesium.MaterialProperty;

    private map: Map;

    constructor(map: Map) {
        this.map = map;
        this.map.featureInfo.results.subscribe(results => {
            if(!results || results.length === 0) {
                this.resetSelected3DTileFeature();
                this.clearMvtSelections();
            }
        })
    }

    public async queryFeatureInfo(options: FeatureInfoRequestOptions): Promise<FeatureInfo[]> {
        this.resetSelected3DTileFeature();
        this.resetSelectedEntity();
        this.clearMvtSelections();

        const fiList = new Array<FeatureInfo>()

        const location = new Cesium.Cartesian2(options.location[0], options.location[1]);
        const picked = this.pickThroughOverlays(location);
        let info: FeatureInfo | undefined = undefined;

        // First check if primitive is clicked
        if (Cesium.defined(picked)) {
            info = this.pick3D(picked);
        }

        if (this.selected3DTileFeature) {
            const scene = this.map.viewer.scene;
            this.selectedFeaturePosition = scene.pickPositionSupported
                ? scene.pickPosition(location)
                : undefined;
        }

        // Nothing found, request imagery layers
        if (info === undefined && Cesium.defined(this.map.viewer.scene.globe)) {
            info = await this.pickImageryLayers(location);
        }

        if (info) {
            fiList.push(info);
        }

        return fiList;
    }

    /* Het bovenste object onder de klik, maar door een doorklikbare markering heen (zie
       click-through.ts). drillPick alleen als die er ligt: het is duurder dan pick. Niets
       eronder: undefined, dan komen de afbeeldingslagen (MVT, WMS) aan de beurt. */
    private pickThroughOverlays(location: Cesium.Cartesian2): any {
        const picked = this.map.viewer.scene.pick(location);
        if (!isClickThrough(picked)) return picked;
        return this.map.viewer.scene.drillPick(location, 10).find((hit) => !isClickThrough(hit));
    }

    /* An MVT layer draws its highlight itself (as a separate imagery layer): here it is only
       cleared and, after a click, told which feature was picked (see imageryFeaturesToFeatureInfo). */
    private clearMvtSelections(): void {
        for (const layer of get(this.map.layers)) {
            if (layer instanceof MvtLayer) layer.clearSelection();
        }
    }

    private highlight3DTileFeature(feature: Cesium.Cesium3DTileFeature): void {
        this.selected3DTileFeature = feature;
        this.selected3DTileFeature.setProperty(this.selectedProperty, "true");
        
        this.map.refresh();
    }

    private resetSelected3DTileFeature(): void {
        if(this.selected3DTileFeature) {
            this.selected3DTileFeature.setProperty(this.selectedProperty, "false");
            this.selected3DTileFeature = undefined;
            this.selectedFeaturePosition = undefined;
            this.map.refresh();
        }
    }

    private highlightEntity(entity: Cesium.Entity): void {
        // Only support for ellipse and cylinder
        const entityGraphics = entity.ellipse ?? entity.cylinder;
        if (!entityGraphics || !entityGraphics.material) return;
        this.selected = entity;
        this.scratchColor = entityGraphics.material;
        entityGraphics.material = new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString(get(this.map.featureInfo.selectedFeatureColor)).withAlpha(0.85));
        this.map.refresh();
    }

    private resetSelectedEntity(): void {
        const selectedEntity = this.selected?.ellipse ?? this.selected?.cylinder;
        if (selectedEntity) {
            selectedEntity.material = this.scratchColor;
            this.selected = undefined;
            this.map.refresh();
        }
    }

    //
    private pick3D(picked: any): FeatureInfo | undefined {
        const id = picked.id ?? picked.primitive.id;
        
        if (id instanceof Cesium.Entity) {
            const layer = get(this.map.layers).find(l =>
                (l as any).source instanceof Cesium.GeoJsonDataSource && (l as any).source.entities.contains(id)
            );
            if (layer?.config.disablePopup) return undefined;

            const info = this.cesiumEntityGetFeatureInfo(id);
            if (info) {
                this.highlightEntity(id);
                return info;
            }
            return undefined;
        }

        if (picked instanceof Cesium.Cesium3DTileFeature) {
            this.highlight3DTileFeature(picked);
            return this.cesium3dTileFeatureToFeatureInfo(picked);
        }

        // De WFS-provider hangt het kale properties-object van de feature aan de
        // GeometryInstance als `id`. Geen Entity (die tak hierboven eindigt altijd
        // in een return), geen tile-feature: eigen route. De null-check moet erbij,
        // want `typeof null` is in JavaScript ook "object".
        if (id !== null && typeof id === "object") {
            return this.propertiesToFeatureInfo(id, picked.primitive);
        }

        return undefined;
    }

    /**
     * Vertaalt een kaal properties-object naar FeatureInfo. Voor lagen die hun
     * geometrie zelf opbouwen (WFS, OGC Features) en de properties rechtstreeks
     * aan de instance hangen.
     */
    private propertiesToFeatureInfo(
        properties: Record<string, any>,
        primitive: any
    ): FeatureInfo | undefined {
        const records = new Array<FeatureInfoRecord>();

        // Maak record per property
        Object.keys(properties).forEach(key => {
            records.push(
                new FeatureInfoRecord(
                    key, // Property-naam
                    properties[key] // Property-waarde
                )
            )
        });

        // Niets te tonen: geef undefined terug, dan valt queryFeatureInfo door naar
        // de imagery-route in plaats van een leeg venster te openen.
        if (records.length === 0) return undefined;

        // De titel is de laagnaam uit de config. De provider heeft `config_id` op de
        // primitive gestempeld; zonder die stempel valt de titel terug op leeg.
        const configId = primitive?.config_id;

        const selectedLayer = this.map.getLayerById(configId);
        if (selectedLayer?.config.disablePopup) return undefined;

        return new FeatureInfo(configId ? this.getLayerName(configId) : "", records);
    }


    private cesiumEntityGetFeatureInfo(entity: Cesium.Entity): FeatureInfo | undefined {
        const records = new Array<FeatureInfoRecord>();
        if (entity.properties) {
            const props = entity.properties;
            const propNames = props.propertyNames;

            const values = props.getValue(this.map.viewer.clock.currentTime);
            for (let x = 0; x < propNames.length; x++) {
                records.push(new FeatureInfoRecord(propNames[x], values[propNames[x]]));
            }
            return new FeatureInfo(entity.name ?? "", records); // TODO: Figure out if config ID can be retrieved
        } else {
            return undefined;
        }
    }

    private cesium3dTileFeatureToFeatureInfo(feature: Cesium.Cesium3DTileFeature): FeatureInfo | undefined {
        const records = new Array<FeatureInfoRecord>();
        const propertyNames = feature.getPropertyIds();
        const length = propertyNames.length;

        for (let i = 0; i < length; ++i) {
            const propertyName = propertyNames[i];
            let property = feature.getProperty(propertyName);
            if (property === undefined || property === null || property === "") {
                property = "empty";
            }

            property = property.toString();

            // Filter out our selected property for styling
            if(propertyNames[i] === this.selectedProperty) {
                continue;
            }
            if (property.startsWith("url:")) {
                property = property.replace("url:", "");
                const parts = property.split(",");
                records.push(
                    new FeatureInfoRecord(
                        propertyNames[i],
                        `<a class="link" href="${escapeHtml(parts[0])}" target="_blank">${escapeHtml(parts[1] ?? "")}</a>`
                    )
                );
            } else {
                records.push(new FeatureInfoRecord(propertyNames[i], property));
            }
        }

        let title = this.getCesium3DTileFeatureName(feature);

        const configId = feature.tileset.config_id;
        const tiltesetTitle = feature.tileset.title;

        if (tiltesetTitle) {
            title = tiltesetTitle;
        } else {
            if (configId) {
                title = this.getLayerName(configId);
            }
        }

        const selectedLayer = configId ? this.map.getLayerById(configId) : undefined;
        if (selectedLayer?.config.disablePopup) return undefined;

        return new FeatureInfo(title, records);
    }

    private async pickImageryLayers(position: Cesium.Cartesian2): Promise<FeatureInfo | undefined> {
        const pickRay = this.map.viewer.scene.camera.getPickRay(position);
        if (!pickRay) return undefined;
        const features = await this.map.viewer.scene.imageryLayers.pickImageryLayerFeatures(pickRay, this.map.viewer.scene);
        if (!features || features.length === 0) return undefined;
        return this.imageryFeaturesToFeatureInfo(features);
    }

    private imageryFeaturesToFeatureInfo(features: Array<Cesium.ImageryLayerFeatureInfo>): FeatureInfo | undefined {
        if (!features || features.length === 0) {
            return undefined;
        }

        const feature = features[0];
        const properties = feature.properties;
        const records = new Array<FeatureInfoRecord>();

        if (properties) {
            const keys = Object.keys(properties);
            keys.forEach((key) => {
                records.push(new FeatureInfoRecord(key, properties[key]));
            });
        }

        let title = feature.name;
        const configId = feature.imageryLayer["config_id"];
        if (configId) {
            title = this.getLayerName(configId);
        }

        const selectedLayer = this.map.getLayerById(configId);
        if (selectedLayer?.config.disablePopup) return undefined;
        if (selectedLayer instanceof MvtLayer) selectedLayer.select(feature);

        return new FeatureInfo(title ? title : "-", records);
    }

    private getCesium3DTileFeatureName(feature: Cesium.Cesium3DTileFeature) {
        // We need to iterate all property names to find potential
        // candidates, but since we prefer some property names
        // over others, we store them in an indexed array
        // and then use the first defined element in the array
        // as the preferred choice.

        let i;
        const possibleNames = [];
        const propertyNames = feature.getPropertyIds();
        for (i = 0; i < propertyNames.length; i++) {
            const propertyName = propertyNames[i];
            if (/^name$/i.test(propertyName)) {
                possibleNames[0] = feature.getProperty(propertyName);
            } else if (/name/i.test(propertyName)) {
                possibleNames[1] = feature.getProperty(propertyName);
            } else if (/^title$/i.test(propertyName)) {
                possibleNames[2] = feature.getProperty(propertyName);
            } else if (/^(id|identifier)$/i.test(propertyName)) {
                possibleNames[3] = feature.getProperty(propertyName);
            } else if (/element/i.test(propertyName)) {
                possibleNames[4] = feature.getProperty(propertyName);
            } else if (/(id|identifier)$/i.test(propertyName)) {
                possibleNames[5] = feature.getProperty(propertyName);
            }
        }

        const length = possibleNames.length;
        for (i = 0; i < length; i++) {
            const item = possibleNames[i];
            if (Cesium.defined(item) && item !== "") {
                return item;
            }
        }

        if (feature.tileset?.config_id) {
            const layerName = this.getLayerName(feature.tileset.config_id);
            if (layerName) {
                return layerName;
            }
        }

        return "Feature Info";
    }

    private getLayerName(configId: string): string {
        const layer = this.map.getLayerById(configId);
        return layer?.title ?? "";
    }
}
