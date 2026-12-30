<script lang="ts">
    import { _ } from "svelte-i18n";
 	import { Pedestrian, Home, Add, Plane, Subtract, Compass } from "carbon-icons-svelte";
	import type { Map } from "$lib/map-cesium/map";
    import Button from "$lib/components/theme/Button/Button.svelte";
    import Divider from "$lib/components/theme/Divider/Divider.svelte";
    import TrackpadControls from "$lib/components/controls/TrackpadControls.svelte";
    import FirstPersonGuide from "$lib/components/controls/FirstPersonGuide.svelte";
    import FirstPersonCamera from "$lib/map-cesium/first-person/first-person-camera";

    export let map: Map;
    export let place: string = "bottom-right";

    const camera = map.firstPersonCamera;
    const mode = camera.mode;
    const flyFactor = camera.flyFactor;
    const use3DMode = map.options.use3DMode;

    // The keyboard and the locked mouse aren't there on touch devices, and 2D has no first-person view
    $: canFly = FirstPersonCamera.isSupported() && $use3DMode;

    // While the pointer is locked the buttons are out of reach
    $: moving = $mode === "walk" || $mode === "fly";

    // Escape releases a locked pointer by itself, picking a position has no lock yet
    function onKeyDown(e: KeyboardEvent) {
        if (e.key === "Escape" && $mode === "picking") camera.stop();
    }

    function mapZoomIn() {
        map.zoomIn();
    }

    function mapZoomOut() {
        map.zoomOut();
    }

    function mapCenter() {
        map.home();
    }

    function mapResetNorth() {
        map.resetNorth();
    }

</script>

<svelte:window on:keydown={onKeyDown} />

{#if $mode !== "off"}
    <FirstPersonGuide mode={$mode} flyFactor={$flyFactor} />
{/if}

<div
    class="wrapper"
    class:hidden={moving}
    id="navfooter"
    class:bottom-right={place === "bottom-right"}
    class:bottom-left={place === "bottom-left"}
    class:top-right={place === "top-right"}
    class:top-left={place === "top-left"}
>
    <Button
        kind="secondary"
        icon={Plane}
        disabled={!canFly}
        on:click={() => camera.fly()}
        tooltipPosition="top"
        iconDescription={$_("tools.help.movement.buttonsFlyMode")}
    />
    <Button
        kind={$mode === "picking" ? "primary" : "secondary"}
        icon={Pedestrian}
        disabled={!canFly}
        on:click={() => ($mode === "picking" ? camera.stop() : camera.pickWalkPosition())}
        tooltipPosition="top"
        iconDescription={$_("tools.help.movement.buttonsWalkMode")}
    />
    <Button
        kind="secondary"
        icon={Home}
        on:click={(e) => {
            mapCenter();
        }}
        tooltipPosition="top"
        iconDescription={$_("tools.help.movement.buttonsHome")}
    />
    <Button
        kind="secondary"
        icon={Compass}
        on:click={(e) => {
            mapResetNorth();
        }}
        tooltipPosition="top"
        iconDescription={$_("tools.help.movement.buttonsCompass")}
    />
    <Divider direction="vertical"></Divider>
    <Button
        kind="secondary"
        icon={Subtract}
        on:click={(e) => {
            mapZoomOut();
        }}
        tooltipPosition="top"
        iconDescription={$_("tools.help.movement.buttonsZoomOut")}
    />
    <Button
        kind="secondary"
        icon={Add}
        on:click={(e) => {                
            mapZoomIn();
        }}
        tooltipAlignment="end"
        tooltipPosition="top"
        iconDescription={$_("tools.help.movement.buttonsZoomIn")}
    />
    <TrackpadControls {map} />
</div>

<style>
    .wrapper {
        position: absolute;
        display: flex;
        width: fit-content;
        height: fit-content;
    }

    .hidden {
        visibility: hidden;
    }

    .bottom-right {
        bottom: var(--cds-spacing-05);
        right: var(--cds-spacing-05);
    }

    .bottom-left {
        bottom: var(--cds-spacing-05);
        left: var(--cds-spacing-05);
    }

    .top-right {
        top: var(--cds-spacing-05);
        right: var(--cds-spacing-05);
    }

    .top-left {
        top: var(--cds-spacing-05);
        left: var(--cds-spacing-05);
    }
</style>
