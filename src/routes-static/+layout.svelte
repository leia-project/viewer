<script lang="ts">
	import { onMount } from 'svelte';
	import { app } from '$lib/app/app';
	import { page } from '$app/stores';
	import { ConfigSettings } from '$lib/app/config-settings';
	import { getRequestedConfigUrl } from '$lib/app/config-url';
	import { setupLocalization } from '$lib/i18n/localization';
	import '../routes/app.css';	

	// svelte-ignore unused-export-let
	export let params: Record<string, string> = {};

	app.init();
	setupLocalization("nl");

	onMount(async () => {
		let configUrl = getRequestedConfigUrl();
		// Look for name in URL that corresponds to a config name
		if (!configUrl) {
			if ($page.params.config) {
				const response = await fetch(process.env.CONFIG_SERVER_URL + `/overview?mode=dt&q=${encodeURIComponent($page.params.config)}`);
				if (response.ok) {
					const responseJson = await response.json();
					configUrl = responseJson[0].url;
				}
			}
		}
		app.configSettings.set(new ConfigSettings(configUrl ?? (process.env.CONFIG_URL ?? "")));
	})
	
</script>

<main>
	<slot />
</main>

<style>
	main {
		width: 100%;
		height: 100%;
		margin: 0 auto;
		box-sizing: border-box;
		overflow-y: auto;
	}
</style>
