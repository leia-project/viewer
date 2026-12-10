<script lang="ts">   
    import SpecialFoldersHelp from "./SpecialFoldersHelp.svelte";

    export let _: any;
    export let base: string;
</script>

<div class="img-library">
    <img src="{base}/images/help_library_1.png" alt="library icon" />
</div>

<div class="body-02">
    {$_("tools.help.library.description")}<br /><br />
</div>

<div class="heading-02">{$_("tools.help.library.headingLibraryOpen")}</div>
<div class="body-02">
    {$_("tools.help.library.openLibrary")}<br /><br />
</div>

<div class="heading-02">{$_("tools.help.library.headingUsingLibrary")}</div>
<div class="body-02">
    {$_("tools.help.library.libraryDescription")}<br /><br />
</div>

<img src="{base}/images/help_library_2.png" style="width:100%" alt="library view" />

<div class="special-folders">
    <SpecialFoldersHelp {_} />
</div>

<style>
    .special-folders {
        margin-top: var(--cds-spacing-07);
    }
</style>
