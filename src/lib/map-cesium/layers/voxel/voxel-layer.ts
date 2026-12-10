import { writable, type Writable, get, type Unsubscriber } from "svelte/store";
import * as Cesium from "cesium";
import { CesiumLayer } from "../cesium-layer";
import { CustomLayerControl } from "$lib/map-core/custom-layer-control";
import type { LayerConfig } from "$lib/map-core/layer-config";
import { notifications } from "$lib/map-core/notifications/notifications";
import { Notification } from "$lib/map-core/notifications/notification";
import { NotificationType } from "$lib/map-core/notifications/notification-type";
import type { Map as CesiumMap } from "../../map";
import { getCameraPositionFromBoundingSphere } from "../../utils/layer-utils";
import {
	resolveProperties,
	type ResolvedVoxelProperty,
	type VoxelPropertyConfig,
	voxelSchema
} from "./voxel-legend";
import { DepthScale } from "../../depth-scale";
import {
	type ExaggerationFactors,
	appliesSubsurfaceExaggeration,
	formatDatumHeight,
	fromRenderedHeight,
	toRenderedHeight,
	toSubsurfaceHeight
} from "../../subsurface-exaggeration";
import { VoxelClipSlider } from "./voxel-clip-slider";
import { VoxelCrossSection } from "./cross-section/voxel-cross-section";
import type { Vertex } from "./cross-section/line";
import {
	type CellGrid,
	curtainExtent,
	curtainShaderParts,
	curtainTip,
	leafCellGrid
} from "./cross-section/curtain-shader";
import { buildCategoricalShader, opacityToAlpha, packHiddenMask } from "./voxel-shader";

import LayerControlVoxel from "$lib/components/layer-controls/LayerControlVoxel/LayerControlVoxel.svelte";
import LayerControlVoxelClip from "$lib/components/layer-controls/LayerControlVoxelClip/LayerControlVoxelClip.svelte";

export type VoxelLayerSettings = {
	url: string;
	defaultProperty?: string;
	properties: Array<VoxelPropertyConfig>;
	/** Per-face shading so the relief of the voxel surface is visible. */
	shading?: boolean;
	/** Pixels of error before a tile is refined into its children; higher
	 * draws coarser levels. No effect on a single-tile dataset. */
	screenSpaceError?: number;
	/** Lets the user draw a line to cut the voxels to a vertical cross-section along it. */
	crossSection?: boolean;
};

export type ClipRange = { x: [number, number]; y: [number, number]; z: [number, number] };

const DEFAULT_CLIP_RANGE: ClipRange = { x: [0, 1], y: [0, 1], z: [0, 1] };

/** Default cross-section curtain thickness in metres, two GeoTOP cells */
export const DEFAULT_CURTAIN_THICKNESS = 200;

/** Screen space error while there is a curtain: a quarter of Cesium's default
 * of 4, so the finest tiles load from about four times as far. */
const CURTAIN_SCREEN_SPACE_ERROR = 1;

export class VoxelLayer extends CesiumLayer<Cesium.VoxelPrimitive> {
	public selectedProperty: Writable<string>;
	public resolvedProperties: Writable<Array<ResolvedVoxelProperty>>;
	public hiddenValues: Writable<Map<string, Set<number>>>;
	public clipping: Writable<ClipRange>;
	/** Per-face Lambert shading on/off. Bridged to the u_shading uniform. */
	public shading: Writable<boolean>;
	/** Whether the layer control offers a shading toggle: only when the config sets `shading`. */
	public readonly shadingToggleable: boolean;
	public clipSlider: VoxelClipSlider | null = null;
	/** Width of the cross-section curtain in metres. Bridged to the u_curtainHalfWidth uniform. */
	public curtainThickness: Writable<number>;
	public crossSection: VoxelCrossSection | null = null;
	private bounds: { min: Cesium.Cartesian3; max: Cesium.Cartesian3 } | null = null;
	private depthScale: DepthScale | null = null;
	private cellGrid: CellGrid | null = null;
	private unsubscribers: Array<Unsubscriber> = [];
	/** Whether this voxel dataset sits below the surface and so follows the
	 * subsurface exaggeration slider. Above-surface voxels stay at true scale. */
	private isSubsurface: boolean = false;

