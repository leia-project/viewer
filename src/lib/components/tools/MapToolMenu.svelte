<script lang="ts">
    import { onDestroy, setContext } from "svelte";
    import { get, writable, type Unsubscriber } from "svelte/store";
    import { _ } from "svelte-i18n";
    import { ChevronLeft, ChevronRight } from "carbon-icons-svelte";

    import type { Map } from "$lib/map-cesium/map";
    import type { MapToolMenuOption } from "./MapToolMenuOption";
    import ToolButton from "./MapToolButton.svelte";
    import MapToolHeader from "./MapToolHeader.svelte";
    import { HELP_TOOL_ID, hasToolHelp } from "./MapToolHelp/help-topics";


    export let expanded: boolean = false;
    export let expandText = "Expand";
    export let collapseText = "Collapse";
    export let map: Map;

    const DEFAULT_PANEL_WIDTH = "21rem";
    const MIN_PANEL_WIDTH = 240;
    // The map keeps at least this much room when the panel is dragged wider.
    const MIN_MAP_WIDTH = 160;
    const KEYBOARD_RESIZE_STEP = 16;

    const tools = writable<Array<MapToolMenuOption>>(new Array<MapToolMenuOption>());
    const selectedTool = writable<MapToolMenuOption | undefined>(undefined);

    let toolContainer: HTMLElement;
    let toolContentContainer: HTMLElement;
    let widthUnsubscribe: Unsubscriber | undefined;
    let panelWidth = 0;
    let resizing = false;
    let resizeStartX = 0;
    let resizeStartWidth = 0;
    $: expandCollapseText = expanded ? collapseText : expandText;
    $: helpAvailable = $tools.some((t) => t.id === HELP_TOOL_ID);
    // Keeps the resize cursor and prevents text selection while the pointer is outside the handle.
    $: if (typeof document !== "undefined") document.body.classList.toggle("panel-resizing", resizing);

    onDestroy(() => {
        if (typeof document !== "undefined") document.body.classList.remove("panel-resizing");
    });

    // If the map is set, pass settings to tool if present
    map.configLoaded.subscribe((loaded) => {
        if (loaded) {
            for (let i = 0; i < $tools.length; i++) {
                loadToolSettings($tools[i].id);
            }
        }
    });

    selectedTool.subscribe((st) => {
        enableInteractions();

        if (widthUnsubscribe) {
            widthUnsubscribe();
        }

        widthUnsubscribe = st
            ? st.width.subscribe((w) => {
                  setToolContainerWidth(w || DEFAULT_PANEL_WIDTH);
              })
            : undefined;

        if (st && st.blockInteractionsFromOthers) {
            disableInteractionFromOtherTools(st.id);
        }
        if (!st) {
            setToolContainerWidth("0rem");
        }
    });

    function disableInteractionFromOtherTools(id: string) {
        for (let i = 0; i < $tools.length; i++) {
            if ($tools[i].id !== id) {
                $tools[i].interactionsBlocked.set(true);
            }
        }
    }

    function enableInteractions() {
        for (let i = 0; i < $tools.length; i++) {
            $tools[i].interactionsBlocked.set(false);
        }
    }

    function setToolContainerWidth(value: string) {
        if (toolContainer) {
            toolContainer.style.width = value;
        }
    }

    function maxPanelWidth(): number {
        const left = toolContainer.getBoundingClientRect().left;
        return Math.max(MIN_PANEL_WIDTH, window.innerWidth - left - MIN_MAP_WIDTH);
    }

    function resizePanel(width: number): void {
        const tool = $selectedTool;
        if (!tool || !toolContainer) return;
        const clamped = Math.round(Math.min(Math.max(width, MIN_PANEL_WIDTH), maxPanelWidth()));
        // Stored on the tool, so the panel keeps this width until the tool sets its own width again.
        tool.width.set(`${clamped}px`);
        panelWidth = clamped;
    }

    function onResizeStart(event: PointerEvent): void {
        if (event.button !== 0 || !toolContainer) return;
        event.preventDefault();
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        resizing = true;
        resizeStartX = event.clientX;
        resizeStartWidth = toolContainer.getBoundingClientRect().width;
    }

    function onResizeMove(event: PointerEvent): void {
        if (!resizing) return;
        resizePanel(resizeStartWidth + event.clientX - resizeStartX);
    }

    function onResizeEnd(event: PointerEvent): void {
        if (!resizing) return;
        resizing = false;
        const handle = event.currentTarget as HTMLElement;
        if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    }

    function onResizeKey(event: KeyboardEvent): void {
        const step = event.shiftKey ? KEYBOARD_RESIZE_STEP * 4 : KEYBOARD_RESIZE_STEP;
        const current = toolContainer.getBoundingClientRect().width;
        if (event.key === "ArrowLeft") {
            resizePanel(current - step);
        } else if (event.key === "ArrowRight") {
            resizePanel(current + step);
        } else {
            return;
        }
        event.preventDefault();
    }

    function loadToolSettings(toolId: string) {
        if (!map || !map.toolSettings) {
            return;
        }

        const tool = $tools.find((t) => t.id === toolId);
        const toolConfig = map.toolSettings.find((t: any) => t.id === toolId);

        if (!tool || !toolConfig) {
            return;
        }

        tool.settings.set(toolConfig.settings);
        setDefaultSelectedTool(tool);
    }

    function setDefaultSelectedTool(tool: MapToolMenuOption) {
        const startToolOpen: string | undefined = map.viewerSettings.startToolOpen ?? undefined;
        if (tool.id === startToolOpen) {
            // Create a synthetic event to simulate a tool click
            // Needed to make layerlibrary open on start
            const e = new CustomEvent('toolOpen', {
                detail: { source: 'startToolOpen' }
            });
            selectTool(e, tool);
        }
    }

    setContext("mapTools", {
        registerTool: (tool: MapToolMenuOption) => {
            tools.set([...$tools, tool]);
            loadToolSettings(tool.id);
        },
        selectTool: (tool: MapToolMenuOption) => {
            selectedTool.set(tool);
        },
        getMapContainer: () => {
            return map.getContainer();
        },
        disableInteractionFromOtherTools: (id: string) => {
            disableInteractionFromOtherTools(id);
        },
        enableInteractionsFromOtherTools: () => {
            enableInteractions();
        },
        getToolContainer: () => {
            return toolContainer;
        },
        getToolContentContainer: () => {
            return toolContentContainer;
        },
        map,
        selectedTool,
        tools: { subscribe: tools.subscribe },
        openTool
    });

    /**
     * Opens a registered tool as if its menu button was clicked, without closing it when it is already open.
     * `detail` is passed to the tool's click handler. Returns false when no such tool is registered.
     */
    function openTool(id: string, detail: Record<string, unknown> = {}): boolean {
        const tool = get(tools).find((t) => t.id === id);
        if (!tool) return false;

        if (tool.openMenuOnClick) {
            selectedTool.set(tool);
        }
        tool.fireClick(new CustomEvent("toolOpen", { detail: { source: "openTool", ...detail } }));
        return true;
    }

    function selectTool(event: CustomEvent<any>, tool: MapToolMenuOption): void {
        if (tool.openMenuOnClick) {
            toggleSelectedTool(tool);
        }

        tool.fireClick(event);
    }
    
    function toggleSelectedTool(tool: MapToolMenuOption): void {
        if ($selectedTool === tool) {
            selectedTool.set(undefined);
        } else {
            selectedTool.set(tool);
        }
    }
