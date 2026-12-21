<script lang="ts">
	import { page } from '$app/stores';
	import { app } from '$lib/app/app';
	import PageNotFound from '$lib/components/PageNotFound.svelte';

	const notFound = app.generalConfig?.notFound;

</script>


{#if $page.status === 404}
	<PageNotFound redirect={notFound?.redirect} image={notFound?.image} logo={notFound?.logo} />
{:else}
	<h1>{$page.status}</h1>
	<p>{$page.error?.message}</p>
{/if}