import { addMessages } from "svelte-i18n";
import { languages } from "$lib/i18n/localization";

/** Deployment-wide settings loaded from GENERAL_CONFIG_URL. Everything is optional. */
export type GeneralConfig = {
	/**
	 * Default viewer config values (`viewer`, `tools`, `layers`, `groups`, …). Each viewer config is merged
	 * over these: objects merge key by key, other values (including arrays) from the viewer config win.
	 */
	defaults?: Record<string, unknown>;
	notFound?: {
		/** Image shown on the not-found page (`""` hides it). */
		image?: string;
		/** Logo shown in the not-found page's header bar (no header bar without one). */
		logo?: string;
		/** Link target of the not-found page button. */
		redirect?: string;
		/** Overrides for the `errors.notFound.*` i18n keys (`title`, `description`, `redirectText`). */
		translations?: NotFoundTranslations;
	};
};

/** Not-found page texts per language code, e.g. `{ nl: { redirectText: "…" } }`. */
export type NotFoundTranslations = Record<string, Record<string, unknown>>;

/**
 * Registers the general config's not-found texts, replacing existing string keys in the `errors.notFound` i18n scope
 * Must run after `setupLocalization`, otherwise the built-in messages overwrite these.
 */
export function addNotFoundTranslations(generalConfig: GeneralConfig | undefined): void {
	for (const [lang, translations] of Object.entries(generalConfig?.notFound?.translations ?? {})) {
		const language = languages.find((l) => l.shortName === lang);
		if (!language) {
			console.warn(`General config: ignoring not-found translations for unknown language "${lang}".`);
			continue;
		}
		const builtIn: Record<string, unknown> = language.translations?.errors?.notFound ?? {};
		const notFound: Record<string, string> = {};
		for (const [key, value] of Object.entries(translations ?? {})) {
			if (typeof value === "string" && Object.hasOwn(builtIn, key) && typeof builtIn[key] === "string") {
				notFound[key] = value;
			} else {
				console.warn(`General config: ignoring not-found translation "${key}" for "${lang}".`);
			}
		}
		if (Object.keys(notFound).length > 0) addMessages(language.shortName, { errors: { notFound } });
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