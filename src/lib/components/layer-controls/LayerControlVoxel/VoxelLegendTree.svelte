<script lang="ts">
	import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
	import { Link } from "carbon-components-svelte";
	import { _ } from "svelte-i18n";
	import type { VoxelLayer } from "$lib/map-cesium/layers/voxel/voxel-layer";
	import type { VoxelCategory, VoxelColor, VoxelLegendNode } from "$lib/map-cesium/layers/voxel/voxel-legend";

	export let layer: VoxelLayer;
	export let propName: string;
	export let nodes: Array<VoxelLegendNode>;
	export let depth = 0;

	$: hiddenValues = layer.hiddenValues;
	$: hidden = $hiddenValues.get(propName) ?? new Set<number>();

	let opened = new Set<string>();

	function toggleOpen(id: string) {
		if (!opened.delete(id)) {
			opened.add(id);
		}

		opened = opened;
	}

	function showOnly(e: MouseEvent, values: Array<number>) {
		e.preventDefault();
		layer.showOnly(propName, values);
	}

	const rgb = (c: VoxelColor) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

	function groupState(values: Array<number>, hidden: Set<number>): "visible" | "hidden" | "mixed" {
		const n = values.filter((v) => hidden.has(v)).length;

		return n === 0 ? "visible" : n === values.length ? "hidden" : "mixed";
	}

	function categoriesIn(node: VoxelLegendNode): Array<VoxelCategory> {
		return node.type === "category" ? [node.category] : node.children.flatMap(categoriesIn);
	}
</script>

{#each nodes as node (node.type === "group" ? node.id : node.category.value)}
	{#if node.type === "group"}
		{@const state = groupState(node.values, hidden)}

		{@const open = opened.has(node.id)}

		<div class="row group" style="--depth: {depth}" data-hidden={state === "hidden"}>
			<button
				type="button"
				class="chevron"
				class:chevron-rotated={open}
				aria-expanded={open}
				on:click={() => toggleOpen(node.id)}
			>
				<ChevronRight />
			</button>

			<button
				type="button"
				class="swatch group"
				data-state={state}
				aria-pressed={state === "hidden"}
				title={node.label}
				on:click={() => layer.setHidden(propName, node.values, state !== "hidden")}
			/>

			<button type="button" class="name" on:click={() => toggleOpen(node.id)}>{node.label}</button>

			<Link class="isolate" size="sm" href="#" title={$_("tools.voxel.showOnlyTitle")} on:click={(e) => showOnly(e, node.values)}>
				{$_("tools.voxel.showOnly")}
			</Link>
		</div>

		{#if open}
			<svelte:self {layer} {propName} nodes={node.children} depth={depth + 1} />
		{:else}
			<div class="strip" style="--depth: {depth}">
				{#each categoriesIn(node) as category (category.value)}
					<button
						type="button"
						class="swatch small"
						style="background-color: {rgb(category.color)}"
						data-hidden={hidden.has(category.value)}
						aria-pressed={hidden.has(category.value)}
						title={category.label}
						on:click={() => layer.toggleHidden(propName, category.value)}
					/>
				{/each}
			</div>
		{/if}
	{:else}
		{@const isHidden = hidden.has(node.category.value)}

		<div class="row" style="--depth: {depth}" data-hidden={isHidden}>
			<span />

			<button
				type="button"
				class="swatch"
				style="background-color: {rgb(node.category.color)}"
				data-hidden={isHidden}
				aria-pressed={isHidden}
				title={node.category.label}
				on:click={() => layer.toggleHidden(propName, node.category.value)}
			/>

			<span class="name" title={node.category.label}>{node.label}</span>

			<Link
				class="isolate"
				size="sm"
				href="#"
				title={$_("tools.voxel.showOnlyTitle")}
				on:click={(e) => showOnly(e, [node.category.value])}
			>
				{$_("tools.voxel.showOnly")}
			</Link>
		</div>
	{/if}
{/each}

<style>
	.row {
		display: grid;
		grid-template-columns: 1rem auto minmax(0, 1fr) auto;
		align-items: center;
		column-gap: var(--cds-spacing-03);
		padding: 2px 0 2px calc(var(--depth) * var(--cds-spacing-05));
		color: var(--tosti-color-text-primary);
	}

	.row.group:hover {
		background-color: var(--cds-ui-03);
	}

	.row.group:hover .chevron {
		color: var(--cds-link-primary, #0f62fe);
	}

	.chevron {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 1rem;
		height: 1rem;
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
		transition-duration: 0.07s;
	}

	.chevron-rotated {
		transform: rotate(90deg);
	}

	.name {
		font: inherit;
		font-size: 0.75rem;
		line-height: 1.1;
		text-align: start;
		color: inherit;
		background: none;
		border: none;
		padding: 0;
	}

	button.name {
		cursor: pointer;
		font-weight: 600;
	}

	.row[data-hidden="true"] .name {
		opacity: 0.5;
		text-decoration: line-through;
	}

	.swatch {
		height: 15px;
		width: 25px;
		border: 1px solid black;
		padding: 0;
		cursor: pointer;
	}

	.swatch[data-hidden="true"] {
		opacity: 0.25;
	}

	/* Groups have no colour of their own */
	.swatch.group {
		background: repeating-linear-gradient(45deg, var(--cds-ui-04) 0 2px, var(--cds-ui-01) 2px 4px);
	}

	.swatch.group[data-state="mixed"] {
		opacity: 0.6;
	}

	.swatch.group[data-state="hidden"] {
		opacity: 0.25;
	}

	/* Keeps its width so rows don't shift; shown on row hover or focus, and
	   always where there is no hover */
	.row :global(.isolate) {
		opacity: 0;
	}

	.row :global(.isolate:focus-visible) {
		opacity: 1;
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover :global(.isolate) {
			opacity: 1;
		}
	}

	@media (hover: none) {
		.row :global(.isolate) {
			opacity: 1;
		}
	}

	.strip {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
		padding: 1px 0 4px calc(var(--depth) * var(--cds-spacing-05) + 1rem + var(--cds-spacing-03));
	}

	.swatch.small {
		height: 10px;
		width: 10px;
	}
</style>
