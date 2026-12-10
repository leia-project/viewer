<script lang="ts">
	import { onMount, onDestroy, getContext, createEventDispatcher, tick } from "svelte";
	import { _ } from "svelte-i18n";
	import * as Cesium from "cesium";
	import { writable, get, type Writable } from "svelte/store";
	import { Button, Tag } from "carbon-components-svelte";
	import { Return, ChevronDown, ChevronUp, ChoroplethMap, AreaCustom } from "carbon-icons-svelte";
	import "@carbon/charts-svelte/styles.css";
	import { jsPDF } from 'jspdf';

	import type { Story, StoryFocusRequest } from "./Story";
	import type { StoryStep } from "./StoryStep";
	import type { StoryLayer } from "./StoryLayer";
	import type { StoryChapter } from "./StoryChapter";
	import type { LegendItem, LegendOptions } from "./LegendOptions";

	import { LayerConfig } from "$lib/map-core/layer-config";
	import type { MapCore } from "$lib/map-core/map-core";
	import type { Layer } from "$lib/map-core/layer";
	import type { CameraLocation } from "$lib/map-core/camera-location";
	import type { Map } from "$lib/map-cesium/map";
	import { CesiumLayer } from "$lib/map-cesium/layers/cesium-layer";
	import { getCameraPositionFromBoundingSphere } from "$lib/map-cesium/utils/layer-utils";
	
	import CustomPaginationNav from "./CustomPaginationNav.svelte";
	import DrawPolygon from "./DrawPolygon.svelte";
	import { polygonStore } from './PolygonEntityStore';
	import StoryChart from "./StoryChart/StoryChart.svelte";
	import StoryOpacitySlider from "./StoryOpacitySlider.svelte";
	import StoryChartDownloadButton from "./StoryChart/StoryChartDownloadButton.svelte";
	import StoryChapterRibbon from "./StoryChapterRibbon.svelte";
	import { activeStoryStep, showStoryMarkers } from "./story-handler";
	import { sanitizeHtml } from "$lib/app/sanitize";
	import { getMapOverlay, portal } from "$lib/components/map-overlay";
	import ToggleView from "../MapToolProjects/components/ToggleView.svelte";


	export let map: Map;
	export let story: Story;
	export let savedStepNumber: number;
	export let textBack: string;
	export let layerLegends: Array<LegendOptions>; 
	export let baseLayerId: string | undefined;
	export let focusRequest: StoryFocusRequest = {};

	const { getToolContainer, getToolContentContainer, getMapContainer } = getContext<any>("mapTools");
	const dispatch = createEventDispatcher();

	// The story's tools and chapter ribbon float over the map; without these overlays they render in the panel.
	const mapContainer: HTMLElement | undefined = getMapContainer?.();
	const mapToolsTarget = getMapOverlay(mapContainer, "top-left");
	const chapterRibbonTarget = getMapOverlay(mapContainer, "top-center");

	const intersectOffset = 200; //TODO: make this dynamic

	let currentPage = writable<number>(1);
	let lastAppliedSavedStepNumber: number | undefined;
	let lastSelectionRequest: StoryFocusRequest | undefined;
	let activeStep: StoryStep | undefined;
	let activeChapter: StoryChapter | undefined;
	let activeChapterSteps: Array<StoryStep> | undefined;
	let opacityControlsOpen = true;
	let opacityControls: Array<{
		key: string;
		label?: string;
		layer: Layer;
		linkedLayers: Array<Layer>;
	}> = [];
	let cesiumMap = map as MapCore;
	let width: number;
	let height: number;
	let navHeight: number;
	let viewportHeight: number = 0;
	let container: HTMLElement;
	let content: HTMLElement;
	let scrollContainer: HTMLElement;
	let scrollHeight: number = 0;
	let resizeObserver: ResizeObserver | undefined;
	let lastInputType: string;
	let mounted = false;
	let destroyed = false;
	let appliedFocusRequest: StoryFocusRequest | undefined;
	let cameraRequest = 0;
	let cameraFrame: number | undefined;

	// Layer shown for each story layer (keyed by id + style): a story copy, or the user's own layer.
	const storyTargets = new globalThis.Map<string, Layer>();
	const storyCopies = new Array<Layer>();
	// State of the user's layers before the story first changed them, restored on close.
	const originalLayerState = new globalThis.Map<Layer, { visible: boolean; opacity: number }>();
	// Opacity the story last applied, so a slider change survives steps with the same configured opacity.
	const appliedOpacity = new globalThis.Map<Layer, number>();
	let startCameraLocation: CameraLocation;
	let startAutocheckBackground: boolean;
	// Captured here because the first step is already applied before onMount.
	let startGlobeOpacity: number = get(map.options.globeOpacity);
	let startTerrain: {title: string, url: string, vertexNormals: boolean} = get(map.options.selectedTerrainProvider);
	let startUse3DMode: boolean = get(map.options.use3DMode);

	let polygonArea: number = 0;
	let hasDrawnPolygon: Writable<boolean> = writable(false);
	let polygonCameraLocation: CameraLocation | undefined = undefined; // Used instead of CL if project area is drawn by user
	let distributions: Array<{ group: string; value: number }[]> = [];
	let showPolygonMenu: Writable<boolean> = writable(true);
	let baseLayer: Layer | undefined;
	let baseMapVisible = writable(true);

	$: shown = Math.floor(width / 70);
	$: baseLayer?.visible.set($baseMapVisible);
	$: bottomSpacerHeight = Math.max(0, scrollHeight - intersectOffset);
	// A story that needs a project area shows nothing but the area tools until one is drawn or uploaded.
	$: awaitingProjectArea = !!story.requestPolygonArea && !$hasDrawnPolygon;
	$: if (awaitingProjectArea) showPolygonMenu.set(true);
	$: showChapterRibbon = story.storyChapters.length > 1;
	$: hasMapTools = !!story.requestPolygonArea || !!baseLayerId;


	// Step layers stay hidden until the required polygon is drawn
	const unsubscribeHasDrawnPolygon = hasDrawnPolygon.subscribe((drawn) => {
		if (story.requestPolygonArea && activeStep) {
			applyStepLayers(activeStep);
		}
		// The steps were hidden while there was no area, so bring the current one into view.
		if (drawn && mounted) {
			lastInputType = "click";
			tick().then(() => scrollToStep(get(currentPage) - 1));
		}
	});
	

	// Fly to polygon entity when its drawn
	const unsubscribePolygonEntity = polygonStore.subscribe(polygon => {
		if (polygon?.polygonEntity) {
			const use3DMode = get(map.options.use3DMode);
			const vertices: Array<number> = [];
			const entity = polygon.polygonEntity;

			const positions = entity.polygon?.hierarchy?.getValue(map.viewer.clock.currentTime)?.positions
				|| entity.polyline?.positions?.getValue(map.viewer.clock.currentTime);

			if (positions && positions.length > 0) {
				for (let j = 0; j < positions.length; j++) {
					vertices.push(positions[j].x, positions[j].y, positions[j].z);
				}

				const boundingSphere = Cesium.BoundingSphere.fromVertices(vertices, Cesium.Cartesian3.ZERO, 3);
				const polygonCameraLocation = getCameraPositionFromBoundingSphere(boundingSphere, use3DMode);
				if (!story.staticCamera) {
					cesiumMap.flyTo(polygonCameraLocation);
				}
			}
		}
	});


	// Flatten the steps across all chapters so we can access the correct step based on the index
	let flattenedSteps: Array<{ step: StoryStep; chapter: StoryChapter }> = [];
	story.storyChapters.forEach((chapter) => {
		chapter.steps.forEach((step) => {
			flattenedSteps.push({ step, chapter });
		});
	});


	onMount(() => {
		if (story.forceCameraMode) {
			const targetMode = story.forceCameraMode === "3D";
			map.options.disableModeSwitcher.set(true);
			if (get(map.options.use3DMode) !== targetMode) map.options.use3DMode.set(targetMode);
		}

		startCameraLocation = cesiumMap.getPosition();

		let toolContainer = getToolContainer();
		height = toolContainer.clientHeight;

		const contentContainer = getToolContentContainer();
		viewportHeight = contentContainer.clientHeight;
		resizeObserver = new ResizeObserver(() => { viewportHeight = contentContainer.clientHeight; });
		resizeObserver.observe(contentContainer);
		container = scrollContainer;
		container.addEventListener("scroll", onScroll);
		container.addEventListener("wheel", onWheel);
		startAutocheckBackground = map.autoCheckBackground;
		map.autoCheckBackground = false;

		// Return to step where user left
		currentPage.set(savedStepNumber);
		setTimeout(() => { scrollToStep(savedStepNumber-1) }, 150); // Timeout when height of images is not explicitly set
		mounted = true;
	});


	onDestroy(() => {
		destroyed = true;
		unsubscribeHasDrawnPolygon();
		unsubscribePolygonEntity();
		// Only clear when no newer story view has already published its own step.
		if (get(activeStoryStep) === activeStep) activeStoryStep.set(undefined);
		cameraRequest++;
		if (cameraFrame !== undefined) cancelAnimationFrame(cameraFrame);
		if (story.forceCameraMode) {
			map.options.disableModeSwitcher.set(false);
			const targetMode = story.forceCameraMode === "3D";
			if (targetMode !== startUse3DMode) map.options.use3DMode.set(startUse3DMode);
		}

		map.autoCheckBackground = startAutocheckBackground;
		resizeObserver?.disconnect();
		container.removeEventListener("scroll", onScroll);
		container.removeEventListener("wheel", onWheel);
		resetToStart();
		dispatch("closeModule", {n: $currentPage, story});
		
		// Also hidden, in case a source that is still loading gets attached after removal.
		baseLayer?.visible.set(false);
		if (baseLayer instanceof CesiumLayer) map.removeLayer(baseLayer);
		baseLayer = undefined;
	});


	function copyLayerById(id: string): Layer | undefined {
		const originalLayer = getLayerById(id);
		const libraryLayer = getLibraryLayer(id);
		if (!originalLayer || !libraryLayer) return;

		const config = new LayerConfig({
			id: `copy_of_${id}`,
			title: `${libraryLayer.title} (Copy)`,
			type: libraryLayer.type,
			settings: { ...libraryLayer.settings }, // shallow copy; deep copy if necessary
			isBackground: libraryLayer.isBackground,
			defaultOn: true,
			defaultAddToManager: true,
			opacity: libraryLayer.opacity ?? 100,
		});

		const newLayer = map.addLayer(config);
		return newLayer;
	}


	function getLayerById(id: string): Layer | undefined {
		const layers = get(map.layers);
		return layers.find(layer => layer.id === id);
	}


	function onScroll() {
		if (lastInputType === "scroll") {
			checkStep();
		}
	}


	function onWheel() {
		lastInputType = "scroll";
		appliedFocusRequest = focusRequest;
	}

	function navigateToStep(page: number): void {
		lastInputType = "click";
		appliedFocusRequest = focusRequest;
		if ($currentPage !== page) {
			currentPage.set(page);
		} else if (activeStep) {
			scrollToStep(page - 1);
			updateStepCamera(activeStep);
		}
	}

	function navigateToChapter(chapter: StoryChapter): void {
		const firstStepIndex = flattenedSteps.findIndex(({ chapter: c }) => c === chapter);
		if (firstStepIndex !== -1) {
			navigateToStep(firstStepIndex + 1);
		}
	}


	// Created before the first step is applied, which hides the user's backgrounds when it exists.
	if (baseLayerId) {
		baseLayer = copyLayerById(baseLayerId);
		if (!baseLayer) baseLayerId = undefined;
	}

	currentPage.subscribe((page) => {
		if (story.forceCameraMode) {
			const targetMode = story.forceCameraMode === "3D";
			if (get(map.options.use3DMode) !== targetMode) map.options.use3DMode.set(targetMode);
		} // Set this again because apparently OnMount is slower than a subscribe :/
		const index = page - 1;

		const activeEntry = flattenedSteps[index];
		activeChapter = activeEntry.chapter;
		activeChapterSteps = activeChapter.steps;
		activeStep = activeEntry.step;
		activeStoryStep.set(activeStep);

		// if clicked on nav index, scroll to step automatically
		if (lastInputType === "click") {
			scrollToStep(index);
		}

		if (activeStep) {
			updateStepCamera(activeStep);
			applyStepLayers(activeStep);

			if (activeStep.globeOpacity) {
				map.options.globeOpacity.set(activeStep.globeOpacity);
			} else {
				map.options.globeOpacity.set(100);
			}

			const activeTerrain = get(map.options.selectedTerrainProvider);
			if (startTerrain === undefined) startTerrain = activeTerrain; // necessary when loading a story directly via a search param	
			
			// Set the terrain provider based on the step. Use no terrain in 2D mode
			const stepTerrain = get(map.options.terrainProviders).find((t) => { 
				return t.title === (get(map.options.use3DMode) ? activeStep?.terrain : "Uit");
			});

			// Stores always notify for objects, and a terrain switch reloads the whole globe.
			if (stepTerrain) {
				if (stepTerrain !== activeTerrain) map.options.selectedTerrainProvider.set(stepTerrain);
			} else if (activeTerrain !== startTerrain ) {
				map.options.selectedTerrainProvider.set(startTerrain);
			}
		}
	});

	$: if (savedStepNumber !== lastAppliedSavedStepNumber || focusRequest !== lastSelectionRequest) {
		lastAppliedSavedStepNumber = savedStepNumber;
		lastSelectionRequest = focusRequest;
		lastInputType = "click";
		currentPage.set(savedStepNumber);
	}

	$: if (mounted && activeStep && focusRequest !== appliedFocusRequest) {
		updateStepCamera(activeStep);
	}

	async function updateStepCamera(step: StoryStep): Promise<void> {
		if (!mounted || story.staticCamera) return;
		const request = ++cameraRequest;
		await tick();
		if (destroyed || request !== cameraRequest) return;
		if (cameraFrame !== undefined) cancelAnimationFrame(cameraFrame);
		cameraFrame = requestAnimationFrame(() => {
			cameraFrame = undefined;
			if (destroyed || request !== cameraRequest) return;

			// Panel width changes must reach Cesium before it computes a target-centred flight.
			map.viewer.forceResize();
			const camera = polygonCameraLocation ?? step.cameraLocation;
			const newFocusRequest = focusRequest !== appliedFocusRequest;
			if (!(step.focusOnMarkers ?? story.focusOnMarkers)) {
				// The step camera has priority: fly to its configured position, also after a marker click.
				appliedFocusRequest = focusRequest;
				cesiumMap.flyTo(camera);
				return;
			}
			const stepLocations = polygonCameraLocation ? [] : step.getMarkerCoordinatesList();
			if (newFocusRequest || stepLocations.length > 0) {
				appliedFocusRequest = focusRequest;
				const markers = newFocusRequest
					? (focusRequest.marker ? [focusRequest.marker] : story.markers)
					: [];
				const positions: Array<Cesium.Cartesian3> = [];
				for (const marker of markers) {
					const position = marker.position?.getValue(map.viewer.clock.currentTime);
					if (position) positions.push(position);
				}
				if (positions.length === 0) {
					for (const location of stepLocations) {
						const cartographic = Cesium.Cartographic.fromDegrees(location.x, location.y);
						positions.push(Cesium.Cartesian3.fromRadians(
							cartographic.longitude,
							cartographic.latitude,
							map.viewer.scene.globe.getHeight(cartographic) ?? 0,
							map.viewer.scene.globe.ellipsoid
						));
					}
				}
				if (positions.length > 0) {
					const sphere = Cesium.BoundingSphere.fromPoints(positions);
					const pitch = Cesium.Math.toRadians(get(map.options.use3DMode) ? camera.pitch : -89.9);
					const configuredRange = Math.max(camera.z, 1) / Math.max(Math.abs(Math.sin(pitch)), 0.1);
					const frustum = map.viewer.camera.frustum;
					let range = 0;
					if (frustum instanceof Cesium.PerspectiveFrustum
						&& frustum.fovy !== undefined && frustum.fovy > 0
						&& frustum.aspectRatio !== undefined && frustum.aspectRatio > 0) {
						const halfFov = Math.atan(Math.tan(frustum.fovy / 2) * Math.min(frustum.aspectRatio, 1));
						range = Math.max(configuredRange, sphere.radius / Math.sin(halfFov));
					}
					map.viewer.camera.flyToBoundingSphere(sphere, {
						duration: camera.duration,
						offset: new Cesium.HeadingPitchRange(Cesium.Math.toRadians(camera.heading), pitch, range)
					});
					map.refresh();
					return;
				}
			}
			cesiumMap.flyTo(camera);
		});
	}

	function scrollToStep(index: number): void {
		const stepElement = getStepElementByIndex(index);
		if (stepElement) {
			container.scrollTo({
				top:
					stepElement.getBoundingClientRect().top -
					content.getBoundingClientRect().top
			});
		}
	}

	function storyLayerToLayerConfig(storyLayer: StoryLayer, layerConfig: LayerConfig, id: string): LayerConfig {
		const lc = new LayerConfig({
			id: id,
			title: layerConfig.title,
			type: layerConfig.type,
			settings: layerConfig.settings,
			isBackground: layerConfig.isBackground,
			defaultOn: true,
			defaultAddToManager: true,
		
		});

		//const lc = new LayerConfig("st_" + layerConfig.id, layerConfig.title, true, true);
		//lc.source = layerConfig.source;

		// Set default style/theme
		if(storyLayer.style) {
			lc.settings.defaultTheme = storyLayer.style;	
		}

		lc.opacity = storyLayer.opacity ?? layerConfig.opacity;

		return lc;
	}

	function getLibraryLayer(id: string): LayerConfig | undefined {
		const layerConfig = map.layerLibrary.findLayer(id);
		return layerConfig;		
	}

	function resetToStart(): void {
		removeStoryCopies();
		restoreOriginalLayerState();
		map.options.globeOpacity.set(startGlobeOpacity);
		if (startTerrain && get(map.options.selectedTerrainProvider) !== startTerrain) {
			map.options.selectedTerrainProvider.set(startTerrain);
		}
		//map.zoomTo(startCameraLocation);
	}

	// Only layers whose state differs from the step are changed, so layers that are already right don't reload.
	function applyStepLayers(step: StoryStep): void {
		const stepLayers = step.layers ?? [];
		if (stepLayers.length === 0) {
			opacityControls = [];
			storyCopies.forEach((layer) => setLayerVisible(layer, false));
			restoreOriginalLayerState(isReplacedByBaseLayer);
			get(map.layers).filter(isReplacedByBaseLayer).forEach((layer) => setLayerVisible(layer, false));
			return;
		}

		const showStepLayers = !story.requestPolygonArea || get(hasDrawnPolygon);
		const targets = new Set<Layer>();
		for (const storyLayer of stepLayers) {
			const layer = resolveStoryLayerTarget(storyLayer);
			if (!layer) continue;
			targets.add(layer);
			setLayerOpacity(layer, storyLayer.opacity);
		}

		for (const layer of [...storyCopies, ...get(map.layers)]) {
			setLayerVisible(layer, showStepLayers && targets.has(layer));
		}
		updateOpacityControls(step);
	}

	function updateOpacityControls(step: StoryStep): void {
		const controls: typeof opacityControls = [];
		for (const group of step.opacitySliderGroups) {
			const targets = group.layers
				.map(getStoryLayerTarget)
				.filter((layer): layer is Layer => layer !== undefined);
			const [layer, ...linkedLayers] = targets;
			if (!layer) continue;

			// Preserve the first layer's current slider value when a step links previously independent layers.
			const opacity = get(layer.opacity);
			for (const linkedLayer of linkedLayers) {
				if (get(linkedLayer.opacity) !== opacity) linkedLayer.opacity.set(opacity);
			}
			if (group.layers.some((storyLayer) => storyLayer.showOpacitySlider)) {
				controls.push({ key: group.key, label: group.label, layer, linkedLayers });
			}
		}
		opacityControls = controls;
	}

	function storyTargetKey(storyLayer: StoryLayer): string {
		const id = `st_${storyLayer.id}`;
		return storyLayer.style ? `${id}_${storyLayer.style}` : id;
	}

	function getStoryLayerTarget(storyLayer: StoryLayer): Layer | undefined {
		return storyTargets.get(storyTargetKey(storyLayer));
	}

	// Without a style of its own a step layer reuses the user's layer with that id instead of loading a copy.
	function resolveStoryLayerTarget(storyLayer: StoryLayer): Layer | undefined {
		const key = storyTargetKey(storyLayer);
		const existing = storyTargets.get(key);
		if (existing) return existing;

		const id = storyLayer.id.toString();
		let layer = storyLayer.style ? undefined : getLayerById(id);
		if (!layer) {
			const libraryLayer = getLibraryLayer(id);
			if (!libraryLayer) {
				console.warn(`Story layer "${id}" could not be found in the layer library.`);
				return undefined;
			}
			layer = map.addLayer(storyLayerToLayerConfig(storyLayer, libraryLayer, key));
			storyCopies.push(layer);
		}
		storyTargets.set(key, layer);
		return layer;
	}

	function rememberOriginalState(layer: Layer): void {
		if (storyCopies.includes(layer) || originalLayerState.has(layer)) return;
		originalLayerState.set(layer, { visible: get(layer.visible), opacity: get(layer.opacity) });
	}

	function setLayerVisible(layer: Layer, visible: boolean): void {
		if (get(layer.visible) === visible) return;
		rememberOriginalState(layer);
		layer.visible.set(visible);
	}

	function setLayerOpacity(layer: Layer, opacity: number): void {
		if (appliedOpacity.get(layer) === opacity) return;
		rememberOriginalState(layer);
		appliedOpacity.set(layer, opacity);
		layer.opacity.set(opacity);
	}

	// The base layer copy is the story's only base map, otherwise toggling it would reveal the user's background.
	function isReplacedByBaseLayer(layer: Layer): boolean {
		return baseLayer !== undefined && layer.config.isBackground === true;
	}

	function restoreOriginalLayerState(keepHidden: (layer: Layer) => boolean = () => false): void {
		for (const [layer, state] of originalLayerState) {
			if (keepHidden(layer)) continue;
			layer.visible.set(state.visible);
			layer.opacity.set(state.opacity);
			appliedOpacity.delete(layer);
			originalLayerState.delete(layer);
		}
	}

	function removeStoryCopies(): void {
		for (const layer of storyCopies) {
			if (layer instanceof CesiumLayer) {
				map.removeLayer(layer);
			}
		}
	}
	
	function getStepElementByIndex(index: number): HTMLElement | undefined {
		try {
			const steps = content.getElementsByClassName("step");
			return steps[index] as HTMLElement;
		} catch {
			return undefined;
		}
	}

	function checkStep() {
		const steps = content.getElementsByClassName("step");
		const intersectLine = container.getBoundingClientRect().top + intersectOffset;

		for (let i = 0; i < steps.length; i++) {
			const rect = steps[i].getBoundingClientRect();

			if (intersectLine > rect.y && intersectLine < rect.y + rect.height) {
				if ($currentPage !== i + 1) {
					currentPage.set(i + 1);
				}
				return;
			}
		}
	}

	function backToOverview() {
		dispatch("closeStory");
	}

	function shouldShowLegend(legendEntry: LegendItem, distribution: Array<{ group: string; value: number }>) {
		return Array.from(legendEntry.labels).some(label =>
			distribution.some(d => d.group === label && d.value > 0)
		);
	}

	type Label = 'A' | 'B' | 'C' | 'D' | 'E';

	const labelToColor: Record<string, string> = {
		A: "#339966",
		B: "#99ffcc",
		C: "#ffff99",
		D: "#ffcc66",
		E: "#9c4110"
	};

	function isLabel(label: string): label is Label {
		return ['A', 'B', 'C', 'D', 'E'].includes(label);
	}


