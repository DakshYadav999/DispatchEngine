import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState, type SimulationState } from "@dispatchlab/engine";
import { sx, sy } from "./drawState";
import { entityAtPoint } from "./hitTest";
import { sameEntity, selectionOf } from "./selection";

function world(): SimulationState {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: { x: 2, y: 2 } });
    s = addOrder(s, { id: "o1", pickup: { x: 5, y: 5 }, dropoff: { x: 12, y: 12 } });
    return s;
}

function withStatus(s: SimulationState, status: "picked_up" | "delivered"): SimulationState {
    return { ...s, orders: s.orders.map((o) => ({ ...o, status })) };
}

describe("entityAtPoint", () => {
    it("finds a driver, a restaurant and a customer's home", () => {
        const s = world();
        expect(entityAtPoint(s, sx(2), sy(2))).toEqual({ kind: "driver", id: "d1" });
        expect(entityAtPoint(s, sx(5) + 4, sy(5) - 3)).toEqual({ kind: "restaurant", id: "o1" });
        expect(entityAtPoint(s, sx(12), sy(12))).toEqual({ kind: "customer", id: "o1" });
    });

    it("finds nothing in empty space", () => {
        expect(entityAtPoint(world(), sx(18), sy(1))).toBeNull();
    });

    it("lets a driver standing on a restaurant win", () => {
        const s = addDriver(world(), { id: "d2", location: { x: 5, y: 5 } });
        expect(entityAtPoint(s, sx(5), sy(5))).toEqual({ kind: "driver", id: "d2" });
    });

    it("drops the restaurant after pickup but keeps the home, and shows neither once delivered", () => {
        const pickedUp = withStatus(world(), "picked_up");
        expect(entityAtPoint(pickedUp, sx(5), sy(5))).toBeNull();
        expect(entityAtPoint(pickedUp, sx(12), sy(12))).toEqual({ kind: "customer", id: "o1" });
        const delivered = withStatus(world(), "delivered");
        expect(entityAtPoint(delivered, sx(12), sy(12))).toBeNull();
    });

    it("ignores orders that have not been placed yet", () => {
        const s = addOrder(createEmptyState(), {
            id: "later", pickup: { x: 5, y: 5 }, dropoff: { x: 6, y: 6 }, createdAt: 9
        });
        expect(entityAtPoint(s, sx(5), sy(5))).toBeNull();
    });
});

describe("selection helpers", () => {
    it("a restaurant and a home both select their order, a driver selects the driver", () => {
        expect(selectionOf({ kind: "restaurant", id: "o1" })).toEqual({ kind: "order", id: "o1" });
        expect(selectionOf({ kind: "customer", id: "o1" })).toEqual({ kind: "order", id: "o1" });
        expect(selectionOf({ kind: "driver", id: "d1" })).toEqual({ kind: "driver", id: "d1" });
    });

    it("compares entities by kind and id", () => {
        expect(sameEntity({ kind: "driver", id: "d1" }, { kind: "driver", id: "d1" })).toBe(true);
        expect(sameEntity({ kind: "driver", id: "d1" }, { kind: "customer", id: "d1" })).toBe(false);
        expect(sameEntity(null, null)).toBe(true);
        expect(sameEntity(null, { kind: "driver", id: "d1" })).toBe(false);
    });
});