</script>

<div class="tosti-tool-menu">
    <div class="options-bar">
        <div class="options">
            {#each $tools as tool}
                {#if tool.bottom !== true && tool.showInToolbar}
                    <ToolButton
                        on:click={(e) => {
                            selectTool(e, tool);
                        }}
                        {tool}
                        showLabel={expanded}
                    />
                {/if}
            {/each}
        </div>

        <div class="options bottom-options">
            {#each $tools as tool}
                {#if tool.bottom === true && tool.showInToolbar}
                    <ToolButton
                        on:click={(e) => {
                            selectTool(e, tool);
                        }}
                        {tool}
                        showLabel={expanded}
                    />
                {/if}
            {/each}

            <div class="menu-toggle">
                <ToolButton
                    on:click={(e) => {
                        expanded = !expanded;
                    }}
                    tool={undefined}
                    overrideIcon={expanded ? ChevronLeft : ChevronRight}
                    overrideLabel={expandCollapseText}
                    overrideActive={false}
                    showLabel={expanded}
                />
            </div>
        </div>
    </div>

    <div bind:this={toolContainer} class="tool" class:tool-inactive={$selectedTool === undefined}>
        {#if $selectedTool !== undefined}
            <MapToolHeader
                tool={$selectedTool}
                showHelp={helpAvailable && hasToolHelp($selectedTool.id)}
                on:help={() => {
                    if ($selectedTool) openTool(HELP_TOOL_ID, { helpToolId: $selectedTool.id });
                }}
                on:close={() => {
                    selectedTool.set(undefined);
                }}
            />
        {/if}

        <div class="content-wrapper" bind:this={toolContentContainer}>
            <div class="tool-content">
                <slot class="slot" />
            </div>
        </div>
        <div class="overflow-gradient" />

        {#if $selectedTool !== undefined}
            <!-- svelte-ignore a11y-no-noninteractive-tabindex a11y-no-noninteractive-element-interactions -->
            <div
                class="resize-handle"
                class:resize-handle--active={resizing}
                role="separator"
                aria-orientation="vertical"
                aria-label={$_("tools.menu.resizePanel")}
                aria-valuenow={panelWidth || undefined}
                aria-valuemin={MIN_PANEL_WIDTH}
                title={$_("tools.menu.resizePanel")}
                tabindex="0"
                on:focus={() => (panelWidth = Math.round(toolContainer.getBoundingClientRect().width))}
                on:pointerdown={onResizeStart}
                on:pointermove={onResizeMove}
                on:pointerup={onResizeEnd}
                on:pointercancel={onResizeEnd}
                on:keydown={onResizeKey}
            />
        {/if}
    </div>
</div>

<style>
    .tosti-tool-menu {
        position: relative;
        height: 100%;
        width: fit-content;
        max-width: 100vw;
        display: flex;
        box-sizing: border-box;
        background-color: var(--cds-ui-02);
        z-index: 10;
    }

    .menu-toggle:hover :global(.tool-icon) {
        fill: var(--cds-link-primary, #0f62fe);
    }

    .options-bar {
        height: 100%;
        width: fit-content;
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        border-right: 1px solid var(--cds-ui-03);
    }

    .options {
        display: flex;
        flex-direction: column;
    }

    .tool {
        position: relative;
        height: 100%;
        background-color: var(--cds-ui-02);
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        width: 21rem;
        /* Allow the panel to shrink below its set width so it never
           extends past the viewport on small/mobile screens */
        min-width: 0;
    }

    .tool-inactive {
        visibility: hidden;
        width: 0px;
        padding: 0;
        margin: 0;
    }

    .tool-content {
        width: 100%;
        background-color: var(--cds-ui-02);
        overflow: hidden;
        box-sizing: border-box;
        margin-bottom: var(--cds-spacing-07);
    }

    .content-wrapper {
        position: relative;
        box-sizing: border-box;
        width: 100%;
        flex-grow: 1;
        overflow-y: auto;
        overflow-x: hidden;
    }

    @supports selector(::-webkit-scrollbar) {
        .content-wrapper {
            scrollbar-gutter: stable;
        }
    }

    .overflow-gradient {
        position: absolute;
        bottom: 0;
        left: 0;
        width: 100%;
        height: 1.5rem;
        background: linear-gradient(0deg, var(--cds-ui-02) 5%, rgba(218, 28, 28, 0) 100%);
        z-index: 1;
    }

    .resize-handle {
        position: absolute;
        top: 0;
        right: -0.375rem;
        width: 0.5rem;
        height: 100%;
        cursor: col-resize;
        touch-action: none;
        z-index: 2;
    }

    .resize-handle::after {
        content: "";
        position: absolute;
        top: 0;
        left: calc(50% - 1px);
        width: 2px;
        height: 100%;
        background-color: transparent;
        transition: background-color 0.15s;
    }

    .resize-handle:hover::after,
    .resize-handle:focus-visible::after,
    .resize-handle--active::after {
        background-color: var(--cds-interactive-01, #0f62fe);
    }

    .resize-handle:focus {
        outline: none;
    }

    :global(body.panel-resizing) {
        cursor: col-resize;
        user-select: none;
    }

    @media (prefers-reduced-motion: reduce) {
        .resize-handle::after {
            transition: none;
        }
    }
</style>