async function downloadPDF() {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 20;
    const contentWidth = pageWidth - margin * 2;
    let y = margin;

    const logoImg = new Image();
    logoImg.src = '/images/Zeeland_logo.png';
    await new Promise<void>((resolve) => { logoImg.onload = () => resolve(); });
    doc.addImage(logoImg, 'PNG', pageWidth - margin - 30, y, 30, 15);

    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(story.name, margin, y + 10);
    y += 25;

    doc.setDrawColor(200);
    doc.line(margin, y, pageWidth - margin, y);
    y += 10;
    for (let i = 0; i < flattenedSteps.length; i++) {
        const { step, chapter } = flattenedSteps[i];

        if (y > 250) {
            doc.addPage();
            y = margin;
        }

        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(chapter.title, margin, y);
        y += 7;

        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text(step.title, margin, y);
        y += 7;

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        const plainText = step.html.replace(/<[^>]*>/g, '');
        const lines = doc.splitTextToSize(plainText, contentWidth);
        doc.text(lines, margin, y);
        y += lines.length * 5 + 5;

        if (distributions && distributions[i]) {
            const dist = distributions[i];
            const colors: Record<string, [number, number, number]> = {
                A: [51, 153, 102], B: [153, 255, 204],
                C: [255, 255, 153], D: [255, 204, 102], E: [156, 65, 16]
            };

            for (const d of dist) {
                if (d.value > 0) {
                    const total = dist.reduce((sum, item) => sum + item.value, 0);
                    const pct = ((d.value / total) * 100).toFixed(1);
                    const color = colors[d.group] ?? [128, 128, 128];

                    doc.setFillColor(color[0], color[1], color[2]);
                    doc.circle(margin + 3, y - 1.5, 3, 'F');

                    doc.setFontSize(10);
                    doc.text(`${d.group}: ${pct}%`, margin + 10, y);
                    y += 6;
                }
            }
            y += 5;
        }

        doc.setDrawColor(220);
        doc.line(margin, y, pageWidth - margin, y);
        y += 8;
    }
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text('Provincie Zeeland - Signaalkaarten', margin, pageHeight - 10);

    doc.save('Signaalkaarten_Zeeland.pdf');
}



	function getColorFromLabel(label: string) {
		return labelToColor[label];
	}

