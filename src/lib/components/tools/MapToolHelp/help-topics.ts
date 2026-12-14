/** Id of the help tool, as registered in the tool menu. */
export const HELP_TOOL_ID = "help";

/** Help tab of the layer library; always present, the library opens as a modal rather than a tool panel. */
export const LIBRARY_HELP_ID = "layerLibrary";

/** Tools that have their own tab in the help modal, in tab order. Their panel header shows a help button. */
export const TOOL_HELP_IDS = ["layerManager", "flooding", "rainStress", "stories", "isochrones", "zonalStatistics"] as const;

export type ToolHelpId = (typeof TOOL_HELP_IDS)[number];

export function hasToolHelp(toolId: string | undefined): toolId is ToolHelpId {
	return (TOOL_HELP_IDS as ReadonlyArray<string>).includes(toolId ?? "");
}

/** How long the help button stays highlighted after the start-up help is closed. */
export const HELP_HIGHLIGHT_MS = 8000;
