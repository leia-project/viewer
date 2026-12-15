import { loadGeneralConfig } from '$lib/app/general-config';
import type { LayoutLoad } from './$types';

export const ssr = false;
export const csr = true;
export const prerender = false;

export const load: LayoutLoad = async ({ fetch }) => ({
	generalConfig: await loadGeneralConfig(fetch)
});