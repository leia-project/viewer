import { error } from "@sveltejs/kit";

function originOf(url: string | undefined): string | undefined {
	if (!url) return undefined;
	try {
		return new URL(url, window.location.href).origin;
	} catch {
		return undefined;
	}
}

/**
 * A config can inject HTML into the viewer, so `?config=` only accepts the viewer's own origin,
 * the origins of the configured CONFIG_URL / CONFIG_SERVER_URL and those in CONFIG_ALLOWED_ORIGINS.
 */
export function isAllowedConfigUrl(configUrl: string): boolean {
	let url: URL;
	try {
		url = new URL(configUrl, window.location.href);
	} catch {
		return false;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return false;

	const allowedOrigins = [
		window.location.href,
		process.env.CONFIG_URL,
		process.env.CONFIG_SERVER_URL,
		...(process.env.CONFIG_ALLOWED_ORIGINS ?? "").split(",")
	].map((entry) => originOf(entry?.trim()));

	return allowedOrigins.includes(url.origin);
}

/** Reads `?config=` from the given URL, ignoring it when its origin is not allowed. */
export function getRequestedConfigUrl(pageUrl: URL = new URL(window.location.href)): string | null {
	const configUrl = pageUrl.searchParams.get("config");
	if (configUrl && !isAllowedConfigUrl(configUrl)) {
		console.warn(`Ignoring ?config=${configUrl}: origin is not in CONFIG_ALLOWED_ORIGINS.`);
		return null;
	}
	return configUrl;
}

/**
 * Resolves the config URL for a page load: an allowed `?config=` wins, then the `[[config]]` route
 * parameter is looked up on the config server, otherwise CONFIG_URL is used.
 * Throws a SvelteKit 404 when a named config does not exist, so `+error.svelte` renders.
 */
export async function resolveConfigUrl(fetchFn: typeof fetch, pageUrl: URL, configName?: string): Promise<string> {
	const requested = getRequestedConfigUrl(pageUrl);
	if (requested) return requested;
	if (!configName) return process.env.CONFIG_URL ?? "";

	let response: Response;
	try {
		response = await fetchFn(`${process.env.CONFIG_SERVER_URL}/overview?mode=dt&q=${encodeURIComponent(configName)}`);
	} catch {
		error(503, "Config server unreachable");
	}
	if (response.status === 404) error(404, "Not found");
	if (!response.ok) error(502, "Config server error");

	let entries: unknown;
	try {
		entries = await response.json();
	} catch {
		error(502, "Invalid config server response");
	}
	const configUrl = findConfigUrl(entries, configName);
	if (!configUrl) error(404, "Not found");
	return configUrl;
}

/** Slug of a config URL as used in viewer paths: its file name without extension (`…/zeeland.json` → `zeeland`). */
export function configSlug(configUrl: string): string {
	const parts = new URL(configUrl, window.location.href).pathname.split("/");
	return parts[parts.length - 1].split(".")[0];
}

/**
 * `/overview?q=` is a search, so prefer the entry whose slug equals the requested name and only fall back
 * to the first (best) match when there is no exact one.
 */
function findConfigUrl(entries: unknown, configName: string): string | undefined {
	if (!Array.isArray(entries)) return undefined;
	const urls = entries.map((e) => e?.url).filter((url): url is string => typeof url === "string" && url !== "");
	const name = configName.toLowerCase();
	return urls.find((url) => {
		try {
			return configSlug(url).toLowerCase() === name;
		} catch {
			return false;
		}
	}) ?? urls[0];
}
