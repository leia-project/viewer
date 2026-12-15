<script lang="ts">
	import Page from "$lib/components/Page.svelte";
	import { app } from "$lib/app/app";
	import type { PageData } from "./$types";

	export let data: PageData;
	export let params: Record<string, string> = {};

	app.configUrl.set(data.configUrl);
</script>

<Page />