import { describe, it, expect } from "vitest";
import {
    createScoringStrategy,
    createJustInTimeStrategy,
    getStrategy,
    strategyRegistry,
    createAdaptiveJitStrategy,
    estimateBuffer
} from "./strategies.js";
import { nearestDriverStrategy, } from "./assignment.js";
import type { AssignmentStrategy } from "./assignment.js";
import { runSimulation } from "./run.js";
import { generateScenario } from "./scenario.js";
import type { Driver, Order } from "./types.js";
import { addDriver, addOrder, createEmptyState } from "./builders.js";
import { computeMetrics } from "./metrics.js";

function driver(id: string, x: number, y: number, idleSince?: number): Driver {
    return {
        id,
        location: { x, y },
        status: "idle",
        ...(idleSince !== undefined ? { idleSince } : {})
    };
}

function order(id: string, x: number, y: number): Order {
    return {
        id,
        pickup: { x, y },
        dropoff: { x: x + 1, y },
        status: "created",
        createdAt: 0
    };
}

describe("createScoringStrategy", () => {
    it("with weight 0 behaves exactly like nearest-driver", () => {
        const drivers = [driver("A", 5, 5), driver("B", 1, 0), driver("C", 9, 2)];
        const orders = [order("o1", 0, 0), order("o2", 8, 2)];
        const scoring = createScoringStrategy({ idleWeight: 0 });
        expect(scoring(orders, drivers, 10)).toEqual(nearestDriverStrategy(orders, drivers, 10));
    });

    it("prefers a long-idle driver over a slightly closer one", () => {
        // time 10: A just finished (idle 0), B has never worked (idle 10)
        // A: 1 - 0.5*0 = 1     B: 3 - 0.5*10 = -2
        const drivers = [driver("A", 1, 0, 10), driver("B", 3, 0)];
        const orders = [order("o1", 0, 0)];
        const scoring = createScoringStrategy({ idleWeight: 0.5 });
        expect(scoring(orders, drivers, 10)).toEqual([{ orderId: "o1", driverId: "B" }]);
        expect(nearestDriverStrategy(orders, drivers, 10)).toEqual([{ orderId: "o1", driverId: "A" }]);
    });

    it("breaks ties in favor of the earlier driver", () => {
        const drivers = [driver("A", 1, 0), driver("B", 1, 0)];
        const scoring = createScoringStrategy({ idleWeight: 0.5 });
        expect(scoring([order("o1", 0, 0)], drivers, 4)[0]!.driverId).toBe("A");
    });

    it("never uses a driver twice and stops when drivers run out", () => {
        const drivers = [driver("A", 1, 0), driver("B", 2, 0)];
        const orders = [order("o1", 0, 0), order("o2", 0, 1), order("o3", 0, 2)];
        const result = createScoringStrategy({ idleWeight: 0.5 })(orders, drivers, 3);
        expect(result).toHaveLength(2);
        expect(new Set(result.map((a) => a.driverId)).size).toBe(2);
    });

    it("rejects a negative or non-finite weight", () => {
        expect(() => createScoringStrategy({ idleWeight: -1 })).toThrow();
        expect(() => createScoringStrategy({ idleWeight: NaN })).toThrow();
    });
});

