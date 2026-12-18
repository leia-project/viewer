<script lang="ts">
    import { getContext } from "svelte";
    import { writable, get, type Readable, type Writable } from "svelte/store";
    import { _ } from "svelte-i18n";
    import { RadioButtonGroup, RadioButton, Accordion, Button } from "carbon-components-svelte";  
    import { Add } from "carbon-icons-svelte";

    import { LayerManagerGroup } from "$lib/map-core/layer-manager-group"
    import { LayerConfigGroup } from "$lib/map-core/layer-config-group";
    import type { Layer } from "$lib/map-core/layer";
    import type { Map } from "$lib/map-cesium/map";
    import { MapToolMenuOption } from "../MapToolMenuOption";

    import LayerManagerGroups from "./LayerManagerGroups.svelte";
    import Layers from "carbon-icons-svelte/lib/Layers.svelte";
    import LayerControl from "./MapToolLayerControl.svelte";
    import CesiumBackgroundControls from "./CesiumBackgroundControls.svelte";

    const { registerTool, selectedTool, tools, openTool } = getContext<{
        registerTool: (tool: MapToolMenuOption) => void;
        selectedTool: Readable<MapToolMenuOption | undefined>;
        tools: Readable<Array<MapToolMenuOption>>;
        openTool: (id: string) => boolean;
    }>("mapTools");
    const LIBRARY_TOOL_ID = "layerLibrary";

    export let id: string;
    export let label: string;
    export let icon: any = Layers;
    export let map: Map;

    const library  = map.layerLibrary;
	const layers = map.layers;

    const tool = new MapToolMenuOption(id, icon, label, false);
    registerTool(tool);

    // initialize background switching
    let selectedBackgroundLayer = writable<string>();
    selectedBackgroundLayer.subscribe((id) => {
        if (id) {
            switchBackground(id);
        }
    });

    $: libraryGroups = library.groups;
    $: groupsWithLayers = getGroupsWithLayers($layers);

    const groupOpenStates: Record<string, Writable<boolean>> = {};

    // set the groups array, derived from the layers present in the layer manager
    let groups = Array<LayerManagerGroup>();
    $: {
        groups = []
        if ($layers.length > 0) {
            groups = buildGroupsRecursive($libraryGroups);
        }
    }

    $: for (let i = 0; i < $layers.length; i++) {
        const layer = $layers[i];
        if (
            layer.config.isBackground === true &&
            layer.config.defaultOn === true &&
            get(layer.visible) === true
        ) {
            selectedBackgroundLayer.set(layer.id);
        }
    } 

    function getGroupsWithLayers(layers: Array<Layer>) {
        let groupIds: Array<number|string> = [];
        // get group ids from present layers
        for (let i = 0; i < layers.length; i++) {
            if (!groupIds.includes(layers[i].config.groupId)) {
                groupIds.push(layers[i].config.groupId);
            }
        }
        return groupIds
    }

    // A group is relevant when it (or any descendant group) contains a present layer,
    // so intermediate groups on the path to a nested layer are not pruned.
    function groupSubtreeHasLayers(group: LayerConfigGroup): boolean {
        if (groupsWithLayers.includes(group.id)) return true;
        return get(group.childGroups).some(groupSubtreeHasLayers);
    }

    function buildGroupsRecursive(layerConfigGroups: Array<LayerConfigGroup>) {
        let groups = Array<LayerManagerGroup>();
        // copy library groups to layer groups
        for (let i = 0; i < layerConfigGroups.length; i++) {
            const group = layerConfigGroups[i];
            const layerManagerGroup = new LayerManagerGroup(group.id, group.title);
            const openState = groupOpenStates[group.id];
            if (openState) {
                layerManagerGroup.open = openState;
            } else {
                groupOpenStates[group.id] = layerManagerGroup.open;
            }
            layerManagerGroup.connector = group.connector;
            layerManagerGroup.toolGroup = group.toolGroup;
            // add layers belonging to this group to the layer manager group
            const layersFiltered = $layers.filter(l => l.parentGroup == group.id)
            for (let i = 0; i < layersFiltered.length; i++) {
                const layer = layersFiltered[i];
                layerManagerGroup.addLayer(layer)
            }
            // add childgroups
            const childConfigGroups = get(group.childGroups).filter(groupSubtreeHasLayers)
            const childLayerGroups = buildGroupsRecursive(childConfigGroups)
            for (let i = 0; i < childLayerGroups.length; i++) {
                const childLayerGroup = childLayerGroups[i];
                layerManagerGroup.addGroup(childLayerGroup)
            }
            groups.push(layerManagerGroup);
        }
        return groups
    }

    function switchBackground(id: string) {
        for (let i = 0; i < $layers.length; i++) {
            const layer = $layers[i];
            if (layer.config.isBackground === true) {
                layer.visible.set(layer.id === id);
            }
        }
    }

    $: customLayersAdded = $layers.map((layer) => layer.config.groupId).includes("myData");
    $: layersWithoutGroup = $layers.filter((layer) => layer.config.groupId === undefined || layer.config.groupId === "");
    $: dragDroppedFiles = $layers.filter((layer) => layer.config.settings?.dragDropped ?? false);
    $: backgroundLayers = $layers.filter((layer) => layer.config.isBackground);
    // Everything that is not a background layer or a "My data" layer is listed under the thematic layers.
    $: hasThematicLayers = $layers.some((layer) => !layer.config.isBackground && layer.config.groupId !== "myData");
    $: libraryTool = $tools.find((t) => t.id === LIBRARY_TOOL_ID);

