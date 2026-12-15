<script lang="ts">
	import { page } from '$app/stores';
	import PageNotFound from '$lib/components/PageNotFound.svelte';
</script>

{#if $page.status === 404}
	<PageNotFound redirectUrl={$page.data.generalConfig?.notFound?.redirect} image={$page.data.generalConfig?.notFound?.image} />
{:else}
	<h1>{$page.status}</h1>
	<p>{$page.error?.message}</p>
{/if}