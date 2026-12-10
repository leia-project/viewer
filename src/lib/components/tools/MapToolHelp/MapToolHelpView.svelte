<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount, tick } from "svelte";
    import type { ComponentType } from "svelte";
    import { get, writable, type Unsubscriber } from "svelte/store";
    import { _ } from "svelte-i18n";
    import { Modal } from "carbon-components-svelte";
    import { Folder, Help, Information, Layers, Move } from "carbon-icons-svelte";

    import { app } from '$lib/app/app';
    import TabIntro from './Tabs/TabIntro.svelte';
    import TabMovement from './Tabs/TabMovement.svelte';
    import TabLibrary from './Tabs/TabLibrary.svelte';
    import TabLayerManager from "./Tabs/TabLayerManager.svelte";
    import TabFlooding from "./Tabs/TabFlooding.svelte";
    import TabRainStress from "./Tabs/TabRainStress.svelte";
    import TabStories from "./Tabs/TabStories.svelte";
    import TabIsochrones from "./Tabs/TabIsochrones.svelte";
    import TabZonalStatistics from "./Tabs/TabZonalStatistics.svelte";
	import type { IDownloadButton } from "./download-button";
    import { LIBRARY_HELP_ID, TOOL_HELP_IDS, type ToolHelpId } from "./help-topics";
    

    export let showOnStart: boolean = false;
    /** Tool whose help chapter is selected when the modal opens (e.g. from a tool header). */
    export let initialToolId: string | undefined = undefined;
    /** Menu icon per tool id, so a chapter shows the same icon as the tool's menu button. */
    export let toolIcons: Record<string, ComponentType> = {};

    interface ITabComponent {
        id: string;
        label: string;
        icon: ComponentType;
        component: ComponentType;
        props?: Record<string, any>;
    }

    const toolTabComponents: Record<ToolHelpId, ComponentType> = {
        layerManager: TabLayerManager,
        flooding: TabFlooding,
        rainStress: TabRainStress,
        stories: TabStories,
        isochrones: TabIsochrones,
        zonalStatistics: TabZonalStatistics
    };

    // Used when the tool did not register a menu icon (e.g. it is not enabled).
    const fallbackIcons: Record<string, ComponentType> = {
        [LIBRARY_HELP_ID]: Folder,
        layerManager: Layers
    };

	const map = app.map;
    const base = process.env.APP_URL;
    const dispatch = createEventDispatcher();

    let selectedTab = 0;
    let chapterButtons: Array<HTMLButtonElement> = [];
    let content: HTMLElement;

    const toolConfigs = writable<Record<string, any>>({});
    const tabs = writable<ITabComponent[]>([]);
    const unsubscribers: Unsubscriber[] = [];

    onMount(() => {
        const tools = $map?.config?.tools;
        if (Array.isArray(tools)) {
            toolConfigs.set(Object.fromEntries(tools.map((tool: any) => [tool.id, tool])));
        }
        // Rebuild when the config arrives and when the language changes.
        unsubscribers.push(toolConfigs.subscribe(buildTabs), _.subscribe(buildTabs));

        if (initialToolId) {
            const index = get(tabs).findIndex((tab) => tab.id === initialToolId);
            if (index >= 0) selectedTab = index;
        }
    });

    onDestroy(() => unsubscribers.forEach((unsubscribe) => unsubscribe()));

    function iconFor(id: string): ComponentType {
        return toolIcons[id] ?? fallbackIcons[id] ?? Help;
    }

    function buildTabs(): void {
        const configs = get(toolConfigs);
        const translate = get(_);
        // The help texts name the tool as it appears in the menu: its `alias` when set, its own label otherwise.
        const toolTitle = (id: string): string => configs[id]?.settings?.alias || translate(`tools.${id}.label`);

        tabs.set([
            { id: "intro", label: translate("tools.help.tabs.intro"), icon: Information, component: TabIntro, props: introProps(configs) },
            { id: "movement", label: translate("tools.help.tabs.movement"), icon: Move, component: TabMovement, props: { _, base } },
            { id: LIBRARY_HELP_ID, label: toolTitle(LIBRARY_HELP_ID), icon: iconFor(LIBRARY_HELP_ID), component: TabLibrary, props: { _, base } },
            ...TOOL_HELP_IDS
                .filter((id) => configs[id]?.enabled === true)
                .map((id) => {
                    const label = toolTitle(id);
                    const props = id === "stories" ? storyProps(configs) : undefined;
                    return {
                        id,
                        label,
                        icon: iconFor(id),
                        component: toolTabComponents[id],
                        props: { _, base, toolTitle: label, ...props }
                    };
                })
        ]);
    }

    function introProps(configs: Record<string, any>): Record<string, any> {
        const intro = configs["help"]?.settings?.introSettings;
        const button = intro?.downloadButton;
        return {
            customIntroText: intro?.customDescription ?? undefined,
            downloadButton: (button?.enabled && button.url && button.label ? button : undefined) as IDownloadButton | undefined
        };
    }

    function storyProps(configs: Record<string, any>): Record<string, any> {
        const stories = configs["stories"]?.settings?.stories;
        return {
            storyToolRequestPolygonArea: Array.isArray(stories)
                ? stories.some((story: any) => story?.requestPolygonArea?.enabled)
                : false
        };
    }

    function selectChapter(index: number): void {
        selectedTab = index;
        if (content) content.scrollTop = 0;
    }

    // Arrow keys move between chapters, as in a vertical tab list.
    async function onChapterKey(event: KeyboardEvent, index: number): Promise<void> {
        const last = $tabs.length - 1;
        let next: number;
        if (event.key === "ArrowDown") next = index === last ? 0 : index + 1;
        else if (event.key === "ArrowUp") next = index === 0 ? last : index - 1;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = last;
        else return;

        event.preventDefault();
        selectChapter(next);
        await tick();
        chapterButtons[next]?.focus();
    }

    function removeFromViewDontShowAgain(e: any): void {
        handleE(e);
        dispatch("removeDontShow");
    }

    function removeFromView(e: any): void {
        handleE(e);
        dispatch("remove");
    }

    function handleE(e: any): void {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
    }

