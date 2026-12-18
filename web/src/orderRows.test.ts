import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState, runSimulation } from "@dispatchlab/engine";
import { buildOrderRows, entityLabel, highlightedOrder, orderLabel, stageBadge } from "./orderRows";
import type { OrderStage } from "./orderView";

// One driver, three orders. Order 1 is delivered at tick 10; order 3 is placed only at tick 50.
function history() {
    let s = createEmptyState();
    s = addDriver(s, { id: "driver-1", location: { x: 0, y: 0 } });
    s = addOrder(s, {
        id: "order-1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt: 6, predictedReadyAt: 6
    });
    s = addOrder(s, { id: "order-2", pickup: { x: 8, y: 8 }, dropoff: { x: 9, y: 9 }, createdAt: 2 });
    s = addOrder(s, { id: "order-3", pickup: { x: 1, y: 1 }, dropoff: { x: 2, y: 2 }, createdAt: 50 });
    return runSimulation(s, { maxTicks: 200 }).history;
}

describe("labels", () => {
    it("shortens ids that end in a number and leaves other ids alone", () => {
        expect(orderLabel("order-12")).toBe("#12");
        expect(orderLabel("alpha")).toBe("alpha");
        expect(entityLabel("Kitchen", "order-12")).toBe("Kitchen 12");
        expect(entityLabel("Driver", "d3")).toBe("Driver 3");
        expect(entityLabel("Driver", "Omar")).toBe("Driver Omar");
    });
});

describe("stageBadge", () => {
    it("has a label for every stage, with the driver-waiting problem in red and delivered in green", () => {
        const stages: OrderStage[] = [
            "upcoming", "waiting for a driver", "driver heading to restaurant", "driver waiting for food",
            "on the way to customer", "delivered", "cancelled"
        ];
        for (const stage of stages) expect(stageBadge(stage).label.length).toBeGreaterThan(0);
        expect(stageBadge("driver waiting for food").tone).toBe("red");
        expect(stageBadge("delivered").tone).toBe("green");
        expect(stageBadge("waiting for a driver").label).toBe("Unassigned");
    });
});

describe("buildOrderRows", () => {
    const h = history();

    it("lists only placed orders and counts the rest", () => {
        const { rows, upcoming } = buildOrderRows(h[0]!);
        expect(rows.map((r) => r.id)).toEqual(["order-1"]);
        expect(rows[0]!.badge.label).toBe("Unassigned");
        expect(rows[0]!.driver).toBeNull();
        expect(upcoming).toBe(2);
    });

    it("shows the assigned driver and the stage as the order progresses", () => {
        expect(buildOrderRows(h[1]!).rows[0]).toMatchObject({
            driver: "Driver 1", badge: { label: "To restaurant", tone: "purple" }
        });
        expect(buildOrderRows(h[4]!).rows[0]).toMatchObject({ badge: { label: "Driver waiting", tone: "red" } });
    });

    it("puts unfinished orders first and finished ones after", () => {
        const { rows, upcoming } = buildOrderRows(h[11]!);
        expect(rows.map((r) => r.id)).toEqual(["order-2", "order-1"]);
        expect(rows[0]!.finished).toBe(false);
        expect(rows[1]!.finished).toBe(true);
        expect(rows[1]!.badge.label).toBe("Delivered");
        expect(upcoming).toBe(1);
    });

    it("orders unfinished orders by arrival and then by number, not by text", () => {
        let s = createEmptyState();
        s = addOrder(s, { id: "order-10", pickup: { x: 1, y: 1 }, dropoff: { x: 2, y: 2 } });
        s = addOrder(s, { id: "order-2", pickup: { x: 1, y: 1 }, dropoff: { x: 2, y: 2 } });
        s = addOrder(s, { id: "order-5", pickup: { x: 1, y: 1 }, dropoff: { x: 2, y: 2 }, createdAt: 1 });
        const state = runSimulation(s, { maxTicks: 3 }).history[3]!;
        expect(buildOrderRows(state).rows.map((r) => r.id)).toEqual(["order-2", "order-10", "order-5"]);
    });

    it("handles a run with no orders", () => {
        expect(buildOrderRows(createEmptyState())).toEqual({ rows: [], upcoming: 0 });
    });
});

describe("highlightedOrder", () => {
    const h = history();

    it("highlights a selected order, or the order a selected driver is working on", () => {
        expect(highlightedOrder(h[4]!, { kind: "order", id: "order-1" })).toBe("order-1");
        expect(highlightedOrder(h[4]!, { kind: "driver", id: "driver-1" })).toBe("order-1");
        expect(highlightedOrder(h[11]!, { kind: "driver", id: "driver-1" })).toBe("order-2");
    });

    it("highlights nothing for no selection, an idle driver or an unknown order", () => {
        expect(highlightedOrder(h[4]!, null)).toBeNull();
        expect(highlightedOrder(h[0]!, { kind: "driver", id: "driver-1" })).toBeNull();
        expect(highlightedOrder(h[4]!, { kind: "order", id: "nope" })).toBeNull();
    });
});