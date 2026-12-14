// Internal carbon-components-svelte modules used by CarbonHeader.svelte; the
// package only ships typings for its public exports.
declare module "carbon-components-svelte/src/icons/Menu.svelte" {
	import type { SvelteComponent } from "svelte";
	export default class Menu extends SvelteComponent {}
}

declare module "carbon-components-svelte/src/icons/Close.svelte" {
	import type { SvelteComponent } from "svelte";
	export default class Close extends SvelteComponent {}
}

declare module "carbon-components-svelte/src/UIShell/HamburgerMenu.svelte" {
	export { HamburgerMenu as default } from "carbon-components-svelte";
}

declare module "carbon-components-svelte/src/UIShell/navStore.js" {
	import type { Writable } from "svelte/store";
	export const shouldRenderHamburgerMenu: Writable<boolean>;
	export const isSideNavCollapsed: Writable<boolean>;
	export const isSideNavRail: Writable<boolean>;
}
