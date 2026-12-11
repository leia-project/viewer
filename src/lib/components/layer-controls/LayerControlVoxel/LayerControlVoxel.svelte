<script lang="ts">
	import { RadioButtonGroup, RadioButton, Button, InlineNotification, Toggle } from "carbon-components-svelte";
	import { Reset } from "carbon-icons-svelte";
	import { _ } from "svelte-i18n";
	import RangeSlider from "./RangeSlider.svelte";
	import VoxelLegendTree from "./VoxelLegendTree.svelte";
	import type { VoxelLayer } from "$lib/map-cesium/layers/voxel/voxel-layer";

	export let layer: VoxelLayer;

	$: selected = layer.selectedProperty;
	$: properties = layer.resolvedProperties;
	$: hiddenValues = layer.hiddenValues;
	$: clipping = layer.clipping;
	$: shading = layer.shading;
	$: terrainProvider = layer.map.options.selectedTerrainProvider;
	// Without terrain the globe is the ellipsoid, which for NL is ~44m off the
	// vertical datum, so the voxels appear to float
	$: noTerrain = !$terrainProvider?.url;
	$: activeProp = $properties.find((p) => p.name === $selected);
	$: hiddenForProp = $hiddenValues.get($selected) ?? new Set<number>();
	$: isClipped =
		$clipping.x[0] > 0 ||
		$clipping.x[1] < 1 ||
		$clipping.y[0] > 0 ||
		$clipping.y[1] < 1 ||
		$clipping.z[0] > 0 ||
		$clipping.z[1] < 1;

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

				{#if activeProp.tree}
					<VoxelLegendTree {layer} propName={$selected} nodes={activeProp.tree} />
				{:else}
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
				{/if}

				{#if hiddenForProp.size > 0}
					<div class="reset-icon">
						<Button
							on:click={() => layer.showAll($selected)}
							iconDescription={$_("tools.voxel.showAll")}
							icon={Reset}
							tooltipPosition="left"
							tooltipAlignment="end"
							kind="ghost"
							size="small"
						/>
					</div>
				{/if}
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

	.reset-icon {
		position: absolute;
		top: var(--cds-spacing-02);
		right: 0px;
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
