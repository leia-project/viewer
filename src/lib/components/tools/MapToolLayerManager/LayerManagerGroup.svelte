<script lang="ts">
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
    import Tools from "carbon-icons-svelte/lib/Tools.svelte";
    import { Tag, Checkbox, Accordion } from "carbon-components-svelte";
    import { get } from "svelte/store";
    import { _ } from "svelte-i18n";
    import type { LayerManagerGroup } from "$lib/map-core/layer-manager-group";
    import type { LayerLibrary } from "$lib/map-core/layer-library";
	import MapToolLayerControl from "./MapToolLayerControl.svelte";

    export let library: LayerLibrary;
    export let group: LayerManagerGroup;

    $: childGroups = group.childGroups;
    $: layers = group.layers;
    $: open = group.open;
    $: totalLayercount = group.totalLayerCount;
    $: visibleLayercount = group.visibleLayerCount;
    $: allVisible = $totalLayercount > 0 && $visibleLayercount === $totalLayercount;
    $: someVisible = $visibleLayercount > 0 && $visibleLayercount < $totalLayercount;
    $: groupTitle =
        group.id === "group_background"
            ? $_("tools.layerLibrary.baseLayers")
            : group.id === "group_uncategorised"
              ? $_("tools.layerLibrary.noCategory")
              : group.id === "dataportal"
                ? $_("tools.layerManager.dataportal")
                : group.title;
    $: toggleAllLabel = $_(allVisible ? "tools.layerManager.hideAllInGroup" : "tools.layerManager.showAllInGroup", {
        values: { group: groupTitle }
    });

    // Partly or not visible: show everything; fully visible: hide everything.
    function toggleAllLayers(): void {
        if (allVisible) {
            group.hideAllLayers();
        } else {
            group.showAllLayers();
        }
    }
</script>

{#if $totalLayercount > 0}
    <div>
        <!-- svelte-ignore a11y-click-events-have-key-events -->
        <div
            class="group"
            on:click={() => {
                open.set(!get(open));
            }}
            role="button"
            tabindex="0"
        >
            <div class="chevron" class:chevron-rotated={$open}>
                <ChevronRight />
            </div>
            <!-- Clicks on the checkbox must not fold the group open or closed. -->
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <div class="group-checkbox" on:click|stopPropagation>
                <Checkbox
                    checked={allVisible}
                    indeterminate={someVisible}
                    hideLabel
                    labelText={toggleAllLabel}
                    title={toggleAllLabel}
                    on:change={toggleAllLayers}
                />
            </div>
            <div class="group-title">
                {groupTitle}
            </div>
            {#if group.toolGroup}
                <span class="tool-group-icon" title={$_('tools.layerManager.toolGroupTooltip', { values: { tool: $_(group.toolGroup.label) } })}>
                    <Tools size={16} />
                </span>
            {/if}
            {#if group.connector.type && group.connector.url}
                <a class="connector-tag" href="{group.connector.url}" title="{$_('general.goTo') + ' ' + group.connector.type}" target="_blank" style="cursor: pointer">
                    <Tag type="green" size="sm" interactive="{true}">{group.connector.type}</Tag>
                </a>
            {/if}

            <div class="group-count" title={$_("tools.layerManager.visibleInGroup", { values: { visible: $visibleLayercount, total: $totalLayercount } })}>
                <Tag size="sm">
                    {$visibleLayercount}/{$totalLayercount}
                </Tag>
            </div>
        </div>

        {#if $open}
            <Accordion class="layer-group-accordion">
                {#if $childGroups && $childGroups.length > 0}
                    <div class="group-content">
                        <div class="children">
                            {#each $childGroups as child}
                                <svelte:self group={child} {library} />
                            {/each}
                        </div>
                    </div>
                {/if}

                {#if $layers && $layers.length > 0}
                    <div class="group-content">
                        <div class="children">
                            {#each $layers as layer}
                                <MapToolLayerControl {layer} />
                            {/each}
                        </div>
                    </div>
                {/if}
                <!-- <div class="folder-content-line" /> -->
                </Accordion>
        {/if}
    </div>
{/if}

<style>
    .group {
        display: flex;
        justify-content: left;
        cursor: pointer;
        align-items: center;
        align-content: center;
    }

    .group:hover {
        background-color: var(--cds-ui-03);
    }

    .group:hover .chevron {
        color: var(--cds-link-primary, #0f62fe);
    }

    .group:hover:has(.group-checkbox:hover) .chevron,
    .group:hover:has(.connector-tag:hover) .chevron {
        color: inherit;
    }

    .group-checkbox {
        display: flex;
        align-items: center;
        margin-left: var(--cds-spacing-02);
    }

    .group-checkbox :global(.bx--form-item.bx--checkbox-wrapper) {
        margin: 0;
    }

    .group-checkbox :global(.bx--checkbox-label) {
        padding-left: 1.25rem;
        min-height: 1rem;
    }

    .group-count {
        white-space: nowrap;
        height: 100%;
        cursor: default;
    }

    .group-count :global(.bx--tag) {
        margin-right: var(--cds-spacing-03);
    }

    .chevron {
        width: 1.5rem;
        height: 1.5rem;
        display: flex;
        justify-content: center;
        align-items: center;
        transition-duration: 0.07s;
    }

    .chevron-rotated {
        transform: rotate(90deg);
        transform-origin: center center;
    }

    .group-title {
        margin-left: var(--cds-spacing-02);
        display: flex;
        align-items: center;
        padding-top: 2px;
        flex-grow: 1;
    }

    .group-content {
        position: relative;
    }

    .children {
        margin-left: var(--cds-spacing-05);
    }

    .tool-group-icon {
        display: flex;
        align-items: center;
        margin-right: var(--cds-spacing-02);
        color: var(--cds-icon-02, var(--cds-text-02));
        cursor: help;
    }

</style>
