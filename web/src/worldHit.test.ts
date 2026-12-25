import { describe, it, expect } from "vitest";
import type { SimulationState } from "@dispatchlab/engine";
import { entityAtPoint } from "./hitTest";
import { makeCameraViewport, makeViewport, toCanvasX, toCanvasY } from "./viewport";

// a wide, metre-sized world, not the 20 x 20 test city
const vp = makeViewport({ width: 1500, height: 1000 }, 1000, 20);

const state: SimulationState = {
    time: 5,
    drivers: [{ id: "driver-1", location: { x: 750, y: 500 }, status: "idle" }],
    orders: [
        { id: "order-1", pickup: { x: 300, y: 300 }, dropoff: { x: 1200, y: 800 }, status: "created", createdAt: 0 }
    ]
};

const at = (x: number, y: number) => [toCanvasX(vp, x), toCanvasY(vp, y)] as const;

describe("clicking in a rectangular world", () => {
    it("finds the driver, the restaurant and the home at their drawn positions", () => {
        expect(entityAtPoint(state, ...at(750, 500), vp)).toEqual({ kind: "driver", id: "driver-1" });
        expect(entityAtPoint(state, ...at(300, 300), vp)).toEqual({ kind: "restaurant", id: "order-1" });
        expect(entityAtPoint(state, ...at(1200, 800), vp)).toEqual({ kind: "customer", id: "order-1" });
    });

    it("finds nothing on empty ground, and uses the viewport it is given", () => {
        expect(entityAtPoint(state, ...at(100, 900), vp)).toBeNull();
        // with the default 20 x 20 viewport those metre coordinates are far off the canvas
        expect(entityAtPoint(state, ...at(750, 500))).toBeNull();
    });

    it("keeps a click a few pixels from a marker, but not a long way", () => {
        const [x, y] = at(750, 500);
        expect(entityAtPoint(state, x + 8, y - 6, vp)).toEqual({ kind: "driver", id: "driver-1" });
        expect(entityAtPoint(state, x + 40, y, vp)).toBeNull();
    });
});

describe("cropped camera hit testing", () => {
    const cropped = makeCameraViewport({ width: 1500, height: 1000 }, { x: 750, y: 500 }, 1100, 1000, 625);
    it("selects visible drivers, restaurants and homes using the camera transform", () => {
        const click = (x: number, y: number) => entityAtPoint(state, toCanvasX(cropped, x), toCanvasY(cropped, y), cropped);
        expect(click(750, 500)).toEqual({ kind: "driver", id: "driver-1" });
        expect(click(300, 300)).toEqual({ kind: "restaurant", id: "order-1" });
        expect(click(1200, 800)).toEqual({ kind: "customer", id: "order-1" });
    });
});
