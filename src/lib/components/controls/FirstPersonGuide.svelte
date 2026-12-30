<script lang="ts">
	import { _, number } from "svelte-i18n";
	import type { FirstPersonMode } from "$lib/map-cesium/first-person/first-person-camera";

	export let mode: Exclude<FirstPersonMode, "off">;
	/** Flying speed set with the mouse wheel, 1 is normal */
	export let flyFactor = 1;

	// Keys next to the i18n key of what they do. Letters are the QWERTY labels of the physical keys.
	const guides: Record<typeof mode, Array<[keys: string, action: string]>> = {
		picking: [
			["click", "pick"],
			["Esc", "cancel"]
		],
		walk: [
			["W A S D / ↑ ← ↓ →", "walk"],
			["Shift", "run"],
			["space", "jump"],
			["F", "switchToFly"],
			["R", "return"],
			["H", "toggleGuide"],
			["Esc", "exit"]
		],
		fly: [
			["W A S D / ↑ ← ↓ →", "fly"],
			["Q / E", "upDown"],
			["Shift", "faster"],
			["wheel", "speed"],
			["F", "switchToWalk"],
			["H", "toggleGuide"],
			["Esc", "exit"]
		]
	};

	// These are words and not key labels, so they are translated
	const translatedKeys = ["click", "space", "wheel"];

	let visible = true;

	$: speed = $number(flyFactor, { maximumSignificantDigits: 2 });
</script>

<svelte:window on:keydown={(e) => e.code === "KeyH" && !e.repeat && (visible = !visible)} />

{#if visible}
	<dl class="guide body-01">
		{#each guides[mode] as [keys, action]}
			<dt>
				<kbd>
					{translatedKeys.includes(keys) ? $_(`tools.flyCamera.keys.${keys}`) : keys}
				</kbd>
			</dt>
			<dd>{$_(`tools.flyCamera.guide.${action}`, { values: { speed } })}</dd>
		{/each}
	</dl>
{/if}

<style>
	/* Above the map buttons and their tooltips */
	.guide {
		position: absolute;
		right: var(--cds-spacing-05);
		bottom: 7rem;
		display: grid;
		grid-template-columns: auto auto;
		gap: var(--cds-spacing-03) var(--cds-spacing-05);
		align-items: center;
		padding: var(--cds-spacing-05);
		color: white;
		background-color: rgba(22, 22, 22, 0.8);
		pointer-events: none;
	}

	kbd {
		padding: var(--cds-spacing-01) var(--cds-spacing-03);
		font-family: inherit;
		white-space: nowrap;
		border: 1px solid rgba(255, 255, 255, 0.5);
		border-radius: 4px;
	}
</style>
