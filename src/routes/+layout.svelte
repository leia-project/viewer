<script lang="ts">
	import { app } from '$lib/app/app';
	import { setupLocalization } from '$lib/i18n/localization';
	import { addErrorTranslations } from '$lib/app/general-config';
	import type { LayoutData } from './$types';

	import './app.css';	

	export let data: LayoutData;
	export let params: Record<string, string> = {};

	app.init();

	/* const translations = new Array<{ locale: string, translations: {} }>();
	translations.push({ locale: "en", translations: {
		tools: { layerTools: { theme: { legend: "Legend "} } }
	}}); */

	// Because of how the viewer is set up, we cannot initialize the localization
	// with the language from the config at first. Therefore we set it to a default
	setupLocalization("nl");
	addErrorTranslations(data.generalConfig);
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