	constructor(map: CesiumMap, config: LayerConfig) {
		super(map, config);

		const settings = this.settings;
		const initial = settings.defaultProperty ?? settings.properties[0]?.name;

		if (!initial) {
			throw new Error(`VoxelLayer "${config.title}": no properties configured`);
		}

		this.isSubsurface = appliesSubsurfaceExaggeration(config);
		this.selectedProperty = writable(initial);
		this.resolvedProperties = writable<Array<ResolvedVoxelProperty>>([]);
		this.hiddenValues = writable(new Map());
		this.clipping = writable({ ...DEFAULT_CLIP_RANGE });
		this.shading = writable(settings.shading ?? false);
		this.shadingToggleable = settings.shading !== undefined;
		this.curtainThickness = writable(DEFAULT_CURTAIN_THICKNESS);
		this.createLayer();
		this.unsubscribers.push(
			this.selectedProperty.subscribe(() => this.rebuildShader()),
			this.shading.subscribe((on) => {
				this.source?.customShader?.setUniform("u_shading", on ? 1.0 : 0.0);
				this.map.refresh();
			}),
			// The thickness is a uniform, so its slider never recompiles the shader.
			this.curtainThickness.subscribe((meters) => {
				this.source?.customShader?.setUniform("u_curtainHalfWidth", meters / 2);
				// The curtain's clip box and tip depend on the thickness
				this.applyClipping();
				this.placeDepthScale();
				this.map.refresh();
			})
		);
	}

	public toggleHidden(propName: string, value: number): void {
		const hidden = get(this.hiddenValues).get(propName)?.has(value) ?? false;
		this.setHidden(propName, [value], !hidden);
	}

	/** Hides or shows several values at once, e.g. a legend group. */
	public setHidden(propName: string, values: Array<number>, hidden: boolean): void {
		const updated = new Set(get(this.hiddenValues).get(propName) ?? []);

		for (const value of values) {
			if (hidden) {
				updated.add(value);
			} else {
				updated.delete(value);
			}
		}

		this.replaceHidden(propName, updated);
	}

	/** Hides every value of the property except these. */
	public showOnly(propName: string, values: Array<number>): void {
		const property = get(this.resolvedProperties).find((p) => p.name === propName);
		const others = (property?.categories ?? []).map((c) => c.value).filter((v) => !values.includes(v));

		this.replaceHidden(propName, new Set(others));
	}

	public showAll(propName: string): void {
		this.replaceHidden(propName, new Set());
	}

	private replaceHidden(propName: string, hidden: Set<number>): void {
		this.hiddenValues.update((m) => new Map(m).set(propName, hidden));

		// Only the visible property's mask needs updating
		if (propName === get(this.selectedProperty)) {
			const mask = packHiddenMask(get(this.hiddenValues).get(propName));
			this.source?.customShader?.setUniform("u_hiddenMask", mask);
			this.map.refresh();
		}
	}

	/** Set the normalised [0,1] clip window for one axis and slice the voxels. */
	public setClip(axis: keyof ClipRange, range: [number, number]): void {
		this.clipping.update((c) => ({ ...c, [axis]: range }));
		this.applyClipping();
	}

	public resetClip(): void {
		this.clipping.set({ ...DEFAULT_CLIP_RANGE });
		this.applyClipping();
	}

	/**
	 * Maps the normalised clip window onto the primitive's clipping bounds.
	 * Bounds are in provider space (x = lon, y = lat, z = height), so x/y slice
	 * horizontally and z slices vertically. At an axis extreme we hand Cesium
	 * ±Infinity so that side stays fully open rather than clamping to the bound.
	 *
	 * The z axis uses the exaggerated bounds.
	 * Normalised t values need no conversion since the stretch is linear.
	 */
	private applyClipping(): void {
		if (!this.source || !this.bounds) {
			return;
		}

		const { min, max } = this.bounds;
		const c = get(this.clipping);
		// Only ellipsoid tilesets have a cell grid, and only their bounds are lon/lat like the curtain's extent.
		const curtain = this.cellGrid
			? curtainExtent(this.curtainLine, get(this.curtainThickness) / 2, this.cellGrid)
			: null;

		const clipLo = (t: number, lo: number, hi: number) =>
			t <= 0.001 ? -Infinity : lo + t * (hi - lo);

		const clipHi = (t: number, lo: number, hi: number) =>
			t >= 0.999 ? Infinity : lo + t * (hi - lo);

		this.source.minClippingBounds = new Cesium.Cartesian3(
			Math.max(clipLo(c.x[0], min.x, max.x), curtain?.west ?? -Infinity),
			Math.max(clipLo(c.y[0], min.y, max.y), curtain?.south ?? -Infinity),
			clipLo(c.z[0], this.stretchZ(min.z), this.stretchZ(max.z))
		);

		this.source.maxClippingBounds = new Cesium.Cartesian3(
			Math.min(clipHi(c.x[1], min.x, max.x), curtain?.east ?? Infinity),
			Math.min(clipHi(c.y[1], min.y, max.y), curtain?.north ?? Infinity),
			clipHi(c.z[1], this.stretchZ(min.z), this.stretchZ(max.z))
		);

		this.map.refresh();
	}

