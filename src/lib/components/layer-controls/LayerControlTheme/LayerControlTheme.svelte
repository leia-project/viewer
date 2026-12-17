<script lang="ts">
	import { _ } from "svelte-i18n";
	import { type Writable, writable } from "svelte/store";
	import { Button, RadioButtonGroup, RadioButton } from "carbon-components-svelte";
	import { Reset } from "carbon-icons-svelte";
	import type { ThreedeeLayer, ThreedeeTheme } from "$lib/map-cesium/layers/threedee-layer";

	export let layer: ThreedeeLayer;
	export let themes: Array<ThreedeeTheme>;

	let legend: ThreedeeTheme["legend"];
	let hoverLegendIndex: number | undefined = undefined;
	let activeLegendEntries = writable<Array<number>>(new Array<number>());
	let selected: Writable<string> = writable(layer.activeThemeTitle ?? "default");

	selected.subscribe((value) => {
		themeChanged(layer.getThemeById(value));
	});

	function themeChanged(theme: ThreedeeTheme | undefined) {
		activeLegendEntries.set([]);
		hoverLegendIndex = undefined;
		legend = theme?.legend;
		layer.setActiveTheme(theme);
	}

	// Legend entry i corresponds to theme condition i
	function highlight() {
		const indices = [...$activeLegendEntries];
		if (hoverLegendIndex !== undefined) {
			indices.push(hoverLegendIndex);
		}
		layer.highlightThemeConditions(indices);
	}

	function resetActiveLegendEntries(): void {
		activeLegendEntries.set([]);
		highlight();
	}

	function resetHoverHighlight() {
		hoverLegendIndex = undefined;
		highlight();
	}

	function hoverHighlight(hoverIndex: number): void {
		hoverLegendIndex = hoverIndex;
		highlight();
	}

	function addHighlight(index: number) {
		const le = $activeLegendEntries;
		if (le.includes(index)) {
			le.splice(le.indexOf(index), 1);
			activeLegendEntries.set([...le]);
		} else {
			le.push(index);
			activeLegendEntries.set([...le]);
		}

		highlight();
	}
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
{#if layer}
	<div class="wrapper">
		<div class="label-01 label">{$_("tools.layerTools.theme.label")}</div>
		{#if themes}
			<RadioButtonGroup orientation="vertical" bind:selected={$selected}>
				<RadioButton labelText={$_("tools.layerTools.theme.default")} value="default" />
				{#each themes as theme}
					<RadioButton labelText={theme.title} value={theme.title} />
				{/each}
			</RadioButtonGroup>
		{/if}
		{#if legend}
			<div class="legend">
				<div class="label-01 label">{$_("tools.layerTools.theme.legend")}</div>
				{#each legend as entry, i}
					<div
						class="legend-entry"
						class:legend-active={$activeLegendEntries.includes(i) || hoverLegendIndex === i}
						on:mouseleave={() => {
							resetHoverHighlight();
						}}
						on:mouseenter={() => {
							hoverHighlight(i);
						}}
						on:click={() => {
							addHighlight(i);
						}}
						role="button"
						tabindex="0"
					>
						<div class="legend-rect" style="background-color:{entry.color};" />
						<div class="legend-label">{entry.label}</div>
					</div>
				{/each}
				{#if $activeLegendEntries.length > 0}
					<div class="reset-icon">
						<Button
							on:click={() => {
								resetActiveLegendEntries();
							}}
							iconDescription={$_("tools.layerTools.theme.reset")}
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

	.legend-entry {
		width: 100%;
		padding: 2px;
		color: var(--tosti-color-text-primary);
		font-weight: 400;
		cursor: pointer;
	}

	.legend-active {
		color: var(--cds-text-01);
		font-weight: 600;
		background-color: var(--cds-ui-01);
	}

	.legend-rect {
		height: 15px;
		width: 25px;
		border: 1px solid black;
		float: left;
		margin-right: 0.5rem;
	}

	.reset-icon {
		position: absolute;
		top: var(--cds-spacing-02);
		right: 0px;
	}
</style>