</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<help>
    <Modal
        open={true}
        modalHeading={$map?.config?.name ?? $_("tools.help.title")}
        primaryButtonText={$_("tools.help.close")}
        secondaryButtonText={showOnStart ? $_("tools.help.closeDontShowOnStart") : ""}
        size="lg"
        style="margin-bottom: 0;"
        on:click:button--secondary={(e) => {
            removeFromViewDontShowAgain(e);
        }}
        on:open
        on:close={(e) => {
            removeFromView(e);
        }}
        on:submit={(e) => {
            removeFromView(e);
        }}
        >

        <div class="wrapper">
            <div class="chapters" role="tablist" aria-orientation="vertical" aria-label={$_("tools.help.chapters")}>
                {#each $tabs as tab, index (tab.id)}
                    <button
                        bind:this={chapterButtons[index]}
                        type="button"
                        class="chapter"
                        class:chapter--selected={index === selectedTab}
                        role="tab"
                        id="help-chapter-{tab.id}"
                        aria-selected={index === selectedTab}
                        aria-controls="help-chapter-panel"
                        tabindex={index === selectedTab ? 0 : -1}
                        title={tab.label}
                        on:click={() => selectChapter(index)}
                        on:keydown={(e) => onChapterKey(e, index)}
                    >
                        <svelte:component this={tab.icon} size={20} aria-hidden="true" />
                        <span class="chapter-label">{tab.label}</span>
                    </button>
                {/each}
            </div>

            <div
                class="content"
                bind:this={content}
                id="help-chapter-panel"
                role="tabpanel"
                aria-labelledby={$tabs[selectedTab] ? `help-chapter-${$tabs[selectedTab].id}` : undefined}
            >
                {#if $tabs[selectedTab]}
                    <svelte:component this={$tabs[selectedTab].component} {...$tabs[selectedTab].props} />
                {/if}
            </div>
        </div>
    </Modal>
</help>

<style>
    * {
        color: var(--gm-black-color, #333);
    }

    .wrapper {
        height: 100%;
        overflow: hidden;
        display: flex;
        flex-direction: row;
        gap: var(--cds-spacing-05);
    }

    .chapters {
        flex: 0 0 12rem;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        border-right: 1px solid var(--cds-ui-03);
    }

    .chapter {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--cds-spacing-04);
        width: 100%;
        min-height: 3rem;
        padding: var(--cds-spacing-03) var(--cds-spacing-05);
        border: 0;
        background: transparent;
        color: var(--cds-text-02);
        font: inherit;
        font-size: 0.875rem;
        text-align: left;
        cursor: pointer;
        transition: background-color 0.15s;
    }

    .chapter :global(svg) {
        flex-shrink: 0;
        fill: currentColor;
    }

    .chapter:hover {
        background-color: var(--cds-hover-ui, #e5e5e5);
        color: var(--cds-text-01);
    }

    .chapter--selected {
        background-color: var(--cds-ui-02);
        color: var(--cds-text-01);
        font-weight: 600;
    }

    .chapter--selected::before {
        content: "";
        position: absolute;
        top: 0;
        left: 0;
        width: 3px;
        height: 100%;
        background-color: var(--cds-interactive-01, #0f62fe);
    }

    .chapter:focus-visible {
        outline: 2px solid var(--cds-focus, #0f62fe);
        outline-offset: -2px;
    }

    .chapter-label {
        color: inherit;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* Narrow screens keep the rail but only show the chapter icons; the name is the button title. */
    @media (max-width: 42rem) {
        .chapters {
            flex-basis: 3rem;
        }

        .chapter {
            justify-content: center;
            padding: var(--cds-spacing-03) 0;
        }

        .chapter-label {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip: rect(0 0 0 0);
            white-space: nowrap;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .chapter {
            transition: none;
        }
    }

    :global(help .bx--modal-content) {
        margin-bottom: var(--cds-spacing-05);
    }

    .content {
        height: 100%;
        min-width: 0;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        background-color: var(--cds-ui-02);
        padding: var(--cds-spacing-05);
        flex-grow: 1;
        overflow-x: hidden;
        overflow-y: auto;
    }

    :global(help-key) {
        color: black;
        background-color: lightgray;
        border-radius: 6px;
        padding-left: var(--cds-spacing-02);
        padding-right: var(--cds-spacing-02);
        padding-top: var(--cds-spacing-02);
        padding-bottom: var(--cds-spacing-02);
        font-family: monospace;
        font-size: 12px;
        line-height: 5px;
    }
</style>
