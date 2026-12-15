import { addMessages } from "svelte-i18n";
import { languages } from "$lib/i18n/localization";

/** Per-language texts for the not-found page, e.g. `{ lang: "nl", translations: { redirectText: "…" } }`. */
export type NotFoundTranslation = { lang: string; translations: Record<string, unknown> };

/** Deployment-wide settings loaded from GENERAL_CONFIG_URL. Everything is optional. */
export type GeneralConfig = {
	/**
	 * Default viewer config values (`viewer`, `tools`, `layers`, `groups`, …). Each viewer config is merged
	 * over these: objects merge key by key, other values (including arrays) from the viewer config win.
	 */
	defaults?: Record<string, unknown>;
	notFound?: {
		/** Image shown on the not-found page. */
		image?: string;
		/** Link target of the not-found page button. */
		redirect?: string;
		/** Overrides for the `error.notFound.*` i18n keys (`title`, `description`, `redirectText`). */
		translations?: Array<NotFoundTranslation>;
	};
};

/**
 * Registers the general config's not-found texts. They can only replace existing string keys in the
 * `error.notFound` i18n scope of a known language, so a deployment can reword the not-found page but
 * cannot add or override any other text of the viewer.
 * Must run after `setupLocalization`, otherwise the built-in messages overwrite these.
 */
export function addErrorTranslations(generalConfig: GeneralConfig | undefined): void {
	for (const entry of generalConfig?.notFound?.translations ?? []) {
		const language = languages.find((l) => l.shortName === entry?.lang);
		if (!language) {
			console.warn(`General config: ignoring not-found translations for unknown language "${entry?.lang}".`);
			continue;
		}
		const builtIn: Record<string, unknown> = language.translations?.error?.notFound ?? {};
		const notFound: Record<string, string> = {};
		for (const [key, value] of Object.entries(entry.translations ?? {})) {
			if (typeof value === "string" && Object.hasOwn(builtIn, key) && typeof builtIn[key] === "string") {
				notFound[key] = value;
			} else {
				console.warn(`General config: ignoring not-found translation "${key}" for "${entry.lang}".`);
			}
		}
		if (Object.keys(notFound).length > 0) addMessages(language.shortName, { error: { notFound } });
	}
}

export async function loadGeneralConfig(fetchFn: typeof fetch): Promise<GeneralConfig | undefined> {
	const generalConfigUrl = process.env.GENERAL_CONFIG_URL;
	if (!generalConfigUrl) return undefined;
	try {
		const response = await fetchFn(generalConfigUrl);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return await response.json();
	} catch (e) {
		console.warn("Failed to load general config", e);
		return undefined;
	}
}