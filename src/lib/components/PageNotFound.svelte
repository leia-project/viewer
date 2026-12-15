<script lang="ts">
	import { _ } from "svelte-i18n";
	import { base } from "$app/paths";
	import { safeHttpUrl } from "$lib/app/sanitize";

	export let redirect: string | undefined = undefined;
	export let image: string | undefined = undefined;
	export let logo: string | undefined = undefined;

	// Values may come from the remote general config: relative paths resolve against the app root
	// (the 404 can be shown on any path) and only valid http(s) URLs are used
	const appRoot = `${window.location.origin}${base}/`;

	$: href = safeHttpUrl(redirect, appRoot) ?? appRoot;
	// `image: ""` hides the image
	$: imageSrc = image === undefined ? `${base}/images/404_Pagenotfound.webp` : image ? safeHttpUrl(image, appRoot) : undefined;
	$: logoSrc = logo ? safeHttpUrl(logo, appRoot) : undefined;
</script>

<svelte:head>
	<title>{$_("errors.notFound.title")}</title>
</svelte:head>

<div class="not-found">
	{#if logoSrc}
		<header class="bar">
			<a href={appRoot} class="logo-link">
				<img src={logoSrc} alt={$_("general.logoAlt")} class="logo" />
			</a>
		</header>
	{/if}

	<div class="content" class:has-image={imageSrc}>
		<div class="text">
			<p class="status">404</p>
			<h1>{$_("errors.notFound.title")}</h1>
			<p class="description">{$_("errors.notFound.description")}</p>
			<a class="action" {href}>
				<span>{$_("errors.notFound.redirectText")}</span>
				<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
					<path d="M9.3 3.3 8.6 4l3.5 3.5H2v1h10.1L8.6 12l.7.7L14 8z" />
				</svg>
			</a>
		</div>
		{#if imageSrc}
			<img src={imageSrc} alt="" class="illustration" />
		{/if}
	</div>
</div>

<style>
	.not-found {
		--nf-text: #161616;
		--nf-text-secondary: #525252;
		--nf-border: #e0e0e0;
		--nf-primary: var(--tosti-color-primary, #39870c);
		--nf-primary-hover: #2f6f0a;

		min-height: 100%;
		display: flex;
		flex-direction: column;
		background: #f4f4f4;
		color: var(--nf-text);
	}

	.bar {
		display: flex;
		align-items: center;
		height: 4rem;
		padding: 0 2rem;
		background: #fff;
		border-bottom: 1px solid var(--nf-border);
	}

	.logo-link {
		display: inline-flex;
	}

	.logo {
		max-height: 2.5rem;
		max-width: 12rem;
		object-fit: contain;
	}

	.content {
		flex: 1;
		display: grid;
		align-items: center;
		gap: 3rem;
		width: 100%;
		max-width: 72rem;
		margin: 0 auto;
		padding: 3rem 2rem;
		box-sizing: border-box;
	}

	.content.has-image {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
	}

	.text {
		max-width: 32rem;
	}

	.status {
		margin: 0 0 0.5rem;
		font-size: 0.875rem;
		font-weight: 600;
		letter-spacing: 0.16em;
		color: var(--nf-primary);
	}

	h1 {
		margin: 0 0 1rem;
		font-size: clamp(2rem, 4vw, 2.75rem);
		font-weight: 300;
		line-height: 1.2;
		color: var(--nf-text);
	}

	.description {
		margin: 0 0 2rem;
		font-size: 1.125rem;
		line-height: 1.6;
		color: var(--nf-text-secondary);
	}

	.action {
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
		min-height: 3rem;
		padding: 0 1.25rem;
		background: var(--nf-primary);
		color: #fff;
		font-size: 1rem;
		text-decoration: none;
		transition: background-color 110ms;
	}

	.action:hover {
		background: var(--nf-primary-hover);
	}

	.action:focus-visible,
	.logo-link:focus-visible {
		outline: 2px solid #0f62fe;
		outline-offset: 2px;
	}

	.illustration {
		width: 100%;
		height: auto;
		border-radius: 4px;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12), 0 8px 24px rgba(0, 0, 0, 0.08);
	}

	@media (max-width: 48rem) {
		.bar {
			padding: 0 1rem;
		}

		.content,
		.content.has-image {
			grid-template-columns: 1fr;
			gap: 2rem;
			padding: 2rem 1rem;
		}

		.illustration {
			order: -1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.action {
			transition: none;
		}
	}
</style>
