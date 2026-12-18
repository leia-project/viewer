import { get } from "svelte/store";
import { ThreedeeLayer } from "../layers/threedee-layer";

import type { Map } from "../map";

export function Get3dLayers(map: Map) : Array<ThreedeeLayer> {
    const threedeeLayers = new Array<ThreedeeLayer>();
    const layers = get(map.layers);

    for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        
        if(layer instanceof ThreedeeLayer) {
            threedeeLayers.push(layer);
        }
    }

    return threedeeLayers;
}

type Position = Array<number>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GeoJsonObject = any;

export function getFeatureBounds(gj: GeoJsonObject): Array<number> | undefined {
    if (!gj.hasOwnProperty("type")) return;
    const coords = getFeatureCoordinatesDump(gj);
    if (coords.length === 0) return;
    const bbox = [
        Number.POSITIVE_INFINITY,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.NEGATIVE_INFINITY
    ];
    return coords.reduce(function (prev: Array<number>, coord: Position) {
        return [
            Math.min(coord[0], prev[0]),
            Math.min(coord[1], prev[1]),
            Math.max(coord[0], prev[2]),
            Math.max(coord[1], prev[3])
        ];
    }, bbox);
}

export function getCenter(gj: GeoJsonObject): Array<number> | undefined {
    const bounds = getFeatureBounds(gj);
    if (!bounds) return;
    return [bounds[0] + (bounds[2] - bounds[0]) / 2, bounds[1] + (bounds[3] - bounds[1]) / 2];
}

export function getFeatureCoordinatesDump(gj: GeoJsonObject): Array<Position> {
    let coords: Array<Position> = [];
    if (gj.type == "Point") {
        coords = [gj.coordinates];
    } else if (gj.type == "LineString" || gj.type == "MultiPoint") {
        coords = gj.coordinates;
    } else if (gj.type == "Polygon" || gj.type == "MultiLineString") {
        coords = gj.coordinates.reduce(function (dump: Array<Position>, part: Array<Position>) {
            return dump.concat(part);
        }, []);
    } else if (gj.type == "MultiPolygon") {
        coords = gj.coordinates.reduce(function (dump: Array<Position>, poly: Array<Array<Position>>) {
            return dump.concat(
                poly.reduce(function (points: Array<Position>, part: Array<Position>) {
                    return points.concat(part);
                }, [])
            );
        }, []);
    } else if (gj.type == "Feature") {
        coords = getFeatureCoordinatesDump(gj.geometry);
    } else if (gj.type == "GeometryCollection") {
        coords = gj.geometries.reduce(function (dump: Array<Position>, g: GeoJsonObject) {
            return dump.concat(getFeatureCoordinatesDump(g));
        }, []);
    } else if (gj.type == "FeatureCollection") {
        coords = gj.features.reduce(function (dump: Array<Position>, f: GeoJsonObject) {
            return dump.concat(getFeatureCoordinatesDump(f));
        }, []);
    }
    return coords;
}