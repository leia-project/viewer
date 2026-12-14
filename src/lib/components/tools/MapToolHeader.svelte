<script lang="ts">
    import { createEventDispatcher } from "svelte";
    import { _ } from "svelte-i18n";
    import { Close, Help } from "carbon-icons-svelte";
    import type { MapToolMenuOption } from "./MapToolMenuOption";

    export let tool: MapToolMenuOption;
    /** Show a help button that opens this tool's tab in the help modal. */
    export let showHelp: boolean = false;

    const dispatch = createEventDispatcher();

    $: title = $_(tool.label);
    $: helpLabel = $_("tools.help.openToolHelp", { values: { title } });
    $: closeLabel = $_("general.close");
</script>

<div class="tool-header">
    <div class="heading-03 title">
        {title}
    </div>
    <div class="actions">
        {#if showHelp}
            <button
                type="button"
                class="header-action"
                aria-label={helpLabel}
                title={helpLabel}
                on:click={(e) => dispatch("help", e)}
            >
                <Help size={20} />
            </button>
        {/if}
        <button
            type="button"
            class="header-action"
            aria-label={closeLabel}
            title={closeLabel}
            on:click={(e) => dispatch("close", e)}
        >
            <Close size={20} />
        </button>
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
        flex-shrink: 0;
        align-items: stretch;
        min-height: 3rem;
        background-color: var(--cds-ui-02);
        box-sizing: border-box;
    }

    .title {
        flex: 1 1 auto;
        min-width: 0;
        align-self: center;
        /* The global .heading-03 has a bottom margin that would push the title off-centre. */
        margin: 0;
        padding: var(--cds-spacing-03) var(--cds-spacing-03) var(--cds-spacing-03) var(--cds-spacing-05);
        overflow-wrap: anywhere;
    }

    .actions {
        display: flex;
        flex-shrink: 0;
    }

    /* Square buttons spanning the full header height, like the Carbon UI-shell header actions. */
    .header-action {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 3rem;
        padding: 0;
        border: none;
        background: transparent;
        color: var(--cds-icon-01, #161616);
        cursor: pointer;
        transition: background-color 70ms cubic-bezier(0.2, 0, 0.38, 0.9);
    }

    .header-action:hover {
        background-color: var(--cds-hover-ui);
    }

    .header-action:active {
        background-color: var(--cds-active-ui);
    }

    .header-action:focus-visible {
        outline: 2px solid var(--cds-focus, #0f62fe);
        outline-offset: -2px;
    }
</style>
