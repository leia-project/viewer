<script lang="ts">
	import { setContext, tick } from "svelte";
	import { _ } from "svelte-i18n";

	import { chatExamplePrompts } from "./chat-store";

	import type { Map } from "$lib/map-cesium/map";

	import { createChatSession } from "./chat-session";
	import ChatEvent from "./ChatEvent.svelte";
	import ChatHeader from "./ChatHeader.svelte";
	import ChatInput from "./ChatInput.svelte";
	import ExportDialog from "./ExportDialog.svelte";
	import SensitiveDataWarning, { warningAccepted } from "./SensitiveDataWarning.svelte";
	import UiToolSettings from "./ui-tools/UiToolSettings.svelte";
	import ResultZoom from "./ResultZoom.svelte";
	import { ZOOM_AND_HIGHLIGHT_CONTEXT, zoomTargets, type ZoomToAndHighlight } from "./artifact";
	import { clearHighlight, highlightShapes } from "./result-highlight";
	import { zoomToBbox } from "./ui-tools/zoom";

	export let map: Map | undefined;

	/* Het gesprek zelf (agent, instructies, tokens) zit in de sessie; dit paneel toont het. */
	const session = createChatSession(() => map);
	const { events, busy, slow, totalTokens, userKey } = session;

	/* Een zoomknop onder een zoekresultaat (ResultTable, ResultZoom) laat de kaart naar die plek
	   vliegen en markeert de vormen daar, in plaats van een eerdere markering. Zonder vormen (te
	   groot om mee te sturen, of een ouder gesprek) zoomt hij alleen. */
	const zoomToAndHighlight: ZoomToAndHighlight = (bbox, shapes = []) => {
		if (!map) return;
		zoomToBbox(map, bbox);
		highlightShapes(map, shapes);
	};
	setContext(ZOOM_AND_HIGHLIGHT_CONTEXT, zoomToAndHighlight);

	/* De markering hoort bij het vorige antwoord: weg bij een nieuwe vraag of een ander gesprek. */
	$: questionCount = $events.filter((event) => event.type === "question").length;
	$: questionCount, map && clearHighlight(map);

	/* Onder het laatste antwoord van een beurt over plekken: een knop om ernaar te zoomen. */
	$: targets = zoomTargets($events, $busy);

	/* Het keuzemenu voor wat de assistent zonder te vragen mag doen. */
	let settingsOpen = false;

	let exportDialogOpen = false;
	let exporting = false;

	async function exportConversation(event: CustomEvent<string>) {
		exportDialogOpen = false;
		exporting = true;
		try {
			await session.exportConversation(event.detail);
		} catch (error) {
			console.error("Export van gesprek mislukt:", error);
		} finally {
			exporting = false;
		}
	}

	/* Meescrollen met nieuwe berichten en het denkwolkje, na `tick` zodat ze er al staan. */
	let bodyEl: HTMLElement;

	$: if (bodyEl) tick().then(() => scrollToEnd($events, $busy));

	/* Via een lokale `el`: `bodyEl.scrollTop = …` markeert in Svelte 4 `bodyEl` zelf
	   als gewijzigd, waardoor de regel hierboven opnieuw liep: een eindeloze lus. */
	function scrollToEnd(..._changes: unknown[]) {
		const el = bodyEl;
		el.scrollTop = el.scrollHeight;
	}
</script>

