import * as Cesium from "cesium";
import { writable, type Readable, type Writable } from "svelte/store";

import type { Map } from "../map";
import { easing } from "./easing";
import { SolidWorld } from "./solid-world";
import { Terrain } from "./terrain";
import { EYE_HEIGHT, WALK_SPEED, Walker } from "./walker";

type Movement = "walk" | "fly";
/** "picking" is the step before "walk": the user points out where to stand. */
export type FirstPersonMode = "off" | "picking" | Movement;

const FLY_SPEED = 15; // m/s, close to the ground
const FLY_SPEED_PER_METER = 0.5; // extra m/s per meter above the ground, to cover distance high up
const MAX_FLY_SPEED = 1000; // m/s, or climbing would keep speeding up
const FLY_BOOST_FACTOR = 4;
const MIN_FLY_FACTOR = 0.1; // set with the mouse wheel
const MAX_FLY_FACTOR = 10;
const WHEEL_STEP = 1.25;

const LOOK_SPEED = 0.002; // radians per pixel of mouse movement
const MAX_PITCH = Cesium.Math.toRadians(89); // at 90° the heading is undefined and the view would flip
const SLOW_FRAME = 50; // ms
const MAX_LOOK_STEP = 300; // px in one frame, more is a pointer lock glitch and not a hand

const FLY_RESPONSE = 5; // 1/s, how fast the speed follows the keys, glides to a stop
const HEIGHT_RESPONSE = 3; // 1/s, of the flying speed to the height above the ground
const MAX_TIME_STEP = 0.1; // s, after a hiccup the camera slows down instead of leaping ahead

const GLIDE_DURATION = 1.2; // s
const MAX_FALL_FROM_FLYING = 15; // m, from higher up the user glides down
const RELOCK_DELAY = 1300; // ms, browsers refuse a new pointer lock right after Escape

// Physical keys (KeyboardEvent.code), so the layout of the keyboard doesn't matter
const KEYS = {
	forward: ["KeyW", "ArrowUp"],
	back: ["KeyS", "ArrowDown"],
	left: ["KeyA", "ArrowLeft"],
	right: ["KeyD", "ArrowRight"],
	up: ["KeyQ", "Space"], // jumps while walking
	down: ["KeyE"],
	fast: ["ShiftLeft", "ShiftRight"],
	switch: ["KeyF"],
	return: ["KeyR"]
};
type Action = keyof typeof KEYS;
const USED_KEYS = new Set(Object.values(KEYS).flat());

/**
 * First-person camera: the mouse looks around, the keys move. Flying goes where you look and
 * through everything but the ground. Walking follows the ground, stairs and bridges, and stops
 * at walls (see Walker).
 *
 * The pointer lock is leading: moving starts when the browser grants it and stops when
 * it is lost, whether by Escape or by switching to another window. Position, heading and
 * pitch are kept here and only written to the camera. Reading them back every frame makes
 * the view spin when looking straight up or down, where the heading is undefined.
 */
export default class FirstPersonCamera {
	private readonly _mode: Writable<FirstPersonMode> = writable("off");
	public readonly mode: Readable<FirstPersonMode> = this._mode;
	private readonly _flyFactor: Writable<number> = writable(1);
	/** Flying speed set with the mouse wheel, 1 is normal */
	public readonly flyFactor: Readable<number> = this._flyFactor;

	/** Aborting it ends the current mode and removes everything that belongs to it. */
	private session: AbortController | undefined;
	private lastUnlock = -Infinity;

	private movement: Movement = "fly";
	private isGliding = false;
	private terrain!: Terrain;
	private walker!: Walker;
	private readonly pressed = new Set<string>();
	/** Of the eyes */
	private readonly position = new Cesium.Cartesian3();
	private heading = 0;
	private pitch = 0;
	/** While flying, in m/s, x east, y north, z up */
	private readonly velocity = new Cesium.Cartesian3();
	private heightAboveGround = 0;
	private lookSpeed = LOOK_SPEED;
	private speedFactor = 1;
	private lastTime = 0;

