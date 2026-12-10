<script lang="ts">
    import { createEventDispatcher } from "svelte";
    import { _ } from "svelte-i18n";
    import { Close, Help } from "carbon-icons-svelte";
    import Button from "$lib/components/theme/Button/Button.svelte";
    import type { MapToolMenuOption } from "./MapToolMenuOption";

    export let tool: MapToolMenuOption;
    /** Shows a help button that opens the help on this tool's tab. */
    export let showHelp: boolean = false;

    const dispatch = createEventDispatcher();

    function onClose(event: MouseEvent): void {
        dispatch("close", event);
    }
</script>

<div class="tool-header">
    <div class="heading-03 title" class:title--with-help={showHelp}>
        {$_(tool.label)}
    </div>
    <div class="actions">
        {#if showHelp}
            <Button
                kind="ghost"
                iconDescription={$_("tools.help.openToolHelp", { values: { title: $_(tool.label) } })}
                icon={Help}
                size="small"
                tooltipPosition="bottom"
                tooltipAlignment="end"
                on:click={() => {
                    dispatch("help");
                }}
            />
        {/if}
        <Button
            kind="ghost"
            iconDescription={undefined}
            icon={Close}
            size="small"
            on:click={(e) => {
                onClose(e);             
            }}
        />
    </div>
</div>

<div class="divider" />

<style>
    .divider {
        background-color: var(--cds-ui-03);
        width: 100%;
        height: 1px;
    }

    .tool-header {
        display: flex;
        flex-shrink: 1;
        justify-content: space-between;
        align-items: center;
        padding: var(--cds-spacing-05) 0 0 var(--cds-spacing-05);
        background-color: var(--cds-ui-02);
        box-sizing: border-box;
    }

    .title {
        padding-right: 2.5rem;
    }

    .title--with-help {
        padding-right: 4.5rem;
    }

    .actions {
        position: absolute;
        top: var(--cds-spacing-01);
        right: var(--cds-spacing-01);
        display: flex;
        z-index: 1;
    }
</style>
