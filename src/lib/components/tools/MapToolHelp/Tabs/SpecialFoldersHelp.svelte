<script lang="ts">
	import { Tag } from "carbon-components-svelte";
	import { Tools } from "carbon-icons-svelte";

	export let _: any;
</script>

<div class="heading-02">{$_("tools.help.specialFolders.heading")}</div>
<div class="body-02">
	{$_("tools.help.specialFolders.intro")}
</div>

<ul class="special-folders">
	<li>
		<span class="marker" aria-hidden="true"><Tools size={16} /></span>
		<span class="body-02">{$_("tools.help.specialFolders.toolFolder")}</span>
	</li>
	<li>
		<span class="marker" aria-hidden="true"><Tag type="green" size="sm">geonetwork</Tag></span>
		<span class="body-02">{$_("tools.help.specialFolders.catalogueFolder")}</span>
	</li>
	<li>
		<span class="marker marker--text" aria-hidden="true">{$_("tools.layerManager.myLayers")}</span>
		<span class="body-02">
			{$_("tools.help.specialFolders.ownLayers", {
				values: { myLayers: $_("tools.layerManager.myLayers"), dropped: $_("tools.layerManager.dragDroppedLayers") }
			})}
		</span>
	</li>
</ul>

<style>
	.special-folders {
		display: flex;
		flex-direction: column;
		gap: var(--cds-spacing-04);
		margin-bottom: var(--cds-spacing-05);
	}

	.special-folders li {
		display: grid;
		grid-template-columns: 7rem 1fr;
		align-items: start;
		gap: var(--cds-spacing-04);
	}

	.marker {
		display: flex;
		justify-content: center;
		align-items: center;
		min-height: 1.5rem;
		padding: var(--cds-spacing-02);
		border: 1px solid var(--cds-ui-03);
		background-color: var(--cds-ui-01);
		color: var(--cds-icon-02, var(--cds-text-02));
	}

	.marker--text {
		font-size: 0.75rem;
		color: var(--cds-text-02);
	}

	.marker :global(.bx--tag) {
		margin: 0;
	}
</style>
