import { describe, expect, it } from "vitest";
import { availableWorlds } from "./maps/index";
import { generateOperationsScenario } from "./operationsScenario";

describe("operations presets", () => {
    const world = availableWorlds[0]!;
    it("is reproducible across seeds and keeps preparation offsets valid", () => {
        for (let seed = 1; seed <= 10; seed++) {
            const s = generateOperationsScenario(world, seed, 0.8, "realistic");
            expect(generateOperationsScenario(world, seed, 0.8, "realistic")).toEqual(s);
            expect(s.orders.every(o => o.createdAt >= 0 && o.createdAt < 90 &&
                o.readyAt! - o.createdAt >= 5 && o.readyAt! - o.createdAt <= 25 &&
                o.predictedReadyAt! >= o.createdAt)).toBe(true);
            expect(s.orders.every(o => o.pickup.x !== o.dropoff.x || o.pickup.y !== o.dropoff.y)).toBe(true);
        }
    });
    it("increases demand without increasing the fleet", () => {
        for (let seed = 1; seed <= 10; seed++) {
            const normal = generateOperationsScenario(world, seed, 0.8, "realistic");
            const stress = generateOperationsScenario(world, seed, 0.8, "stress");
            expect(stress.orders.length).toBeGreaterThan(normal.orders.length);
            expect(stress.drivers).toEqual(normal.drivers);
        }
    });
});
