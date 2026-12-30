import * as Cesium from "cesium";
import type { Capsule } from "./collision";
import { easing } from "./easing";
import type { SolidWorld } from "./solid-world";

export const EYE_HEIGHT = 1.7; // m above the ground
const STEP_HEIGHT = 0.45; // m, a kerb or a stair is stepped onto, anything higher is a wall
const BODY: Capsule = { radius: 0.3, bottom: STEP_HEIGHT, top: 1.8 };

export const WALK_SPEED = 4; // m/s, brisk because a map is large
const MIN_WALK_SPEED = 1; // m/s
const MAX_WALK_SPEED = 7; // m/s, tested up to here
const RUN_FACTOR = 2.5;
const JUMP_SPEED = 6; // m/s, a jump of about 1.2 m
const GRAVITY = 15; // m/s², more than the real 9.8 so a jump doesn't feel like floating
const MAX_FALL_SPEED = 50; // m/s

const RESPONSE = 12; // 1/s, how fast the speed follows the keys
const AIR_RESPONSE = 3; // little to push off against during a jump
const FLOOR_FOLLOW = 15; // 1/s, how fast the eyes follow bumps and stairs
const MAX_LAG = 0.15; // m the feet may be below the floor, or running up the stairs ends against a step
const LEDGE_HEIGHT = 0.5; // m, a larger drop is a fall
const PHYSICS_STEP = 1 / 120; // s, short enough to never pass through a wall

const FITS = 0.01; // m in a wall that is still fine
const ROUNDING = 1e-6; // m, moving along below a low ceiling is not going deeper into it

const TRAIL_STEP = 2; // m between the spots to return to
const TRAIL_LENGTH = 50;
const BOTTOMLESS = 100; // m below the last spot, there is no floor here

export interface WalkInput {
	/** Horizontal, x east, y north, at most 1 long */
	direction: Cesium.Cartesian3;
	isRunning: boolean;
	isJumping: boolean;
}

/**
 * Someone who walks, jumps and falls through a SolidWorld. Positions are those of the eyes in
 * world coordinates, the steps in between are taken with the feet in the local frame of the world.
 */
export class Walker {
	/** m/s, x east, y north, z up */
	private readonly velocity = new Cesium.Cartesian3();
	private onFloor = true;
	private depthInWall = 0;
	/** Where the user walked, the last one is the most recent */
	private trail: Array<Cesium.Cartesian3> = [];

	private readonly walkSpeed: number;

	constructor(
		private readonly world: SolidWorld,
		walkSpeed = WALK_SPEED
	) {
		this.walkSpeed = Cesium.Math.clamp(walkSpeed, MIN_WALK_SPEED, MAX_WALK_SPEED);
	}

	/** Begins a new walk at a position, on the floor or in the air. */
	public start(eyes: Cesium.Cartesian3, onFloor: boolean): void {
		this.trail = [Cesium.Cartesian3.clone(eyes)];
		this.standStill();
		this.onFloor = onFloor;
	}

	/** Moves the eyes one frame further. */
	public walk(eyes: Cesium.Cartesian3, input: WalkInput, dt: number): void {
		this.world.update(eyes);
		const feet = this.toFeet(eyes);

		const steps = Math.ceil(dt / PHYSICS_STEP);
		for (let i = 0; i < steps; i++) this.step(feet, input, dt / steps);

		this.toEyes(feet, eyes);
		if (this.isLost(feet)) this.goBack(eyes);
		else this.rememberSpot(eyes);
	}

	/** A way out of any place the user got into: back along the way they came, a bit further each time. */
	public goBack(eyes: Cesium.Cartesian3): void {
		const isHere = (spot: Cesium.Cartesian3) =>
			Cesium.Cartesian3.distance(spot, eyes) < TRAIL_STEP / 2;
		while (this.trail.length > 1 && isHere(this.trail[this.trail.length - 1])) this.trail.pop();

		Cesium.Cartesian3.clone(this.trail[this.trail.length - 1], eyes);
		this.standStill();
	}

	/**
	 * Where the eyes end up after pointing at a position: on that floor, or in front of that wall.
	 *
	 * @param from The side of the wall to stand on
	 */
	public findStandingSpot(target: Cesium.Cartesian3, from: Cesium.Cartesian3): Cesium.Cartesian3 {
		this.world.update(target, true);
		const feet = this.world.toLocal(target);

		const isOnFloor = (this.world.getFloor(feet, STEP_HEIGHT) ?? -Infinity) >= -STEP_HEIGHT;
		const back = this.world.toLocal(from);
		const distance = Math.hypot(back.x, back.y);
		if (!isOnFloor && distance > 1) {
			feet.x += (back.x / distance) * 2 * BODY.radius;
			feet.y += (back.y / distance) * 2 * BODY.radius;
		}

		feet.z = this.getSolidFloor(feet) ?? feet.z;
		for (let i = 0; i < 10; i++) this.world.pushOut(feet, new Cesium.Cartesian3(), BODY, true);
		return this.toEyes(feet);
	}

