export type MapOverlayPosition = "top-left" | "top-center";

/** Overlay container inside the map (declared in Map.svelte) where tools can show floating controls. */
export function getMapOverlay(mapContainer: HTMLElement | undefined, position: MapOverlayPosition): HTMLElement | undefined {
	return mapContainer?.querySelector<HTMLElement>(`[data-map-overlay="${position}"]`) ?? undefined;
}

/**
 * Svelte action that moves the element into `target`, e.g. a map overlay, while it stays part of the
 * component that declares it (state, bindings and lifecycle are unchanged). Without a target it stays in place.
 */
export function portal(node: HTMLElement, target: HTMLElement | undefined) {
	function move(to: HTMLElement | undefined): void {
		if (to && node.parentNode !== to) to.appendChild(node);
	}

	move(target);

	return {
		update: move,
		destroy(): void {
			node.remove();
		}
	};
}
