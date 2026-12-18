import * as Cesium from "cesium";
import { get, writable } from "svelte/store";
import type { LayerConfig } from "$lib/map-core/layer-config";
import type { Map } from "../map";
import { CesiumLayer } from "./cesium-layer";
import { CustomLayerControl } from "$lib/map-core/custom-layer-control";
import LayerControlSlider from "$lib/components/layer-controls/LayerControlSlider/LayerControlSlider.svelte";

type Map_<K, V> = globalThis.Map<K, V>;

/** Text from the data never becomes html. */
function esc(text: string): string {
	return text.replace(
		/[&<>"]/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c
	);
}
type Value = number | Cesium.Cartesian3 | Cesium.Cartesian4 | Cesium.Resource;
type Slider = {
	name: string;
	title: string;
	min: number;
	max: number;
	step: number;
	value: number;
	unit?: string;
};
const EPOCH = Cesium.JulianDate.fromIso8601("2020-01-01T00:00:00Z");

/**
 * Shows CZML, Cesium's open format for objects that move or change over time.
 *
 * With an http(s) url the file is loaded once and follows the clock of the viewer. With a ws(s) url every message is an
 * array of CZML packets that is added to what is already there. Such a live layer keeps its own time: the server sets it
 * with `clock.currentTime` in the document packet. The sun and the animation widget are not affected.
 *
 * CZML has no waves, smoke or flames. Therefore a model may name a shader in its custom properties:
 *   "properties": { "shader": "water.json", "waveHeight": { "number": ["2026-01-01T12:00Z", 0.3, "2026-01-01T18:00Z", 2.5] } }
 * The file holds { vertex?, fragment?, varyings?, translucent? } for a Cesium.CustomShader. Every other number, vector,
 * colour or image (`uri`) is passed to it as `u_<name>` with its value at that moment, so the data decides how the object
 * changes over time. An image can hold the output of a model: a map of rain, depth or concentration. `u_time` is the time
 * of the layer in seconds since the last whole hour, so a server that knows the shader can calculate along.
 *
 * `sliders` in the settings adds sliders to the layer control: [{ name, title, min, max, step, value, unit }]. A change goes
 * to the server as { "<name>": value } over the same connection. The server decides what happens with it.
 *
 * With `camera: true` in the settings the layer tells the server where the user is, at most once a second, as
 * { "camera": { lon, lat, height, lookLon?, lookLat? } }. A server that has more to show than fits can then send what is
 * in view instead of everything.
 *
 * With `card: true` a click on an object shows its custom properties in a small card that stays above the object
 * while it moves. A moving object needs that: a panel at the side of the screen loses the connection with the thing
 * it describes. Click the map, press Escape or click the cross to close it.
 */
export class CzmlLayer extends CesiumLayer<Cesium.CzmlDataSource> {
	private sources = new Cesium.DataSourceCollection();
	private display?: Cesium.DataSourceDisplay;
	private ws?: WebSocket;
	private retryTimer?: ReturnType<typeof setTimeout>;
	private retryMs = 1000;
	private start?: { time: Cesium.JulianDate; at: number };
	private lastFrame = 0;
	private shaders?: Map_<
		string,
		{ entity: Cesium.Entity; shader: Cesium.CustomShader; images: Map_<string, string> }
	>;
	private unproven = new globalThis.Set<string>(); // shaders that have not survived a frame yet
	private queue: Cesium.Entity[] = []; // waiting for a turn: shaders go in one at a time, see addShader
	private adding = false;
	private waiting: Array<() => void> = [];
	private broken = new globalThis.Set<string>(); // shader files that this computer cannot run
	private camera = { at: 0, position: new Cesium.Cartesian3(), direction: new Cesium.Cartesian3() };
	private card?: HTMLDivElement;
	private cardFor?: Cesium.Entity;
	private clicks?: Cesium.ScreenSpaceEventHandler;
	private onKey?: (e: KeyboardEvent) => void;

	constructor(map: Map, config: LayerConfig) {
		super(map, config);
		this.live = /^wss?:/.test(config.settings.url);
		this.shaders = new globalThis.Map();
		this.source = new Cesium.CzmlDataSource(config.title);
		this.source.entities.collectionChanged.addEventListener((_, added, removed) => {
			for (const entity of removed) this.shaders!.delete(entity.id);
			for (const entity of added)
				if (entity.model && entity.properties?.hasProperty("shader")) void this.addShader(entity);
		});
		for (const slider of config.settings.sliders ?? []) this.addSlider(slider);
		get(this.visible) ? this.show() : this.hide();
	}

	private addSlider({ name, title, min, max, step, value, unit }: Slider): void {
		const current = writable(value);
		const shown = writable("");
		let timer: ReturnType<typeof setTimeout>;
		current.subscribe((x) => {
			shown.set(`${x} ${unit ?? ""}`);
			if (x === value) return; // not changed by the user yet
			value = NaN;
			clearTimeout(timer);
			timer = setTimeout(() => this.ws?.send(JSON.stringify({ [name]: x })), 300);
		});
		const control = new CustomLayerControl();
		control.component = LayerControlSlider;
		control.props = { title, min, max, step, value: current, displayValue: shown };
		this.addCustomControl(control);
	}

	private live: boolean;

	public addToMap(): void {
		if (!this.live) {
			this.map.viewer.dataSources.add(this.source);
			void this.source.load(this.config.settings.url).then(() => this.map.refresh());
			return;
		}
		void this.sources.add(this.source);
		this.display = new Cesium.DataSourceDisplay({
			scene: this.map.viewer.scene,
			dataSourceCollection: this.sources
		});
	}

	public removeFromMap(): void {
		this.hide();
		this.display?.destroy();
		this.sources.destroy();
		if (!this.live) this.map.viewer.dataSources.remove(this.source, true);
	}

	protected show(): void {
		if (!this.source) return; // the base class already calls this before there is a source
		this.source.show = true;
		if (this.live && !this.ws) {
			this.startCard();
			this.connect();
			this.map.viewer.clock.onTick.addEventListener(this.onTick);
			this.map.viewer.scene.postRender.addEventListener(this.onDrawn);
			this.map.viewer.scene.renderError.addEventListener(this.onRenderError);
		}
		this.map.refresh();
	}

	protected hide(): void {
		if (!this.source) return;
		this.stopCard();
		this.source.show = false;
		clearTimeout(this.retryTimer);
		const ws = this.ws;
		this.ws = undefined;
		ws?.close();
		this.map.viewer.clock.onTick.removeEventListener(this.onTick);
		this.map.viewer.scene.postRender.removeEventListener(this.onDrawn);
		this.map.viewer.scene.renderError.removeEventListener(this.onRenderError);
		this.map.refresh();
	}

	// ---------------------------------------------------------------- the card that follows an object

	private startCard(): void {
		if (this.clicks || !this.config.settings.card) return;
		const card = document.createElement("div");
		// pointer-events:none, so the card never swallows a click meant for the map underneath; only the cross takes clicks
		card.style.cssText =
			"position:absolute;z-index:5;display:none;max-width:19rem;padding:0.6rem 0.75rem;transform:translate(-50%,-100%);pointer-events:none;" +
			"background:rgba(18,21,26,0.88);color:#f2f4f6;border:1px solid rgba(255,255,255,0.14);border-radius:0.5rem;" +
			"backdrop-filter:blur(6px);box-shadow:0 0.5rem 1.5rem rgba(0,0,0,0.45);font:0.8rem/1.35 system-ui,sans-serif;";
		this.map.viewer.container.appendChild(card);
		this.card = card;
		this.clicks = new Cesium.ScreenSpaceEventHandler(this.map.viewer.scene.canvas);
		this.clicks.setInputAction((click: { position: Cesium.Cartesian2 }) => {
			const picked = this.map.viewer.scene.pick(click.position);
			const entity = picked?.id instanceof Cesium.Entity ? picked.id : picked?.primitive?.id;
			this.showCard(
				entity instanceof Cesium.Entity && this.source.entities.contains(entity)
					? entity
					: undefined
			);
		}, Cesium.ScreenSpaceEventType.LEFT_CLICK);
		this.onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") this.showCard(undefined);
		};
		window.addEventListener("keydown", this.onKey);
	}

	private stopCard(): void {
		this.clicks?.destroy();
		this.clicks = undefined;
		if (this.onKey) window.removeEventListener("keydown", this.onKey);
		this.onKey = undefined;
		this.card?.remove();
		this.card = undefined;
		this.cardFor = undefined;
	}

	private showCard(entity?: Cesium.Entity): void {
		this.cardFor = entity;
		if (!this.card) return;
		if (!entity) {
			this.card.style.display = "none";
			return;
		}
		const time = this.time();
		const rows = (entity.properties?.propertyNames ?? [])
			.map((name: string) => [name, entity.properties![name].getValue(time)] as [string, unknown])
			.filter(([, value]) => typeof value === "string" || typeof value === "number")
			.map(
				([name, value]) =>
					`<div style="display:flex;gap:0.6rem;justify-content:space-between"><span style="opacity:0.65">${esc(name)}</span>` +
					`<span style="text-align:right">${esc(String(value))}</span></div>`
			);
		this.card.innerHTML =
			`<div style="display:flex;gap:0.6rem;align-items:start;margin-bottom:${rows.length ? "0.35rem" : "0"}">` +
			`<strong style="flex:1">${esc(entity.name ?? "")}</strong>` +
			`<span data-close style="cursor:pointer;opacity:0.6;line-height:1;pointer-events:auto">&times;</span></div>${rows.join("")}`;
		this.card
			.querySelector("[data-close]")
			?.addEventListener("click", () => this.showCard(undefined));
		this.card.style.display = "block";
	}

	/** Keeps the card above the object, every frame, and hides it when the object is gone or behind the globe. */
	private moveCard(time: Cesium.JulianDate): void {
		const entity = this.cardFor;
		if (!this.card || !entity) return;
		const place = entity.position?.getValue(time);
		if (!place || !this.source.entities.contains(entity)) {
			this.showCard(undefined);
			return;
		}
		const scene = this.map.viewer.scene;
		const screen = Cesium.SceneTransforms.worldToWindowCoordinates(scene, place);
		// behind the globe? then the line from the camera to the object points into the surface there
		const toObject = Cesium.Cartesian3.subtract(
			place,
			scene.camera.positionWC,
			new Cesium.Cartesian3()
		);
		const upThere = Cesium.Cartesian3.normalize(place, new Cesium.Cartesian3());
		if (!screen || Cesium.Cartesian3.dot(toObject, upThere) > 0) {
			this.card.style.display = "none";
			return;
		}
		const box = this.map.viewer.container.getBoundingClientRect();
		if (screen.x < 0 || screen.y < 0 || screen.x > box.width || screen.y > box.height) {
			// out of view: hide it, and show it again when the object comes back
			this.card.style.display = "none";
			return;
		}
		this.card.style.display = "block";
		// the card stays inside the window: it flips under the object when there is no room above, and never
		// hangs over the edge left or right
		const half = this.card.offsetWidth / 2;
		const onder = screen.y - this.card.offsetHeight - 24 < 0;
		this.card.style.transform = onder ? "translate(-50%,0)" : "translate(-50%,-100%)";
		this.card.style.left = `${Math.round(Math.min(Math.max(screen.x, half + 8), box.width - half - 8))}px`;
		this.card.style.top = `${Math.round(screen.y) + (onder ? 22 : -18)}px`;
	}

	/** A frame was drawn, so every shader in it works. */
	private onDrawn = (): void => {
		if (this.unproven.size) this.unproven.clear();
		this.wake();
	};

	private wake(): void {
		const waiting = this.waiting;
		this.waiting = [];
		for (const go of waiting) go();
	}

	/** Waits for one drawn frame, or for a second to pass if the map is not drawing at all. */
	private frame(): Promise<void> {
		return new Promise((resolve) => {
			this.waiting.push(resolve);
			setTimeout(resolve, 1000);
		});
	}

	/**
	 * Cesium stops drawing after one error on the graphics card, and a shader that does not compile is such an error.
	 * One bad shader should not take the whole map with it, so we drop it and carry on. A shader that has not survived
	 * a frame yet is the likely culprit; if there is no such shader we drop all of ours, which is still better than a
	 * map that stays frozen.
	 */
	private onRenderError = (_scene: Cesium.Scene, error: unknown): void => {
		if (!this.shaders?.size) return; // not ours
		const guilty = this.unproven.size ? [...this.unproven] : [...this.shaders.keys()];
		for (const id of guilty) {
			const found = this.shaders.get(id);
			this.shaders.delete(id);
			this.unproven.delete(id);
			if (found?.entity.model) found.entity.model.customShader = undefined;
			const file = found && this.shaderFile(found.entity);
			if (file) this.broken.add(file); // do not try this one again
		}
		console.warn(
			`${this.config.title}: shader of ${guilty.join(", ")} switched off, it does not run here`,
			error
		);
		this.wake(); // nothing is being drawn, so whoever waits for a frame may go on
		for (const panel of this.map.viewer.container.querySelectorAll(".cesium-widget-errorPanel"))
			panel.remove();
		setTimeout(() => (this.map.viewer.useDefaultRenderLoop = true), 0); // the loop stopped itself, start it again
	};

	private shaderFile(entity: Cesium.Entity): string | undefined {
		const value = entity.properties?.shader?.getValue(this.time());
		return typeof value === "string" ? value : value?.url;
	}

	protected opacityChanged(): void {}

	private connect(): void {
		const ws = new WebSocket(this.config.settings.url);
		this.ws = ws;
		ws.onopen = () => this.source.entities.removeAll();
		ws.onmessage = async (e) => {
			this.retryMs = 1000;
			const packets = JSON.parse(e.data);
			const now = packets[0]?.clock?.currentTime;
			if (now) this.start = { time: Cesium.JulianDate.fromIso8601(now), at: performance.now() };
			await this.source
				.process(packets)
				.catch((error) => console.warn(`${this.config.title}: CZML skipped`, error));
		};
		ws.onclose = () => {
			if (this.ws !== ws) return; // closed by hide()
			this.retryMs = Math.min(this.retryMs * 2, 30000);
			this.retryTimer = setTimeout(() => this.connect(), this.retryMs);
		};
	}

	/** Runs every browser frame. Without refresh() nothing is drawn. */
	private onTick = (): void => {
		const now = performance.now();
		if (!this.start || now - this.lastFrame < 1000 / (this.config.settings.maxFps ?? 60)) return;
		this.lastFrame = now;
		const time = this.time();
		for (const { entity, shader, images } of this.shaders!.values()) {
			shader.setUniform("u_time", this.secondsOfHour(time));
			for (const [name, value] of this.values(entity, time)) {
				if (!(value instanceof Cesium.Resource)) shader.setUniform(`u_${name}`, value);
				else if (images.get(name) !== value.url) {
					images.set(name, value.url);
					shader.setUniform(`u_${name}`, this.image(value));
				}
			}
		}
		this.display!.update(time);
		this.moveCard(time);
		this.tellCamera(now);
		this.map.refresh();
	};

	/** Where the user is and what is in the middle of the screen, for a server that cannot send everything at once. */
	private tellCamera(now: number): void {
		const ws = this.ws;
		if (
			!this.config.settings.camera ||
			ws?.readyState !== WebSocket.OPEN ||
			now - this.camera.at < 1000
		)
			return;
		const camera = this.map.viewer.camera;
		const same =
			Cesium.Cartesian3.distance(camera.positionWC, this.camera.position) < 25 &&
			Cesium.Cartesian3.dot(camera.directionWC, this.camera.direction) > 0.996;
		if (same && now - this.camera.at < 10000) return; // still standing still: say so now and then, so the server knows we are here
		this.camera = {
			at: now,
			position: Cesium.Cartesian3.clone(camera.positionWC),
			direction: Cesium.Cartesian3.clone(camera.directionWC)
		};
		const here = Cesium.Cartographic.fromCartesian(camera.positionWC);
		if (!here) return;
		const where: Record<string, number> = {
			lon: Cesium.Math.toDegrees(here.longitude),
			lat: Cesium.Math.toDegrees(here.latitude),
			height: here.height
		};
		const canvas = this.map.viewer.scene.canvas;
		const middle = camera.pickEllipsoid(
			new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2)
		);
		if (middle) {
			const look = Cesium.Cartographic.fromCartesian(middle);
			where.lookLon = Cesium.Math.toDegrees(look.longitude);
			where.lookLat = Cesium.Math.toDegrees(look.latitude);
		}
		ws.send(JSON.stringify({ camera: where }));
	}

	private secondsOfHour(time: Cesium.JulianDate): number {
		return ((Cesium.JulianDate.secondsDifference(time, EPOCH) % 3600) + 3600) % 3600;
	}

	private image(resource: Cesium.Resource): Cesium.TextureUniform {
		return new Cesium.TextureUniform({ url: resource.url, repeat: false });
	}

	/** The custom properties a shader can use: numbers, vectors, colours and images. */
	private values(entity: Cesium.Entity, time: Cesium.JulianDate): Array<[string, Value]> {
		return entity.properties!.propertyNames.flatMap((name: string) => {
			const value = entity.properties![name].getValue(time);
			if (value instanceof Cesium.Color)
				return [[name, new Cesium.Cartesian4(value.red, value.green, value.blue, value.alpha)]];
			return typeof value === "number" ||
				value instanceof Cesium.Cartesian3 ||
				value instanceof Cesium.Resource
				? [[name, value]]
				: [];
		});
	}

	/**
	 * Shaders go onto the map one at a time, each given a frame to prove itself. That way a shader that fails is the
	 * only one still unproven, so onRenderError knows exactly which one to switch off and the others keep working.
	 */
	private async addShader(entity: Cesium.Entity): Promise<void> {
		this.queue.push(entity);
		if (this.adding) return;
		this.adding = true;
		try {
			while (this.queue.length) {
				await this.applyShader(this.queue.shift()!);
				if (this.unproven.size) await this.frame();
			}
		} finally {
			this.adding = false;
		}
	}

	private async applyShader(entity: Cesium.Entity): Promise<void> {
		const time = this.time();
		const file = this.shaderFile(entity);
		if (!file || this.broken.has(file) || !this.source.entities.contains(entity)) return;
		try {
			const response = await fetch(file);
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const { vertex, fragment, varyings, translucent } = await response.json();
			const type = (x: Value) =>
				typeof x === "number"
					? Cesium.UniformType.FLOAT
					: x instanceof Cesium.Cartesian3
						? Cesium.UniformType.VEC3
						: x instanceof Cesium.Resource
							? Cesium.UniformType.SAMPLER_2D
							: Cesium.UniformType.VEC4;
			const images = new globalThis.Map<string, string>();
			const uniforms: Record<string, { type: Cesium.UniformType; value: any }> = {
				u_time: { type: Cesium.UniformType.FLOAT, value: 0 }
			};
			for (const [name, value] of this.values(entity, time)) {
				const isImage = value instanceof Cesium.Resource;
				uniforms[`u_${name}`] = { type: type(value), value: isImage ? this.image(value) : value };
				if (isImage) images.set(name, value.url);
			}
			const shader = new Cesium.CustomShader({
				uniforms,
				varyings,
				vertexShaderText: vertex,
				fragmentShaderText: fragment,
				lightingModel: Cesium.LightingModel.UNLIT,
				translucencyMode: translucent
					? Cesium.CustomShaderTranslucencyMode.TRANSLUCENT
					: Cesium.CustomShaderTranslucencyMode.INHERIT
			});
			entity.model!.customShader = new Cesium.ConstantProperty(shader);
			this.shaders!.set(entity.id, { entity, shader, images });
			this.unproven.add(entity.id);
		} catch (error) {
			console.warn(`${this.config.title}: shader of ${entity.id} skipped`, error);
		}
	}

	public time(): Cesium.JulianDate {
		return Cesium.JulianDate.addSeconds(
			this.start!.time,
			(performance.now() - this.start!.at) / 1000,
			new Cesium.JulianDate()
		);
	}
}
