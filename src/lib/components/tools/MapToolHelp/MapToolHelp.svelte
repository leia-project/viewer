<script lang="ts">
    import { getContext, onDestroy } from "svelte";
    import type { ComponentType } from "svelte";
    import { _ } from "svelte-i18n";
    import { get, writable, type Readable } from "svelte/store";
	import { Help } from "carbon-icons-svelte";
    import { appStorage } from "$lib/i18n/app-storage";
    import { MapToolMenuOption } from "../MapToolMenuOption";
    import MapToolHelpView from "./MapToolHelpView.svelte";
    import { HELP_HIGHLIGHT_MS } from "./help-topics";

    const { registerTool, getMapContainer, tools } = getContext<{
        registerTool: (tool: MapToolMenuOption) => void;
        getMapContainer: () => HTMLElement;
        tools: Readable<Array<MapToolMenuOption>>;
    }>("mapTools");

    export let id: string;
    export let label: string;
    export let icon: any = Help;

    const showOnStart = writable<boolean>(false);

    const tool = new MapToolMenuOption(id, icon, label, true, undefined, true, false);
    registerTool(tool);

    tool.onToolButtonClick = (e: CustomEvent<any>) => {
        clearHighlight();
        // Set when the help is opened from a tool header, to start on that tool's tab.
        showHelp(e?.detail?.helpToolId);
    };

    let helpView: MapToolHelpView | undefined = undefined;
    // True while the help that opened automatically on start is shown.
    let shownOnStart = false;
    let highlightTimeout: ReturnType<typeof setTimeout> | undefined;

    tool.settings.subscribe((settings) => {
        if (settings) {
            if (settings.showOnStart !== undefined) {
                const init = appStorage.getValue("showHelpOnStart", settings.showOnStart);
                appStorage.register<boolean>(showOnStart, "showHelpOnStart", init);

                if (settings.showOnStart === true && init === true) {
                    showHelp();
                    shownOnStart = true;
                }
            }
        }
    });

    function showHelp(initialToolId?: string): void {
        const container = getMapContainer();

        if (helpView) {
            helpView.$destroy();
        }
        shownOnStart = false;

        helpView = new MapToolHelpView({
            target: container,
            props: {
                showOnStart: get(showOnStart),
                initialToolId: typeof initialToolId === "string" ? initialToolId : undefined,
                toolIcons: Object.fromEntries(get(tools).map((t) => [t.id, t.icon as unknown as ComponentType]))
            }
        });

        helpView.$on("remove", () => {
            removeView();
        });

        helpView.$on("removeDontShow", () => {
            showOnStart.set(false);
            removeView();
        });
    }

    function removeView(): void {
        if (helpView) {
            helpView.$destroy();
            helpView = undefined;
        }
        // A first-time visitor has just closed the start-up help: show where it can be found again.
        if (shownOnStart) {
            shownOnStart = false;
            highlightHelpButton();
        }
    }

    function highlightHelpButton(): void {
        clearHighlight();
        tool.highlight.set({ hint: get(_)("tools.help.reopenHint") });
        highlightTimeout = setTimeout(clearHighlight, HELP_HIGHLIGHT_MS);
    }

    function clearHighlight(): void {
        if (highlightTimeout !== undefined) clearTimeout(highlightTimeout);
        highlightTimeout = undefined;
        tool.highlight.set(undefined);
    }

    onDestroy(() => {
        clearHighlight();
        helpView?.$destroy();
    });
</script>