describe("strategy registry", () => {
    it("has unique ids", () => {
        const ids = strategyRegistry.map((s) => s.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it("looks strategies up by id and rejects unknown ones", () => {
        expect(getStrategy("nearest")).toBe(nearestDriverStrategy);
        expect(() => getStrategy("nope")).toThrow();
    });

    it("every registered strategy completes a full scenario without breaking the engine", () => {
        const config = { seed: 7, width: 20, height: 20, driverCount: 5, orderCount: 12, duration: 30 };
        for (const info of strategyRegistry) {
            const result = runSimulation(generateScenario(config), {
                maxTicks: 1000,
                strategy: info.strategy
            });
            expect(result.completed, info.id).toBe(true);
            expect(result.finalState.orders.every((o) => o.status === "delivered"), info.id).toBe(true);
        }
    });
});
describe("createJustInTimeStrategy", () => {
    const withPrediction = (id: string, x: number, y: number, predictedReadyAt: number): Order => ({
        ...order(id, x, y),
        predictedReadyAt
    });

    it("dispatches immediately when orders have no predicted ready time", () => {
        const drivers = [driver("A", 5, 5), driver("B", 1, 0)];
        const orders = [order("o1", 0, 0), order("o2", 8, 2)];
        const jit = createJustInTimeStrategy({ buffer: 3 });
        expect(jit(orders, drivers, 0)).toEqual(nearestDriverStrategy(orders, drivers, 0));
    });

    it("holds an order until the driver can arrive when the food is predicted ready", () => {
        // driver is 5 away, food predicted ready at 20, so the driver should leave at 15
        const drivers = [driver("A", 5, 0)];
        const orders = [withPrediction("o1", 0, 0, 20)];
        const jit = createJustInTimeStrategy({ buffer: 0 });
        expect(jit(orders, drivers, 14)).toEqual([]);
        expect(jit(orders, drivers, 15)).toEqual([{ orderId: "o1", driverId: "A" }]);
        expect(jit(orders, drivers, 16)).toEqual([{ orderId: "o1", driverId: "A" }]);
    });

    it("a positive buffer sends the driver earlier and a negative buffer later", () => {
        const drivers = [driver("A", 5, 0)];
        const orders = [withPrediction("o1", 0, 0, 20)];
        const early = createJustInTimeStrategy({ buffer: 3 });
        expect(early(orders, drivers, 11)).toEqual([]);
        expect(early(orders, drivers, 12)).toHaveLength(1);
        const late = createJustInTimeStrategy({ buffer: -2 });
        expect(late(orders, drivers, 16)).toEqual([]);
        expect(late(orders, drivers, 17)).toHaveLength(1);
    });

    it("dispatches at once when the driver is already too far to arrive on time", () => {
        const drivers = [driver("A", 10, 0)];
        const orders = [withPrediction("o1", 0, 0, 3)];
        expect(createJustInTimeStrategy({ buffer: 0 })(orders, drivers, 0)).toHaveLength(1);
    });

    it("uses the assumed driver speed for travel time", () => {
        const drivers = [driver("A", 5, 0)];
        const orders = [withPrediction("o1", 0, 0, 20)];
        const fast = createJustInTimeStrategy({ buffer: 0, driverSpeed: 2 }); // 2.5 ticks of travel
        expect(fast(orders, drivers, 17)).toEqual([]);
        expect(fast(orders, drivers, 18)).toHaveLength(1);
    });

    it("a held order does not take the driver away from an order that is ready", () => {
        const drivers = [driver("A", 1, 0)];
        const orders = [withPrediction("held", 0, 0, 50), withPrediction("ready", 0, 1, 1)];
        const result = createJustInTimeStrategy({ buffer: 0 })(orders, drivers, 5);
        expect(result).toEqual([{ orderId: "ready", driverId: "A" }]);
    });

    it("rejects an invalid buffer or speed", () => {
        expect(() => createJustInTimeStrategy({ buffer: NaN })).toThrow();
        expect(() => createJustInTimeStrategy({ buffer: Infinity })).toThrow();
        expect(() => createJustInTimeStrategy({ buffer: 0, driverSpeed: 0 })).toThrow();
    });
});

describe("just-in-time dispatch in a full run", () => {
    function singleOrder(predictedReadyAt: number) {
        let s = createEmptyState();
        s = addDriver(s, { id: "d1", location: { x: 0, y: 0 } });
        s = addOrder(s, {
            id: "o1",
            pickup: { x: 5, y: 0 },
            dropoff: { x: 5, y: 2 },
            readyAt: 20,
            predictedReadyAt
        });
        return s;
    }

    it("removes the driver's wait when the prediction is exact, and the customer sees no difference", () => {
        const immediate = computeMetrics(runSimulation(singleOrder(20), { maxTicks: 100 }));
        const jit = computeMetrics(
            runSimulation(singleOrder(20), {
                maxTicks: 100,
                strategy: createJustInTimeStrategy({ buffer: 0 })
            })
        );
        expect(immediate.avgDriverWaitAtPickup).toBe(15);
        expect(jit.avgDriverWaitAtPickup).toBe(0);
        expect(jit.avgFoodWait).toBe(0);
        expect(jit.avgDeliveryTime).toBe(22);
        expect(jit.avgDeliveryTime).toBe(immediate.avgDeliveryTime);
    });

    it("an optimistic prediction makes the driver wait and a pessimistic one makes the food wait", () => {
        const jit = createJustInTimeStrategy({ buffer: 0 });
        const optimistic = computeMetrics(runSimulation(singleOrder(12), { maxTicks: 100, strategy: jit }));
        const pessimistic = computeMetrics(runSimulation(singleOrder(28), { maxTicks: 100, strategy: jit }));

        expect(optimistic.avgDriverWaitAtPickup).toBe(8);
        expect(optimistic.avgFoodWait).toBe(0);
        expect(pessimistic.avgDriverWaitAtPickup).toBe(0);
        expect(pessimistic.avgFoodWait).toBe(8);
        expect(pessimistic.avgDeliveryTime).toBe(30);
    });
});

describe("registry with prep times", () => {
    it("every registered strategy completes a scenario with prep times", () => {
        const config = {
            seed: 7, width: 20, height: 20, driverCount: 5, orderCount: 12, duration: 30,
            prep: { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 }
        };
        for (const info of strategyRegistry) {
            const result = runSimulation(generateScenario(config), {
                maxTicks: 2000,
                strategy: info.strategy
            });
            expect(result.completed, info.id).toBe(true);
        }
    });
});

describe("estimateBuffer", () => {
    const opts = {
        quantile: 0.5, slack: 1, windowSize: 30, warmup: 3,
        initialBuffer: 6, minBuffer: -10, maxBuffer: 30
    };

    it("uses the initial buffer when there is not enough data", () => {
        expect(estimateBuffer([], opts)).toBe(6);
        expect(estimateBuffer([1, 2], opts)).toBe(6);
    });

    it("is slack plus the quantile of the recent errors", () => {
        expect(estimateBuffer([-2, -1, 0, 1, 2], opts)).toBe(1);                         // median 0
        expect(estimateBuffer([2, 0, -2, 1, -1], { ...opts, quantile: 0.8 })).toBe(2);   // 80th percentile 1
    });

    it("rises with pessimistic bias and falls with optimistic bias", () => {
        expect(estimateBuffer([3, 4, 4, 5, 5], opts)).toBe(5);        // median 4 + slack 1
        expect(estimateBuffer([-5, -4, -4, -3, -3], opts)).toBe(-3);  // median -4 + slack 1
    });

    it("learns only from the most recent errors", () => {
        expect(estimateBuffer([10, 10, 10, 0, 0, 0], { ...opts, windowSize: 3 })).toBe(1);
    });

    it("is clamped to the allowed range", () => {
        expect(estimateBuffer([20, 20, 20], { ...opts, maxBuffer: 8 })).toBe(8);
        expect(estimateBuffer([-20, -20, -20], { ...opts, minBuffer: 0 })).toBe(0);
    });

    it("does not change the errors it is given", () => {
        const errors = [3, 1, 2];
        estimateBuffer(errors, opts);
        expect(errors).toEqual([3, 1, 2]);
    });
});

describe("createAdaptiveJitStrategy", () => {
    const options = { quantile: 0.5, slack: 0, windowSize: 30, warmup: 3, initialBuffer: 2 };
    const o1: Order = { ...order("o1", 0, 0), predictedReadyAt: 20 };
    const drivers = [driver("A", 5, 0)]; // 5 ticks of travel

    it("uses the initial buffer until it has learned enough", () => {
        const s = createAdaptiveJitStrategy(options); // buffer 2: leave at 20 - 5 - 2 = 13
        expect(s([o1], drivers, 12, { predictionErrors: [4, 4] })).toEqual([]);
        expect(s([o1], drivers, 13, { predictionErrors: [4, 4] })).toHaveLength(1);
        expect(s([o1], drivers, 13)).toHaveLength(1); // no context at all
    });

    it("sends the driver later when past predictions were too optimistic", () => {
        const s = createAdaptiveJitStrategy(options);
        const errors = [-4, -4, -4]; // buffer -4: leave at 20 - 5 + 4 = 19
        expect(s([o1], drivers, 18, { predictionErrors: errors })).toEqual([]);
        expect(s([o1], drivers, 19, { predictionErrors: errors })).toHaveLength(1);
    });

    it("sends the driver earlier when past predictions were too pessimistic", () => {
        const s = createAdaptiveJitStrategy(options);
        const errors = [4, 4, 4]; // buffer 4: leave at 20 - 5 - 4 = 11
        expect(s([o1], drivers, 10, { predictionErrors: errors })).toEqual([]);
        expect(s([o1], drivers, 11, { predictionErrors: errors })).toHaveLength(1);
    });

    it("rejects invalid options", () => {
        expect(() => createAdaptiveJitStrategy({ ...options, quantile: 0 })).toThrow();
        expect(() => createAdaptiveJitStrategy({ ...options, quantile: 1.5 })).toThrow();
        expect(() => createAdaptiveJitStrategy({ ...options, windowSize: 0 })).toThrow();
        expect(() => createAdaptiveJitStrategy({ ...options, warmup: -1 })).toThrow();
        expect(() => createAdaptiveJitStrategy({ ...options, minBuffer: 5, maxBuffer: 1 })).toThrow();
        expect(() => createAdaptiveJitStrategy({ ...options, driverSpeed: 0 })).toThrow();
    });
});

describe("adaptive buffer in a full run", () => {
    it("learns a pessimistic bias and leaves less food waiting than a fixed buffer of 0", () => {
        const config = {
            seed: 3, width: 20, height: 20, driverCount: 10, orderCount: 40, duration: 100,
            prep: { minPrep: 5, maxPrep: 25, predictionNoise: 0, predictionBias: 4 }
        };
        const run = (strategy: AssignmentStrategy) =>
            computeMetrics(runSimulation(generateScenario(config), { maxTicks: 3000, strategy }));

        const fixed = run(createJustInTimeStrategy({ buffer: 0 }));
        const adaptive = run(
            createAdaptiveJitStrategy({
                quantile: 0.5, slack: 0, windowSize: 30, warmup: 2, initialBuffer: 0
            })
        );

        expect(adaptive.avgFoodWait!).toBeLessThan(fixed.avgFoodWait! - 1);
    });
});
describe("strategies use the world's driver speed", () => {
    it("just-in-time turns road metres into ticks with the world speed", () => {
        const o = { ...order("o", 0, 0), predictedReadyAt: 20 };
        const far = driver("A", 500, 0); // 500 m away: 2 ticks at 250 m per tick
        const jit = createJustInTimeStrategy({ buffer: 0 });
        const ctx = { predictionErrors: [], speed: 250 };
        expect(jit([o], [far], 17, ctx)).toEqual([]);
        expect(jit([o], [far], 18, ctx)).toHaveLength(1);
    });

    it("scoring compares distance in ticks, so the idle bonus keeps its meaning", () => {
        const o = order("o", 0, 0);
        const justFinished = driver("A", 500, 0, 10); // 2 ticks away, idle for 0 ticks at time 10
        const rested = driver("B", 750, 0);           // 3 ticks away, idle for 10 ticks
        const scoring = createScoringStrategy({ idleWeight: 0.5 });
        expect(scoring([o], [justFinished, rested], 10, { predictionErrors: [], speed: 250 }))
            .toEqual([{ orderId: "o", driverId: "B" }]);
        expect(scoring([o], [justFinished, rested], 10)).toEqual([{ orderId: "o", driverId: "A" }]); // speed 1, as before
    });
});