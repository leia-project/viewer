<script lang="ts">
	import { app } from '$lib/app/app';
	import { setupLocalization } from '$lib/i18n/localization';
	import { base } from '$app/paths';
	import { addNotFoundTranslations } from '$lib/app/general-config';
	import type { LayoutData } from './$types';

	import './app.css';	

	export let data: LayoutData;
	// svelte-ignore unused-export-let
	export let params: Record<string, string> = {};

	app.init();

	// Because of how the viewer is set up, we cannot initialize the localization
	// with the language from the config at first. Therefore we set it to a default
	setupLocalization("nl");
	app.generalConfig = data.generalConfig;
	addNotFoundTranslations(data.generalConfig);

</script>


<svelte:head>
	<!-- Relative URLs (app assets, config logos/paths) resolve against the app root; the trailing slash is required -->
	<base href="{base}/" />
</svelte:head>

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
