import { resolveConfigUrl } from '$lib/app/config-url';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, params }) => ({
	configUrl: await resolveConfigUrl(fetch, url, params.config)
});