</script>

{#if $selectedTool === tool}
    <div class="wrapper">

        {#if backgroundLayers.length > 1}
            <RadioButtonGroup legendText={$_("tools.layerManager.baseLayers")} selected="standard" orientation="vertical">
                {#each $layers as layer (layer.id)}
                    {#if layer.config.isBackground}
                        <RadioButton
                            labelText={layer.title}
                            value={layer.id}
                            checked={$selectedBackgroundLayer === layer.id}                      
                            on:change={() => { selectedBackgroundLayer.set(layer.id)}}
                        />
                    {/if}
                {/each}
            </RadioButtonGroup>
            <div class="spacer" />
        {/if}

        <CesiumBackgroundControls />

		<div class="bx--label thematic-label">
			{$_("tools.layerManager.thematicLayers")}
		</div>
        {#if !hasThematicLayers}
            <div class="empty-state">
                <p class="label-01">{$_("tools.layerManager.noThematicLayers")}</p>
                {#if libraryTool}
                    <p class="label-01">
                        {$_("tools.layerManager.noThematicLayersHint", { values: { title: $_(libraryTool.label) } })}
                    </p>
                    <Button kind="tertiary" size="small" icon={Add} on:click={() => openTool(LIBRARY_TOOL_ID)}>
                        {$_("tools.layerManager.addLayers")}
                    </Button>
                {/if}
            </div>
        {/if}
        <LayerManagerGroups {library} {groups} />

        {#if layersWithoutGroup.length}
            <Accordion class="layer-group-accordion" >
                {#each layersWithoutGroup as layer (layer.id)}
                    {#if !layer.config.isBackground && (layer.config.groupId === undefined || layer.config.groupId === "")}
                        <LayerControl {layer} />
                    {/if}
                {/each}
            </Accordion>
        {/if}

        {#if customLayersAdded}
            <div class="bx--label thematic-label">
                {$_("tools.layerManager.myLayers")}
            </div>
            <Accordion class="layer-group-accordion" >
                {#each $layers as layer (layer.id)}
                    {#if !layer.config.isBackground && layer.config.groupId === "myData"}
                        <LayerControl {layer} />
                    {/if}
                {/each}
            </Accordion>
        {/if}

        {#if dragDroppedFiles.length }
            <div class="bx--label thematic-label">
                {$_("tools.layerManager.dragDroppedLayers")}
            </div>
            <Accordion class="layer-group-accordion" >
                {#each $layers as layer (layer.id)}
                    {#if layer.config.settings?.dragDropped}
                        <LayerControl {layer} />
                    {/if}
                {/each}
            </Accordion>
        {/if}
    </div>
{/if}

<style>
    .wrapper {
        margin: var(--cds-spacing-05);
		box-sizing: border-box;
    }

    .spacer {
        padding-top: var(--cds-spacing-05);
    }

	.thematic-label {
		margin-top: var(--cds-spacing-05);
	}

    .empty-state {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--cds-spacing-03);
        padding: var(--cds-spacing-05);
        border: 1px dashed var(--cds-ui-04, var(--cds-border-strong));
        color: var(--cds-text-01);
    }

    :global(.layer-group-accordion) {
        width: 100%;
    }
</style>
