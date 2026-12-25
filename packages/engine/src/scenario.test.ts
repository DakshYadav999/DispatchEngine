import { describe, it, expect } from "vitest";
import { generateScenario, type ScenarioConfig } from "./scenario.js";
import type { Order } from "./types.js";
const config: ScenarioConfig = {
    seed: 42, width: 20, height: 20, driverCount: 5, orderCount: 12, duration: 30
};

describe("generateScenario", () => {
    it("is reproducible for the same config", () => {
        expect(generateScenario(config)).toEqual(generateScenario(config));
    });

    it("differs for different seeds", () => {
        expect(generateScenario({ ...config, seed: 43 })).not.toEqual(generateScenario(config));
    });

    it("creates the requested counts, all idle drivers and created orders, at time 0", () => {
        const s = generateScenario(config);
        expect(s.time).toBe(0);
        expect(s.drivers).toHaveLength(5);
        expect(s.orders).toHaveLength(12);
        expect(s.drivers.every((d) => d.status === "idle")).toBe(true);
        expect(s.orders.every((o) => o.status === "created")).toBe(true);
    });

    it("uses unique ids", () => {
        const s = generateScenario(config);
        expect(new Set(s.drivers.map((d) => d.id)).size).toBe(5);
        expect(new Set(s.orders.map((o) => o.id)).size).toBe(12);
    });

    it("keeps locations inside the area and creation times inside the duration", () => {
        const s = generateScenario({ ...config, driverCount: 50, orderCount: 200 });
        const inside = (p: { x: number; y: number }) =>
            p.x >= 0 && p.x <= 20 && p.y >= 0 && p.y <= 20;
        expect(s.drivers.every((d) => inside(d.location))).toBe(true);
        expect(s.orders.every((o) => inside(o.pickup) && inside(o.dropoff))).toBe(true);
        expect(s.orders.every((o) => o.createdAt >= 0 && o.createdAt <= 29)).toBe(true);
    });

    it("sorts orders by createdAt", () => {
        const times = generateScenario(config).orders.map((o) => o.createdAt);
        expect(times).toEqual([...times].sort((a, b) => a - b));
    });

    it("changing driverCount leaves the orders unchanged", () => {
        const a = generateScenario(config);
        const b = generateScenario({ ...config, driverCount: 9 });
        expect(b.orders).toEqual(a.orders);
    });

    it("changing orderCount leaves the drivers unchanged", () => {
        const a = generateScenario(config);
        const b = generateScenario({ ...config, orderCount: 30 });
        expect(b.drivers).toEqual(a.drivers);
    });

    it("allows zero drivers or zero orders", () => {
        expect(generateScenario({ ...config, driverCount: 0 }).drivers).toEqual([]);
        expect(generateScenario({ ...config, orderCount: 0 }).orders).toEqual([]);
    });
    it("accepts fractional world dimensions", () => {
        const s = generateScenario({
            ...config,
            width: 4315.86,
            height: 6571.9
        });

        expect(s.drivers).toHaveLength(config.driverCount);
        expect(s.orders).toHaveLength(config.orderCount);

        const inside = (p: { x: number; y: number }) =>
            p.x >= 0 && p.x <= 4315.86 &&
            p.y >= 0 && p.y <= 6571.9;

        expect(s.drivers.every((d) => inside(d.location))).toBe(true);
        expect(s.orders.every((o) =>
            inside(o.pickup) && inside(o.dropoff)
        )).toBe(true);
    });

    it("rejects non-finite or negative world dimensions", () => {
        expect(() => generateScenario({ ...config, width: -1 })).toThrow();
        expect(() => generateScenario({ ...config, height: -1 })).toThrow();
        expect(() => generateScenario({ ...config, width: Infinity })).toThrow();
        expect(() => generateScenario({ ...config, height: NaN })).toThrow();
    });
    it("rejects invalid configs", () => {
        expect(() => generateScenario({ ...config, driverCount: -1 })).toThrow();
        expect(() => generateScenario({ ...config, orderCount: 1.5 })).toThrow();
        expect(() => generateScenario({ ...config, duration: 0 })).toThrow();
    });
});
describe("generateScenario with prep times", () => {
    const prep = { minPrep: 5, maxPrep: 15, predictionNoise: 3, predictionBias: 0 };
    const strip = (o: Order): Order => {
        const copy: Order = { ...o };
        delete copy.readyAt;
        delete copy.predictedReadyAt;
        return copy;
    };

    it("adds no prep fields when prep is not configured", () => {
        const s = generateScenario(config);
        expect(s.orders.every((o) => o.readyAt === undefined && o.predictedReadyAt === undefined)).toBe(true);
    });

    it("leaves drivers and every other order field exactly as they were", () => {
        const plain = generateScenario(config);
        const withPrep = generateScenario({ ...config, prep });
        expect(withPrep.drivers).toEqual(plain.drivers);
        expect(withPrep.orders.map(strip)).toEqual(plain.orders);
    });

    it("is reproducible", () => {
        expect(generateScenario({ ...config, prep })).toEqual(generateScenario({ ...config, prep }));
    });

    it("keeps prep time inside the range and predictions close to the truth", () => {
        const s = generateScenario({ ...config, orderCount: 200, prep });
        for (const o of s.orders) {
            const prepTime = o.readyAt! - o.createdAt;
            expect(prepTime).toBeGreaterThanOrEqual(5);
            expect(prepTime).toBeLessThanOrEqual(15);
            expect(Math.abs(o.predictedReadyAt! - o.readyAt!)).toBeLessThanOrEqual(3);
            expect(o.predictedReadyAt!).toBeGreaterThanOrEqual(o.createdAt);
        }
    });

    it("applies the bias to every prediction", () => {
        const s = generateScenario({
            ...config, prep: { minPrep: 5, maxPrep: 15, predictionNoise: 0, predictionBias: -4 }
        });
        expect(s.orders.every((o) => o.predictedReadyAt === o.readyAt! - 4)).toBe(true);
    });

    it("changing the noise never changes the true ready times", () => {
        const a = generateScenario({ ...config, prep: { ...prep, predictionNoise: 0 } });
        const b = generateScenario({ ...config, prep: { ...prep, predictionNoise: 5 } });
        expect(b.orders.map((o) => o.readyAt)).toEqual(a.orders.map((o) => o.readyAt));
    });

    it("rejects invalid prep settings", () => {
        expect(() => generateScenario({ ...config, prep: { ...prep, minPrep: 20 } })).toThrow();
        expect(() => generateScenario({ ...config, prep: { ...prep, predictionNoise: -1 } })).toThrow();
        expect(() => generateScenario({ ...config, prep: { ...prep, maxPrep: 7.5 } })).toThrow();
        expect(() => generateScenario({ ...config, prep: { ...prep, predictionBias: 0.5 } })).toThrow();
    });
});