import * as Cesium from "cesium";

export interface HeightLabelStyle {
	backgroundColor: Cesium.Color | null;
	outlineWidth: number;
}

export const DEFAULT_HEIGHT_LABEL_STYLE: HeightLabelStyle = {
	backgroundColor: Cesium.Color.BLACK.withAlpha(0.65),
	outlineWidth: 2
};

/**
 * `heightLabelStyle` from config over DEFAULT_HEIGHT_LABEL_STYLE.
 * `backgroundColor` is a CSS color (alpha via rgba() or #rrggbbaa), or false
 * for no box. Invalid fields keep the default and warn.
 */
export function parseHeightLabelStyle(value: unknown): HeightLabelStyle {
	if (value === undefined) {
		return DEFAULT_HEIGHT_LABEL_STYLE;
	}

	if (typeof value !== "object" || value === null) {
		console.warn("heightLabelStyle: expected { backgroundColor, outlineWidth }, using the default", value);
		return DEFAULT_HEIGHT_LABEL_STYLE;
	}

	const { backgroundColor, outlineWidth } = value as { backgroundColor?: unknown; outlineWidth?: unknown };
	const style = { ...DEFAULT_HEIGHT_LABEL_STYLE };

	if (backgroundColor === false) {
		style.backgroundColor = null;
	} else if (backgroundColor !== undefined) {
		const color = typeof backgroundColor === "string" ? Cesium.Color.fromCssColorString(backgroundColor) : undefined;

		if (color) {
			style.backgroundColor = color;
		} else {
			console.warn("heightLabelStyle: backgroundColor must be a CSS color or false, using the default", backgroundColor);
		}
	}

	if (outlineWidth !== undefined) {
		if (typeof outlineWidth === "number" && Number.isFinite(outlineWidth) && outlineWidth >= 0) {
			style.outlineWidth = outlineWidth;
		} else {
			console.warn("heightLabelStyle: outlineWidth must be a number >= 0, using the default", outlineWidth);
		}
	}

	return style;
}

export function heightLabelOptions(style: HeightLabelStyle) {
	return {
		font: "14px sans-serif",
		fillColor: Cesium.Color.WHITE,
		outlineColor: Cesium.Color.BLACK,
		outlineWidth: style.outlineWidth,
		style: Cesium.LabelStyle.FILL_AND_OUTLINE,
		showBackground: style.backgroundColor !== null,
		backgroundColor: style.backgroundColor ?? undefined,
		backgroundPadding: new Cesium.Cartesian2(5, 3)
	};
}