<div class="chat-panel">
	<!-- Tot de waarschuwing over gevoelige gegevens is geaccepteerd, is de chat niet aan te
	     klikken of met het toetsenbord te bereiken. `display: contents`: de wrapper verandert
	     niets aan de flex-indeling van het paneel. -->
	<div class="chat-panel__content" inert={!$warningAccepted}>
		<ChatHeader
			totalTokens={$totalTokens}
			exportDisabled={exporting || !$userKey}
			bind:settingsOpen
			on:export={() => (exportDialogOpen = true)}
		/>

		{#if settingsOpen}
			<UiToolSettings />
		{/if}

		<div bind:this={bodyEl} class="chat-panel__body">
			<!-- Alleen in een leeg gesprek, en niet meer zodra er een vraag onderweg is: die
			     staat pas in `$events` na het inloggen en ophalen van de lagen. -->
			{#if $events.length === 0 && !$busy && $chatExamplePrompts.length !== 0}
				<div class="examples">
					<p class="examples__title">{$_("tools.chat.examplesTitle")}</p>
					{#each $chatExamplePrompts as prompt}
						<button
							type="button"
							class="examples__prompt"
							on:click={() => session.ask(prompt)}
						>
							{prompt}
						</button>
					{/each}
				</div>
			{/if}

			{#each $events as event, i}
				<ChatEvent {event} {session} />
				{#if targets[i]}
					<ResultZoom target={targets[i]} />
				{/if}
			{/each}

			{#if $busy}
				<div class="thinking" aria-label={$_("tools.chat.thinking")}>
					<span></span><span></span><span></span>
					{#if $slow}<em class="thinking__slow" aria-live="polite">{$_("tools.chat.slow")}</em>{/if}
				</div>
			{/if}
		</div>

		<ChatInput busy={$busy} on:submit={(event) => session.ask(event.detail)} on:stop={session.stop} />
	</div>

	{#if !$warningAccepted}
		<SensitiveDataWarning />
	{/if}

	{#if exportDialogOpen}
		<ExportDialog on:confirm={exportConversation} on:cancel={() => (exportDialogOpen = false)} />
	{/if}
</div>

<style>
	.chat-panel {
		position: relative;
		height: 100%;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.chat-panel__content {
		display: contents;
	}

	.chat-panel__body {
		flex: 1;
		overflow-y: auto;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	/* Voorbeeldvragen in een leeg gesprek: onderaan en rechts, waar je eigen vraag zou komen.
	   Een rand in plaats van een gevulde bubbel, zodat ze niet lijken op een verstuurde vraag. */
	.examples {
		margin-top: auto;
		align-self: stretch;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.5rem;
	}

	.examples__title {
		color: var(--cds-text-02, #525252);
		font-size: 0.75rem;
	}

	.examples__prompt {
		max-width: 90%;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--cds-interactive-01, #0f62fe);
		background: var(--cds-field-01, #ffffff);
		color: var(--cds-interactive-01, #0f62fe);
		font: inherit;
		text-align: left;
		overflow-wrap: anywhere;
		cursor: pointer;
	}

	.examples__prompt:hover {
		background: var(--cds-highlight, #d0e2ff);
	}

	/* Drie puntjes die om de beurt oplichten, in een antwoordbubbel: het "denkwolkje". */
	.thinking {
		display: flex;
		gap: 0.25rem;
		align-items: center;
		padding: 0.5rem 0.75rem;
		background: var(--cds-field-01, #ffffff);
		border: 1px solid var(--cds-ui-03, #e0e0e0);
	}

	.thinking__slow {
		margin-left: 0.5rem;
		color: var(--cds-text-02, #525252);
		font-size: 0.75rem;
	}

	.thinking span {
		width: 0.375rem;
		height: 0.375rem;
		border-radius: 50%;
		background: var(--cds-text-03, #a8a8a8);
		animation: blink 1.2s ease-in-out infinite;
	}

	/* Elk puntje start iets later, dus loopt de golf van links naar rechts. */
	.thinking span:nth-child(2) {
		animation-delay: 0.2s;
	}

	.thinking span:nth-child(3) {
		animation-delay: 0.4s;
	}

	@keyframes blink {
		0%,
		80%,
		100% {
			opacity: 0.3;
		}
		40% {
			opacity: 1;
		}
	}

	/* Sommige mensen worden misselijk van bewegende UI; het besturingssysteem
	   geeft die voorkeur door via deze media query. */
	@media (prefers-reduced-motion: reduce) {
		.thinking span {
			animation: none;
		}
	}
</style>