	/**
	 * Stretches the shape's z bounds about datum 0; the data fills the shape so it
	 * follows. Cesium adds the scene-wide exaggeration itself.
	 */
	private applyExaggeration(): void {
		if (!this.source || !this.bounds) {
			return;
		}

		const { min, max } = this.bounds;

		this.source.minBounds = new Cesium.Cartesian3(min.x, min.y, this.stretchZ(min.z));
		this.source.maxBounds = new Cesium.Cartesian3(max.x, max.y, this.stretchZ(max.z));
		this.applyClipping();
	}

	/** No subsurface stretch unless the layer is flagged subsurface */
	private get factors(): ExaggerationFactors {
		const factors = get(this.map.options.exaggeration);

		return this.isSubsurface ? factors : { ...factors, subsurface: 1 };
	}

	/** Provider height to shape space (subsurface stretch only) */
	private stretchZ(z: number): number {
		return toSubsurfaceHeight(z, this.factors);
	}

	/** Provider height to rendered height, with this layer's factors */
	public toRenderedHeight(z: number): number {
		return toRenderedHeight(z, this.factors);
	}

	/** Inverse of {@link toRenderedHeight} */
	public fromRenderedHeight(rendered: number): number {
		return fromRenderedHeight(rendered, this.factors);
	}

	/** Unexaggerated provider height at normalised z position `t`, null until the bounds are loaded */
	private heightAt(t: number): number | null {
		if (!this.bounds) {
			return null;
		}

		const { min, max } = this.bounds;

		return min.z + t * (max.z - min.z);
	}

	/**
	 * Height at normalised z position `t` relative to the vertical datum, e.g.
	 * "-12.5m NAP"; null until the bounds are loaded. Provider heights are
	 * ellipsoidal, the datum offset is the ellipsoidal height of its 0.
	 */
	public datumLabelAt(t: number): string | null {
		const height = this.heightAt(t);

		if (height === null) {
			return null;
		}

		const datum = get(this.map.options.verticalDatum);

		return formatDatumHeight(height - datum.offset, datum);
	}

	private get settings(): VoxelLayerSettings {
		return this.config.settings as VoxelLayerSettings;
	}

	public addToMap(): void {
		this.map.viewer.scene.primitives.add(this.source);

		if (get(this.visible)) {
			this.show();
		} else {
			this.hide();
		}
	}

	public removeFromMap(): void {
		// Unsubscribed first, so clearing the line doesn't rebuild the shader,
		// and before the primitive goes, since removing it destroys it.
		for (const unsubscribe of this.unsubscribers) {
			unsubscribe();
		}
		this.unsubscribers = [];

		this.crossSection?.destroy();
		this.crossSection = null;

		const index = this.getPrimitiveIndex();

		if (index !== -1) {
			const p = this.map.viewer.scene.primitives.get(index);
			this.map.viewer.scene.primitives.remove(p);
		} else {
			this.map.viewer.scene.primitives.remove(this.source);
		}

		this.depthScale?.removeFromScene();
		this.depthScale = null;

		// Drop FXAA suppression so removing this layer restores user setting.
		this.map.options.setFxaaSuppressed(this.config.id.toString(), false);

	}

	public show(): void {
		this.setShown(true);
	}

	public hide(): void {
		this.setShown(false);
	}

	private setShown(value: boolean): void {
		if (!this.source) {
			return;
		}

		this.source.show = value;
		this.depthScale?.setVisible(value);
		this.crossSection?.setShown(value);
		// FXAA tanks performance with voxel layers so disable it while any voxel layer is visible
		this.map.options.setFxaaSuppressed(this.config.id.toString(), value);
		this.map.refresh();
	}

	public opacityChanged(opacity: number): void {
		if (!this.source) {
			return;
		}

		const alpha = opacityToAlpha(opacity);
		this.source.customShader?.setUniform("u_alpha", alpha);
		this.map.refresh();
	}

