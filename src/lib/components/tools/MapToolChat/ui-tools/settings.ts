import { writable } from "svelte/store";

import { appStorage } from "$lib/i18n/app-storage";

import type { ApprovalMode, UiTool } from "./types";

/* Wat de gebruiker zelf heeft gekozen per instructie. Bewaard in localStorage. */
export const uiToolApproval = writable<Record<string, ApprovalMode>>({});

appStorage.register<Record<string, ApprovalMode>>(uiToolApproval, "chat.uiToolApproval", {});

/* De beginwaarde per tool uit de config (`settings.toolApproval` van de chat-tool). */
export const configToolApproval = writable<Record<string, ApprovalMode>>({});

/* Wat geldt voor deze tool: de keuze van de gebruiker, anders de config, anders de
   standaard van de tool zelf. */
export function approvalFor(
	tool: UiTool,
	chosen: Record<string, ApprovalMode>,
	configured: Record<string, ApprovalMode>
): ApprovalMode {
	return chosen[tool.name] ?? configured[tool.name] ?? tool.defaultApproval;
}

export function setApproval(toolName: string, mode: ApprovalMode): void {
	uiToolApproval.update((current) => ({ ...current, [toolName]: mode }));
}
