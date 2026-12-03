<script context="module" lang="ts">
	// Enabling unblocks every tool, so only undo a block a voxel control set:
	// otherwise mounting one would lift another tool's block. Shared by all
	// voxel controls, since any of their lines can hold it.
	let blocking = false;
</script>

<script lang="ts">
	import { RadioButtonGroup, RadioButton, Button, InlineNotification, Slider, Toggle } from "carbon-components-svelte";
	import { getContext, onDestroy } from "svelte";
	import { get } from "svelte/store";
	import { _ } from "svelte-i18n";
	import RangeSlider from "./RangeSlider.svelte";
	import type { VoxelLayer } from "$lib/map-cesium/layers/voxel/voxel-layer";
	import { activeCrossSection } from "$lib/map-cesium/layers/voxel/cross-section/voxel-cross-section";

	export let layer: VoxelLayer;

	const { disableInteractionFromOtherTools, enableInteractionsFromOtherTools } =
		getContext<any>("mapTools");
	// Blocks every tool not named this, so feature info stays quiet while the
	// clicks are drawing the line, as the measure tool does.
	const INTERACTION_ID = "voxel-cross-section";

	$: selected = layer.selectedProperty;
	$: properties = layer.resolvedProperties;
	$: hiddenValues = layer.hiddenValues;
	$: clipping = layer.clipping;
	$: visible = layer.visible;
	$: shading = layer.shading;
	$: crossSection = layer.crossSection;
	$: lineMode = crossSection?.mode;
	$: curtainThickness = layer.curtainThickness;
	$: terrainProvider = layer.map.options.selectedTerrainProvider;
	// Without terrain the globe is the ellipsoid, which for NL is ~44m off the
	// vertical datum, so the voxels appear to float
	$: noTerrain = !$terrainProvider?.url;
	$: activeProp = $properties.find((p) => p.name === $selected);
	$: hiddenForProp = $hiddenValues.get($selected) ?? new Set();
	$: isClipped =
		$clipping.x[0] > 0 ||
		$clipping.x[1] < 1 ||
		$clipping.y[0] > 0 ||
		$clipping.y[1] < 1 ||
		$clipping.z[0] > 0 ||
		$clipping.z[1] < 1;

	$: setBlocking($activeCrossSection !== null);

	function setBlocking(on: boolean) {
		if (on && !blocking) {
			disableInteractionFromOtherTools(INTERACTION_ID);
		} else if (!on && blocking) {
			enableInteractionsFromOtherTools();
		}
		blocking = on;
	}

	// The line lives on the layer but the block on the controls: closing the
	// panel mid-draw finishes the line, so both end together.
	onDestroy(() => {
		crossSection?.done();
		setBlocking(get(activeCrossSection) !== null);
	});

	const asPercent = (v: number) => `${Math.round(v * 100)}%`;

	const asDatumHeight = (t: number) => layer.datumLabelAt(t) ?? asPercent(t);
</script>

