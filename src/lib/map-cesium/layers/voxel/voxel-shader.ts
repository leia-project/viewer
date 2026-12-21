import * as Cesium from "cesium";
import type { ResolvedVoxelProperty } from "./voxel-legend";

/** Brightness of a face that is turned fully away from the light */
const SHADE_AMBIENT = 0.55;

/** Extra uniforms and GLSL spliced into the shader as is, e.g. the cross-section curtain. */
export type ShaderExtension = {
	uniforms: Record<string, Cesium.UniformSpecifier>;
	/** File-scope declarations */
	helper: string;
	/** Per-fragment code that may hide the sample, before the legend colours */
	guard: string;
};

const NO_EXTENSION: ShaderExtension = { uniforms: {}, helper: "", guard: "" };

export type CategoricalShaderInputs = {
	property: ResolvedVoxelProperty;
	/** Initial values of the uniforms; the layer updates them with setUniform. */
	alpha: number;
	hiddenMask: number;
	shading: boolean;
	extension?: ShaderExtension;
};

export function buildCategoricalShader({
	property,
	alpha,
	hiddenMask,
	shading,
	extension = NO_EXTENSION
}: CategoricalShaderInputs): Cesium.CustomShader {
	const noData = property.noData;
	const noDataGuard =
		noData !== undefined ? `if (v == ${noData}) { material.alpha = 0.0; return; }` : "";

	const branches = property.categories
		.map((category) => {
			const [r, g, b] = category.color;

			return `if (v == ${category.value}) { base = vec3(${(r / 255).toFixed(4)}, ${(g / 255).toFixed(4)}, ${(b / 255).toFixed(4)}); }`;
		})
		.join(" else\n\t\t\t\t\t");

	// Cesium normalises UINT8 metadata to [0,1] in the shader; multiply back to recover the integer.
	const shader = new Cesium.CustomShader({
		uniforms: {
			u_alpha: {
				type: Cesium.UniformType.FLOAT,
				value: alpha
			},
			// u_hiddenMask is a bitmask: bit N set => category value N is hidden. Toggling a
			// legend entry just flips a bit and calls setUniform, avoids GLSL recompile which is much expensive.
			u_hiddenMask: {
				type: Cesium.UniformType.INT,
				value: hiddenMask
			},
			// 1.0 = per-face shading on, 0.0 = flat legend colours
			u_shading: {
				type: Cesium.UniformType.FLOAT,
				value: shading ? 1.0 : 0.0
			},
			...extension.uniforms
		},
		// 255.0 is the max UINT8 value, +0.5 for rounding to nearest int when flooring in GLSL
		fragmentShaderText: `
			${extension.helper}
			void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
				int v = int(float(fsInput.metadata.${property.name}) * 255.0 + 0.5);
				material.alpha = u_alpha;
				${noDataGuard}
				${extension.guard}
				// (1 << v) is the mask with only bit v on;
				// & tests whether that bit is set ie category v is hidden.
				if (v < 31 && (u_hiddenMask & (1 << v)) != 0) {
					material.alpha = 0.0; return;
				}
				vec3 base = vec3(0.5, 0.5, 0.5); // grey default for unknown values
				${branches}

				// Per-face shading. Cesium applies no lighting to voxels, so every face
				// has the same colour and the relief/depth of the volume is invisible.
				// Cesiums normalEC gives which side of the cell the view ray came in through
				// The light sits just above and to the left of the camera and moves along.
				vec3 lightDirEC = normalize(vec3(-0.3, 0.6, 1.0));
				float lambert = max(dot(fsInput.attributes.normalEC, lightDirEC), 0.0);
				float lit = ${SHADE_AMBIENT.toFixed(2)} + ${(1 - SHADE_AMBIENT).toFixed(2)} * lambert;
				material.diffuse = base * mix(1.0, lit, u_shading);
			}
		`
	});

	return shader;
}

/** Packs a set of hidden category values into a 32-bit bitmask for the shader.
Each category value owns one bit; bit N set => category N is hidden.

hide categories {2, 5}:

```
  bit:  31 ...  5  4  3  2  1  0
      +----+   +--+--+--+--+--+--+
mask  |  0 |...| 1| 0| 0| 1| 0| 0|   = 36
      +----+   +--+--+--+--+--+--+
                 ↑        ↑
              hidden    hidden
```

set a bit (JS):    mask |= 1 << value
test a bit (GLSL): (u_hiddenMask & (1 << v)) != 0

We use a shader uniform instead of recompiling the shader string for perf reasons.
Baking hidden values into the shader source would force a full recompile on every click, which lags.
The bitpacked mask is one INT the GPU reads every frame, so a legend toggle is just a setUniform() call.

toggle -> flip bit in Set -> hiddenMask() -> setUniform("u_hiddenMask")

Values >= 31 can't be represented, fine for our GeoTOP Zeeland dataset
*/
export function packHiddenMask(values: Set<number> | undefined): number {
	let mask = 0;

	if (values) {
		for (const value of values) {
			if (value >= 0 && value < 31) {
				// (1 << value) is the mask with only bit `value` on;
				// |= turns that bit on in mask
				mask |= 1 << value;
			}
		}
	}

	return mask;
}

export function opacityToAlpha(opacity: number): number {
	if (opacity > 100) {
		return 1.0;
	}

	if (opacity < 0) {
		return 0.0;
	}

	return opacity / 100;
}
