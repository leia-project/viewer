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
// Values are listed by `extras.order` (else by value), a group where its first value is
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

		// In legend order: `extras.order` where the schema gives one, the value otherwise
		const orderOf = (enumValue: Cesium.MetadataEnumValue) =>
			typeof enumValue.extras?.order === "number" ? enumValue.extras.order : enumValue.value;
		const colored = enumValues
			.flatMap((enumValue) => {
				const color = enumValue.extras?.color;
				const label = enumValue.description ?? enumValue.name;

				return isVoxelColor(color) ? [{ enumValue, category: { value: enumValue.value, label, color } }] : [];
			})
			.sort((a, b) => orderOf(a.enumValue) - orderOf(b.enumValue));

		return {
			name: p.name,
			label,
			categories: colored.map((c) => c.category),
			tree: buildTree(enumType.extras?.groups, colored),
			noData: typeof property.noData === "number" ? property.noData : undefined
		};
	});
}

type GroupDef = { id: string; label: string; parent?: string };

function buildTree(
	groupDefs: unknown,
	colored: Array<{ enumValue: Cesium.MetadataEnumValue; category: VoxelCategory }>
): Array<VoxelLegendNode> | undefined {
	if (!Array.isArray(groupDefs) || !groupDefs.every(isGroupDef)) {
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