{#if layer && $properties.length}
	<div class="wrapper">
		{#if noTerrain}
			<InlineNotification
				kind="warning"
				lowContrast
				hideCloseButton
				subtitle={$_("tools.voxel.terrainHint")}
			/>
		{/if}

		<div class="label-01 label">{$_("tools.voxel.property")}</div>

		<RadioButtonGroup orientation="vertical" bind:selected={$selected}>
			{#each $properties as prop (prop.name)}
				<RadioButton labelText={prop.label} value={prop.name} />
			{/each}
		</RadioButtonGroup>

		{#if activeProp}
			<div class="legend">
				<div class="label-01 label">{$_("tools.voxel.legend")}</div>

				{#each activeProp.categories as category (category.value)}
					{@const hidden = hiddenForProp.has(category.value)}
					<div class="legend-entry" data-hidden={hidden}>
						<button
							type="button"
							class="legend-rect"
							style="background-color: rgb({category.color[0]}, {category.color[1]}, {category
								.color[2]});"
							aria-pressed={hidden}
							on:click={() => layer.toggleHidden($selected, category.value)}
						/>

						<div class="legend-label">{category.label}</div>
					</div>
				{/each}
			</div>
		{/if}

		{#if layer.shadingToggleable}
			<div class="shading">
				<div class="label-01 label">{$_("tools.voxel.shading")}</div>
				<Toggle
					bind:toggled={$shading}
					labelText={$_("tools.voxel.shading")}
					hideLabel={true}
					labelA={$_("general.off")}
					labelB={$_("general.on")}
				/>
			</div>
		{/if}

		<div class="slicing">
			<div class="label-01 label">{$_("tools.voxel.slicing")}</div>

			<RangeSlider
				label={$_("tools.voxel.westEast")}
				value={$clipping.x}
				format={asPercent}
				on:change={(e) => layer.setClip("x", e.detail)}
			/>

			<RangeSlider
				label={$_("tools.voxel.southNorth")}
				value={$clipping.y}
				format={asPercent}
				on:change={(e) => layer.setClip("y", e.detail)}
			/>

			<RangeSlider
				label={$_("tools.voxel.bottomTop")}
				value={$clipping.z}
				format={asDatumHeight}
				on:change={(e) => layer.setClip("z", e.detail)}
			/>

			<Button kind="ghost" size="small" disabled={!isClipped} on:click={() => layer.resetClip()}>
				{$_("tools.voxel.resetSlicing")}
			</Button>
		</div>

		{#if crossSection}
			<div class="cross-section">
				<div class="label-01 label">{$_("tools.voxel.crossSection")}</div>

				{#if !$visible}
					<p class="hint">{$_("tools.voxel.hiddenHint")}</p>
				{/if}

				{#if $lineMode === "empty"}
					<Button kind="ghost" size="small" disabled={!$visible} on:click={() => crossSection?.draw()}>
						{$_("tools.voxel.drawLine")}
					</Button>
				{:else if $lineMode === "drawing"}
					<p class="hint">{$_("tools.voxel.drawHint")}</p>
					<div class="buttons">
						<Button kind="ghost" size="small" on:click={() => crossSection?.done()}>
							{$_("tools.voxel.finishLine")}
						</Button>
						<Button kind="ghost" size="small" on:click={() => crossSection?.clear()}>
							{$_("tools.voxel.cancelLine")}
						</Button>
					</div>
				{:else}
					{#if $lineMode === "editing"}
						<p class="hint">{$_("tools.voxel.editHint")}</p>
					{/if}
					<div class="buttons">
						{#if $lineMode === "editing"}
							<Button kind="ghost" size="small" on:click={() => crossSection?.done()}>
								{$_("tools.voxel.finishEditing")}
							</Button>
						{:else}
							<Button kind="ghost" size="small" disabled={!$visible} on:click={() => crossSection?.edit()}>
								{$_("tools.voxel.editLine")}
							</Button>
						{/if}
						<Button kind="ghost" size="small" on:click={() => crossSection?.clear()}>
							{$_("tools.voxel.clearLine")}
						</Button>
					</div>

					<Slider
						labelText={$_("tools.voxel.thickness")}
						bind:value={$curtainThickness}
						min={100}
						max={2000}
						step={50}
						fullWidth
					/>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.wrapper {
		padding-bottom: var(--cds-spacing-02);
	}

	.label {
		padding-bottom: var(--cds-spacing-02);
	}

	.legend {
		position: relative;
		padding-top: var(--cds-spacing-05);
	}

	.shading {
		padding-top: var(--cds-spacing-05);
	}

	.slicing {
		padding-top: var(--cds-spacing-05);
		display: flex;
		flex-direction: column;
		row-gap: var(--cds-spacing-05);
	}

	.cross-section {
		padding-top: var(--cds-spacing-05);
		display: flex;
		flex-direction: column;
		row-gap: var(--cds-spacing-03);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
	}

	.hint {
		font-size: 0.75rem;
		line-height: 1.2;
		color: var(--tosti-color-text-primary);
	}

	.legend-entry {
		width: 100%;
		padding: 2px;
		color: var(--tosti-color-text-primary);
		font-weight: 400;
		display: flex;
		align-items: center;
	}

	.legend-rect {
		height: 15px;
		width: 25px;
		border: 1px solid black;
		margin-right: 0.5rem;
		flex-shrink: 0;
		padding: 0;
		cursor: pointer;
	}

	.legend-entry[data-hidden="true"] .legend-rect {
		opacity: 0.25;
	}

	.legend-entry[data-hidden="true"] .legend-label {
		opacity: 0.5;
		text-decoration: line-through;
	}

	.legend-label {
		font-size: 0.75rem;
		line-height: 1.1;
	}
</style>