	/** Where the eyes are after falling straight down, undefined when there is no floor. */
	public findSpotBelow(eyes: Cesium.Cartesian3): Cesium.Cartesian3 | undefined {
		this.world.update(eyes, true);
		const feet = this.toFeet(eyes);
		const floor = this.getSolidFloor(feet);
		if (floor === undefined) return undefined;
		feet.z = floor;
		return this.toEyes(feet);
	}

	private step(feet: Cesium.Cartesian3, input: WalkInput, dt: number): void {
		this.steer(input, dt);

		const { velocity } = this;
		const wasInside = this.world.isInsideBuilding(feet, STEP_HEIGHT);
		const { x, y } = feet;
		feet.x += velocity.x * dt;
		feet.y += velocity.y * dt;
		feet.z += velocity.z * dt;

		const depth = this.world.pushOut(feet, velocity, BODY, this.onFloor);
		if (!wasInside && depth > FITS && depth > this.depthInWall + ROUNDING) {
			// Doesn't fit here, such as in a narrow gap or under a low ceiling
			feet.x = x;
			feet.y = y;
			velocity.x = 0;
			velocity.y = 0;
			// Measured again, or a wall that just finished loading here would block every direction
			this.depthInWall = this.world.pushOut(feet, velocity, BODY, this.onFloor);
		} else {
			this.depthInWall = depth;
		}

		this.followFloor(feet, dt);
	}

	/** Brings the velocity towards what the keys ask for. */
	private steer({ direction, isRunning, isJumping }: WalkInput, dt: number): void {
		const { velocity } = this;
		const speed = this.walkSpeed * (isRunning ? RUN_FACTOR : 1);
		const share = easing(this.onFloor ? RESPONSE : AIR_RESPONSE, dt);
		velocity.x += (direction.x * speed - velocity.x) * share;
		velocity.y += (direction.y * speed - velocity.y) * share;

		if (this.onFloor && isJumping) {
			velocity.z = JUMP_SPEED;
			this.onFloor = false;
		} else if (!this.onFloor) {
			velocity.z = Math.max(velocity.z - GRAVITY * dt, -MAX_FALL_SPEED);
		}
	}

	private followFloor(feet: Cesium.Cartesian3, dt: number): void {
		const floor = this.world.getFloor(feet, STEP_HEIGHT);
		if (floor === undefined) return; // the terrain is still loading, keep the height

		const drop = feet.z - floor;
		if (this.onFloor && drop < LEDGE_HEIGHT) {
			feet.z = Math.max(feet.z - drop * easing(FLOOR_FOLLOW, dt), floor - MAX_LAG);
		} else if (drop <= 0) {
			feet.z = floor;
			if (this.velocity.z <= 0) {
				this.velocity.z = 0;
				this.onFloor = true;
			}
		} else {
			this.onFloor = false;
		}
	}

	/** Fell into a hole in the terrain, far below where the walk was */
	private isLost(feet: Cesium.Cartesian3): boolean {
		const lastFeet = this.toFeet(this.trail[this.trail.length - 1]);
		return feet.z < lastFeet.z - BOTTOMLESS && this.world.getFloor(feet, 0) === -Infinity;
	}

	private rememberSpot(eyes: Cesium.Cartesian3): void {
		if (!this.onFloor || this.depthInWall > FITS) return;
		const last = this.trail[this.trail.length - 1];
		if (Cesium.Cartesian3.distance(last, eyes) < TRAIL_STEP) return;

		this.trail.push(Cesium.Cartesian3.clone(eyes));
		if (this.trail.length > TRAIL_LENGTH) this.trail.shift();
	}

	private standStill(): void {
		Cesium.Cartesian3.clone(Cesium.Cartesian3.ZERO, this.velocity);
		this.onFloor = true;
		this.depthInWall = 0;
	}

	private getSolidFloor(feet: Cesium.Cartesian3): number | undefined {
		const floor = this.world.getFloor(feet, STEP_HEIGHT);
		return floor === -Infinity ? undefined : floor;
	}

	private toFeet(eyes: Cesium.Cartesian3): Cesium.Cartesian3 {
		const feet = this.world.toLocal(eyes);
		feet.z -= EYE_HEIGHT;
		return feet;
	}

	private toEyes(feet: Cesium.Cartesian3, result?: Cesium.Cartesian3): Cesium.Cartesian3 {
		return this.world.toWorld(new Cesium.Cartesian3(feet.x, feet.y, feet.z + EYE_HEIGHT), result);
	}
}
