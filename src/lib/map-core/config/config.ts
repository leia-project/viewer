import { Dispatcher } from "../event/dispatcher";
import { LayerConfig } from "../layer-config";
import { LayerConfigGroup } from "../layer-config-group";

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export class Config extends Dispatcher {
    public name!: string;
    public viewer: any;
    public layerConfigs!: Array<LayerConfig>; // flat
    public layerConfigGroups!: Array<LayerConfigGroup>; //flat
    public tools: any;

    constructor() {
        super();
    }

    /** `defaults` are optional config values the loaded document is merged over (see `mergeDefaults`). */
    public async loadFromUrl(url: string, defaults?: unknown): Promise<any> {        
        const document = await this.getDocument(url)
        this.loadFromDocument(Config.mergeDefaults(defaults, document));
    }

    /**
     * Merges a viewer config document over a set of default config values. Objects are merged key by key,
     * any other value in the document (including arrays such as `tools`, `layers` and `groups`) replaces
     * the default, and values missing from the document fall back to the default.
     * The result is a copy, so later mutations of the config never leak back into the defaults.
     */
    public static mergeDefaults<T>(defaults: unknown, document: T): T {
        if (defaults === undefined) return document;
        return structuredClone(Config.mergeValue(defaults, document)) as T;
    }

    private static mergeValue(defaults: unknown, overrides: unknown): unknown {
        if (overrides === undefined) return defaults;
        if (!Config.isPlainObject(defaults) || !Config.isPlainObject(overrides)) return overrides;

        const result: Record<string, unknown> = { ...defaults };
        for (const [key, value] of Object.entries(overrides)) {
            if (UNSAFE_KEYS.has(key)) continue;
            result[key] = Config.mergeValue(defaults[key], value);
        }
        return result;
    }

    private static isPlainObject(value: unknown): value is Record<string, unknown> {
        return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    public loadFromDocument(document: any): any {
        this.name = document.name;
        this.viewer = document.viewer;
        this.layerConfigs = this.createLayerConfigs(document.layers);
        this.layerConfigGroups = this.createLayerConfigGroups(document.groups);
        this.tools = document.tools;
    }

    private createLayerConfigs(layersConfigs: any): Array<LayerConfig> {
        const configs = new Array<LayerConfig>();

        for(let i = 0; i < layersConfigs.length; i++) {
            const c = layersConfigs[i];
            const layerConfig = new LayerConfig({
                id: c.id,
                type: c.type,
                title: c.title,
                description: c.description,
                groupId: c.groupId,
                imageUrl: c.imageUrl,
                legendEnabled: c.legendEnabled,
                legendUrl: c.legendUrl,
                isBackground: c.isBackground,
                defaultAddToManager: c.defaultAddToManager,
                defaultOn: c.defaultOn,
                attribution: c.attribution,
                metadata: c.metadata,
                metadataUrl: c.metadataUrl,
                metadataLink: c.metadataLink,
                transparent: c.transparent,
                disablePopup: c.disablePopup,
                opacity: c.opacity,
                cameraPosition: c.cameraPosition,
                settings: c.settings
            })

            configs.push(layerConfig);
        }

        return configs;
    }

    private createLayerConfigGroups(layerConfigGroups: any): Array<LayerConfigGroup> {
        const groups = new Array<LayerConfigGroup>();
        
        for(let i = 0; i < layerConfigGroups.length; i++) {
            const config = layerConfigGroups[i];
            const group = new LayerConfigGroup(config.id, config.title, config.parentId);
            groups.push(group);
        }

        return groups;
    }

    private async getDocument(url: string): Promise<any> {   
        this.dispatch("loading", true);     
        const response = await fetch(url);
        const document = await response.json();
        this.dispatch("loading", false);

        return document;
    }
}