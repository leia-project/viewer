<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { writable } from "svelte/store";
	import { _ } from "svelte-i18n";
	// @ts-ignore
	import { Wkt } from "wicket";
	import * as Cesium from "cesium";
	import { HeaderSearch, InlineLoading } from "carbon-components-svelte";
	import { app } from "$lib/app/app";
	import { getFeatureBounds } from "$lib/map-cesium/utils/map-utils";
	import { searchActive } from "../search-active";

	type SearchStatus = "idle" | "loading" | "empty" | "error";

	const map = app.map;
	const value = writable<string>();
	let geocoderName: string;
	let geocoderUrl: string;
	let selectedResultIndex = 0;
	let events: any[] = [];
	let results = new Array<any>();
	let debounceTimer: ReturnType<typeof setTimeout>;
	let status: SearchStatus = "idle";
	let searchedQuery = "";
	let open = false;
	// Only the response of the latest request may update the results, older ones arrive out of order.
	let requestId = 0;

	$: showStatus = open && !!$value && results.length === 0 && status !== "idle";

	// The status panel is aligned to the search box itself (like Carbon's result menu), not to the wider wrapper.
	let wrapper: HTMLElement;
	let panelLeft = 0;
	let panelWidth = 0;
	let resizeObserver: ResizeObserver | undefined;

	onMount(() => {
		const searchBox = wrapper.querySelector<HTMLElement>(".bx--header__search");
		if (!searchBox) return;
		const measure = () => {
			panelLeft = searchBox.offsetLeft;
			panelWidth = searchBox.offsetWidth;
		};
		resizeObserver = new ResizeObserver(measure);
		resizeObserver.observe(searchBox);
		resizeObserver.observe(wrapper);
		measure();
	});


	onDestroy(() => {
		clearTimeout(debounceTimer);
		resizeObserver?.disconnect();
	});


	map.subscribe((map) => {
		if (map) {
			map.configLoaded.subscribe((loaded: boolean) => {
				if (loaded) {
					let geocoderConfig = map.config.tools.find((t: any) => t.id === "geocoder");

					if (geocoderConfig.enabled) {
						if (geocoderConfig.settings) {
							geocoderName = geocoderConfig.settings.name ? geocoderConfig.settings.name.trim().toLowerCase() : "locatieserver";

							switch (geocoderName) {
								case "nominatim":
									geocoderUrl = "https://nominatim.openstreetmap.org";
									break;
								case "locatieserver":
									geocoderUrl = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";
									break;
								case "geolocation":
									geocoderUrl = "https://geo.api.vlaanderen.be/geolocation/";
									break;
								default:
									console.warn("Unknown geocoder");
									break;
							};
							// TODO: Add option for custom geocoder
							if (geocoderConfig.settings.url) {
								geocoderUrl = geocoderConfig.settings.url;
								console.warn('Custom geocoder URL is not yet supported');
							}
						}
						// Default geocoder
						else {
							console.warn("No geocoder settings found, using default (locatieserver)");
							geocoderName = "locatieserver";
							geocoderUrl = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";
						}
					}
				}
			});
		}
	});

	value.subscribe((v) => {
		clearTimeout(debounceTimer);
		if (v && v.length >= 1) {
			const id = ++requestId;
			status = "loading";
			if (geocoderName === "nominatim") {
				// Set a new timer that will call geosearch after 1500ms
				debounceTimer = setTimeout(() => {
					geosearch(v, geocoderName, id);
				}, 1500);
			} 
			else {
				// For other geocoders, perform search immediately
				geosearch(v, geocoderName, id);
			}
		} else {
			requestId++;
			status = "idle";
			results = new Array<any>();
		}
	});

	function select(entity: any, geocoder: string): void {
		const id = entity?.selectedResult?.locationId;

		if (id) {
			zoomTo(id, geocoder);
		}
	}

	async function geosearch(query: string, geocoder: string, id: number): Promise<void> {
		try {
			let searchResults;
			let entries = new Array<any>();

			if (geocoder === "nominatim") {
				const result = await fetch(`${geocoderUrl}/search?format=json&q=${encodeURIComponent(query)}`);
				if (!result.ok) throw new Error(`HTTP ${result.status}`);
				searchResults = await result.json();
				
				searchResults.forEach((searchResult: any) => {
					entries.push({
						text: searchResult.display_name,
						locationId: searchResult.osm_type.charAt(0).toUpperCase() + searchResult.osm_id
					});
				});
			} else if (geocoder === "locatieserver") {
				const result = await fetch(`${geocoderUrl}/suggest?wt=json&q=${encodeURIComponent(query)}`);
				if (!result.ok) throw new Error(`HTTP ${result.status}`);
				searchResults = await result.json();
				
				searchResults.response.docs.forEach((searchResult: any) => {
					entries.push({
						text: searchResult.weergavenaam,
						locationId: searchResult.id
					});
				});
			// Try Pijkestraat 140
			} else if (geocoder === "geolocation") {
				const result = await fetch(`${geocoderUrl}v4/Location?q=${encodeURIComponent(query)}&c=5`);
				if (!result.ok) throw new Error(`HTTP ${result.status}`);
				searchResults = await result.json();
				
				searchResults.LocationResult.forEach((searchResult: any) => {
					// geolocation ID cannot be used to return adressess, we need the whole object
					entries.push({
						text: searchResult.FormattedAddress,
						locationId: searchResult
					});
				});
			}
			if (id !== requestId) return;
			results = entries;
			searchedQuery = query;
			status = entries.length > 0 ? "idle" : "empty";
		} catch (e) {
			console.log(`${geocoder} geocoder`, `Error getting suggest (${e})`);
			if (id !== requestId) return;
			results = new Array<any>();
			status = "error";
		}
	};

	async function zoomTo(locationId: string | object, geocoder: string): Promise<void> {
		try {
			if (geocoder === "nominatim") {
				const result = await fetch(`${geocoderUrl}/lookup?format=json&osm_ids=${locationId}`);
				const lookupResults = await result.json();
				const firstLookupResult = lookupResults[0];

				if (firstLookupResult) {
					const bbox = firstLookupResult.boundingbox;
					const box = [parseFloat(bbox[2]), parseFloat(bbox[0]), parseFloat(bbox[3]), parseFloat(bbox[1])];
					setCameraView(box);
				}
			}
			else if (geocoder === "locatieserver") {
				const result = await fetch(`${geocoderUrl}/lookup?wt=json&id=${locationId}&fl=geometrie_ll`);
				const lookupResult = await result.json();

				if (lookupResult?.response?.docs?.length > 0) {
					const geomLL = lookupResult.response.docs[0].geometrie_ll;
					const box = wktToBox(geomLL);
					setCameraView(box);
				}
			}
			else if (geocoder === "geolocation") {
				if (locationId) {
					//check if type of locationId is object, since this already contains the geometry
					if (typeof locationId === 'object') {
						// @ts-ignore
						const geomLL = locationId.BoundingBox;

						const lowerLeftLat = geomLL.LowerLeft.Lat_WGS84;
						const lowerLeftLon = geomLL.LowerLeft.Lon_WGS84;
						const upperRightLat = geomLL.UpperRight.Lat_WGS84;
						const upperRightLon = geomLL.UpperRight.Lon_WGS84;

						// Create a WKT polygon string
						const wktString = `POLYGON((${lowerLeftLon} ${lowerLeftLat}, ${lowerLeftLon} ${upperRightLat}, ${upperRightLon} ${upperRightLat}, ${upperRightLon} ${lowerLeftLat}, ${lowerLeftLon} ${lowerLeftLat}))`;
						const box = wktToBox(wktString);
						setCameraView(box);
					} 
					else {
						console.log("Expected locationId to be of object type. Type retrieved:", typeof locationId);
					}
				}
			}
		} catch (e) {
			console.log(`${geocoder}: Error getting lookup (${e})`);
		}
	}

	function wktToBox(wkt: string): Array<number> {
		const geom = new Wkt(wkt);
		const geoJson = geom.toJson();
		const box = getFeatureBounds(geoJson);
		if (!box) throw new Error(`Unsupported geometry: ${wkt}`);
		return box;
	}

	function setCameraView(box: Array<number>) {
		// Point box is zooming in too far because result was probably a point, increase
		// bounds a little bit
		const widthDiff = Math.abs(box[2] - box[0]);
		const heightDiff = Math.abs(box[3] - box[1]);
		const maxDiff = Math.max(widthDiff, heightDiff);

		if (maxDiff < 0.001) {
			increaseBoundSize(box, 0.001 - maxDiff);
		}

		$map?.camera.setView({
			destination: Cesium.Rectangle.fromDegrees(box[0], box[1], box[2], box[3])
		});
	}

	function increaseBoundSize(box: Array<number>, diff: number): void {
		box[0] = box[0] - diff;
		box[1] = box[1] - diff;
		box[2] = box[2] + diff;
		box[3] = box[3] + diff;
	}
