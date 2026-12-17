import { error } from "@sveltejs/kit";

// A plain file name only: no scheme, host, path separators or `..`, so `?config=` can never leave the config server
const CONFIG_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$/;

/**
 * Reads `?config=<file name>` from the given URL and returns the candidate URLs on the config server, in order:
 * `<name>.json` as given, or for a name without `.json` first `<name>.config.json`, then `<name>.json`.
 * A config can inject HTML into the viewer, so anything else (full URLs, paths) is ignored and configs only come
 * from the config server.
 */
export function getRequestedConfigUrls(pageUrl: URL = new URL(window.location.href)): Array<string> | null {
	const fileName = pageUrl.searchParams.get("config");
	if (!fileName) return null;
	if (!process.env.CONFIG_SERVER_URL || !CONFIG_FILE_NAME.test(fileName)) {
		console.warn(`Ignoring ?config=${fileName}: only a config file name on CONFIG_SERVER_URL is accepted.`);
		return null;
	}
	const serverUrl = process.env.CONFIG_SERVER_URL.replace(/\/+$/, "");
	const fileNames = fileName.toLowerCase().endsWith(".json") ? [fileName] : [`${fileName}.config.json`, `${fileName}.json`];
	return fileNames.map((name) => `${serverUrl}/${name}`);
}

/**
 * Resolves the config URL for a page load: a valid `?config=<file name>` (on the config server) wins, then the `[[config]]` route
 * parameter is looked up on the config server, otherwise CONFIG_URL is used.
 * Throws a SvelteKit 404 when a named config does not exist, so `+error.svelte` renders.
 */
export async function resolveConfigUrl(fetchFn: typeof fetch, pageUrl: URL, configName?: string): Promise<string> {
	const requested = getRequestedConfigUrls(pageUrl);
	if (requested) return assertConfigExists(fetchFn, requested);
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

/**
 * Returns the first candidate URL the config server does not report as missing, or throws a SvelteKit 404 when all
 * are. Only a definite 404 counts as missing: network or CORS failures and other statuses are left to the config
 * loader, so a flaky check never blocks a config that may exist.
 */
async function assertConfigExists(fetchFn: typeof fetch, candidateUrls: Array<string>): Promise<string> {
	for (const url of candidateUrls) {
		try {
			const response = await fetchFn(url, { method: "HEAD" });
			if (response.status !== 404) return url;
		} catch {
			return url;
		}
	}
	error(404, "Not found");
}
