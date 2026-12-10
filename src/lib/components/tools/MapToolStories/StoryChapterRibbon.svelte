<script lang="ts">
	import { createEventDispatcher } from "svelte";
	import { _ } from "svelte-i18n";

	import type { StoryChapter } from "./StoryChapter";
	import { portal } from "$lib/components/map-overlay";

	export let chapters: Array<StoryChapter>;
	export let activeChapter: StoryChapter | undefined;
	/** Map overlay the ribbon is shown in; without one it renders in place. */
	export let target: HTMLElement | undefined = undefined;

	const dispatch = createEventDispatcher<{ select: { chapter: StoryChapter } }>();

	$: activeIndex = activeChapter ? chapters.indexOf(activeChapter) : -1;
</script>

<nav class="chapter-ribbon" use:portal={target} aria-label={$_("tools.stories.chapters")}>
	<ol>
		{#each chapters as chapter, index (chapter)}
			<li class:complete={index < activeIndex} class:current={index === activeIndex}>
				{#if index > 0}
					<span class="connector" aria-hidden="true" />
				{/if}
				<button
					type="button"
					aria-current={index === activeIndex ? "step" : undefined}
					title={chapter.title}
					on:click={() => dispatch("select", { chapter })}
				>
					<span class="number" aria-hidden="true">{index + 1}</span>
					<span class="label">{chapter.buttonText || chapter.title}</span>
				</button>
			</li>
		{/each}
	</ol>
</nav>

<style>
	.chapter-ribbon {
		max-width: 100%;
		overflow-x: auto;
		background-color: var(--cds-ui-01, #ffffff);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
	}

	ol {
		display: flex;
		align-items: center;
		margin: 0;
		padding: var(--cds-spacing-03) var(--cds-spacing-05);
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}

	.connector {
		width: 2.5rem;
		height: 1px;
		margin: 0 var(--cds-spacing-03);
		background-color: var(--cds-ui-04, #8d8d8d);
	}

	li.complete .connector,
	li.current .connector {
		background-color: var(--cds-interactive-01, #0f62fe);
	}

	button {
		display: flex;
		align-items: center;
		gap: var(--cds-spacing-03);
		padding: var(--cds-spacing-02);
		border: 0;
		background: transparent;
		color: var(--cds-text-02, #525252);
		font: inherit;
		font-size: 0.875rem;
		cursor: pointer;
	}

	button:hover .label {
		text-decoration: underline;
	}

	button:focus-visible {
		outline: 2px solid var(--cds-focus, #0f62fe);
		outline-offset: -2px;
	}

	.number {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 1.5rem;
		height: 1.5rem;
		border: 1px solid var(--cds-ui-04, #8d8d8d);
		border-radius: 50%;
		font-size: 0.75rem;
	}

	.label {
		max-width: 10rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	li.complete button,
	li.current button {
		color: var(--cds-link-primary, #0f62fe);
	}

	li.complete .number,
	li.current .number {
		border-color: var(--cds-interactive-01, #0f62fe);
		background-color: var(--cds-interactive-01, #0f62fe);
		color: var(--cds-text-04, #ffffff);
	}

	li.current .label {
		font-weight: 600;
	}
</style>
