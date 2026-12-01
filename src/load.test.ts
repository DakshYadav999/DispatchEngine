import { describe, it, expect } from "vitest";
import { estimateMeanDistance, loadFactor, orderCountForLoad } from "./load.js";

const area = { width: 20, height: 20, driverCount: 10, duration: 100 };

describe("estimateMeanDistance", () => {
    it("is about 0.52 times the side length for a square", () => {
        const d = estimateMeanDistance(20, 20);
        expect(d).toBeGreaterThan(9.8);
        expect(d).toBeLessThan(11.2);
    });
    it("is deterministic", () => {
        expect(estimateMeanDistance(20, 20)).toBe(estimateMeanDistance(20, 20));
    });
});

describe("orderCountForLoad and loadFactor", () => {
    it("is 0 orders at 0 load and grows with load", () => {
        expect(orderCountForLoad(area, 0)).toBe(0);
        expect(orderCountForLoad(area, 0.3)).toBeLessThan(orderCountForLoad(area, 0.6));
        expect(orderCountForLoad(area, 0.6)).toBeLessThan(orderCountForLoad(area, 1.1));
    });

    it("round-trips: the order count for a target load measures back as about that load", () => {
        for (const target of [0.3, 0.6, 0.8, 0.95, 1.1]) {
            const orderCount = orderCountForLoad(area, target);
            expect(loadFactor({ ...area, orderCount })).toBeCloseTo(target, 1);
        }
    });

    it("shows the old demo scenarios were heavily overloaded", () => {
        const old = { width: 20, height: 20, driverCount: 6, orderCount: 40, duration: 60 };
        expect(loadFactor(old)).toBeGreaterThan(2);
    });

    it("rejects invalid input", () => {
        expect(() => orderCountForLoad({ ...area, driverCount: 0 }, 0.5)).toThrow();
        expect(() => orderCountForLoad({ ...area, duration: 0 }, 0.5)).toThrow();
        expect(() => orderCountForLoad(area, -1)).toThrow();
        expect(() => loadFactor({ ...area, orderCount: 5, driverSpeed: 0 })).toThrow();
    });
});