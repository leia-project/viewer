import "cesium";

// Fields that exist at runtime but are missing from Cesium's typings, plus the
// layer metadata that CesiumLayer tags onto its sources (see `set source`).
declare module "cesium" {
	interface LayerSourceTags {
		config_id?: string;
		title?: string;
		type?: string;
	}

	interface ImageryLayer extends LayerSourceTags {}
	interface Cesium3DTileset extends LayerSourceTags {}

	interface ImageryLayerFeatureInfo {
		properties?: Record<string, unknown>;
	}

	interface Viewer {
		cesium3DTilesInspector?: Cesium3DTilesInspector;
	}
}