	constructor(private readonly map: Map) {}

	public static isSupported(): boolean {
		return typeof document !== "undefined" && "requestPointerLock" in document.body;
	}

	public fly(): void {
		this.enter("fly");
	}

	/** Lets the user click where to stand, and starts walking there. */
	public pickWalkPosition(): void {
		const signal = this.startSession("picking");
		const { scene } = this.map.viewer;
		const canvas = scene.canvas;

		// The hotspot is at the feet of the figure
		canvas.style.cursor = `url("${process.env.APP_URL}/images/pov_cursor.png") 16 39, crosshair`;
		const clickHandler = new Cesium.ScreenSpaceEventHandler(canvas);
		clickHandler.setInputAction(({ position }: { position: Cesium.Cartesian2 }) => {
			const target = this.pickSurface(position);
			if (target) this.enter("walk", target);
		}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

		signal.addEventListener("abort", () => {
			canvas.style.cursor = "";
			clickHandler.destroy();
		});
	}

	public stop(): void {
		this.session?.abort();
		this.session = undefined;
		this._mode.set("off");
	}

	private startSession(mode: FirstPersonMode): AbortSignal {
		this.stop();
		this.session = new AbortController();
		const { signal } = this.session;

		// Keeps a click from also opening the feature info
		signal.addEventListener("abort", this.map.captureClicks());
		this._mode.set(mode);

		return signal;
	}

	/** Position on the terrain or a building under the mouse */
	private pickSurface(mouse: Cesium.Cartesian2): Cesium.Cartesian3 | undefined {
		const { scene } = this.map.viewer;
		const ray = scene.camera.getPickRay(mouse);
		const terrain = ray && scene.globe.pick(ray, scene);
		const surface = scene.pickPositionSupported ? scene.pickPosition(mouse) : undefined;
		if (!surface || !terrain) return surface ?? terrain;

		// Reading the depth is less precise than the terrain, so it only counts for what stands on it
		const eyes = scene.camera.positionWC;
		const difference =
			Cesium.Cartesian3.distance(eyes, terrain) - Cesium.Cartesian3.distance(eyes, surface);
		return difference > 0.5 ? surface : terrain;
	}

	/** Asks for the pointer lock. Getting it starts the movement, losing it ends the mode. */
	private async enter(mode: Movement, target?: Cesium.Cartesian3): Promise<void> {
		const signal = this.startSession(mode);
		const { canvas } = this.map.viewer.scene;

		const isLocked = () => document.pointerLockElement === canvas;
		const unlock = () => {
			this.lastUnlock = performance.now();
			if (isLocked()) document.exitPointerLock();
		};
		let hasStarted = false;
		document.addEventListener(
			"pointerlockchange",
			() => {
				if (!isLocked()) return this.stop();
				// Requests of an earlier session can still come through, after an impatient click
				if (!hasStarted) this.start(mode, signal, target);
				hasStarted = true;
			},
			{ signal }
		);
		signal.addEventListener("abort", unlock);

		document.addEventListener("pointerlockerror", () => this.stop(), { signal });

		const wait = this.lastUnlock + RELOCK_DELAY - performance.now();
		if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
		if (signal.aborted) return;

		// Without `unadjustedMovement`: Chromium on Windows then leaves the hidden cursor where it is, and
		// with absolute input such as a remote desktop the view stops turning when it reaches the edge
		// of the screen. The fly button is at the bottom, so that was at once when looking down.
		// Failures also raise pointerlockerror. Older browsers don't return a promise.
		Promise.resolve(canvas.requestPointerLock())
			.then(() => signal.aborted && this.session === undefined && unlock())
			.catch(() => {});
	}

	private start(mode: Movement, signal: AbortSignal, target?: Cesium.Cartesian3): void {
		const { camera, clock, scene } = this.map.viewer;

		camera.cancelFlight();
		scene.screenSpaceCameraController.enableInputs = false;
		signal.addEventListener("abort", () => {
			camera.cancelFlight();
			scene.screenSpaceCameraController.enableInputs = true;
			this.pressed.clear();
		});

		this.applySettings();
		this.movement = mode;
		this.isGliding = false;
		this.heading = camera.heading;
		this.pitch = Cesium.Math.clamp(camera.pitch, -MAX_PITCH, MAX_PITCH);
		Cesium.Cartesian3.clone(camera.positionWC, this.position);
		this.resetFlight();
		this.lastTime = performance.now();

		this.listenToInput(signal);
		signal.addEventListener(
			"abort",
			clock.onTick.addEventListener(() => this.update())
		);
		if (target) this.glideTo(this.walker.findStandingSpot(target, this.position));
	}

	private applySettings(): void {
		const tool = this.map.toolSettings?.find(({ id }: { id: string }) => id === "flyCamera");
		const { solidBuildings, mouseSensitivity, walkSpeed } = tool?.settings ?? {};
		const positive = (value: unknown, fallback: number) =>
			Number(value) > 0 ? Number(value) : fallback;
		const { scene } = this.map.viewer;
		this.terrain = new Terrain(scene.globe);
		const world = new SolidWorld(scene, this.terrain, solidBuildings !== false);
		this.walker = new Walker(world, positive(walkSpeed, WALK_SPEED));
		this.lookSpeed = LOOK_SPEED * positive(mouseSensitivity, 1);
	}

	private resetFlight(): void {
		Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, this.velocity);
		this.heightAboveGround = 0;
	}

