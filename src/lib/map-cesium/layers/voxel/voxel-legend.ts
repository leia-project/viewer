// Legend for categorical voxel datasets, read from the tileset's 3D Metadata
// schema. A property points at an enum whose values carry the label and an
// RGB color in `extras.color`
// https://docs.ogc.org/cs/22-025r4/22-025r4.html#metadata-enum

import * as Cesium from "cesium";

export type VoxelColor = [r: number, g: number, b: number]; // 0-255

export type VoxelPropertyConfig = {
	name: string;
	label?: string;
};

export type VoxelCategory = { value: number; label: string; color: VoxelColor };

// A nested legend, when the enum declares groups in its extras:
//   enum.extras.groups = [{ id, label, parent? }]
//   value.extras.parent = group id, value.extras.label = label within the group
// Values are listed by `extras.order`, those without one after them by value; a group where its first value is
export type VoxelLegendNode =
	| { type: "group"; id: string; label: string; values: Array<number>; children: Array<VoxelLegendNode> }
	| { type: "category"; label: string; category: VoxelCategory };

export type ResolvedVoxelProperty = {
	name: string;
	label: string;
	categories: Array<VoxelCategory>;
	tree?: Array<VoxelLegendNode>;
	noData?: number;
};

export function voxelSchema(provider: Cesium.Cesium3DTilesVoxelProvider): Cesium.MetadataSchema | undefined {
	const schema = (provider as unknown as { _implicitTileset?: { metadataSchema?: unknown } })._implicitTileset
		?.metadataSchema;

	if (schema instanceof Cesium.MetadataSchema) {
		return schema;
	}

	console.warn("voxelSchema: Cesium does not expose the voxel metadata schema, the legend stays empty");

	return undefined;
}

export function resolveProperties(
	propConfigs: Array<VoxelPropertyConfig>,
	schema: Cesium.MetadataSchema | undefined,
	className: string
): Array<ResolvedVoxelProperty> {
	const properties = schema?.classes[className]?.properties;

	return propConfigs.map((p) => {
		const label = p.label ?? p.name;
		const property = properties?.[p.name];
		// CesiumJS cannot render ENUM voxel properties (yet), so a SCALAR UINT8 property
		// points at its enum in extras instead
		const enumId = property?.extras?.enumType;
		const enumType = typeof enumId === "string" ? schema?.enums[enumId] : undefined;
		const enumValues = enumType?.values;

		if (!property || !enumValues) {
			return { name: p.name, label, categories: [] };
		}

		const colored = enumValues
			.flatMap((enumValue) => {
				const color = enumValue.extras?.color;
				const label = enumValue.description ?? enumValue.name;

				return isVoxelColor(color) ? [{ enumValue, category: { value: enumValue.value, label, color } }] : [];
			})
			.sort((a, b) => compareLegendOrder(a.enumValue, b.enumValue));

		return {
			name: p.name,
			label,
			categories: colored.map((c) => c.category),
			tree: buildTree(enumType.extras?.groups, colored),
			noData: typeof property.noData === "number" ? property.noData : undefined
		};
	});
}

function compareLegendOrder(a: Cesium.MetadataEnumValue, b: Cesium.MetadataEnumValue): number {
	const orderA = a.extras?.order;
	const orderB = b.extras?.order;
	const hasA = typeof orderA === "number";
	const hasB = typeof orderB === "number";

	if (hasA && hasB) {
		return orderA - orderB;
	}

	if (hasA !== hasB) {
		return hasA ? -1 : 1;
	}

	return a.value - b.value;
}

type GroupDef = { id: string; label: string; parent?: string };

function buildTree(
	rawGroups: unknown,
	colored: Array<{ enumValue: Cesium.MetadataEnumValue; category: VoxelCategory }>
): Array<VoxelLegendNode> | undefined {
	if (!Array.isArray(rawGroups)) {
		return undefined;
	}

	// A malformed group is skipped rather than costing the whole tree; its values go to the top level
	const groupDefs = rawGroups.filter(isGroupDef);

	if (groupDefs.length < rawGroups.length) {
		console.warn(
			"voxel legend: skipped enum groups without a string id and label",
			rawGroups.filter((g) => !isGroupDef(g))
		);
	}

	if (groupDefs.length === 0) {
		return undefined;
	}

	const groupIds = new Set(groupDefs.map((g) => g.id));
	// A node whose parent is not a known group goes at the top level
	const parentOf = (parent: unknown) => (typeof parent === "string" && groupIds.has(parent) ? parent : undefined);

	// The nodes directly under a group (or the top level), each with its
	// position in the legend order: a value's own, a group's first value's
	const nodesUnder = (parentId: string | undefined): Array<{ node: VoxelLegendNode; position: number }> => {
		const categories = colored
			.map((c, position) => ({ ...c, position }))
			.filter(({ enumValue }) => parentOf(enumValue.extras?.parent) === parentId)
			.map(({ enumValue, category, position }) => ({
				position,
				node: {
					type: "category" as const,
					label: typeof enumValue.extras?.label === "string" ? enumValue.extras.label : category.label,
					category
				}
			}));

		const groups = groupDefs
			.filter((g) => parentOf(g.parent) === parentId)
			.map((g) => ({ g, children: nodesUnder(g.id) }))
			.filter(({ children }) => children.length > 0)
			.map(({ g, children }) => ({
				position: Math.min(...children.map((c) => c.position)),
				node: {
					type: "group" as const,
					id: g.id,
					label: g.label,
					values: children.flatMap(({ node }) => (node.type === "group" ? node.values : [node.category.value])),
					children: children.map((c) => c.node)
				}
			}));

		return [...categories, ...groups].sort((a, b) => a.position - b.position);
	};

	return nodesUnder(undefined).map((c) => c.node);
}

function isGroupDef(x: unknown): x is GroupDef {
	const g = x as GroupDef;

	return (
		typeof g === "object" &&
		g !== null &&
		typeof g.id === "string" &&
		typeof g.label === "string" &&
		(g.parent === undefined || typeof g.parent === "string")
	);
}

function isVoxelColor(x: unknown): x is VoxelColor {
	return Array.isArray(x) && x.length === 3 && x.every((n) => typeof n === "number");
}
