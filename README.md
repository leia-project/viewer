# Leia Open Source 3D Viewer
Generic 3D viewer for Digital Twin purposes. 

_An initiative by Geodan and Provincie Zeeland._

<p float="left">
  	<a href="https://www.geodan.com/">
  		<img src="./static/images/Geodan_logo.png" width="200" />
	</a>
  	<a href="https://www.zeeland.nl/">
  		<img src="./static/images/Zeeland_logo.png" width="200" />
	</a>
</p>

# For Developers

## Configure environment variables

Create a copy of `.env.example` and name it `.env`. Fill in the required environment variables.

## Run in development mode

```sh
npm install
npm run dev
```

## Build

### With Docker

```sh
docker build -t 3d-viewer .
docker run -p 3000:3000 3d-viewer
```

### With Node

```sh
npm run build
```

### Static build

The default build will create a build which can be served with node and cannot be served statically because the build proccess automatically picks up server side scripts such as ./routes/+layour.server.ts. 

Before building, it is important to configure the environment variable `APP_URL` in `.env`. Make sure this variable points to the base path of your application, for example `https://site.com/some/path/`.

Run the static build with:

```sh
npm run build --adapter=static
```

Output of the static build can be found in the ./build directory.

### Changes made to make static build work

`svelt.config.js` is configured to be able to run the 'normal' and static build, the static build will use a different routes folder `routes-static` which contains an altered version of +layout.svelte and does not include `+layout.server.ts`.

## Configure the viewer

With the static build there are 2 ways to load a configuration.

1) Start the viewer with `?config=http://host.com/some_config.json`, the viewer will try to load the configuration from URL
2) Place a file named config.json in the root directory of the build. When ?config is supplied the local file will not be used.

An example config is stored in `./static/example.config.json`.

### Local rainfall scenarios

The `rainStress` tool loads scenarios from `settings.scenariosBaseUrl`, which must
end with `/`. For local data, set it to `http://localhost:8000/` in the active
configuration and serve the directory containing the `uurbeelden_200mm` and
`uurbeelden_300mm` folders with a CORS-enabled HTTP server.

The expected structure is:

```text
uurbeelden_200mm/
  Schouwen-Duiveland_200/
    layer.json
    ... terrain and flood images referenced by layer.json
uurbeelden_300mm/
  Schouwen-Duiveland_300/
    layer.json
    ... terrain and flood images referenced by layer.json
```

Folder names must match the region's `naam` and the selected rainfall amount.
Start the server from the parent directory, not from inside `uurbeelden_200mm`.
For example, if `pythonserver.py` is in `uurbeelden_200mm`, run
`python .\uurbeelden_200mm\pythonserver.py` from that parent directory.
Reload the viewer after changing the configuration.

### Viewer configuration ("viewer: {}")

Base configuration for the viewer such as start position, UI colors.