</script>

<div class="story story-viewer" bind:clientWidth={width} style={viewportHeight ? `height:${viewportHeight}px` : undefined}>
	<div
		class="nav"
		bind:clientHeight={navHeight}
		on:scroll={(e) => {
			e.preventDefault();
			e.stopPropagation();
		}}
	>	
		<div class="nav-header">
		<div class="heading-03 nav-title" title={story.name} style="font-weight: bold; text-align: left;">
			{story.name}
		</div>
		<div class="nav-close">
			<Button
				kind="tertiary"
				iconDescription={textBack}
				tooltipPosition="bottom"
				tooltipAlignment="end"
				icon={Return}
				on:click={backToOverview} 
			/>
		</div>
		</div>

		{#if awaitingProjectArea}
			<div class="project-area-required">
				<p class="body-01">{$_("tools.stories.projectAreaRequired")}</p>
				{#if !$showPolygonMenu}
					<Button kind="tertiary" size="small" icon={AreaCustom} on:click={() => showPolygonMenu.set(true)}>
						{$_("tools.stories.openProjectAreaTool")}
					</Button>
				{/if}
			</div>
		{:else}
			{#if !showChapterRibbon}
				<div class="chapter-buttons">
						{#each story.storyChapters as chapter}
						<Button
							kind={activeChapter === chapter ? "primary" : "ghost"}
							size="small"
							style="margin: 0.1rem; padding: 0 8px; width: fit-content; min-width: 30px;"
							on:click={() => navigateToChapter(chapter)}
						>
						{chapter.buttonText}
						</Button>
					{/each}
				</div>
				<hr style="width: 100%;"/>
			{/if}
			<div style="width: 100%;">
				<CustomPaginationNav
					page={$currentPage}
					bind:lastInputType ={lastInputType}
					{flattenedSteps}
					on:change={(event) => navigateToStep(event.detail.page)}
				/>
			</div>
		{/if}
	</div>

	<div class="scroll" class:scroll--hidden={awaitingProjectArea} bind:this={scrollContainer} bind:clientHeight={scrollHeight}>
	<div class="content" bind:this={content}>
		{#each flattenedSteps as { step, chapter }, index}
			<div class="step" id="step_{index}" class:step--active={index + 1 === $currentPage}>
				<div class="step-heading heading-01">
					{chapter.title}
				</div>
				<div class="step-heading heading-04">
					{step.title}
				</div>
				<div>
					{@html sanitizeHtml(step.html)}
				</div>
				<!-- {#each step.layers ?? [] as layer}
					Layer {layer.id}: {layer.featureName}
				{/each} -->
				
				<!-- <div class="step-heading-sub heading-03">
					{$_("tools.stories.statistics")}
				</div> -->
				<br>
				<div class="step-stats">
					{#if story.requestPolygonArea}
						{#if distributions && distributions[index]}
							<StoryChart data={distributions[index]} { index } />
							<br><br><br>
							{#if layerLegends[index].generalLegendText}
								<div class="legendary-text mb">
									{@html sanitizeHtml(layerLegends[index].generalLegendText)}
								</div>
							{/if}
							<ul>
								{#if layerLegends[index].legendOptions}
									{#each layerLegends[index].legendOptions as legendEntry}
										<!--{#if shouldShowLegend(legendEntry, distributions[index])}-->
											<li style="margin-bottom: 2rem;">
												<div style=" display: grid; grid-template-columns: 5rem 1fr;">
													{#if legendEntry.labels}
														<!-- Label images inline -->
														<div style="margin-left: 0.5rem; display: flex; justify-content: center; align-items: center;">
															{#each Array.from(legendEntry.labels) as char, i}
																{#if isLabel(char)}
																	<div class="legend-letter legend-letter-m" style="background-color: {getColorFromLabel(char)}; transform: translateX(-{42.5 * i}%; z-index: {10 - i};">
																		{char}
																	</div>
																{/if}
															{/each}
														</div>
													{/if}
													<div class="legendary-text">
														{legendEntry.text}
													</div>
												</div>
												{#if legendEntry.subLabels}
													<ul>
														{#each Array.from(legendEntry.labels) as label}
															{#if isLabel(label) && legendEntry.subLabels[label]}
																<!--{#if distributions[index].find(d => d.group === label && d.value > 0)}-->
																	<li class="legend-letter-with-text legendary-text">
																		<!-- Image before text per sublabel -->
																		<div class="legend-letter legend-letter-s" style="background-color: {getColorFromLabel(label)};">
																			{label}
																		</div>
																		<div>
																			{legendEntry.subLabels[label].text}
																		</div>
																	</li>
																<!--{/if}-->
															{/if}
														{/each}
													</ul>
												{/if}
											</li>
										<!--{/if}-->
									{/each}
								{/if}
							</ul>
						{:else if $hasDrawnPolygon}
							<StoryChart data={undefined} { index } loading={true} />
						{:else}
							<StoryChart data={undefined} { index } />
						{/if}
					{/if}
				</div>
				<div class="tag">
					<Tag>{chapter.title}</Tag>
					<Tag>{index + 1}</Tag>
				</div>
			</div>
		{/each}
		<div style="height:{bottomSpacerHeight}px" />
	</div>
	</div>

	{#if !awaitingProjectArea && (opacityControls.length > 0 || (story.showMarkerToggle && story.hasMarkers))}
		<div class="story-footer">
			<div class="footer-gradient" />
			{#if opacityControls.length > 0}
				<div class="opacity-controls">
					<button
						type="button"
						class="opacity-toggle"
						aria-expanded={opacityControlsOpen}
						aria-controls="story-opacity-controls"
						on:click={() => opacityControlsOpen = !opacityControlsOpen}
					>
						<span>{$_("tools.stories.layerControls")}</span>
						{#if opacityControlsOpen}<ChevronUp size={16} />{:else}<ChevronDown size={16} />{/if}
					</button>
					<div id="story-opacity-controls" class="opacity-sliders" hidden={!opacityControlsOpen}>
						{#key activeStep}
							{#each opacityControls as control (control.key)}
								<StoryOpacitySlider layer={control.layer} linkedLayers={control.linkedLayers} label={control.label} />
							{/each}
						{/key}
					</div>
				</div>
			{/if}
			{#if story.showMarkerToggle && story.hasMarkers}
				<div class="marker-footer">
					<ToggleView bind:show={$showStoryMarkers} text={$_("tools.stories.showStoryOnMap")} />
				</div>
			{/if}
		</div>
	{/if}
</div>

{#if showChapterRibbon && !awaitingProjectArea}
	<StoryChapterRibbon
		chapters={story.storyChapters}
		{activeChapter}
		target={chapterRibbonTarget}
		on:select={(e) => navigateToChapter(e.detail.chapter)}
	/>
{/if}

{#if hasMapTools}
	<div class="story-map-tools" use:portal={mapToolsTarget}>
		<div class="map-toolbar" role="toolbar" aria-orientation="vertical" aria-label={$_("tools.stories.storyTools")}>
			{#if story.requestPolygonArea}
				<Button
					kind={$showPolygonMenu ? "primary" : "ghost"}
					size="field"
					icon={AreaCustom}
					iconDescription={`${$showPolygonMenu ? $_("general.close") : $_("general.open")} ${$_("tools.stories.projectAreaTool")}`}
					tooltipPosition="right"
					aria-expanded={$showPolygonMenu}
					on:click={() => showPolygonMenu.update((open) => !open)}
				/>
			{/if}
			{#if baseLayerId}
				<Button
					kind="ghost"
					size="field"
					icon={ChoroplethMap}
					isSelected={$baseMapVisible}
					iconDescription={`${$baseMapVisible ? $_("general.close") : $_("general.open")} ${$_("tools.stories.basemap")}`}
					tooltipPosition="right"
					on:click={() => $baseMapVisible = !$baseMapVisible}
				/>
			{/if}
			{#if story.requestPolygonArea && !awaitingProjectArea}
				<StoryChartDownloadButton data={distributions} {story} {layerLegends} {map} kind="ghost" size="field" tooltipPosition="right" />
			{/if}
		</div>
		{#if story.requestPolygonArea}
			<div class="project-area-panel" class:project-area-panel--open={$showPolygonMenu}>
				<DrawPolygon {map} {story} bind:distributions={distributions} bind:polygonArea={polygonArea} bind:hasDrawnPolygon={$hasDrawnPolygon} showPolygonMenu={showPolygonMenu}/>
			</div>
		{/if}
	</div>
{/if}

<style>
	:global(.content-wrapper:has(.story-viewer)) {
		scrollbar-gutter: auto;
	}

	:global(.tool-content:has(.story-viewer)) {
		margin-bottom: 0;
	}

	.story-map-tools {
		display: flex;
		align-items: flex-start;
		gap: var(--cds-spacing-03);
	}

	.map-toolbar {
		display: flex;
		flex-direction: column;
		background-color: var(--cds-ui-01, #ffffff);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
	}

	.project-area-panel {
		display: none;
		width: 20rem;
		max-width: calc(100vw - 12rem);
		max-height: 70vh;
		overflow-y: auto;
		padding: var(--cds-spacing-05);
		box-sizing: border-box;
		background-color: var(--cds-ui-01, #ffffff);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
	}

	.project-area-panel--open {
		display: block;
	}

	.project-area-required {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--cds-spacing-04);
		width: 100%;
		margin-top: var(--cds-spacing-05);
		padding: var(--cds-spacing-05);
		box-sizing: border-box;
		border: 1px dashed var(--cds-ui-04, #8d8d8d);
		color: var(--cds-text-01);
	}

	.scroll--hidden {
		display: none;
	}

	.story {
		height: 100%;
		max-height: 100%;
		width: inherit;
		position: relative;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.scroll {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		scroll-behavior: smooth;
	}

	.nav {
		position: relative;
		display: flex;
		justify-content: center;
		flex-direction: column;
		align-items: center;
		background-color: var(--cds-ui-01);
		z-index: 100;
		border-top: 1px solid var(--cds-ui-03);
		border-bottom: 1px solid var(--cds-ui-03);
		padding: var(--cds-spacing-05);
		flex: 0 0 auto;
	}

	.nav-header {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
	}

	.nav-title {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.nav-close {
		flex: 0 0 auto;
	}

	.chapter-buttons {
		justify-content: center;
		flex-wrap: wrap;
	}

	.nav .chapter-buttons {
		position: relative;
		z-index: 10;
	}


	.nav div {
		z-index: 20;
	}

	.content {
		z-index: 1;
		display: flex;
		flex-direction: column;	
	}

	.step {
		min-width: 15rem;
		padding-top: var(--cds-spacing-12);
		padding-bottom: var(--cds-spacing-12);
		padding-left: var(--cds-spacing-05);
		padding-right: var(--cds-spacing-05);
		opacity: 0.5;
		box-sizing: border-box;

		background: var(--cds-ui-01);
	}

	.step-heading {
		font-weight: bold;
		padding-bottom: var(--cds-spacing-03);
	}

	.step-stats {
		background-color: var(--cds-ui-01);
	}

	.step--active {
		opacity: 1;
		background: var(--cds-ui-02);
	}

	.opacity-controls {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	.opacity-toggle {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		min-height: 2.5rem;
		padding: 0.5rem var(--cds-spacing-05);
		border: 0;
		background: transparent;
		color: var(--cds-text-primary);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.opacity-toggle:hover {
		background-color: var(--cds-hover-ui);
	}

	.opacity-sliders {
		min-height: 0;
		overflow-y: auto;
		padding: 0 var(--cds-spacing-05) 0.5rem;
	}

	.tag {
		display: flex;
		justify-content: flex-end;
	}

	.legend-letter {
		border-radius: 50%;
		width: 1.5rem;
		height: 1.5rem;
		display: flex;
		align-items: center;
		justify-content: center;
		filter: drop-shadow(1px 1px 2px #727171);
	}

	.legendary-text {
		margin-top: 0.5rem;
		margin-left: 0.5rem;
	}

	.legend-letter-with-text {
		margin-left: 4rem;
		margin-right: 0.5rem;
		display: grid;
		grid-template-columns: 1.5rem 1fr;
		column-gap: 0.5rem;
	}

	.mb {
		margin-bottom: 2rem;
	}

	.legend-letter-m {
		width: 1.5rem;
		height: 1.5rem;
	}

	.legend-letter-s {
		width: 1.2rem;
		height: 1.2rem;
		font-size: 0.75rem;
	}

	.story-footer {
		flex: 0 0 auto;
		min-height: 0;
		max-height: 45%;
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		width: 100%;
		box-sizing: border-box;
		background-color: var(--cds-ui-01);
		border-top: 1px solid var(--cds-ui-03);
	}

	.marker-footer {
		flex: 0 0 auto;
		padding: var(--cds-spacing-05);
	}

	.opacity-controls + .marker-footer {
		border-top: 1px solid var(--cds-ui-03);
	}

	.footer-gradient {
		position: absolute;
		bottom: 100%;
		left: 0;
		width: 100%;
		height: 1.5rem;
		background: linear-gradient(0deg, var(--cds-ui-02) 5%, rgba(255, 255, 255, 0) 100%);
		pointer-events: none;
	}
</style>