	private async createLayer(): Promise<void> {
		try {
			const provider = await Cesium.Cesium3DTilesVoxelProvider.fromUrl(this.settings.url);

			if (!get(this.config.added)) {
				return; // layer was removed while loading
			}

			this.resolvedProperties.set(resolveProperties(this.settings.properties, voxelSchema(provider), provider.className));
			this.cellGrid = leafCellGrid(provider);

			const primitive = new Cesium.VoxelPrimitive({ provider });

			primitive.nearestSampling = true;
			primitive.depthTest = true;

			if (this.settings.screenSpaceError !== undefined) {
				primitive.screenSpaceError = this.settings.screenSpaceError;
			}

			this.source = primitive;
			const baseScreenSpaceError = primitive.screenSpaceError;

			// Opt-in, so existing configs keep their UI
			if (this.settings.crossSection) {
				this.crossSection = new VoxelCrossSection(this.map);
				this.crossSection.setShown(get(this.visible));
				// The line has no fixed length, so it is baked into the GLSL: a new
				// line recompiles once.
				this.unsubscribers.push(
					this.crossSection.committed.subscribe((line) => {
						// Finer tiles from further out while there is a curtain, so it
						// shows the data's own cells rather than a coarser level's.
						primitive.screenSpaceError =
							line && line.length > 1
								? Math.min(baseScreenSpaceError, CURTAIN_SCREEN_SPACE_ERROR)
								: baseScreenSpaceError;
						this.rebuildShader();
						this.applyClipping();
						this.placeDepthScale();
					})
				);
			}

			const { minBounds, maxBounds } = provider;
			const bounds = minBounds && maxBounds ? { min: minBounds, max: maxBounds } : null;

			// Before the controls are added, so the z slider can show heights from the start
			this.bounds = bounds;

			const control = new CustomLayerControl();
			control.component = LayerControlVoxel;
			control.props = { layer: this };
			this.addCustomControl(control);

			this.rebuildShader();

			if (!this.config.cameraPosition && primitive.boundingSphere) {
				this.config.cameraPosition = getCameraPositionFromBoundingSphere(primitive.boundingSphere);
			}

			if (bounds) {
				const { min: minBounds, max: maxBounds } = bounds;
				const east = maxBounds.x; // lon
				const nsMiddle = (minBounds.y + maxBounds.y) / 2; // lat

				// Above-surface voxels get no depth scale and no stretch
				if (this.isSubsurface) {
					// Provider bounds are ellipsoidal, the scale takes datum heights
					const { offset } = get(this.map.options.verticalDatum);
					this.depthScale = new DepthScale(
						this.map,
						east,
						nsMiddle,
						maxBounds.z - offset,
						minBounds.z - offset
					);
					this.depthScale.addToScene();
					this.depthScale.setVisible(get(this.visible));

					this.unsubscribers.push(
						this.map.options.exaggeration.subscribe(() => this.applyExaggeration())
					);
				}

				this.clipSlider = new VoxelClipSlider(this, this.map, bounds);
				const clipControl = new CustomLayerControl();
				clipControl.component = LayerControlVoxelClip;
				clipControl.props = { clipSlider: this.clipSlider };
				this.addCustomControl(clipControl);

				this.unsubscribers.push(this.clipping.subscribe(() => this.placeDepthScale()));
			}

			this.map.refresh();
		} catch (error) {
			const notification = new Notification(
				NotificationType.ERROR,
				"Error",
				`Unable to add layer ${this.config.title}, see log for more information`,
				5000,
				true,
				true
			);
			notification.error = error instanceof Error ? error : new Error(String(error));
			notifications.send(notification);
			this.config.added.set(false);
		}
	}

	public rebuildShader(): void {
		if (!this.source) {
			return;
		}

		const propName = get(this.selectedProperty);
		const property = get(this.resolvedProperties).find((prop) => prop.name === propName);

		if (!property) {
			return;
		}

		// only categorical shaders are supported for now
		this.source.customShader = buildCategoricalShader({
			property,
			alpha: opacityToAlpha(get(this.opacity)),
			hiddenMask: packHiddenMask(get(this.hiddenValues).get(property.name)),
			shading: get(this.shading),
			curtainHalfWidth: get(this.curtainThickness) / 2,
			curtain: curtainShaderParts(this.curtainLine, this.cellGrid)
		});
		this.map.refresh();
	}

	/**
	 * At the tip of the cross-section's curtain while there is one. Otherwise
	 * on the volume's visible east face when clipped E-W, and at its N-S
	 * midpoint until a N-S clip crosses it, then on the crossing face, so the
	 * scale stays on the visible volume.
	 */
	private placeDepthScale(): void {
		if (!this.depthScale || !this.bounds) {
			return;
		}

		const tip = curtainTip(this.curtainLine, get(this.curtainThickness) / 2, this.cellGrid);

		if (tip) {
			this.depthScale.setPosition(tip.longitude, tip.latitude);
			return;
		}

		const { min, max } = this.bounds;
		const c = get(this.clipping);
		const east = min.x + c.x[1] * (max.x - min.x);
		const latSpan = max.y - min.y;
		const southFace = min.y + c.y[0] * latSpan;
		const northFace = min.y + c.y[1] * latSpan;
		const nsMiddle = (min.y + max.y) / 2;

		this.depthScale.setPosition(east, Math.min(Math.max(nsMiddle, southFace), northFace));
	}

	/** The cross-section line, or undefined for the full volume. */
	private get curtainLine(): ReadonlyArray<Vertex> | undefined {
		return this.crossSection ? get(this.crossSection.committed) : undefined;
	}
}
