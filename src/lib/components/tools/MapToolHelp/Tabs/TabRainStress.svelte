<script lang="ts">    
    export let _: any;
    export let base: string; 
    export let toolTitle: string;
</script>

<div class="heading-04">{toolTitle}</div>



<div class="body-02">
    {$_("tools.help.rainStress.description", { values: { title: toolTitle } })}
</div>

<div class="heading-02">{$_("tools.help.rainStress.headingFloodOpen", { values: { title: toolTitle } })}</div>
<div class="body-02">
    {$_("tools.help.rainStress.openFlood", { values: { title: toolTitle } })}
</div>

<div class="img-left">
    <img src="{base}/images/help_rainstress_open.png" alt="flood icon" />
</div>

<div class="heading-02">{$_("tools.help.rainStress.headingUsingFlood", { values: { title: toolTitle } })}</div>
<div class="body-02">
    {$_("tools.help.rainStress.floodBreachDescription")}
</div>

<div class="img">
    <img src="{base}/images/help_rainstress_regions.png" style="width:100%" alt="breach selection" />
</div>

<div class="img-left">
    <img src="{base}/images/help_flood_menu.png" style="height:500px" alt="flood view" />
</div>

<div class="body-02">
    {$_("tools.help.rainStress.floodMenuDescription")}
</div>

<div class="heading-02">{$_("tools.help.rainStress.headingMeasureDepth")}</div>
<div class="body-02">
    {$_("tools.help.rainStress.measureDepthDescription")}
</div>


<style>
    [class*="img"] {
        border: 1px solid var(--cds-ui-03);
        margin-bottom: var(--cds-spacing-03);
        margin-top: var(--cds-spacing-03);
    }

    .img-left {
        width: fit-content;
    }

    .body-02 {
        margin-bottom: var(--cds-spacing-05);
    }

</style>