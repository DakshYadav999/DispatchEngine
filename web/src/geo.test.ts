import { describe, it, expect } from "vitest";
import { GEO_PRESETS, VIEW_OPTIONS, gridToLatLng, initialView, latLngToGrid, resolveView, type GeoSetup, type LatLng } from "./geo";

const GRID = { width: 20, height: 20 };
const geo: GeoSetup = {
    id: "test",
    label: "Test",
    center: { lat: 28.8386, lng: 78.7733 },
    kmPerUnit: 0.25
};

function haversineKm(a: LatLng, b: LatLng): number {
    const toRad = (d: number): number => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
}

describe("gridToLatLng", () => {
    it("puts the middle of the grid on the map centre", () => {
        const c = gridToLatLng({ x: 10, y: 10 }, GRID, geo);
        expect(c.lat).toBeCloseTo(geo.center.lat, 9);
        expect(c.lng).toBeCloseTo(geo.center.lng, 9);
    });

    it("has north at the top and east on the right", () => {
        const topLeft = gridToLatLng({ x: 0, y: 0 }, GRID, geo);
        const bottomRight = gridToLatLng({ x: 20, y: 20 }, GRID, geo);
        expect(topLeft.lat).toBeGreaterThan(bottomRight.lat);
        expect(bottomRight.lng).toBeGreaterThan(topLeft.lng);
    });

    it("makes 20 cells about 5 km across, east to west and north to south", () => {
        const west = gridToLatLng({ x: 0, y: 10 }, GRID, geo);
        const east = gridToLatLng({ x: 20, y: 10 }, GRID, geo);
        const north = gridToLatLng({ x: 10, y: 0 }, GRID, geo);
        const south = gridToLatLng({ x: 10, y: 20 }, GRID, geo);
        expect(haversineKm(west, east)).toBeCloseTo(5, 1);
        expect(haversineKm(north, south)).toBeCloseTo(5, 1);
    });
});

describe("latLngToGrid", () => {
    it("is the inverse of gridToLatLng", () => {
        for (const p of [{ x: 0, y: 0 }, { x: 3.5, y: 17.25 }, { x: 20, y: 20 }, { x: 10, y: 10 }]) {
            const back = latLngToGrid(gridToLatLng(p, GRID, geo), GRID, geo);
            expect(back.x).toBeCloseTo(p.x, 9);
            expect(back.y).toBeCloseTo(p.y, 9);
        }
    });
});

describe("presets and views", () => {
    it("are valid, with unique ids, and Moradabad is the default", () => {
        const ids = GEO_PRESETS.map((g) => g.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids[0]).toBe("moradabad");
        for (const g of GEO_PRESETS) {
            expect(Math.abs(g.center.lat)).toBeLessThanOrEqual(90);
            expect(Math.abs(g.center.lng)).toBeLessThanOrEqual(180);
            expect(g.kmPerUnit).toBeGreaterThan(0);
        }
    });

    it("offers the plain grid first and one map per preset", () => {
        expect(VIEW_OPTIONS[0]!.value).toBe("grid");
        expect(VIEW_OPTIONS).toHaveLength(GEO_PRESETS.length + 2);
    });

    it("resolves known views and falls back to the grid for unknown ones", () => {
        expect(resolveView("grid").backdrop).toBe("grid");
        const delhi = resolveView("map:delhi");
        expect(delhi.backdrop).toBe("map");
        expect(delhi.geo.id).toBe("delhi");
        expect(resolveView("map:nowhere").backdrop).toBe("grid");
        expect(resolveView("nonsense").backdrop).toBe("grid");
        expect(resolveView("roads").backdrop).toBe("roads");
    });
});
describe("initialView", () => {
    it("starts on the map by default and on the plain grid with ?map=off", () => {
        expect(initialView("")).toBe("map:moradabad");
        expect(initialView("?map=off")).toBe("grid");
        expect(initialView("?seed=3&map=off")).toBe("grid");
        expect(initialView("?map=on")).toBe("map:moradabad");
    });
});