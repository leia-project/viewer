<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { _ } from 'svelte-i18n';
	import { base } from '$app/paths';
	import { app } from '$lib/app/app';
	import { notifications } from "$lib/map-core/notifications/notifications";
	import { Notification } from "$lib/map-core/notifications/notification";
	import { NotificationType } from "$lib/map-core/notifications/notification-type";
	import type { Map } from "$lib/map-cesium/map";
	import "@cesium/widgets/Source/widgets.css";

	import MapWidgetMouseCoordinates from "./widgets/MapWidgetMouseCoordinates/MapWidgetMouseCoordinates.svelte";
	import MapWidgetLoading from "./widgets/MapWidgetLoading/MapWidgetLoading.svelte";
	import MapWidgetCameraPosition from "./widgets/MapWidgetCameraPosition/MapWidgetCameraPosition.svelte";
	import MapWidgetAnimation from "./widgets/MapWidgetAnimation/MapWidgetAnimation.svelte";
	import MapWidgetProject from "./tools/MapToolProjects/components/MapWidgetProject.svelte";
	import { dragDropEvents } from "$lib/map-cesium/drag-n-drop";
	import { projectHandler } from './tools/MapToolProjects/project-handler';

	export let map: Map;

	let viewer: HTMLElement;
	let showMouseCoordinates = false;
	let showLoadingWidget = true;
	let showCameraPosition = false;
	let showAnimationWidget = false;
	let showProjectWidget = false;
	
	const unsubscribe = map.ready.subscribe((ready) => {
		const configUrl = app.configUrl; // In current setup, config URL never changes after initial load
		if (ready && configUrl !== undefined && map.configured !== true) {
			if (configUrl !== "") {
				map.setConfig(configUrl, app.generalConfig?.defaults);
			} else {
				const notification = new Notification(NotificationType.ERROR, "Error", $_("general.notifications.noConfigText"), 15000, true, true);
				notifications.send(notification);
			}
		}
	});

	onMount(async () => {
		// Where Cesium loads its Workers/Assets/Widgets from (copied to /Cesium by viteStaticCopy); must be set before initialize
		// @ts-ignore: now it exists
		window.CESIUM_BASE_URL = `${base}/Cesium`;
		map.initialize(viewer, false);

		map.configLoaded.subscribe((l) => {
			if (l) {
				map.options.showMouseCoordinates.subscribe((s) => {
					showMouseCoordinates = s;
				});

				map.options.showLoadingWidget.subscribe((s) => {
					showLoadingWidget = s;
				});

				map.options.showCameraPosition.subscribe((s) => {
					showCameraPosition = s;
				});

				map.options.showAnimationWidget.subscribe((s) => {
					showAnimationWidget = s;
				});

				projectHandler.selectedProject.subscribe((project) => {
					showProjectWidget = !!project;
				});
			}
		});
	});

	onDestroy(() => unsubscribe())

</script>


<div bind:this={viewer} class="cesiumContainer" use:dragDropEvents={{map: map, enabled: map.options.enableDragDropFiles}} >
	<div class="map-widgets-top">
		{#if showProjectWidget}
			<MapWidgetProject />
		{/if}
	</div>

	<div class="map-widgets-bottom">
		{#if showMouseCoordinates}
			<MapWidgetMouseCoordinates {map} />
		{/if}

		{#if showCameraPosition}
			<MapWidgetCameraPosition {map} />
		{/if}

		{#if showAnimationWidget}
			<MapWidgetAnimation {map} />
		{/if}
	</div>

	{#if showLoadingWidget}
		<MapWidgetLoading {map} />
	{/if}
</div>


<style>
	.cesiumContainer {
		position: relative;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		overflow: hidden;
		box-sizing: border-box;
	}

	.map-widgets-top {
		position: absolute;
		top: var(--cds-spacing-05);
		left: var(--cds-spacing-05);
		z-index: 9;
	}

	.map-widgets-bottom {
		position: absolute;
		bottom: var(--cds-spacing-05);
		left: var(--cds-spacing-05);
		z-index: 9;
	}

	:global(.cesium-widget-credits) {
		display: none !important;
	}
</style>
