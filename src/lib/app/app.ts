import { writable, type Writable } from 'svelte/store';
import { Map } from "$lib/map-cesium/map";
import type { GeneralConfig } from './general-config';


class App {
    public map: Writable<Map | undefined>;
	public configUrl: string | undefined = undefined;				// URL of the viewer config to load
	public generalConfig: GeneralConfig | undefined = undefined;	// Deployment-wide general config (GENERAL_CONFIG_URL)

	constructor() {
		this.map = writable(undefined);
	}

	public init() {
		this.loadMap();
	}

	public loadMap(reload: boolean = false): void {
        this.map.set(new Map(reload));
	}
}

export const app = new App();
