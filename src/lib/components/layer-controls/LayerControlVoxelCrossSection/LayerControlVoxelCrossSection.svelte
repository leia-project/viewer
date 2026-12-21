<script lang="ts">
	import { Button, Slider } from "carbon-components-svelte";
	import { onDestroy } from "svelte";
	import { _ } from "svelte-i18n";
	import type { Readable } from "svelte/store";
	import type { VoxelCurtain } from "$lib/map-cesium/layers/voxel/cross-section/voxel-curtain";

	export let curtain: VoxelCurtain;
	/** The layer's visibility: a hidden layer's line can't be drawn or edited */
	export let visible: Readable<boolean>;

	const crossSection = curtain.crossSection;
	const lineMode = crossSection.mode;
	const thickness = curtain.thickness;
	const thicknessRange = curtain.thicknessRange;

	// Closing the panel mid-draw finishes the line, as its buttons go with it.
	onDestroy(() => crossSection.done());
</script>

<div class="cross-section">
	<div class="label-01 label">{$_("tools.voxel.crossSection")}</div>

	{#if !$visible}
		<p class="hint">{$_("tools.voxel.hiddenHint")}</p>
	{/if}

	{#if $lineMode === "empty"}
		<Button kind="ghost" size="small" disabled={!$visible} on:click={() => crossSection.draw()}>
			{$_("tools.voxel.drawLine")}
		</Button>
	{:else if $lineMode === "drawing"}
		<p class="hint">{$_("tools.voxel.drawHint")}</p>
		<div class="buttons">
			<Button kind="ghost" size="small" on:click={() => crossSection.done()}>
				{$_("tools.voxel.finishLine")}
			</Button>
			<Button kind="ghost" size="small" on:click={() => crossSection.clear()}>
				{$_("tools.voxel.cancelLine")}
			</Button>
		</div>
	{:else}
		{#if $lineMode === "editing"}
			<p class="hint">{$_("tools.voxel.editHint")}</p>
		{/if}
		<div class="buttons">
			{#if $lineMode === "editing"}
				<Button kind="ghost" size="small" on:click={() => crossSection.done()}>
					{$_("tools.voxel.finishEditing")}
				</Button>
			{:else}
				<Button kind="ghost" size="small" disabled={!$visible} on:click={() => crossSection.edit()}>
					{$_("tools.voxel.editLine")}
				</Button>
			{/if}
			<Button kind="ghost" size="small" on:click={() => crossSection.clear()}>
				{$_("tools.voxel.clearLine")}
			</Button>
		</div>

		<Slider
			labelText={$_("tools.voxel.thickness")}
			bind:value={$thickness}
			min={thicknessRange.min}
			max={thicknessRange.max}
			step={thicknessRange.step}
			fullWidth
		/>
	{/if}
</div>

<style>
	.cross-section {
		padding-top: var(--cds-spacing-05);
		padding-bottom: var(--cds-spacing-02);
		display: flex;
		flex-direction: column;
		row-gap: var(--cds-spacing-03);
	}

	.label {
		padding-bottom: var(--cds-spacing-02);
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
</style>
