<script lang="ts">
	import { Checkbox, Tag } from "carbon-components-svelte";
	import { Information } from "carbon-icons-svelte";
	import SpecialFoldersHelp from "./SpecialFoldersHelp.svelte";

	export let _: any;
	export let toolTitle: string;
</script>

<div class="heading-04">{toolTitle}</div>

<div class="body-02">
	{$_("tools.help.layerManager.description", { values: { title: toolTitle } })}
</div>

<div class="heading-02">{$_("tools.help.layerManager.headingOpen", { values: { title: toolTitle } })}</div>
<div class="body-02">
	{$_("tools.help.layerManager.open", { values: { title: toolTitle } })}
</div>

<div class="heading-02">{$_("tools.help.layerManager.headingLayers")}</div>
<div class="body-02">
	{$_("tools.help.layerManager.layers")}
</div>

<div class="heading-02">{$_("tools.help.layerManager.headingGroups")}</div>
<div class="body-02">
	{$_("tools.help.layerManager.groups")}
</div>

<div class="example">
	<div class="example-row">
		<Checkbox readonly checked labelText={$_("tools.help.layerManager.groupAllVisible")} />
		<Tag size="sm">3/3</Tag>
	</div>
	<div class="example-row">
		<Checkbox readonly indeterminate labelText={$_("tools.help.layerManager.groupSomeVisible")} />
		<Tag size="sm">1/3</Tag>
	</div>
	<div class="example-row">
		<Checkbox readonly labelText={$_("tools.help.layerManager.groupNoneVisible")} />
		<Tag size="sm">0/3</Tag>
	</div>
</div>

<div class="heading-02">{$_("tools.help.layerManager.headingMoreInfo")}</div>
<div class="body-02 with-icon">
	<span class="inline-icon" aria-hidden="true"><Information size={16} /></span>
	<span>{$_("tools.help.layerManager.moreInfo")}</span>
</div>

<SpecialFoldersHelp {_} />

<style>
	.body-02 {
		margin-bottom: var(--cds-spacing-05);
	}

	.example {
		display: flex;
		flex-direction: column;
		gap: var(--cds-spacing-02);
		width: fit-content;
		min-width: 16rem;
		margin-bottom: var(--cds-spacing-05);
		padding: var(--cds-spacing-03) var(--cds-spacing-05);
		border: 1px solid var(--cds-ui-03);
		background-color: var(--cds-ui-01);
	}

	.example-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--cds-spacing-05);
	}

	.example-row :global(.bx--form-item) {
		flex: 0 1 auto;
	}

	.with-icon {
		display: flex;
		align-items: flex-start;
		gap: var(--cds-spacing-03);
	}

	.inline-icon {
		display: inline-flex;
		flex-shrink: 0;
		padding-top: 2px;
	}
</style>