	/** Moves to a spot to walk from, slow enough for the user to keep track of where they are. */
	private glideTo(eyes: Cesium.Cartesian3): void {
		const { camera } = this.map.viewer;
		const isCalm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

		this.isGliding = true;
		camera.flyTo({
			destination: eyes,
			orientation: { heading: this.heading, pitch: 0, roll: 0 },
			duration: isCalm ? 0 : GLIDE_DURATION,
			complete: () => {
				this.isGliding = false;
				this.pitch = 0;
				Cesium.Cartesian3.clone(eyes, this.position);
				this.walker.start(eyes, true);
				this.lastTime = performance.now();
			}
		});
	}

	private listenToInput(signal: AbortSignal): void {
		// A focused button would react to the space bar
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

		const onKey = (event: KeyboardEvent) => {
			if (!USED_KEYS.has(event.code)) return;
			event.preventDefault();
			if (event.type === "keyup") {
				this.pressed.delete(event.code);
			} else if (!event.ctrlKey && !event.metaKey) {
				// Shortcuts such as Cmd+S don't always raise a keyup
				this.pressed.add(event.code);
				if (!event.repeat && !this.isGliding) this.onKeyPress(event.code);
			}
		};
		window.addEventListener("keydown", onKey, { signal });
		window.addEventListener("keyup", onKey, { signal });
		document.addEventListener("mousemove", (event) => this.look(event), { signal });
		document.addEventListener("wheel", (event) => this.changeFlySpeed(event), {
			signal,
			passive: false
		});
	}

	private onKeyPress(code: string): void {
		if (KEYS.switch.includes(code)) this.switchMovement();
		if (KEYS.return.includes(code) && this.movement === "walk") this.walker.goBack(this.position);
	}

	private look({ movementX, movementY }: MouseEvent): void {
		if (this.isGliding) return;
		// A slow frame adds up the movement of a longer time, that is a fast turn and not a glitch
		const stall = Math.max((performance.now() - this.lastTime) / SLOW_FRAME, 1);
		if (Math.max(Math.abs(movementX), Math.abs(movementY)) > MAX_LOOK_STEP * stall) return;

		this.heading = Cesium.Math.zeroToTwoPi(this.heading + movementX * this.lookSpeed);
		this.pitch = Cesium.Math.clamp(this.pitch - movementY * this.lookSpeed, -MAX_PITCH, MAX_PITCH);
	}

