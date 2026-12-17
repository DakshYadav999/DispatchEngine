import type { Point } from "@dispatchlab/engine";
import type { Backdrop } from "./drawState";
export type LatLng = { lat: number; lng: number };
export type GridSize = { width: number; height: number };

export type GeoSetup = {
    id: string;
    label: string;
    center: LatLng;
    kmPerUnit: number; // display scale: how many kilometres one grid unit stands for (an assumption)
};

// Approximate city-centre coordinates. Edit these to point the map at a different neighbourhood.
export const GEO_PRESETS: readonly GeoSetup[] = [
    { id: "moradabad", label: "Moradabad (city centre)", center: { lat: 28.8386, lng: 78.7733 }, kmPerUnit: 0.25 },
    { id: "bengaluru", label: "Bengaluru (Indiranagar)", center: { lat: 12.9719, lng: 77.6412 }, kmPerUnit: 0.25 },
    { id: "delhi", label: "Delhi (Connaught Place)", center: { lat: 28.6315, lng: 77.2167 }, kmPerUnit: 0.25 }
];

const KM_PER_DEGREE_LAT = 111.32;
const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

function kmPerDegreeLng(lat: number): number {
    return KM_PER_DEGREE_LAT * Math.cos(toRadians(lat));
}

// The grid is centred on the map centre. x grows east and y grows south, like the canvas.
// Over a few kilometres a flat approximation like this is accurate to well under 1%.
export function gridToLatLng(p: Point, grid: GridSize, geo: GeoSetup): LatLng {
    const dxKm = (p.x - grid.width / 2) * geo.kmPerUnit;
    const dyKm = (p.y - grid.height / 2) * geo.kmPerUnit;
    return {
        lat: geo.center.lat - dyKm / KM_PER_DEGREE_LAT,
        lng: geo.center.lng + dxKm / kmPerDegreeLng(geo.center.lat)
    };
}

export function latLngToGrid(ll: LatLng, grid: GridSize, geo: GeoSetup): Point {
    const dyKm = (geo.center.lat - ll.lat) * KM_PER_DEGREE_LAT;
    const dxKm = (ll.lng - geo.center.lng) * kmPerDegreeLng(geo.center.lat);
    return {
        x: grid.width / 2 + dxKm / geo.kmPerUnit,
        y: grid.height / 2 + dyKm / geo.kmPerUnit
    };
}

export type View = { backdrop: Backdrop; geo: GeoSetup };
export type ViewOption = { value: string; label: string };

export const VIEW_OPTIONS: readonly ViewOption[] = [
    { value: "roads", label: "Roads (drivers follow streets)" },
    { value: "grid", label: "Plain grid (straight-line)" },
    ...GEO_PRESETS.map((g) => ({ value: `map:${g.id}`, label: `Map: ${g.label} (straight-line)` }))
];

// Anything unrecognised falls back to the plain grid, which works offline.
export function resolveView(value: string): View {
    if (value === "roads") return { backdrop: "roads", geo: GEO_PRESETS[0]! };
    if (value.startsWith("map:")) {
        const geo = GEO_PRESETS.find((g) => `map:${g.id}` === value);
        if (geo !== undefined) return { backdrop: "map", geo };
    }
    return { backdrop: "grid", geo: GEO_PRESETS[0]! };
}

export const DEFAULT_VIEW = "roads";

// "?map=off" starts on the plain grid, a manual switch if the map ever causes trouble.
export function initialView(search: string): string {
    return new URLSearchParams(search).get("map") === "off" ? "grid" : DEFAULT_VIEW;
}