</script>

<div class="geocoder" bind:this={wrapper}>
	<HeaderSearch
		bind:value={$value}
		bind:selectedResultIndex
		placeholder={$_("tools.geocoder.search")}
		width={"min(600px, 80vw)"}
		{results}
		on:active={() => {
			open = true;
			searchActive.set(true);
			events = [...events, { type: "active" }];
		}}
		on:inactive={() => {
			open = false;
			searchActive.set(false);
			events = [...events, { type: "inactive" }];
		}}
		on:clear={() => {
			events = [...events, { type: "clear" }];
		}}
		on:select={(e) => {
			select(e.detail, geocoderName);
		}}
	/>

	<div role="status" aria-live="polite">
		{#if showStatus}
			<div
				class="geocoder-status"
				class:error={status === "error"}
				style:left="{panelLeft}px"
				style:width="{panelWidth}px"
			>
				{#if status === "loading"}
					<InlineLoading description={$_("tools.geocoder.searching")} />
				{:else if status === "empty"}
					<p class="status-title">{$_("tools.geocoder.noResults", { values: { query: searchedQuery } })}</p>
					<p class="status-hint">{$_("tools.geocoder.noResultsHint")}</p>
				{:else if status === "error"}
					<p class="status-title">{$_("tools.geocoder.error")}</p>
				{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	:global([role="search"]) {
		max-width: 100%;
		outline: 0px !important;
	}

	:global([slot="headerUtilities"]) {
		width: 100%;
	}

	.geocoder {
		position: relative;
		display: flex;
		justify-content: flex-end;
		width: 100%;
		min-width: 0;
	}

	/* Mirrors Carbon's .bx--header-search-menu so the status reads as part of the search dropdown. */
	.geocoder-status {
		position: absolute;
		z-index: 10000;
		top: 3rem;
		box-sizing: border-box;
		padding: var(--cds-spacing-05);
		background-color: #161616;
		border: 1px solid #393939;
		border-top: none;
		box-shadow: 0 4px 8px 0 rgba(0, 0, 0, 0.5);
		color: #f4f4f4;
	}

	.geocoder-status.error {
		border-left: 3px solid #fa4d56;
	}

	.status-title {
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.29;
		overflow-wrap: anywhere;
	}

	.status-hint {
		margin-top: var(--cds-spacing-02);
		font-size: 0.75rem;
		line-height: 1.34;
		color: #c6c6c6;
	}

	.geocoder-status :global(.bx--inline-loading__text) {
		color: #c6c6c6;
	}
</style>
