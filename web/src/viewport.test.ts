import { describe, it, expect } from "vitest";
import { SYNTHETIC_VIEWPORT, makeViewport, toCanvasX, toCanvasY, toWorldX, toWorldY } from "./viewport";

describe("makeViewport", () => {
    it("gives a wide world a wide canvas with the same scale in both directions", () => {
        const vp = makeViewport({ width: 1500, height: 1000 }, 1000, 20);
        expect(vp.canvasWidth).toBe(1000);
        expect(vp.canvasHeight).toBe(680); // 1000 * 0.64 + 2 * 20
        expect(vp.scale).toBeCloseTo(960 / 1500, 10);
        expect(toCanvasX(vp, 1500) - toCanvasX(vp, 0)).toBeCloseTo(960, 6);
        expect(toCanvasY(vp, 1000) - toCanvasY(vp, 0)).toBeCloseTo(640, 6);
    });

    it("makes a tall world a tall canvas", () => {
        const vp = makeViewport({ width: 500, height: 1000 }, 800, 10);
        expect(vp.canvasHeight).toBe(800);
        expect(vp.canvasWidth).toBeLessThan(vp.canvasHeight);
    });

    it("keeps the padding on every side, and converts back and forth exactly", () => {
        const vp = makeViewport({ width: 1500, height: 1000 }, 1000, 20);
        expect(toCanvasX(vp, 0)).toBe(20);
        expect(vp.canvasWidth - toCanvasX(vp, 1500)).toBeCloseTo(20, 6);
        for (const [x, y] of [[0, 0], [123.4, 987.6], [1500, 1000]] as const) {
            expect(toWorldX(vp, toCanvasX(vp, x))).toBeCloseTo(x, 9);
            expect(toWorldY(vp, toCanvasY(vp, y))).toBeCloseTo(y, 9);
        }
    });

    it("rejects impossible worlds and canvases", () => {
        expect(() => makeViewport({ width: 0, height: 10 }, 600, 10)).toThrow();
        expect(() => makeViewport({ width: 10, height: -1 }, 600, 10)).toThrow();
        expect(() => makeViewport({ width: 10, height: 10 }, 20, 10)).toThrow();
    });

    it("reproduces the original square 600 x 600 test world", () => {
        expect(SYNTHETIC_VIEWPORT.canvasWidth).toBe(600);
        expect(SYNTHETIC_VIEWPORT.canvasHeight).toBe(600);
        expect(SYNTHETIC_VIEWPORT.scale).toBeCloseTo(28.2, 10);
        expect(toCanvasX(SYNTHETIC_VIEWPORT, 0)).toBe(18);
    });
});

import { makeCameraViewport, visibleWorld, cameraGeoBounds } from "./viewport";

describe("cropped geographic camera", () => {
    const world = { width: 4315.86, height: 6571.9 };
    const geo = { north: 28.9044346, south: 28.8453985, west: 78.7210408, east: 78.7653179 };
    const vp = makeCameraViewport(world, { x: 1950, y: 2675 }, 2800, 1000, 625, geo);

    it("uses a landscape window independent of the full world", () => {
        const b = visibleWorld(vp);
        expect(vp.canvasWidth / vp.canvasHeight).toBe(1.6);
        expect(b.minX).toBeCloseTo(550);
        expect(b.maxX).toBeCloseTo(3350);
        expect(b.minY).toBeGreaterThan(0);
        expect(b.maxY).toBeLessThan(world.height);
    });

    it("round trips points and camera corners", () => {
        for (const p of [{ x: 550, y: 1800 }, { x: 1950, y: 2675 }, { x: 3300, y: 3500 }]) {
            expect(toWorldX(vp, toCanvasX(vp, p.x))).toBeCloseTo(p.x, 7);
            expect(toWorldY(vp, toCanvasY(vp, p.y))).toBeCloseTo(p.y, 7);
        }
        const b = visibleWorld(vp);
        expect(toCanvasY(vp, b.minY)).toBeCloseTo(0, 7);
        expect(toCanvasY(vp, b.maxY)).toBeCloseTo(625, 7);
    });

    it("returns the same geographic corners to Leaflet", () => {
        const b = visibleWorld(vp);
        const g = cameraGeoBounds(vp);
        expect(g.west).toBeCloseTo(geo.west + (geo.east - geo.west) * b.minX / world.width, 10);
        expect(g.north).toBeCloseTo(geo.north + (geo.south - geo.north) * b.minY / world.height, 10);
    });
});
