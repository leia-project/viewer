import { Map } from "$lib/map-cesium/map";
import { writable, type Writable } from 'svelte/store';


class App {
    public map: Writable<Map | undefined>;
	/** URL of the viewer config to load; `""` means none was found. */
	public configUrl: Writable<string | undefined>;

	constructor() {
		this.map = writable(undefined);
		this.configUrl = writable(undefined);
	}

	public init() {
		this.loadMap();
	}

	public loadMap(reload: boolean = false): void {
        this.map.set(new Map(reload));
	}
}

export const app = new App();
