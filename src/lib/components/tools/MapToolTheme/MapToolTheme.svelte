<script lang="ts">
	import { getContext } from 'svelte';
	import { writable, get, type Writable } from 'svelte/store';
	import { _ } from 'svelte-i18n';
	import { RadioButtonGroup, RadioButton } from "carbon-components-svelte";
	import { Legend } from 'carbon-icons-svelte';

	import type { CameraLocation } from "$lib/map-core/camera-location";
	import { MapToolMenuOption } from '$lib/components/tools/MapToolMenuOption';
	import { ThreedeeLayer } from "$lib/map-cesium/layers/threedee-layer";


	export let id: string;
	export let label: string;
	export let icon: any = Legend;
	
	const { registerTool, selectedTool, map } = getContext<any>('mapTools');

	const tool = new MapToolMenuOption(id, icon, label, true);
	registerTool(tool);

	let selected: Writable<string> = writable('');
	let legend: Array<{[k: string]: any}>;
	let settings: Writable<any> = writable(undefined);
	let themes: any = [];
	let selectedTheme: any = undefined;
	let hoverLegendIndex: number | undefined = undefined;
	let layerConfig: any = undefined;
	let location: CameraLocation | undefined = undefined;

	settings.subscribe((s) => {
		if (!s) {
			return;
		}

		tool.label = s.title ?? tool.label;
		themes = s.themes;
		layerConfig = s.layer;
		location = s.location ? s.location : undefined;
		selected.set(s.default);

		setTimeout(function () {
			addLayer();
		}, 3000);
	});

	tool.settings.subscribe((s) => {
		if (s) {
			settings.set(s);
		}
	});

	selected.subscribe((value) => {
		themeChanged(getThemeById(value));
	});

	selectedTool.subscribe((tool: MapToolMenuOption) => {
		if (tool && tool.id === id) {
			showLayer();
			flyTo();
		}
	});

	function addLayer(): void {
		map.addLayerInternal(layerConfig);
		themeChanged(getThemeById(get(selected)));
		showLayer();
	}

	function getThemeLayer(): ThreedeeLayer | undefined {
		if (!layerConfig) {
			return undefined;
		}

		const l = map.getLayerById(layerConfig.id);
		return l instanceof ThreedeeLayer ? l : undefined;
	}

	function flyTo(): void {
		if (location) {
			map.flyTo(location);
		}
	}

	function showLayer(): void {
		if (!layerConfig) {
			return;
		}

		const l = map.getLayerById(layerConfig.id);
		if (!l) {
			return;
		}

		l.show();
	}

	function getThemeById(themeId: string) {
		for (let i = 0; i < themes.length; i++) {
			if (themes[i].title === themeId) {
				return themes[i];
			}
		}

		return undefined;
	}

	// Styling goes through the layer so its opacity is preserved
	function themeChanged(theme: any) {
		const layer = getThemeLayer();
		if (!layer || !theme) {
			return;
		}

		selectedTheme = theme;
		legend = theme.legend;
		layer.setActiveTheme(theme);
	}

	function highlight(color: string, hoverIndex: number) {
		hoverLegendIndex = hoverIndex;
		const indices: Array<number> = [];
		selectedTheme.conditions.forEach((condition: [string, string], i: number) => {
			if (condition[1].includes(color)) {
				indices.push(i);
			}
		});
		getThemeLayer()?.highlightThemeConditions(indices);
	}

	function resetHighlight() {
		hoverLegendIndex = undefined;
		getThemeLayer()?.highlightThemeConditions([]);
	}
</script>


{#if $selectedTool === tool}
	<div class="wrapper">			
		<div class="heading-01">{$_(label)}</div>
		{#if themes}
		<RadioButtonGroup orientation="vertical" bind:selected={$selected}>
			{#each themes as theme}
				<RadioButton labelText={theme.title} value={theme.title} />
			{/each}
		</RadioButtonGroup>
		{/if}

		<div class="legend">
			<div class="heading-01">{"Legenda"}</div>
			{#if legend}
				{#each legend as entry, i}
					<div
						class="legend-entry"
						class:legend-active={i == hoverLegendIndex}
						on:mouseleave={() => {
							resetHighlight();
						}}
						on:mouseenter={() => {
							highlight(entry["color"], i);
						}}
						role="listitem"
					>
						<div class="legend-rect" style="background-color:{entry.color};" />
						<div class="legend-label">{entry.label}</div>
					</div>
				{/each}
			{/if}
		</div>
	</div>
{/if}


<style>
	.wrapper {
		padding-top: var(--cds-spacing-05);
		padding-left: var(--cds-spacing-05);
		padding-right: var(--cds-spacing-05);
	}

	.legend {
		padding-top: var(--cds-spacing-05);
	}

	.legend-entry {
		width: 100%;
		padding: 2px;
		color: var(--tosti-color-text-primary);
		font-weight: var(--tosti-font-weight-normal);
		cursor: pointer;
	}

	.legend-active {
		background-color: var(--tosti-color-primary-accent);
		color: var(--tosti-color-text-secondary);
		font-weight: var(--tosti-font-weight-bold);
	}

	.legend-rect {
		height: 15px;
		width: 25px;
		border: 1px solid black;
		float: left;
		margin-right: 0.5rem;
	}
</style>
