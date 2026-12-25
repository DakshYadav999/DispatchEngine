import { describe, it, expect } from "vitest";
import {
    addDriver,
    addOrder,
    computeMetrics,
    createEmptyState,
    runSimulation,
    type Metrics
} from "@dispatchlab/engine";
import { buildCards, type MetricCard } from "./metricsView";

// One real run: driver arrives at tick 3, food is ready at 6, delivered at 10.
function baseMetrics(): Metrics {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: { x: 0, y: 0 } });
    s = addOrder(s, { id: "o1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt: 6 });
    return computeMetrics(runSimulation(s, { maxTicks: 100 }));
}

function find(cards: MetricCard[], id: string): MetricCard {
    const card = cards.find((c) => c.id === id);
    if (card === undefined) throw new Error(`no card ${id}`);
    return card;
}

describe("buildCards", () => {
    it("formats values and shows n/a for unknown ones", () => {
        const m = baseMetrics();
        const cards = buildCards({ ...m, avgFoodWait: null }, null);
        expect(find(cards, "delivery").value).toBe("10.0 ticks");
        expect(find(cards, "completion").value).toBe("100.0%");
        expect(find(cards, "foodWait").value).toBe("n/a");
    });

    it("has no deltas without a baseline", () => {
        const cards = buildCards(baseMetrics(), null);
        expect(cards.every((c) => c.delta === null && c.better === null)).toBe(true);
    });

    it("treats lower as better for times", () => {
        const m = baseMetrics();
        const card = find(buildCards({ ...m, avgDeliveryTime: 8 }, m), "delivery");
        expect(card.delta).toBe("-2.0");
        expect(card.better).toBe(true);
    });

    it("marks a worse time as not better", () => {
        const m = baseMetrics();
        const card = find(buildCards({ ...m, avgDriverWaitAtPickup: 5 }, m), "driverWait");
        expect(card.delta).toBe("+2.0");
        expect(card.better).toBe(false);
    });

    it("treats higher as better for completion and fairness", () => {
        const m = baseMetrics();
        const cards = buildCards(
            { ...m, completionRate: 1, driverFairness: 0.9 },
            { ...m, completionRate: 0.95, driverFairness: 0.8 }
        );
        expect(find(cards, "completion").delta).toBe("+5.0 pts");
        expect(find(cards, "completion").better).toBe(true);
        expect(find(cards, "fairness").delta).toBe("+0.10");
        expect(find(cards, "fairness").better).toBe(true);
    });

    it("shows a change that rounds to zero as neutral", () => {
        const m = baseMetrics();
        const card = find(buildCards({ ...m, avgDeliveryTime: m.avgDeliveryTime! + 0.01 }, m), "delivery");
        expect(card.delta).toBe("0.0");
        expect(card.better).toBeNull();
    });

    it("gives no delta when either side is unknown", () => {
        const m = baseMetrics();
        expect(find(buildCards({ ...m, p95DeliveryTime: null }, m), "p95").delta).toBeNull();
        expect(find(buildCards(m, { ...m, p95DeliveryTime: null }), "p95").delta).toBeNull();
    });
});