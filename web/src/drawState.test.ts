import { describe, it, expect } from "vitest";
import { CANVAS_SIZE, VISIBLE_WORLD, WORLD, sx, sy } from "./drawState";
import { GEO_PRESETS, gridToLatLng, type LatLng } from "./geo";

function haversineKm(a: LatLng, b: LatLng): number {
    const toRad = (d: number): number => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
}

describe("the area the canvas covers", () => {
    it("reaches exactly the canvas edges", () => {
        expect(sx(VISIBLE_WORLD.minX)).toBeCloseTo(0, 9);
        expect(sx(VISIBLE_WORLD.maxX)).toBeCloseTo(CANVAS_SIZE, 9);
        expect(sy(VISIBLE_WORLD.minY)).toBeCloseTo(0, 9);
        expect(sy(VISIBLE_WORLD.maxY)).toBeCloseTo(CANVAS_SIZE, 9);
    });

    it("includes the whole world with a margin", () => {
        expect(VISIBLE_WORLD.minX).toBeLessThan(0);
        expect(VISIBLE_WORLD.maxX).toBeGreaterThan(WORLD.width);
        expect(VISIBLE_WORLD.minY).toBeLessThan(0);
        expect(VISIBLE_WORLD.maxY).toBeGreaterThan(WORLD.height);
    });

    it("is a square on the ground in every preset, so a square map box fits it exactly", () => {
        for (const g of GEO_PRESETS) {
            const sw = gridToLatLng({ x: VISIBLE_WORLD.minX, y: VISIBLE_WORLD.maxY }, WORLD, g);
            const se = gridToLatLng({ x: VISIBLE_WORLD.maxX, y: VISIBLE_WORLD.maxY }, WORLD, g);
            const nw = gridToLatLng({ x: VISIBLE_WORLD.minX, y: VISIBLE_WORLD.minY }, WORLD, g);
            expect(haversineKm(sw, se) / haversineKm(sw, nw)).toBeCloseTo(1, 2);
        }
    });
});