|value|description|type|
|-|-|-|
|startPosition|Startposition of the camera|[startPosition](#startposition)|
|startCameraMode3D|Choose to start the camera in 2D or 3D mode|boolean|
|startToolOpen|Choose the id of the map tool you want the viewer to start with already opened. Current support: `layermanager`, `stories`|string|
|accessibility|Accessibility options for the viewer|[accessibility](#accessibility)|
|colors|Colors to use in de app, for more info check Carbon Design|[colors](#colors)|
|title|The title shown in the top bar of the viewer|string|
|subTitle|Subtitle shown in the top bar after the title|string|
|logo|URL for the image to show in the top left corner of the header|string|
|logoMarginLeft|Margin string for left margin of header logo|string|
|logoMarginRight|Margin string for right margin of header logo|string|

```json
"viewer": {
    "startPosition": ...,
    "colors": ...,
    "title": "Digital Twin",
    "subTitle": "Example",
    "logo": "http://host.nl/my_image.png"	
}
```

#### startPosition
The start position of the camera. Since we are using a 3D viewer we need more than just an x, y and z position. An easy way to interactively get all the parameters for your preferred startPosition is by using the dt-generic-viewer. Open the settings from the left menu bar and enable the option ```Camera position```. When moving the view you will see the camera settings appear in a box. You can copy these settings to the startPosition configuration. Note: pitch is always overwritten with -90 degrees if startCameraMode3D is set to false.

|value|description|type|
|-|-|-|
|x|Longitude position of the camera|number|
|y|Latitude position of the camera|number|
|z|Height of the camera in meters|number|
|heading|Heading of the camera (Rotation)|number|
|pitch|Pitch of the camera (up/down) where -90 is looking down, 0 is forward, 90 is up|number|
|duration|Time to fly to the location in seconds|number|

```json
"startPosition": {
    "x": 4.55009,
    "y": 51.93289,
    "z": 1108.00411,
    "heading": 344.23744,
    "pitch": -44.5522,
    "duration": 0
}
```

#### accessibility
Accessibility options. Currently used to enable trackpad mode: an extra button next to the zoom/home buttons that expands a set of camera controls (height up/down, tilt up/down, rotate left/right).

|value|description|type|
|-|-|-|
|trackpadMode|Show the trackpad camera controls button on the map|boolean|
|trackpadStepAngle|Degrees the camera tilts/rotates per button click (default 5)|number|
|trackpadStepHeightFactor|Fraction of the current camera height the camera moves up/down per button click (default 0.1)|number|

```json
"accessibility": {
    "trackpadMode": true,
    "trackpadStepAngle": 5,
    "trackpadStepHeightFactor": 0.1
}
```

#### Colors
Colors for the GUI.

|value|description|type|
|-|-|-|
|header-color|Background color of the header bar|string|
|title-color|Color of the title text in the header|string|
|sub-title-color|Color of the subtitle text in the header|string|
|ui-background|Default page background|string|
|interactive-01|Primary interactive color. Primary buttons|string|
|interactive-02|Secondary interactive color. Secondary button|string|
|interactive-03|Tertiary button|string|
|interactive-04|Selected elements. Active elements. Accent icons|string|
|ui-01|Primary container background, Secondary page background|string|
|ui-02|Primary page background, Secondary container background|string|
|ui-03|Subtle border, Tertiary background color|string|
|ui-04|3:1 AA element contrast, Medium contrast border|string|
|ui-05|4.5:1 AA element contrast, High contrast border, Emphasis elements|string|
|text-01|Primary text, Body copy, Headers, Hover text color for text-02|string|
|text-02|Secondary text, Input labels, Help text|string|
|text-03|Placeholder text|string|
|text-04|Text on interactive colors|string|
|link-01|Primary links, Ghost button|string|
|icon-01|Primary icons|string|
|icon-02|Secondary icons|string|
|icon-03|Tertiary icons, Icons on interactive colors, Icons on non-ui colors|string|
|field-01|Default input fields, Field color on $ui-backgrounds|string|
|field-02|Input field color on $ui-02 backgrounds|string|
|inverse-01|Inverse text color, Inverse icon color|string|
|inverse-02|High contrast backgrounds, High contrast elements|string|
|support-01|Error|string|
|support-02|Success|string|
|support-03|Warning|string|
|support-04|Information|string|
|inverse-support-01|Danger in high contrast moments|string|
|inverse-support-02|Success in high contrast moments|string|
|inverse-support-03|Warning in high contrast moments|string|
|inverse-support-04|Information in high contrast moments|string|
|overlay-01|Background overlay|string|
|interaction-tokens|Focus border, Focus underline|string|
|hover-primary|interactive-01 hover|string|
|hover-primary-text|interactive-01 text hover|string|
|hover-secondary|interactive-02 hover|string|
|hover-tertiary|interactive-03 hover, $inverse-01 hover|string|
|hover-ui|ui-01 hover, $ui-02 hover, Transparent background hover|string|
|hover-selected-ui|Selected row hover|string|
|hover-danger|Danger hover, $support-01 hover|string|
|hover-row|Row hover|string|
|active-primary|interactive-01 active|string|
|active-secondary|$interactive-02 active, $inverse-01 active|string|
|active-tertiary|interactive-03 active|string|
|active-ui|$ui-01 active, $ui-02 active|string|
|active-danger|Danger active, $support-01 active|string|
|selected-ui|Selected UI elements|string|
|highlight|interactive-01 highlight|string|
|skeleton-01|Skeleton state of graphics|string|
|skeleton-02|Skeleton state of texts|string|
|visited-link|Visited links|string|
|disabled-01|Disabled fields, Disabled backgrounds, Disabled border|string|
|disabled-02|Disabled elements on $disabled-01, Disabled text on $disabled-01, Disabled icons, Disabled border|string|
|disabled-03|Disabled text on $disabled-02, Disabled icons on $disabled-02|string|

```json
"colors": {
    "ui-background": "#ffffff",
    "interactive-01": "#214170",
    "interactive-02": "#171717",
    "interactive-03": "#0062ff",
    "interactive-04": "#0062ff",
    "ui-01": "#f3f3f3",
    "ui-02": "#ffffff",
    "ui-03": "#dcdcdc",
    "ui-04": "#8c8c8c",
    "ui-05": "#171717",
    "text-01": "#171717",
    "text-02": "#565656",
    "text-03": "#8c8c8c",
    "text-04": "#ffffff",
    "link-01": "#0062ff",
    "icon-01": "#171717",
    "icon-02": "#565656",
    "icon-03": "#ffffff",
    "field-01": "#f3f3f3",
    "field-02": "#ffffff",
    "inverse-01": "#ffffff",
    "inverse-02": "#3d3d3d",
    "support-01": "#da1e28",
    "support-02": "#24a148",
    "support-03": "#fdd13a",
    "support-04": "#054ada",
    "inverse-support-01": "#fb4b53",
    "inverse-support-02": "#3dbb61",
    "inverse-support-03": "#fdd13a",
    "inverse-support-04": "#408bfc",
    "overlay-01": "#171717CC",
    "interaction-tokens": "#0062ff",
    "hover-primary": "#376dbc",
    "hover-primary-text": "#054ada",
    "hover-secondary": "#4c4c4c",
    "hover-tertiary": "#4cabd8",
    "hover-ui": "#e5e5e5",
    "hover-selected-ui": "#cacaca",
    "hover-danger": "#ba1b23",
    "hover-row": "#e5e5e5",
    "active-primary": "#376dbc",
    "active-secondary": "#6f6f6f",
    "active-tertiary": "#0530ad",
    "active-ui": "#bebebe",
    "active-danger": "#750e13",
    "selected-ui": "#dcdcdc",
    "highlight": "#C9deff",
    "skeleton-01": "#e5e5e5",
    "skeleton-02": "#bebebe",
    "visited-link": "#'Visited links'",
    "disabled-01": "#f3f3f3",
    "disabled-02": "#bebebe",
    "disabled-03": "#8c8c8c"
}
```

### Groups configuration ("groups: {}")

List of groups, these groups are used for grouping layers in the layer library, there is no limit on how many child groups there can be. The root parent should be on top.

|value|description|type|
|-|-|-|
|id|Unique identifier for the group|string|
|title|Display title in the UI|string|
|parentId|If this is a child group, set the parentId with the id of the parent group|string|

```json
"groups": [
    {
        "id": "1329651495370",
        "title": "My Layers",
        "parentId": ""
    },
    {
        "id": "1669651495322",
        "title": "My Layers Child Group",
        "parentId": "1329651495370"
    },
    {
        "id": "8658756230497",
        "title": "Nature",
        "parentId": ""
    }
]
```

### Layers configuration ("layers: {}")

An array of layer definitions.   

Layer definition
|value|description|type|
|-|-|-|
|id|Unique layer id|string|
|type|Layer type, supported layer types:<br /> ```basiskaart```, ```wms```, ```wmts```, ```tms```, ```3dtiles```, ```3dtiles-voxel```, ```geojson```, ```mvt```, ```modelanimation```, ```custom```|string|
|title|Layer title|string|
|groupId|Id of the group where this layer belongs to or empty string, will be placed under uncategorized in library|string|
|description|Simple text field in which a layer description can be provided|string|
|imageUrl|URL of an example image of layer, will be shown in layer library|string|
|legendEnabled|Choose whether legend image is shown or not (default false)|boolean|
|legendUrl|URL of legend image or empty string. Use an empty string if you intend to get dynamic legends for ```wms``` layers using the style switcher tool|string|
|isBackground|Set to true to use this as a background layer, background layers are separated from the thematic layers in the layer manager and only 1 background layer can be active at a time|boolean|
|defaultAddToManager|True if layer should be inmediately available in the layer manager tool on startup|boolean|
|defaultOn|True if this layer should be visible at start up, use this together with defaultAddToManager|boolean|
|attribution|Attribution for the layer data, to be displayed at at layer information page|string|
|metadata|An array of {"key":"somekey","value":"somevalue"} pairs, to store custom metadata which is shown in the layer library|array[KeyValue]|
|metadataUrl|URL of a metadata document for the layer. The layer library parses it and shows its contents, and falls back to a link to the document when no `metadata` entries are set; the layer manager and the zonal statistics panel show an information icon that opens the URL in a new tab|string|
|transparent|True if layer can be transparent|boolean|
|disablePopup|True if the feature info popup should be turned off|boolean|
|opacity|Number between 0 (opaque) and 100 (transparent)|number|
|cameraPosition|Default camera position, when set a zoom to icon is displayed for the layer in the layer manager|cameraPosition, same as parameters for [startPosition](###startPosition)|
|settings|Technical settings for the layer, this can differ between layer types, see LayerSettings below|LayerSettings|

#### LayerSettings for type wms

|value|description|default|type|
|-|-|-|-|
|url|base URL for the layer service||string|
|featureName|Name of feature or wms layer, can be found in WMS GetCapabilities||string|
|contenttype|The http content type for the map data to be retrieved|image/png|string|
|webMercator|Use the Web Mercator tiling scheme for EPSG:3857 WMS services. If omitted or false, Cesium's geographic tiling scheme is used.|false|boolean|

```json
{
	"id": "1665483575374",
	"type": "wms",
	"title": "Beheer vlakken RWS (WMS)",
	"groupId": "1658756230497",
	"description": "Ook wel bekend als KernGIS Nat",
	"legendUrl": "https://geo.rijkswaterstaat.nl/services/ogc/gdr/beheerkaart_nat/ows?service=WMS&request=GetLegendGraphic&format=image%2Fpng&width=20&height=20&layer=beheer_vlakken",
	"isBackground": false,
	"defaultAddToManager": true,
	"defaultOn": false,
	"transparent": true,
	"opacity": 0,
    "cameraPosition": {
        "x": 4.55017,
        "y": 51.94717,
        "z": 10.1657,
        "heading": 336.80053,
        "pitch": -20.82619,
        "duration": 1.5
    },
	"settings": {
		"url": "https://geo.rijkswaterstaat.nl/services/ogc/gdr/beheerkaart_nat/ows?service=WMS&&version=1.3.0",
		"featureName": "beheer_vlakken",
		"contenttype": "image/png",
		"tools": {
			"styleSwitcher": {
				"enabled": true
			}
		}
	}
}
```

##### WMS tools
- <b>styleSwitcher:</b> Automatically retrieve a list of available styles from the GetCapabilities that you can switch between. Also dynamically updates the legend

|value|description|default|type|
|-|-|-|-|
|enabled|Enable the tool|false|boolean|


#### LayerSettings for type wmts
LayerSettings
|value|description|default|type|
|-|-|-|-|
|url|Base URL for the layer service||string|
|featureName|Name of feature of wmts layer, can be found in WMTS GetCapabilities||string|
|contentType|The http content type for the map data to be retrieved|image/png|string|
|matrixids|List matrix ids to be used by this wmts layer|EPSG:3857:0...EPSG:3857:19|array of string|
|tileMatrixSetID|Name of the matrixset|EPSG:3857|string|
|tileWidth|Pixel width of tile|256|number|
|tileHeigth|Pixel height of tile|256|number|
|maximumLevel|Maximum zoom levers of layer|amount items in matrixids - 1|number|

```json
"layers":[
    {
		"id": "1637484989545",
		"type": "wmts",
		"title": "Luchtfoto Actueel HR (WMTS)",
		"groupId": "",
		"legendUrl": "",
		"isBackground": true,
		"defaultAddToManager": true,
		"defaultOn": true,
		"transparent": true,
		"opacity": 0,
		"settings": {
			"url": "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0",
			"featureName": "Actueel_orthoHR",
			"contentType": "image/jpeg",
			"matrixids": ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19"],
			"tileMatrixSetID": "EPSG:3857"
        }
    }
]
```

#### LayerSettings for type 3dtiles

|value|description|default|type|
|-|-|-|-|
|url|URL to tileset.json for the 3D Tiles layer||string|
|shadows|If shadows casting & receiving is enabled or disabled|true|boolean|
|tilesetHeight|3D tiles layer height (z position) can be changed, supply the change in meters here|0|number|
|enableHeightControl|Allows the user to set the tilesetHeight using an input element. The tileset height is taken as the input element's initial value.|false|boolean|
|defaultTheme|If a layer has themes, you can set the default theme to use here|First in the list if not set|string|
|style|A cesium 3D Tiles style object as defined in [the documentation](https://cesium.com/learn/cesiumjs/ref-doc/Cesium3DTileStyle.html). For pointclouds, this is where you set the `pointSize` attribute. ||Object|
|themes|List of type theme, themes can be used to style features in 3D Tiles||Array<[Theme](#themes-for-3d-tiles)>|
|filter|Filter to apply to the 3D Tiles layer.||[3D Tiles Filter](#filtering-3d-tiles)|
|maximumScreenSpaceError|The maximum screen space error used to drive the level of detail of this layer. With a lower value detailed tiles are loaded from further away, which uses more memory.|16|number|
|subsurface|Mark the tileset as a subsurface dataset so it follows the subsurface exaggeration slider, see [Subsurface layers](#subsurface-layers)|false|boolean|
|depthScale|Metadata property names for the click depth scale of a subsurface tileset, see [Column depth scale](#column-depth-scale)|`{ "id": "bro_id", "top": "top_nap", "bottom": "bottom_nap" }`|object|

```json
{
	"id": "1536985650335",
	"type": "3dtiles",
	"title": "BAG3D op NAP 0m (3D tile)",
	"groupId": "1669651495370",
	"legendUrl": "",
	"isBackground": false,
	"defaultAddToManager": true,
	"defaultOn": true,
	"transparent": false,
	"opacity": 0,
	"settings": {
		"url": "https://storage.googleapis.com/ahp-research/maquette/cesium/buildings/tileset.json",
		"defaultTheme": "",
		"themes": [
            ...
		]
	}
}
```


##### Themes for 3D Tiles
It is possible to style 3D tiles based on properties of a feature, we call this a theme. It's possible to add multiple themes for a 3D Tiles layer, the themes will be displayed when a 3D tiles layer is expanded from the layer manager. See the Cesium documentation on Conditions [here](https://github.com/CesiumGS/3d-tiles/tree/main/specification/Styling#conditions) on how to use a condition. There is currently only support for color conditions.

|value|description|type|
|-|-|-|
|title|Display title of the Theme, be sure to make this one unique within the list of themes for a layer|string|
|conditions|An array defining a series of conditions, see [here](https://github.com/CesiumGS/3d-tiles/tree/main/specification/Styling#conditions) for more info|Array<[string, string]>|
|defines|**Optional**: Expressions the conditions can refer to by name, for example `{ "height": "${roof} - ${ground}" }` used as `${height} < 6`. See [here](https://github.com/CesiumGS/3d-tiles/tree/main/specification/Styling#defines) for more info|object|
|legend|The legend that is displayed for the selected theme in the layer manager, user can hover and select entries from the legend to show/hide features|Array<{ color: string, label: string }|

In the next example we have a layer with building features containing a ```label``` property with values ranging from A++++ to G. The following config colors the buildings according to their energy label.

```json
"themes": [
{
        "title": "Energy",
        "conditions": [
            ...,
            [
                "${label} === \"A\"",
                "color(\"#009037\")"
            ],
            [
                "${label} === \"B\"",
                "color(\"#55ab26\")"
            ],
            [
                "${label} === \"C\"",
                "color(\"#c8d100\")"
            ],
            ....
        ],
        "legend": [
            ...,
            {
                "color": "#009037",
                "label": "a"
            },
            {
                "color": "#55ab26",
                "label": "b"
            },
            {
                "color": "#c8d100",
                "label": "c"
            },
            ...,
            [
                "true",
                "color(\"#fff\")"
            ]
        ]
    }
]
```

##### Filtering 3D Tiles
It is possible to filter 3D tiles based on properties of a feature. The value of the "filter" in the settings of a 3D Tiles layer should have the following structure: 

|value|description|default|type|
|-|-|-|-|
|filterAttribute|The attribute in the 3D Tiles to filter on||string|
|classMapping|The class mapping, mapping the attribute values to the corresponding class labels. See the example below.||Object|

```json
"filter": {
	"filterAttribute": "Classification",
	"classMapping": {
		"0": "Class 0",
		"1": "Class 1",
		"2": "Class 2"
	}
}
```

##### Subsurface layers

Datasets below ground level (voxel models, boreholes, CPTs) are usually only a few tens of meters deep, which is hard to read at true scale. The *subsurface exaggeration* slider in the layer manager's background controls stretches such layers vertically away from a pivot height, leaving the terrain untouched. This slider is only shown when the config contains at least one subsurface layer, and stays disabled until one of them is visible.

A layer takes part in subsurface exaggeration when its settings contain `"subsurface": true`. The default differs per type:

- `3dtiles-voxel` is subsurface by default. Set `"subsurface": false` for above-surface voxel data, which then renders at true scale, without a depth scale, and ignores the subsurface slider.
- `3dtiles` is a regular tileset by default. With the flag it is rendered unlit, without shadows, and stretched by a custom shader. Clicking a feature draws a [column depth scale](#column-depth-scale) when the tileset carries interval metadata.

All subsurface layers stretch away from the same pivot: 0 of the project's vertical datum, set with `verticalDatum` in the [cesium tool settings](#cesium). Sharing one pivot keeps equal depths at equal heights across layers. The datum's `offset` is the ellipsoidal height of its 0, i.e. the geoid separation of the project area, and depth labels read in its `name`. Set it for your project area: the pivot and all depth scales depend on it, and the offset should match how the datasets' heights were converted from the datum. One offset per project is accurate as long as the geoid separation barely varies across the project area. The scene-wide `verticalExaggeration` applies on top of the subsurface exaggeration, and depth scales and the voxel slice plane follow both. The initial factor can be set with `subsurfaceExaggeration` in the [cesium tool settings](#cesium).

```json
{
	"id": "geotop-voxel",
	"type": "3dtiles-voxel",
	"title": "GeoTOP (voxels)",
	"defaultAddToManager": true,
	"transparent": true,
	"settings": {
		"url": "https://example.com/geotop/tileset.json",
		"subsurface": true,
		"defaultProperty": "lithology",
		"properties": [
			{ "name": "lithology", "label": "Lithoclass" },
			{ "name": "stratigraphy", "label": "Stratigraphy" }
		]
	}
}
```

##### Column depth scale

A subsurface 3D Tiles layer whose features are intervals of vertical columns (boreholes, cone penetration tests) gets a depth scale in the configured vertical datum when the user clicks an interval. This is a 3D Tiles feature only: the `custom` layer with `wells: "true"` draws monitoring wells as entities and is not affected. The scale spans the whole column: the highest top and lowest base of all intervals sharing the clicked feature's id, read from the tileset metadata. It stretches with the subsurface exaggeration slider like the column itself.

Requirements on the tileset:
- Every interval must be its own pickable feature with an id, a top and a base in meters of the configured vertical datum, for example via `EXT_structural_metadata` or a batch table. The geometry itself is free: instanced cylinders, separate meshes or batched meshes with a feature ID attribute all work.
- All intervals of one column must be in the same tile, since the scale aggregates them from the clicked tile.
- The property names are set with `settings.depthScale`. The defaults are those of the BRO tilesets (`bro_id`, `top_nap`, `bottom_nap`); a tileset without the id property never shows a scale.

```json
"settings": {
	"url": "https://example.com/soundings/tileset.json",
	"subsurface": true,
	"depthScale": { "id": "sounding_id", "top": "top_m", "bottom": "base_m" }
}
```

##### Example: BRO boreholes and CPTs

Boreholes (BHR-GT) and cone penetration tests (CPT) from the Dutch [Basisregistratie Ondergrond (BRO)](https://basisregistratieondergrond.nl/) are shown as two layers per dataset: a GeoJSON point layer with the locations and a subsurface 3D Tiles layer with the stacked intervals. No special layer type is needed:

- The locations layer draws its points as circles via `style.pointSize`, clamps them to the terrain with `clampToTerrain` so they stay on the ground next to the 3D columns, and uses `styleableProperties` with `propertyLabels` to offer a curated, labelled set of properties in the styling dropdown and `styleColors` for a fixed palette per property, so the same category gets the same colour across the borehole and CPT layers.
- The 3D layer sets `subsurface` and uses themes for a colour per `lithology`; the BRO default `depthScale` keys apply.
- To open the official BRO data and graphs from the attribute table, add a `bro` handler to the [featureInfo tool](#featureinfo) for the `bro_id` field.

```json
[
	{
		"id": "bro-bhr-gt-2d",
		"type": "geojson",
		"title": "BRO boreholes (locations)",
		"defaultAddToManager": true,
		"defaultOn": true,
		"settings": {
			"url": "https://example.com/bro/bhrgt_locations.geojson",
			"clampToGround": true,
			"clampToTerrain": true,
			"style": { "pointSize": 8, "pointColor": "#1a73e8", "stroke": "#ffffff", "strokeWidth": 1 },
			"styleableProperties": ["accountable_party", "quality_regime"],
			"propertyLabels": { "accountable_party": "Bronhouder", "quality_regime": "Kwaliteitsregime" },
			"styleColors": {
				"quality_regime": { "IMBRO": "#24a148", "IMBRO/A": "#ff832b" }
			}
		}
	},
	{
		"id": "bro-bhr-gt-3d",
		"type": "3dtiles",
		"title": "BRO boreholes (3D)",
		"defaultAddToManager": true,
		"defaultOn": false,
		"settings": {
			"url": "https://example.com/bro/bhrgt_3dtiles/tileset.json",
			"subsurface": true,
			"defaultTheme": "Lithology",
			"themes": [
				{
					"title": "Lithology",
					"legend": [
						{ "color": "#994c3a", "label": "Peat" },
						{ "color": "#009608", "label": "Clay" },
						{ "color": "#fefe08", "label": "Sand" }
					],
					"conditions": [
						["${lithology} === 'veen'", "color('#994c3a')"],
						["${lithology} === 'klei'", "color('#009608')"],
						["${lithology} === 'zand'", "color('#fefe08')"],
						["true", "color('#ff00ff')"]
					]
				}
			]
		}
	}
]
```

#### LayerSettings for type 3dtiles-voxel

Renders a [3D Tiles voxel tileset](https://github.com/CesiumGS/3d-tiles/tree/main/extensions/3DTILES_content_voxels) with categorical properties (e.g. lithology, stratigraphy). The layer control lets the user switch property, hide individual categories and clip the volume along its x, y and z extent. Only categorical properties are supported: each property value is an 8-bit integer class index (0-255) that the legend maps to a label and a color, read from the tileset's metadata schema.

Voxel data is often below ground (e.g. GeoTOP), but doesn't have to be: a voxel layer is treated as subsurface by default, set `"subsurface": false` for above-ground data. Depths are shown in the configured [vertical datum](#subsurface-layers), whose 0 is also the exaggeration pivot.

Under *Slicing*, the West–East and South–North sliders read as a percentage of the volume's extent, the Bottom–Top slider in heights of the vertical datum (e.g. `-50.2m NAP – +39.8m NAP`), with the dataset's full extent below the track. Drag a slider's band to move the whole window. *Drag slice plane* adds a horizontal plane at the top cut that can be dragged up and down in the scene, labelled with its height in the datum. It is linked to the Bottom–Top slider and can be hidden or reset from the layer control.

While a voxel layer is visible, FXAA is switched off regardless of the `fxaa` setting, as it slows voxel rendering down considerably. The `fxaa` setting applies again once no voxel layer is visible.

|value|description|default|type|
|-|-|-|-|
|url|URL to tileset.json of the voxel tileset||string|
|properties|Properties of the voxel data the user can switch between, as `{ "name": string, "label"?: string }`. `name` is the property name in the tileset, `label` the name shown in the layer control. At least one is required||Array<object>|
|defaultProperty|Name of the property shown when the layer is added|First in `properties`|string|
|subsurface|Whether the dataset is below the surface, so it follows the subsurface exaggeration slider and shows a depth scale. Set to `false` for above-surface voxel data, see [Subsurface layers](#subsurface-layers)|true|boolean|
|screenSpaceError|Pixels of error before a tile is refined into its children. Higher draws coarser levels and renders faster. No effect on a tileset with a single tile|4 (Cesium default)|number|
|shading|Per-face shading so the relief of the voxel surface is visible. Setting it (`true` or `false`) shows a shading toggle in the layer control, with this value as its initial state. Omit it to hide the toggle and render without shading||boolean|
|crossSection|Shows a cross-section section in the layer control, where the user draws a line on the map to cut the voxels to a vertical curtain of whole cells along it, with an adjustable thickness of 1 to 20 cells (2 by default). Click to add points, double-click or Enter to finish; a line holds at most 30 points. Only for tilesets of the `ELLIPSOID` shape: for other shapes the cross-section stays off, with a console warning|false|boolean|

The layer needs a terrain provider: without terrain the globe surface sits on the ellipsoid, which can be tens of meters below the vertical datum, so the voxels appear to float above it.

The legend comes from the tileset's [metadata schema](https://docs.ogc.org/cs/22-025r4/22-025r4.html#metadata-enum) (`schema` or `schemaUri` in tileset.json). Each property is a `SCALAR` `UINT8` that points at its enum with `extras.enumType`. As of now (2026), CesiumJS cannot render voxel properties of `"type": "ENUM"`. Each enum value is a class index with its `description` (or else its `name`) as label and an RGB color (0-255) in `extras.color`. The property's `noData` index is rendered fully transparent. Class indices without an enum value render grey, properties without an enum render entirely grey. Hiding a class from the layer control works for indices 0-30:

```json
{
	"id": "voxel",
	"enums": {
		"lithology": {
			"valueType": "UINT8",
			"values": [
				{ "value": 0, "name": "a", "description": "antropogeen", "extras": { "color": [200, 200, 200] } },
				{ "value": 1, "name": "v", "description": "organisch materiaal (veen)", "extras": { "color": [157, 78, 64] } }
			]
		}
	},
	"classes": {
		"voxel": {
			"properties": {
				"lithology": {
					"type": "SCALAR",
					"componentType": "UINT8",
					"noData": 255,
					"extras": { "enumType": "lithology" }
				}
			}
		}
	}
}
```

The legend lists the classes by `extras.order` (a number) where an enum value has one, followed by the values without one, by class index.

The legend can also be nested, by declaring groups in the enum's `extras`. Groups have no counterpart in the 3D Tiles metadata spec: these `extras` are a convention of this viewer, other 3D Tiles clients ignore them.

|extras on|key|description|
|-|-|-|
|enum|groups|The groups, as `{ "id": string, "label": string, "parent"?: string }`. `parent` is the `id` of the group it nests in; a group without one is at the top level. A group without an `id` or `label` is skipped, with a console warning. Groups without any class in them are left out|
|enum value|parent|`id` of the group the class goes in. Without one, or with an unknown `id`, the class is at the top level|
|enum value|label|Shorter label shown within its group, instead of the `description`|

A group sits in the legend where its first class does, and hiding a group hides every class in it. Without `extras.groups` the legend is a flat list.

```json
"lithology": {
	"valueType": "UINT8",
	"extras": {
		"groups": [
			{ "id": "zand", "label": "Zand" }
		]
	},
	"values": [
		{ "value": 5, "name": "zf", "description": "fijn zand", "extras": { "color": [255, 255, 160], "parent": "zand", "label": "fijn", "order": 1 } },
		{ "value": 6, "name": "zm", "description": "middelgrof zand", "extras": { "color": [255, 220, 90], "parent": "zand", "label": "middelgrof", "order": 2 } }
	]
}
```

See [Subsurface layers](#subsurface-layers) for a full layer example.

#### LayerSettings for type GeoJSON

|value|description|default|type|
|-|-|-|-|
|url|URL to the GeoJSON file||string|
|clampToGround|Choose to clamp the layer to the terrain|true|boolean|
|style|If it is a string, it points to the property of the GeoJSON to base the styling on. If it is an object, it can contain a `stroke` (HEX-string), `strokeWidth` (number) and `fill` (HEX-string). With `pointSize` (pixels) and optionally `pointColor` (HEX-string), point features are drawn as circles instead of map pins, outlined with `stroke`/`strokeWidth` and always drawn on top.||string or object|
|classMapping|Optional value-to-color map for class-based styling of the `style` attribute. Keys are attribute values, values are HEX colors. The layer manager's color randomizer overrides these with random colors on demand.||object|
|styleColors|Fixed colors per property value, as a nested map `{ propertyName: { value: HEX } }`, for any property offered in the styling dropdown. This is the per-property counterpart of `classMapping`, which colors only the property named in `style`; where both cover a value, `styleColors` wins. Values not listed get a random color. Use the same map on related layers so a category keeps its color across them.||object|
|styleableProperties|Whitelist of property names offered in the styling dropdown, in the given order. When omitted, every string/number property is listed alphabetically. Use it to hide noisy properties (ids, raw dates) that would otherwise explode into hundreds of categories.||array|
|propertyLabels|Human-readable labels for the styling dropdown, as `{ propertyName: label }`. Falls back to the raw property name when a property is absent.||object|
|clampToTerrain|Clamp circle points (see `style.pointSize`) to the terrain provider only, instead of to the ground (terrain + 3D Tiles). Keeps markers on the surface next to 3D Tiles layers|false|boolean|
|tools|Selection of GeoJSON tools available in the layer manager||tool|

##### GeoJSON tools
- <b>extrude:</b> Makes the layer polygons 3D, controlled by a height slider.
> Note: the geojson should have Z-coordinates for the polygons to be extruded. The extrusion will be relative to the mean Z-value per entity in the GeoJSON.

|value|description|default|type|
|-|-|-|-|
|slider_min|Height slider minimum|0|number|
|slider_max|Height slider maximum|10|number|
|slider_step|Height slider interval|1|number|
|slider_default|Height slider default value|0|number|
|slider_label|Label for the slider|" meter (NAP)"|string|



```json
{
	"id": "1",
	"type": "geojson",
	"title": "GeoJSON layer",
	"groupId": "1",
	"isBackground": false,
	"defaultAddToManager": true,
	"defaultOn": true,
	"settings": {
		"url": "https://some-site.nl/file.geojson",
		"style": {
			"stroke": "#0000ff",
			"strokeWidth": 10,
			"fill": "#ff0000"
		},
		"clampToGround": true,
		"tools": {
			"extrude": {
				"slider_min": 0,
				"slider_max": 10,
				"slider_step": 1
			}
		}
	}
},{
	"id": "2",
	"type": "geojson",
	"title": "GeoJSON layer 2",
	"groupId": "1",
	"isBackground": false,
	"defaultAddToManager": true,
	"defaultOn": true,
	"settings": {
		"url": "https://some-site.nl/file.geojson",
		"style": "label",
		"classMapping": {
			"A": "#44ce1b",
			"B": "#bbdb44",
			"C": "#f7e379",
			"D": "#f2a134",
			"E": "#e51f1f"
		},
		"clampToGround": true,
		"tools": {
			"extrude": {
				"slider_min": 0,
				"slider_max": 10,
				"slider_step": 1
			}
		}
	}
}
```


#### LayerSettings for type mvt

Mapbox Vector Tiles (MVT / `.pbf`) from an XYZ tile service. The tiles are decoded and drawn in the browser with [OpenLayers](https://openlayers.org/) and shown as an imagery layer draped on the terrain, so points, lines and polygons all follow the terrain. Features are clickable (feature info) and the clicked feature is highlighted.

The layer is drawn either with a Mapbox / MapLibre style (`styleUrl`, including its icons and labels), or with a built-in style. For the built-in style, the layer manager offers controls for fill and outline colour, line width, point size and, when `properties` are configured together with a `classes` function, colouring by property.

|value|description|default|type|
|-|-|-|-|
|url|URL template of the tiles, with `{z}`, `{x}` and `{y}`. The tiles must use the Web Mercator grid (EPSG:3857, `WebMercatorQuad` in OGC API Tiles)||string|
|extent|`[west, south, east, north]` in degrees. No tiles are requested outside it, and it is used for "zoom to layer". An extent in another CRS is ignored with a warning||array|
|minZoom|Shallowest zoom level at which the service has tiles; zoomed out further, nothing is requested|from `styleUrl`, otherwise 0|number|
|maxZoom|Deepest zoom level at which tiles are requested; beyond it the last level is stretched|from `styleUrl`, otherwise 18|number|
|styleUrl|URL of a Mapbox / MapLibre style (`style.json`), applied with [ol-mapbox-style](https://github.com/openlayers/ol-mapbox-style). Uses the layers of the style's first vector source, and that source's `minzoom` / `maxzoom`. Replaces the built-in style and its controls||string|
|geometryType|Built-in style only. Geometry type of the features (e.g. `Point`, `MultiPolygon`). Decides whether the point size control is shown, and whether the outline controls apply to points or to lines and polygons||string|
|style|Built-in style only. Overrides of the default style: `fillColor`, `fillOpacity`, `strokeColor`, `strokeWidth`, `strokeOpacity`, `pointRadius`, `pointStrokeColor`, `pointStrokeWidth`. Without it, each new layer gets the next colour pair from a small palette||object|
|properties|Properties that can be used for colouring, as `[{ "name": "...", "kind": "number" \| "text" }]`||array|
|classes|Programmatic only: `(property, kind) => Promise<DataDrivenStyle>` that returns the colour classes for a property over the whole dataset (a tile only holds the features in view). Required for colouring by property||function|
|headers|Programmatic only: `() => Record<string, string>` with headers for each tile request, e.g. an API key that should not be visible in the layer settings||function|

Only the Web Mercator tile grid (EPSG:3857, `WebMercatorQuad`) is supported, which is what almost every XYZ vector tile service uses. Tiles in another grid, such as `WorldCRS84Quad` or a national grid like `NetherlandsRDNewQuad` (EPSG:28992), end up in the wrong place: use the service's Web Mercator variant instead. Cesium drapes the Web Mercator tiles onto the WGS84 globe like any other Web Mercator imagery.

A tile without features may be answered with an empty body, `204` or `404`.

```json
{
	"id": "bgt-mvt",
	"type": "mvt",
	"title": "BGT (vector tiles)",
	"defaultAddToManager": true,
	"settings": {
		"minZoom": 17,
		"maxZoom": 17,
		"url": "https://api.pdok.nl/kadaster/bgt/ogc/v1/tiles/WebMercatorQuad/{z}/{y}/{x}?f=mvt",
		"extent": [3.3, 51.2, 4.3, 51.8],
		"styleUrl": "https://api.pdok.nl/kadaster/bgt/ogc/v1/styles/bgt_standaardvisualisatie__webmercatorquad?f=mapbox"
	}
}
```

#### LayerSettings for type modelanimation

|value|description|default|type|
|-|-|-|-|
|url|URL to data file for the animation in GeoJSON format. Should be a FeatureCollection of Points with the time specified in the properties||string|
|modelUrl|URL to the .glb or .gltf file of the 3D model to be used for the animation||string|
|timeKey|Key of the parameter in the GeoJSON properties that holds the time value (e.g.: '2022-08-01T12:25:11Z')||string|
|orientationKey|Optional: Key of the parameter in the GeoJSON properties that specifies the orientation of the model in degrees relative to north||string|
|clampToTerrain|True if the model should be clamped to the terrain. If false, the model will move over the ellipsoid|true|boolean|

```json
{
	"id": "1",
	"type": "modelanimation",
	"title": "Animated model X",
	"groupId": "1",
	"defaultAddToManager": true,
	"defaultOn": true,
	"settings": {
		"url": "https://some-site.nl/file.geojson",
		"modelUrl": "https://some-site.nl/model.glb",
		"timeKey": "timestamplast",
		"orientationKey": "cog",
		"clampToTerrain": true
	}
}
```


### Tools configuration ("tools: {}")


Multiple tools can be enabled and configured for the viewer trough the config file.

|value|description|type|
|-|-|-|
|tools|Array of tools to show/configure for the viewer|Array<Tool>|

```json
"tools": [
    ...
]
```

#### Tool

|value|description|type|
|-|-|-|
|id|Id of the tool to configure|string|
|enabled|Boolean to enable/disable the tool|boolean|
|settings|Tool specific settings, see below|ToolSettings|


```json
{
    "id": "layerlibrary",
    "enabled": true,
    "settings": {
        ...
    }
}
```

#### layerLibrary settings

Library with layers from the config with an option to add connectors to other systems, there is currently only a connector for CKAN available. From the layer library, a user can view additional information about a layer and add or remove layers to the map.

|value||description|type|
|-|-|-|-|
|alias||**Optional**: Different name for the tool showing in the viewer|string|
|position||**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|
|connectors|type|Type of connector, currently supported ```ckan```|string|
||url|URL to the service/file|string|
||organizations|**Optional**: Array of strings defining which CKAN organizations (```organization names```) to retrieve the layers from|Array<string>|
||groups|**Optional**: Array of strings defining which CKAN groups (```group names```) to retrieve the layers from|Array<string>|
||packages|**Optional**: Array of strings defining which CKAN packages (```package names```) to retrieve|Array<string>|
||backgroundLayers|**Optional**: Resources (```resource names``` or ```resource ids```) that should be treated as background layers|Array<string>|
||layersAddedOn|**Optional**: Resources (```resource names``` or ```resource ids```) that should be added to the layer manager upon opening the viewer and turned on|Array<string>|
||layersAddedOff|**Optional**: Resources (```resource names``` or ```resource ids```) that should be added to the layer manager upon opening the viewer and turned off|Array<string>|
|useTags||**Optional**: If set to ```true```, it is possible to filter datasets in the Library based on their tags. Default: ```false```|boolean|


```json
{
	"id": "layerlibrary",
	"enabled": true,
	"settings": {
		"alias": "Mylibrary",
		"position": 1
		"connectors": [{
			"type": "ckan",
			"url": "https://data.beta.geodan.nl",
			"organizations": ["rijkswaterstaat", "pdok"],
			"groups": ["group_name_1", "group_name_2", "group_name_3"],
			"packages": ["package_name_1", "package_name_2"],
			"specialResources": {
				"backgroundLayers": ["resource_name_1", "fd1126fd-c557-47e6-9d95-e60d5897eeb0"],
				"layersAddedOn": ["7f7b7023-225f-4018-ae4a-3381c79c7248"],
				"layersAddedOff": ["resource_name_2"]
			}
		}],
		"useTags": true
	}
}
```

#### layerManager

Layer manager to show the layers that are added to the map. From this tool a user can switch background layers, enable/disable layers and use more layer-specific functions such as switching themes, zooming to a pre-set camera location, changing opacity and more. There are currently no extra settings to be configured for the layerManager.

|value|description|type|
|-|-|-|
|alias|**Optional**: Different name for the tool showing in the viewer|string|
|position|**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|


```json
{
	"id": "layermanager",
	"enabled": true,
	"settings": {
		"alias": "My layers",
		"position": 2
	}
}
```

#### featureInfo

Tool to show a feature info popup when a user clicks on the map. In the fields part of the settings it is possible to define a handler for a field returned from a layer. In the below JSON example the Feature Info box will make the value of a field/attribute with the name 'image', 'document' and 'plot' clickable. When the value is clicked the value is handled by a handler. In this case, when a user clicks the value of the image field a zoomable image will pop up in the viewer, when the value of a document field is clicked, a pdf will open, and when the value of a plot field is clicked, a timeseries chart will open. 
<br />
Currently supported handlers: ```image```, ```pdf```, ```chart``` and ```bro```. 
<br />
For ```image``` and ```pdf```, the handler expects the value to be an URL. 
<br />
For ```chart```, the handler expects an array of objects (data points) in the format ```[{x: datestring, y: value}, {x: datestring, y: value}, ...]``` where the ```y``` key can be a custom name.
<br />
For ```bro```, the handler expects a BRO object id (e.g. `BHR000000123456` or `CPT000000012345`), typically the `bro_id` field of a [BRO layer](#example-bro-boreholes-and-cpts). It fetches the object from the public BRO REST API and shows the official BRO graph and the decoded data in a popup.
The popup also links to the object in the [BROloket](https://www.broloket.nl/ondergrondgegevens).

```json
{
	"id": "featureinfo",
	"enabled": true,
	"settings": {
		"fields": [{
				"field": "image",
				"handler": "image"
			},
			{
				"field": "document",
				"handler": "pdf"
			},
			{
				"field": "plot",
				"handler": "chart"
			},
			{
				"field": "bro_id",
				"handler": "bro"
			}
		]
	}
}
```

#### info

The info tool will display attribution from used libraries in the viewer and some additional viewer title and description if configured.

|value|description|type|
|-|-|-|
|title|Title of the viewer|string|
|description|Some information about the viewer|string (HTML supported)|


```json
{
	"id": "info",
	"enabled": true,
	"settings": {
		"title": "Viewer title",
		"description": "Some additional information, supports <b>HTML</b>"
	}
}
```

#### geocoder

Geocoder tool, located at the right corner of the header instead of the toolbar. The user can search for locations using and zoom to locations using this tool. By default the Dutch Locatieserver geocoder is used: https://geodata.nationaalgeoregister.nl/locatieserver/v3. For international geocoding, OSM's Nominatim can be used: https://nominatim.openstreetmap.org.

|value|description|type|
|-|-|-|
|name|Geocoder name. Currently supporting locatieserver (Dutch), geolocation (Belgian) and nominatim (worldwide)|string|


```json
{
	"id": "geocoder",
	"enabled": true,
	"settings": {
		"name": "locatieserver"
	}
}
```

#### modeswitcher

Mode switcher tool, located at the right corner of the header instead of the toolbar, the user can toggle between 3D and 2D mode using this tool. This disables tilting in the viewer, locks the pitch angle at -90, and turns the terrain off. Defaults to 3D mode.

```json
{
	"id": "modeswitcher",
	"enabled": true,
	"settings": {}
}
```



#### cesium

Tool where the user can change settings of the Cesium viewer. Settings can be used to change the viewer default values.

|value|description|default|type|
|-|-|-|-|
|dateTime|Date and time, determines the sun position|1657450800 (10-07-2022 11:00:00)|unix timestamp|
|shadows|Shadows enabled/disabled|false|boolean|
|showMouseCoordinates|Debug window in viewer to show coordinates for mouse position|false|boolean|
|showCameraPosition|Debug window to show the current camera position, updates on move|false|boolean|
|showLoadingWidget|Show a small bar on the bottom of the viewer showing the loading progress of layers|false|boolean|
|fxaa|FXAA enabled. Switched off while a [voxel layer](#layersettings-for-type-3dtiles-voxel) is visible|true|Boolean|
|msaa|MSAA samples|1|number|
|lighting|Enable lighting the globe with the scene's light source|true|boolean|
|animate|Enable when displaying animated models else animations only update when the viewer refreshes it's view such as when panning/zooming|false|boolean|
|resolutionScale|Gets or sets a scaling factor for rendering resolution. Values less than 1.0 can improve performance on less powerful devices while values greater than 1.0 will render at a higher resolution and then scale down, resulting in improved visual fidelity|window.devicePixelRatio|number|
|maximumScreenSpaceError|The maximum screen space error used to drive level of detail refinement. for 3D tile layers|1.2|number|
|groundAtmosphere|Ground atmosphere enabled|true|boolean|
|fog|Fog enabled|true|boolean|
|highDynamicRange|HDR enabled|false|boolean|
|pointCloudAttenuation|3D Tile Point Cloud Attenuation enabled, Perform point attenuation based on geometric error|true|boolean|
|pointCloudAttenuationMaximum|3D Tile Point Cloud Maximum point attenuation in pixels. If undefined, the Cesium3DTileset's maximumScreenSpaceError will be used|0|number|
|pointCloudAttenuationErrorScale|Scale to be applied to the geometric error before computing attenuation|1|number|
|pointCloudAttenuationBaseResolution|Average base resolution for the dataset in meters. Used in place of geometric error when the geometric error is 0. If undefined, an approximation will be computed for each tile that has a geometric error of 0|0|number|
|pointCloudEDL|Eye Dome Lighting enabled, Use eye dome lighting when drawing with point attenuation Requires support for EXT_frag_depth, OES_texture_float, and WEBGL_draw_buffers extensions in WebGL 1.0, otherwise eye dome lighting is ignored|true|boolean|
|pointCloudEDLStrength|Eye dome lighting strength (apparent contrast)|1|number|
|pointCloudEDLRadius|Thickness of contours from eye dome lighting|1|number|
|globeOpacity|Opacity percentage of the globe|100|number|
|verticalExaggeration|Vertical exaggeration of the whole scene (terrain and all 3D layers), see [Cesium's `Scene.verticalExaggeration`](https://cesium.com/learn/cesiumjs/ref-doc/Scene.html#verticalExaggeration)|1|number|
|showVerticalExaggerationSlider|Show a slider for `verticalExaggeration` in the layer manager's background controls. Useful when subsurface objects sit on raised ground (e.g. boreholes on a dike crest) and should rise with the terrain|false|boolean|
|subsurfaceExaggeration|Initial vertical exaggeration of [subsurface layers](#subsurface-layers), away from 0 of `verticalDatum`. The slider only appears when the config contains a subsurface layer|1|number|
|verticalDatum|Vertical reference of the project as `{ "name": string, "offset": number }`. `name` is shown in depth labels (e.g. `-2.5m NAP`), `offset` is the ellipsoidal height in meters of the datum's 0, i.e. the geoid separation of the project area. Its 0 is also the pivot of the subsurface exaggeration, see [Subsurface layers](#subsurface-layers). A missing or invalid field falls back to the default's value, with a console warning when invalid|`{ "name": "NAP", "offset": 44.335 }`|object|
|heightLabelStyle|Look of the height labels on depth scales and the voxel slice plane, as `{ "backgroundColor": string \| false, "outlineWidth": number }`. `backgroundColor` is a CSS color drawn as a box behind the white text, use `rgba()` or `#rrggbbaa` for transparency, or `false` for no box. `outlineWidth` is the black text outline in pixels. A missing or invalid field falls back to the default's value, with a console warning when invalid|`{ "backgroundColor": "rgba(0, 0, 0, 0.65)", "outlineWidth": 2 }`|object|
|enableCollisionDetection|Prevent the camera from moving below the terrain/surface. Set to `true` to prevent going subsurface|false|boolean|
|terrainProviders|Array of terrain providers `{ title, url, vertexNormals }`, first in list is activated by default, leave out URL to create empty provider (see example below)|-|Terrain Provider|


```json
{
	"id": "cesium",
	"enabled": true,
	"settings": {
		"fxaa": true,
		"shadows": false,
		"animate": false,
		"resolutionScale": 1,
		"maximumScreenSpaceError": 16,
		"groundAtmosphere": true,
		"lighting": true,
		"skyAtmosphere": true,
		"fog": true,
		"highDynamicRange": false,
		"enableCollisionDetection": false,
		"pointCloudAttenuationMaximum": 2,
		"terrainProviders": [
          {
            "title": "25gn1",
            "url": "https://api.pdok.nl/kadaster/3d-basisvoorziening/ogc/v1_0/collections/digitaalterreinmodel/quantized-mesh",
            "vertexNormals": false
          },
          {
            "title": "Uit"
          }
        ]
	}
}
```

#### help

The help tool can be opend from the toolbar or configured to open on startup of the viewer. The help tool presents basic information on how to use the viewer and supports additional information to show in the introduction tab.

Next to the always visible tabs (introduction, movement and library), tabs are shown for the `flooding`, `stories`, `isochrones` and `zonalStatistics` tools when those tools are enabled.

|value|description|type|
|-|-|-|
|showOnStart|Show the popup on opening the viewer, can be disabled by the user after the first time|boolean|
|introSettings|**Optional**: Custom settings for the intro tab. Includes a custom description and download button.|object|

```json
{
	"id": "help",
	"enabled": true,
	"settings": {
		"showOnStart": true,
		"introSettings": { 
			"customDescription": "<div>This is a custom HTML description.</div>",
			"downloadButton": {
				"enabled": true,
				"url": "https://www.example.com/myfile.pdf",
				"label": "Download PDF Data"
			}
		}
	}
}
```

#### config switcher
The config switcher tool can be used to switch between different configurations for the viewer. The user can select a different configuration from a pop-up after clicking the icon in the tool menu. The configuration files should be served by the [config server](https://github.com/ProvincieZeeland/viewer-config-server), a simple Node/ExpressJS server. The viewer will automatically load the configuration file when selected.

In order for the config switcher to work, you must configure the environment variable `CONFIG_SERVER_URL`. This URL should point to the base URL of the config server, including environment specification (e.g. `'http://localhost:3000/acc'`).

> Note: in order to always be able to switch back and forth between configurations, all configuration files on the server should have the config switcher tool enabled. 

|value|description|default|type|
|-|-|-|-|
|fullReload|Whether to reload the entire page on switching configs, which will change the URL of the page. If false, only some components will be reloaded.|false|boolean|

```json
{
	"id": "config_switcher",
	"enabled": true,
	"settings": {
		"fullReload": false
	}
},
```

#### bookmarks

This tool can be used to add bookmarks to the viewer, the bookmarks set trough the config are not removable by the user. Users are able to add their own bookmarks which are stored in local-storage.

|value||description|type|
|-|-|-|-|
|alias||**Optional**: Different name for the tool showing in the viewer|string|
|position||**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|
|bookmarks|title|The title of the bookmark|string|
||description|The description of the bookmark|string|
||x|Longitude position of the camera|number|
||y|Latitude position of the camera|number|
||z|Height of the camera in meters|number|
||heading|Heading of the camera (Rotation)|number|
||pitch|Pitch of the camera (up/down) where -90 is looking down, 0 is forward, 90 is up|number|
||duration|Time to fly to the locaton in seconds|number|

```json
{
	"id": "bookmarks",
	"enabled": true,
	"settings": {
		"alias": "My bookmarks", 
		"position": 3,
		"bookmarks": [	
			{
				"title": "3DNL Urmond",
				"description": "Cyclomedia",
				"x": 5.81753,
				"y": 51.02999,
				"z": 224.50458,
				"heading": 199.27162,
				"pitch": -21.6787,
				"duration": 2
			},
			{
				"title": "Zonneboiler",
				"description": "I3S",
				"x": 4.55017,
				"y": 51.94717,
				"z": 10.1657,
				"heading": 336.80053,
				"pitch": -20.82619,
				"duration": 1.5
			}
		]
	}
}
```

#### projects
This tool can be used to add projects with project-specific layers. The project will be cut-out from the viewer according to the input polygon. The ```openProject``` option can be set to directly open a project when loading the viewer.

|value||description|type
|-|-|-|-|
|alias||**Optional**: Different name for the tool showing in the viewer|string|
|position||**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|
|openProject||The name of the project you want to open when loading the viewer. Leave this empty if you don't want to open a project by default.|string
|projects|name|The name of the project|string|
||description|A description for the project|string|
||polygon|An array of coordinates describing the project delimitation|array of [lon: number, lat: number]|
||layers|An array of layer objects to be shown for the project|array of { id: string, on: boolean, tileset?: string }|
||cameraPosition|The default camera position|cameraLocation|

```json
{
	"id": "projects",
	"enabled": true,
	"settings": {
		"alias":"My projects",
		"position": 4,
		"openProject": "My project name",
		"projects": [
			{
				"name": "My project name",
				"description": "Short description of my project",
				"polygon": [
					[
						4.9000,
						52.39961
					],
					[
						4.91807, 
						52.39961
					],
					[
						4.9193,
						52.38107
					],
					[
						4.9000,
						52.38575
					]
				],
				"layers": [
					{
						"id": "DTB 3D",
						"on": true
					},
					{
						"id": "3D BAG",
						"on": false
					},
					{
						"id": "GeoTOP",
						"on": false,
						"tileset": "https://virtueel.zeeland.nl/tiles_other/geotop_middelburg/3dtiles/tileset.json"
					}
				],
				"cameraPosition": {
					"x": 4.94802,
					"y": 52.35647,
					"z": 2176.53646,
					"heading": 326.85260,
					"pitch": -24.10943,
					"duration": 1.50
				}
			}
		]
	}
},		
```

#### measure

Measuring tool accessible through the toolbar, with this tool the user can add 3d measurements to the viewer. No additional settings are needed. Measurements are stored in local storage.

|value|description|type|
|-|-|-|
|alias|**Optional**: Different name for the tool showing in the viewer|string|
|position|**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|

```json
{
	"id": "measure",
	"enabled": true,
	"settings": {
		"alias": "Measure (distance) 📏",
		"position": 5
	}
}
```

#### placeBuilding

Tool accessible through the toolbar to place a 3D building (GLB model) on the map, for example to see how a new building fits in its surroundings. The user picks a building from the config or uploads a CityJSON file from the [3DBAG](https://3dbag.nl), and clicks on the map to place it. An uploaded building is listed under its file name. Several buildings can be placed. A placed building can be moved (by dragging it or with the X, Y and Z fields), rotated, hidden and removed. Clicking a placed building shows its attributes in the feature info.

With a `layerId` the tool works together with a 3D Tiles layer with buildings: the buildings of that layer underneath a placed building can be hidden, the layer can be switched off to look at the placed building on its own, the placed building gets the colours of the theme of the layer, and the placed building becomes the center of the distance analysis of the `analysis` tool.

|value|description|type|
|-|-|-|
|layerId|**Optional**: Id of the `3dtiles` layer with the existing buildings|string|
|buildings|**Optional**: Buildings the user can choose from, see below. Without it the user can only upload a building|Array<Building>|
|alias|**Optional**: Different name for the tool showing in the viewer|string|
|position|**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|

Building:

|value|description|type|
|-|-|-|
|title|Name of the building in the list|string|
|url|Url of the GLB model. The model is in local meters (x east, y north, z up), with the middle of the footprint at 0,0 and the ground at 0|string|
|footprint|**Optional**: Outline of the building as [x, y] points in the same local meters. Used to hide the existing buildings underneath|Array<[number, number]>|
|attributes|**Optional**: Attributes of the building, shown in the feature info. A theme of the layer colours the placed building when the attribute it uses is in here|object|

```json
{
	"id": "placeBuilding",
	"enabled": true,
	"settings": {
		"layerId": "3",
		"buildings": [
			{
				"title": "Molen, Middelburg (1892)",
				"url": "models/NL.IMBAG.Pand.0687100000027220.glb",
				"footprint": [[-4.9, -7.4], [-8.2, -6.1], [-9.4, -2.6], [-7.8, 0.4], ...],
				"attributes": {
					"oorspronkelijkBouwjaar": 1892,
					"status": "Pand in gebruik"
				}
			}
		]
	}
}
```

#### analysis

Tool accessible through the toolbar with two analyses for a 3D Tiles layer with buildings:

- Distance analysis: colours the buildings of the layer by their horizontal distance to a center. Red, yellow and green up to three distances the user can change with sliders (default 100, 300 and 600 meters), blue beyond that. The center is the place where the user clicks on a building of the layer (while the tool is open or the distance analysis is on), or the building placed with the `placeBuilding` tool. While the distance analysis is on, the colours of a theme of the layer are not shown.
- Shadow: switches the shadows of the map on and lets the user choose the hour of the day.

|value|description|type|
|-|-|-|
|layerId|Id of the `3dtiles` layer the distance analysis runs on|string|
|alias|**Optional**: Different name for the tool showing in the viewer|string|
|position|**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|

```json
{
	"id": "analysis",
	"enabled": true,
	"settings": {
		"layerId": "3"
	}
}
```

#### stories

Tool for storymapping. Create and show multiple stories in the viewer. Each story can contain multiple chapters with steps which the user can click through. Each chapter has an id, title, button text (shorthand for longer titles) and steps. Each step has a title and description (HTML), a fly-to location, and a set of layers with their settings (id, style, opacity, showOpacitySlider). A story can be opened directly in the viewer through the 'story' search parameter, for example: "https://some-site.nl/?story=mystoryname".

|value||description|type|
|-|-|-|-|
|alias||**Optional**: Different name for the tool showing in the viewer|string|
|position||**Optional**: Change the default position of the tool in the top left toolbar. Max value must be equal to the number of enabled tools|integer|
|showOnMap||**Optional**: Show story markers on the map initially. Defaults to `true`. The overview toggle remains available as before; a toggle inside an opened story requires that story's `showMarkerToggle` option|boolean|
|stories|name|The name of the story|string|
||description|A short description to describe the story|string|
||width|The width of the story menu|string|
||maxWidth|**Optional**: Maximum width of the story menu, as a CSS length (for example `"50rem"` or `"800px"`). Keeps the text readable on wide screens: the menu is as wide as `width`, but never wider than `maxWidth`. Without this option the width is not limited|string|
||forceCameraMode|Forces the camera into a fixed mode while the story is open and prevents users from switching camera mode. Accepts `"2D"` or `"3D"`. On opening the story the camera switches to the given mode if needed; on closing it reverts to the previous mode if it was changed|string|
||staticCamera|Keeps camera location the same after drawing and between steps|boolean|
||showMarkerToggle|**Optional**: Show the marker visibility toggle in this story's footer when the story has markers. Defaults to `false`; markers no longer automatically add this button. This only controls the button, not marker visibility or the story overview footer|boolean|
||requestPolygonArea|Adds a polygon drawing tool that requests data in each story step from a WMS layer if a WCS layer with an identical name exists. Define whether the tool is enabled and what API should be used (if enabled)|object|
||baseLayerId|ID of a base layer copied into the story and available in each step. Set this when steps do not provide a background layer: opening a story hides the previously visible map layers|string|
||chapters|Structure of storysteps within chapters. Each chapter has a chapter id and a list of steps. See the example below|object|
||chapterGroups|Groups the chapter ids refer to|object|
||markers|**Optional**: Story-level content markers, independent of chapter steps. Each has `type: "marker"` and a `beforeAfter`, `image` or `html` action; see below|array|
||markerSize|**Optional**: Width and height in pixels of all marker icons in this story (chapter, image and content markers). Defaults to `52`. A single marker can override it with its own `markerSize`|number|
||focusOnMarkers|**Optional**: When `true` (default), steps with `markerCoordinates` centre the camera on those markers, and clicking a marker centres on that marker. Set to `false` to always fly to the step's configured `camera` instead. A step can override this with its own `focusOnMarkers`|boolean|

Besides `title`, `html`, `camera` and `layers`, each step supports these optional settings:

|value|description|default|type|
|-|-|-|-|
|focusOnMarkers|Overrides the story's `focusOnMarkers` for this step: `false` flies to this step's `camera` (also when its marker is clicked), `true` centres on its markers|story setting|boolean|
|showMarkers|Ids of story-level content markers (`markers[].id`) shown in this step. A content marker listed in any step's `showMarkers` is **only** shown in those steps; content markers not listed anywhere stay visible in every step|-|array[string]|

Each layer within a step's `layers` array supports these settings:

|value|description|default|type|
|-|-|-|-|
|id|ID of the layer to add in this step|-|string|
|opacity|Initial opacity percentage of the layer|100|number|
|style|Style/theme to apply to the layer|-|string|
|showOpacitySlider|Whether the transparency slider is shown for this layer in the story step|true|boolean|
|opacitySliderGroup|**Optional**: Layers in the same step with this group name share one slider. The trimmed group name is its label. All members must have the same initial `opacity` between 0 and 100|-|string|

##### Story-level content markers

Define these in `settings.stories[].markers`, alongside `chapters`, not inside a step. They appear as camera icons by default while their story is open in the Stories tool and remain available across all its steps, unless a step lists them in its `showMarkers` (then they only appear in those steps). Set `symbolUrl` to replace the default icon with a custom image. Activating one opens the existing centred gallery overlay without changing the active step, scrolling the story or moving the camera. The story marker toggle hides them and closes their open overlay; changing/closing the story also closes it. They do not add markers or controls to the story selection overview.

|value|description|type|
|-|-|-|
|type|**Required**: `"marker"` identifies a story-level content marker|string|
|id|**Required**: non-empty identifier, unique within the story|string|
|title|**Required**: marker hover text and overlay title|string|
|x / y|**Required**: longitude (`-180..180`) and latitude (`-90..90`)|number|
|action|**Required**: `beforeAfter`, `image` or `html` content, described below|object|
|symbolUrl|**Optional**: image url that replaces the default camera icon; if loading fails, the default icon is used and a warning is logged|string|
|maxImageSize|**Optional with `symbolUrl`**: maximum width and height in pixels (aspect ratio is kept, images are never scaled up). Defaults to 128|number|
|markerSize|**Optional**: icon width and height in pixels; overrides the story's `markerSize`|number|

The built-in `beforeAfter` action needs no HTML or extra package. It overlays two images and starts the draggable divider at 50%; mouse, touch and the native range input's keyboard controls are supported. Both images use the same display frame; use equally sized/aligned images for an accurate comparison. A failed image displays an error placeholder instead of a broken comparison.

```json
{
	"type": "marker",
	"id": "road-comparison",
	"title": "Before and after",
	"x": 4.896,
	"y": 52.375,
	"action": {
		"type": "beforeAfter",
		"before": { "url": "images/story-comparison-before.svg", "label": "Before" },
		"after": { "url": "images/story-comparison-after.svg", "label": "After" }
	}
}
```

`before.url` and `after.url` are required HTTP(S) or relative image URLs. Their optional `label` fields default to the localized Before/After labels.

For one or more ordinary photos, use the `image` action. The images use the same `{ "url", "label" }` objects as `beforeAfter`; the marker `title` is shown above the photo and each optional `label` as a caption below it. Multiple images get previous/next arrows (and arrow-key navigation). Like every story-level marker, list its `id` in the `showMarkers` of each step where it should appear to reuse it across several steps.

```json
{
	"type": "marker",
	"id": "photos",
	"title": "Photos of the square",
	"x": 4.899,
	"y": 52.373,
	"action": {
		"type": "image",
		"images": [
			{ "url": "images/photo-1.jpg", "label": "Summer" },
			{ "url": "images/photo-2.jpg" }
		]
	}
}
```

For custom content, use `action: { "type": "html", "html": "<!doctype html>..." }` with inline HTML/JavaScript, or `action: { "type": "html", "url": "story-content/widget.html" }` to embed a page. Specify **exactly one** of `html` and `url`. Content is displayed inside the same overlay in an iframe with `sandbox="allow-scripts"`: JavaScript can manipulate its own document, but cannot access the viewer's DOM, cookies or storage. URL content must permit iframe embedding, and its resource requests are subject to the sandbox's opaque-origin/CORS restrictions. No `eval` or script injection into the viewer is used.

The overlay closes using its close button, Escape or its backdrop, and keeps keyboard focus inside while open. Keyboard events do not cross iframe boundaries: inline HTML automatically gets an Escape-to-close bridge; an external page can request closing with `parent.postMessage("story-marker:close", "*")` (for example from its own Escape handler). The viewer accepts this message **only from the currently embedded frame**; other windows cannot close the overlay through this hook.

Invalid markers (including duplicate ids, unknown actions, out-of-range coordinates and unsafe URLs) are skipped with a console warning; other markers and stories remain available. The example configuration includes a working comparison with fictional demo illustrations and an interactive HTML marker; replace these with your own photos/content.

Opening a story first applies the panel width and resizes Cesium, then frames that story's markers in the centre of the **remaining map area**. The configured step camera height/view angle provide a minimum viewing distance, so closely spaced markers do not cause an extreme zoom-in. Opening through a step-navigation marker focuses that marker instead. Step buttons, arrows, chapter navigation and scrolling also centre the active step's `markerCoordinates`, using the step's camera height/view angle and the available terrain height. Independent story-level content markers are not used as step targets. Steps without `markerCoordinates` keep their configured camera destination, and `staticCamera: true` continues to suppress automatic camera movement. Set `focusOnMarkers: false` on the story or a step to fly to the configured step `camera` instead of centring on the markers, for example when a marker is deliberately placed next to the area the step should show.

##### Step-navigation and legacy image markers

Each story step can also define `markerCoordinates`. Use `x` for longitude and `y` for latitude. A step can have one coordinate object or a list of coordinate objects. While a story is open only that story's markers are shown, so they can be used to jump between its steps; hide them with the toggle at the bottom of the story. These existing markers remain supported. Each has a `type`, defaulting to `chapter` when omitted:

- **`chapter`** (default): shows the book icon. The marker label shows the story, chapter, and step name; clicking it opens the story directly on its step.
- **`text`**: shows the given `text` in a speech bubble on the map instead of an icon. `text` is mandatory for this type. Set `openStoryStep: true` to make the bubble a clickable, keyboard-accessible button that opens its story step.
- **`image`**: shows a camera icon; clicking it opens the image(s) from `url` in gallery mode. `url` is mandatory for this type and can be a single string or an array of strings — with multiple images the gallery shows arrow controls to navigate between them. Only `http(s)` and relative urls are used.

For `text` and `image` markers, `openStoryStep` defaults to `false`. When set to `true`, activating the marker opens the story on the step containing that marker. For image markers this replaces the gallery action; it does not open both the gallery and the story step. Chapter markers always open their step.

|value|description|type|
|-|-|-|
|markerCoordinates|**Optional**: Location or locations of markers for this story step|object or array[object]|
|type|**Optional**: `chapter` (default), `text`, or `image`|string|
|x|Longitude of the story marker|number|
|y|Latitude of the story marker|number|
|text|**Mandatory when type is `text`**: text shown in the speech bubble. **Optional for type `image`**: tooltip shown when hovering the marker|string|
|openStoryStep|**Optional for type `text` or `image`**: opens the containing story step when activated instead of leaving text passive or opening the image gallery. Defaults to `false`|boolean|
|url|**Mandatory when type is `image`**: image url, or array of image urls for gallery mode|string or array[string]|
|symbolUrl|**Optional for type `chapter` or `image`**, and story-level `type: "marker"`: url of an image that replaces the default map icon. If it cannot be loaded, the default icon is used and a warning is logged to the console|string|
|maxImageSize|**Optional with `symbolUrl`**: maximum width and height of the symbol in pixels (aspect ratio is kept, images are never scaled up), standard value is 128|number|
|markerSize|**Optional for type `chapter` or `image`, and story-level `type: "marker"`**: icon width and height in pixels; overrides the story's `markerSize`. A loaded `symbolUrl` image uses `maxImageSize` instead|number|
|onlyInStep|**Optional**: when `true` the marker is only shown while its own step is active (not in the story overview or other steps). Defaults to `false`|boolean|

##### Runnable story examples

[static/example.config.json](static/example.config.json) includes three stories with instructions in their steps:

|Story|Examples|
|-|-|
|Amsterdam|Book markers, clickable and passive text bubbles, image-to-step navigation, a two-image gallery, independent before/after and inline/URL HTML markers, the marker toggle, and a panel capped with `maxWidth`|
|Kaartlagen en schuifregelaars|Two local GeoJSON layers, separate and grouped sliders, a hidden-control group member that still follows the shared slider, slider/footer state preserved between steps, forced 2D mode, and a capped flexible panel|
|Vast camerabeeld|`staticCamera: true`, different layer sets without an automatic camera flight, and hidden opacity controls|

The [project area](static/story-examples/area.geojson), [green strips](static/story-examples/green.geojson), and comparison illustrations are **fictional demonstration data**, not real projects or proposals. The two demo layers are off by default. The layer-control stories use terrain `Uit` so their flat local geometry does not depend on a terrain service; closing a story restores the previous layer state and terrain.

For the fixed-camera example, first open the slider story or position the map yourself: a static-camera story intentionally preserves the current view, even when opening it. It does not disable manual panning or zooming.

The URL-based HTML marker loads [marker-widget.html](static/story-examples/marker-widget.html), a self-contained page with an interactive green-space slider. It needs no external assets, works inside the sandbox, and demonstrates the close-message hook for both its button and Escape. The inline HTML marker is a separate counter example. Keep the two HTML forms separate: an action uses either `html` or `url`, never both.

The following larger configuration illustrates the individual settings for adapting these stories to your own data:

```json

{
	"id": "stories",
	"enabled": true,
	"settings": {
		"alias":"My Stories",
		"position": 6,
		"showOnMap": true,
		"stories": [
			{
				"name": "My Story",
				"description": "Description of my story",
				"width": "600px",
				"forceCameraMode": "2D",
				"staticCamera": false,
				"showMarkerToggle": true,
				"requestPolygonArea": {
					"enabled": false,
					"statisticsApi": "https://virtueel.dev.zeeland.nl/ko_api/analyze"
				},
				"baseLayerId": "001",
				"chapters": [
					{
						"id": "1",
						"steps": [
							{
								"title": "Signaalkaart",
								"html": "<div>Content of the step.</div>",
								"globeOpacity": 100,
								"terrain": "PDOK Terrain",
								"markerCoordinates": [{
									"type": "chapter",
									"x": 5.23907,
									"y": 52.20004
								},
								{
									"type": "text",
									"text": "This is example text",
									"openStoryStep": true,
									"x": 5.23950,
									"y": 52.20050
								},
								{
									"type": "image",
									"url": ["https://example.com/image1.jpg", "https://example.com/image2.jpg"],
									"openStoryStep": true,
									"x": 5.23860,
									"y": 52.19960
								}],
								"camera": {
									"x": 5.23907,
									"y": 52.20004,
									"z": 13130.05823,
									"heading": 335.10694,
									"pitch": -30.69127,
									"duration": 1.5
								},
								"layers": [
									{
										"id": "002",
										"opacity": 50,
										"opacitySliderGroup": "Climate layers"
									},
									{
										"id": "003",
										"opacity": 50,
										"opacitySliderGroup": "Climate layers"
									},
									{
										"id": "19747667-ddb2-4162-99f6-a37d5aaa15ea",
										"style": "Bouwjaar",
										"showOpacitySlider": false
									}
									//etc. You can add as many layers as you want per step
								]							},
							//etc. You can add as many steps as you want per chapter
						]
					},
					//etc. You can add as many chapters as you want per story
				],
				"chapterGroups": [
					{
						"id": "1",
						"title": "Bebouwing",
						"buttonText": "Ch.1"
					},
					//etc. These are the groups your chapter ids refer to
				]
			},
			//etc. You can add as many stories as you want
		]
	}
}
```


#### isochrones

Tool to calculate and visualize car isochrones (travel-time areas) around an economic development location and use accounted population growth data to calculate the net migration surplus in the affected area.

|value|description|type|
|-|-|-|
|apiUrl|OpenRouteService isochrones endpoint URL|string|
|accountedPopulationGrowthLayerId|Layer id used to retrieve accounted population growth data. The layer must be a GeoJSON layer with a `settings.url`: the tool downloads that document itself (once, when the tool is first opened) and only reads the attribute and each feature's centre point, so the layer does not need to be visible or loaded on the map|string|
|accountedPopulationGrowthAttribute|Attribute name in the configured layer that contains the accounted population growth value|string|

```json
{
	"id": "isochrones",
	"enabled": true,
	"settings": {
		"apiUrl": "https://virtueel.zeeland.nl/ors/v2/isochrones/driving-car",
		"accountedPopulationGrowthLayerId": "053",
		"accountedPopulationGrowthAttribute": "at_woonplekken"
	}
}
```



#### zonalStatistics

Generic tool to inspect statistics per zone (e.g. per postcode area). The user clicks one or more zone geometries on the map and a floating table appears with one row per data layer added to the table and one or more configurable columns per selected zone. What the map shows and what the table shows are independent: in the tool panel each configured data layer gets a card with a **radio button** that makes it the layer whose values are painted on the zones (so it is always clear which layer you are looking at), while its data is added to the table with the **+** button on the same card (which turns into a red trash-can button to remove the row again). Removing and re-adding a layer immediately updates the rows for the already selected zones; a newly added row briefly flashes blue so it is easy to spot. All layers in the tool are drawn with **one shared colour scheme**: the `classMapping` on the `zoneLayerId` layer (keyed on that layer's `style` attribute) is applied to every configured data layer, so the same value always gets the same colour instead of each GeoJSON layer picking random colours. Because the data layers are attribute joins on the zone code, they all share the zone layer's geometry: the zones are drawn once and only recoloured when another layer is selected, and the data layers themselves are never drawn as map layers at all — only their attributes and colours are read — so adding more layers to the tool does not slow the map down or grow its memory use. The opacity slider on a layer's card sets the fill transparency while that layer is selected. The tool opens with the first configured data layer shown on the map and as the table's first row; when the table has no layers it shows a hint instead of rows and exports are disabled. Data layers are only downloaded when they are actually used: on viewer start just the zone layer is loaded, and each other layer is fetched (one at a time) the first time it is selected on the map or added to the table, with a spinner on its panel card while that happens. The zone boundaries are outlined in black for as long as the tool is open, whichever layer is selected; the zones in the table get a thicker yellow outline and the zone currently focused in the table a thicker blue one. Opening the tool switches off every visible layer in the layer manager except the background layers and the zone layer, so nothing is drawn over the tool's zones; closing the tool empties the table, switches those layers back on and restores the zone layer to the visibility it had before the tool was opened. Each column reads an attribute from the row-layer's feature, so the tool can show categorical labels (colour-styled), numeric statistics, or any mix. Hovering a zone highlights it on the map; selected zones are tinted (the zone currently focused in the table gets the strongest tint), a live count of the selected zones is shown, and export progress is indicated while a PNG, JPEG, PDF or CSV is generated. Each selected zone's table column header has a zoom button that flies the camera to frame that zone. The table can be exported as PNG, JPEG, PDF or CSV; the `tooltipAttribute` description text is included in every export (a description column in the PDF and CSV, and rendered inline in the PNG/JPEG). The PNG/JPEG exports use a dedicated A4-portrait-width sheet where each selected zone is a separate table stacked vertically (rather than the wide side-by-side on-screen table), so the image fits on A4 pages. In the tool panel (left menu) each configured data layer gets a compact card with the radio button and the add/remove-from-table button, plus an opacity slider behind a chevron. The tool ships no built-in colours or branding — everything is config-driven.

|value|description|type|
|-|-|-|
|zoneLayerId|Id of the layer holding the clickable zone geometries. This is the only layer of the tool that is actually drawn: it is switched on while the tool is open and every data layer's values are painted onto it. Its `settings.classMapping` (keyed on its `settings.style` attribute) is applied to every data layer, so all layers in the tool share one colour scheme|string|
|zoneCodeAttribute|Attribute on a zone feature that holds its code (e.g. a postcode). Defaults to `postcode`. Because the data layers are separate datasets joined on this code, codes are matched ignoring case and whitespace (`"4331 ab"` and `"4331AB"` are the same zone); values from `classMapping` are matched ignoring case too|string|
|layers|Data layers selectable in the panel; each can be added to the table as a row. Each entry is `{ id, title?, groupId?, url?, metadataUrl?, opacity?, columns? }`. A data layer is an **attribute join** on `zoneCodeAttribute` and is drawn on the `zoneLayerId` geometry, so it does **not** need a layer of its own in `layers`: `id` is just a stable key, `title` is the card/row label, `groupId` groups the panel's cards (matching a `groups` entry), `url` is the GeoJSON the attributes are read from (defaults to the zone layer's dataset), `metadataUrl` adds a metadata link to the card, `opacity` (0-100, defaults to 80) is the fill opacity of this layer on the zone geometry, and `columns` overrides the source attribute names this layer reads for one or more columns (see below). When a layer with the same `id` *does* exist in `layers`, its title, group, url, metadata and opacity are used as fallbacks for whatever the entry omits (note that the opacity is then the *same* store as the map layer's, so the card's slider also moves that layer's opacity in the layer manager — set the entry's own `opacity` to keep them separate). If that same-`id` layer is a **WMS or WMTS** (it does not have to be in the layer manager), the entry is *display-only*: selecting its radio button switches that map layer on with its own (server-side) style instead of colouring the zones (adding it to the map for as long as the tool shows it, if needed), the zones stay clickable, and it has no **+** button and never gets a table row. Its card's opacity slider (or the entry's `opacity`) is applied to that layer while the tool shows it; the layer's own opacity is restored afterwards. When another layer is selected, the WMS stays visible until that layer's colours are drawn. The first entry is shown on the map and added to the table when the tool opens. A zone the layer has no feature for is left blank. Only the `zoneLayerId` layer is loaded on viewer start; each data layer's GeoJSON is read one at a time — the first time it is selected or added to the table — and when it shares the zone layer's dataset nothing is downloaded at all|array|
|columns|Columns rendered per selected zone. Each entry is `{ key?, attribute, label?, hideInTable?, hideInImageExport?, decimals?, tooltipAttribute?, styled? }`. `attribute` is the *default* source attribute name and `key` is the stable id a layer's `columns` override refers to (defaults to `attribute`); `label` defaults to `attribute`; `hideInTable` hides the column in the interactive table; `hideInImageExport` hides the column in the image export; `decimals` (integer 0-20) rounds numeric values of that column to a fixed number of decimals in the table and in every export (omit it to show the raw value); `tooltipAttribute` adds a hover description (and a description column in the PDF and CSV exports, rendered inline in image exports); `styled: true` colours the cell using `valueStyles`|array|
|valueStyles|Optional value-to-colour map for styled columns. Each entry is `{ value, color, label? }`. Drives styled cell backgrounds, the legend and PDF cell fills (PDF fills require HEX colours; other CSS colours render plain in the PDF). The text colour is derived automatically (black or white, whichever contrasts best with `color`). It also backs the map: a value the zone layer's `classMapping` does not cover is coloured from here. Use the value `null` for zones/cells without a value — that one entry colours both the nodata cells in the table and the nodata zones on the map (the zone layer's `classMapping` may define `"null"` instead)|array|
|exportTitle|Optional title used for exports. Defaults to the tool title/alias|string|
|exportFileName|Optional file-name prefix for exports. Defaults to the tool title/alias|string|
|pdfFooterText|Optional footer text drawn on exported PDFs|string|
|pdfLogo|Optional left logo image path for exported PDFs|string|

```json
{
	"id": "zonalStatistics",
	"enabled": true,
	"settings": {
		"alias": "Labelpaspoort",
		"zoneLayerId": "999a",
		"zoneCodeAttribute": "Pc6",
		"exportTitle": "Klimaatlabels",
		"exportFileName": "Klimaatlabels",
		"pdfFooterText": "Provincie Zeeland - Klimaatlabels",
		"pdfLogo": "/images/Zeeland_logo.png",
		"columns": [
			{ "key": "huidig", "attribute": "label", "label": "Huidig", "tooltipAttribute": "category", "styled": true },
			{ "key": "ambitie", "attribute": "ambitie_label", "label": "Ambitie", "tooltipAttribute": "ambitie_category", "styled": true, "hideInTable": true},
			{ "attribute": "Shape_area", "label": "Oppervlakte (m²)", "hideInTable": true, "hideInImageExport": true, "decimals": 0 }
		],
		"valueStyles": [
			{ "value": "A", "color": "#44ce1b" },
			{ "value": "B", "color": "#bbdb44" },
			{ "value": "C", "color": "#f7e379" },
			{ "value": "D", "color": "#f2a134" },
			{ "value": "E", "color": "#e51f1f" },
			{ "value": "null", "label": "Geen data", "color": "#d6d4d4" }
		],
		"layers": [
			{ "id": "heat", "title": "Heat", "groupId": "climate" },
			{ "id": "drought", "title": "Drought", "groupId": "climate", "columns": { "ambitie": { "attribute": "label_ca", "tooltipAttribute": "category_ca" } } }
		]
	}
}
```

### Keeping the layer manager light

Because a data layer is only an attribute join, it does not have to be a GeoJSON layer in the viewer's
`layers`.

### Matching differently named source columns

Source datasets do not always use the same attribute names for the same logical
column — one may call the ambition label `ambitie_label`, another `label_ca`.
Give the column a stable `key` and let the deviating layer override the source
attribute name it uses for that key:

```json
"columns": [
	{ "key": "ambitie", "attribute": "ambitie_label", "label": "Ambitie", "tooltipAttribute": "ambitie_category" }
],
"layers": [
	{ "id": "999a" },
	{ "id": "999c", "columns": { "ambitie": { "attribute": "label_ca" } } }
]
```

Both layers then fill the same **Ambitie** column. Notes:

- Layers without a `columns` override keep using the column's `attribute`, so existing configs need no change.
- `attribute` and `tooltipAttribute` are overridden independently; omitting one keeps the column's default.
- `{ "ambitie": "label_ca" }` is accepted as shorthand for overriding only the value attribute.
- The override also applies to the shared colour scheme: the zone layer's `classMapping` is looked up on each layer's *own* name for the class column, so a layer that names it differently still gets coloured instead of rendering as bare outlines.

The panel lists the configured data layers as a flat set of cards, in config order. Above them a header row shows how many layers are in the table (`N / M`) and two icon buttons add every configured layer to the table at once or empty the table again.



#### language

Header tool to enable switching between different languages. If this tool is not included or disabled, Dutch is used.

|value|description|type|
|-|-|-|
|startLanguage|Defines which language the viewer should open with. If not defined, the selected language will be remembered between sessions. Currently supports `en`, `nl`, and `fr`.|string

```json
{
	"id": "language",
	"enabled": true,
	"settings": {
		"startLanguage": "en"
	}
}
```

#### github

Header tool to enable a link to the GitHub project page.

```json
{
	"id": "github",
	"enabled": true
}
```


#### flycamera

Tool for navigation. With this tool the user is able to have free roam around the map by selecting either an aerial POV or ground POV.

```json
{
	"id": "flyCamera",
	"enabled": true
}
```
