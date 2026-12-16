<script lang="ts">
	import { _ } from "svelte-i18n";

	import { UI_TOOLS } from "./tools";
	import { approvalFor, configToolApproval, setApproval, uiToolApproval } from "./settings";
	import { Checkbox } from "carbon-components-svelte";

	/* Per soort instructie: meteen uitvoeren zodra de assistent erom vraagt, of eerst
	   om akkoord vragen. Welke waarde geldt, staat in approvalFor (settings.ts).
	   Een tool zonder vertaling (`tools.chat.uiTools.<naam>`) toont zijn naam. */
	const label = (name: string) => $_(`tools.chat.uiTools.${name}`, { default: name });

	/* Op `change`, niet op `check`: Carbon stuurt `check` ook als de waarde van buitenaf
	   verandert, en dan zou een waarde uit de config als keuze van de gebruiker bewaard worden. */
	function choose(toolName: string, event: Event) {
		setApproval(toolName, (event.target as HTMLInputElement).checked ? "auto" : "ask");
	}
</script>

<div class="ui-settings">
	<span class="ui-settings__title">{$_("tools.chat.settings")}</span>
	<span class="ui-settings__hint">{$_("tools.chat.settingsHint")}</span>
	<!-- Een vraag aan de gebruiker heeft geen goedkeuring nodig. -->
	{#each UI_TOOLS.filter((tool) => !tool.interactive) as tool}
		<Checkbox checked={approvalFor(tool, $uiToolApproval, $configToolApproval) === "auto"}
		on:change={(event) => choose(tool.name, event)}
		labelText={label(tool.name)} />
	{/each}
</div>

<style>
	.ui-settings {
		position: absolute;
		top: 3rem;
		right: 0.5rem;
		z-index: 12;
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		width: 18rem;
		padding: 0.75rem;
		background: var(--cds-ui-01, #f4f4f4);
		border: 1px solid var(--cds-ui-03, #e0e0e0);
		box-shadow: 0 2px 15px rgb(0 0 0 / 10%);
		color: var(--cds-text-01, #161616);
		font-size: 0.875rem;
	}

	.ui-settings__title {
		font-weight: 600;
	}

	.ui-settings__hint {
		font-size: 0.75rem;
		color: var(--cds-text-02, #525252);
	}

	.ui-settings__option {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
</style>