	private changeFlySpeed(event: WheelEvent): void {
		event.preventDefault();
		if (this.movement !== "fly" || event.deltaY === 0) return;
		const factor = this.speedFactor * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP);
		this.speedFactor = Cesium.Math.clamp(factor, MIN_FLY_FACTOR, MAX_FLY_FACTOR);
		this._flyFactor.set(this.speedFactor);
	}

	private switchMovement(): void {
		this.movement = this.movement === "walk" ? "fly" : "walk";
		this._mode.set(this.movement);
		if (this.movement === "fly") {
			this.resetFlight();
			return;
		}

		const spot = this.walker.findSpotBelow(this.position);
		if (spot && Cesium.Cartesian3.distance(spot, this.position) > MAX_FALL_FROM_FLYING) {
			this.glideTo(spot);
		} else {
			this.walker.start(this.position, false);
		}
	}

	private isPressed(action: Action): boolean {
		return KEYS[action].some((key) => this.pressed.has(key));
	}

	/** 1, -1, or 0 when neither or both are pressed */
	private axis(positive: Action, negative: Action): number {
		return Number(this.isPressed(positive)) - Number(this.isPressed(negative));
	}

	private update(): void {
		const now = performance.now();
		const dt = Math.min((now - this.lastTime) / 1000, MAX_TIME_STEP);
		this.lastTime = now;
		if (this.isGliding || dt === 0) return;

		if (this.movement === "fly") {
			this.flyAhead(dt);
		} else {
			const input = {
				direction: this.getDirection(0, 0),
				isRunning: this.isPressed("fast"),
				isJumping: this.isPressed("up")
			};
			this.walker.walk(this.position, input, dt);
		}

		this.map.viewer.camera.setView({
			destination: this.position,
			orientation: { heading: this.heading, pitch: this.pitch, roll: 0 }
		});
	}

	/** Direction the keys ask for, at most 1 long. Two keys at once aren't faster than one. */
	private getDirection(pitch: number, climb: number): Cesium.Cartesian3 {
		const ahead = this.axis("forward", "back");
		const aside = this.axis("right", "left");
		const direction = new Cesium.Cartesian3(
			ahead * Math.sin(this.heading) * Math.cos(pitch) + aside * Math.cos(this.heading),
			ahead * Math.cos(this.heading) * Math.cos(pitch) - aside * Math.sin(this.heading),
			ahead * Math.sin(pitch) + climb
		);
		const length = Cesium.Cartesian3.magnitude(direction);
		return Cesium.Cartesian3.divideByScalar(direction, Math.max(length, 1), direction);
	}

	private flyAhead(dt: number): void {
		const direction = this.getDirection(this.pitch, this.axis("up", "down"));
		const speed =
			Math.min(FLY_SPEED + FLY_SPEED_PER_METER * this.heightAboveGround, MAX_FLY_SPEED) *
			this.speedFactor *
			(this.isPressed("fast") ? FLY_BOOST_FACTOR : 1);
		const wanted = Cesium.Cartesian3.multiplyByScalar(direction, speed, direction);
		Cesium.Cartesian3.lerp(this.velocity, wanted, easing(FLY_RESPONSE, dt), this.velocity);

		const frame = Cesium.Transforms.eastNorthUpToFixedFrame(this.position);
		const step = Cesium.Cartesian3.multiplyByScalar(this.velocity, dt, new Cesium.Cartesian3());
		Cesium.Matrix4.multiplyByPoint(frame, step, this.position);

		const eyes = Cesium.Cartographic.fromCartesian(this.position);
		const ground = this.terrain.getHeight(this.position);
		if (ground === undefined) return; // the terrain is still loading
		if (eyes.height < ground + EYE_HEIGHT) {
			eyes.height = ground + EYE_HEIGHT;
			this.velocity.z = Math.max(this.velocity.z, 0);
			Cesium.Cartographic.toCartesian(eyes, undefined, this.position);
		}
		// Eased, or the speed would follow every building pit and hilltop
		const change = eyes.height - ground - this.heightAboveGround;
		this.heightAboveGround += change * easing(HEIGHT_RESPONSE, dt);
	}
}
