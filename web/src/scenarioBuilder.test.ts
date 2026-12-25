import { describe, expect, it } from "vitest";
import { addOrder, buildNetwork, runSimulation, type LoadedWorld } from "@dispatchlab/engine";
import { availableWorlds } from "./maps/index";
import { generateConfiguredScenario, presetConfig, validateConfig } from "./scenarioConfig";
import { restaurantsIn, validatePlacement } from "./orderPlacement";

function fixture(): LoadedWorld {
    const network = buildNetwork([{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }], [[0, 1], [1, 2]]);
    return {
        id: "test", label: "Test", width: 100, height: 100, network, water: [], barriers: [],
        geo: { north: 1, south: 0, west: 0, east: 1 }, attribution: "test", onewayEdges: 0
    };
}

describe("scenario configuration", () => {
    it("enforces integer limits and enough orders for each restaurant", () => {
        const c = presetConfig("realistic");
        expect(validateConfig(c)).toBeNull();
        expect(validateConfig({ ...c, drivers: 0 })).toBeTruthy();
        expect(validateConfig({ ...c, orders: 101 })).toBeTruthy();
        expect(validateConfig({ ...c, restaurants: 17 })).toBeTruthy();
        expect(validateConfig({ ...c, orders: 2 })).toBeTruthy();
        expect(validateConfig({ ...c, seed: NaN })).toBeTruthy();
    });

    it("reproduces each preset with requested counts", () => {
        const world = availableWorlds[0]!;
        for (const preset of ["realistic", "stress", "lunch", "dinner", "shortage"] as const) {
            const c = presetConfig(preset, 42);
            const state = generateConfiguredScenario(world, c);
            expect(generateConfiguredScenario(world, c)).toEqual(state);
            expect(state.drivers).toHaveLength(c.drivers);
            expect(state.orders).toHaveLength(c.orders);
            expect(restaurantsIn(state)).toHaveLength(c.restaurants);
        }
    });
});

describe("destination placement", () => {
    it("snaps nearby points and rejects out-of-area or distant points", () => {
        const world = fixture();
        const pickup = { x: 10, y: 10 };
        const result = validatePlacement(world, pickup, { x: 91, y: 88 });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.placement.point).toEqual({ x: 90, y: 90 });
            expect(result.placement.route).toEqual([pickup, { x: 90, y: 10 }, { x: 90, y: 90 }]);
        }
        expect(validatePlacement(world, pickup, { x: -1, y: 20 }).ok).toBe(false);
        expect(validatePlacement(world, pickup, { x: NaN, y: 10 }).ok).toBe(false);
        expect(validatePlacement(world, pickup, pickup).ok).toBe(false);
        const sparse = { ...world, network: buildNetwork([{ x: 0, y: 0 }, { x: 1, y: 0 }], [[0, 1]]) };
        expect(validatePlacement(sparse, { x: 0, y: 0 }, { x: 100, y: 100 }).ok).toBe(false);
    });

    it("rejects disconnected routes and barrier crossings", () => {
        const world = fixture();
        const split = { ...world, network: buildNetwork(
            [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 90, y: 90 }, { x: 90, y: 80 }], [[0, 1], [2, 3]]
        ) };
        expect(validatePlacement(split, { x: 10, y: 10 }, { x: 90, y: 90 }).ok).toBe(false);
        const barrier = { ...world, network: buildNetwork([{ x: 10, y: 10 }, { x: 20, y: 10 }], [[0, 1]]), barriers: [[{ x: 30, y: 0 }, { x: 30, y: 100 }]] };
        expect(validatePlacement(barrier, { x: 10, y: 10 }, { x: 50, y: 10 }).ok).toBe(false);
    });

    it("runs a confirmed order through the engine lifecycle at its scheduled time", () => {
        const world = fixture();
        const base = { time: 0, drivers: [{ id: "d1", location: { x: 10, y: 10 }, status: "idle" as const }],
            orders: [], network: world.network };
        const placed = validatePlacement(world, { x: 10, y: 10 }, { x: 90, y: 90 });
        if (!placed.ok) throw new Error(placed.message);
        const initial = addOrder(base, {
            id: "manual-1", pickup: { x: 10, y: 10 }, dropoff: placed.placement.point,
            createdAt: 3, readyAt: 5, predictedReadyAt: 5
        });
        const result = runSimulation(initial, { maxTicks: 100, driverSpeed: 20 });
        expect(result.history[3]!.orders[0]!.status).toBe("created");
        expect(result.completed).toBe(true);
        expect(result.finalState.orders[0]).toMatchObject({ status: "delivered", assignedAt: 3, pickedUpAt: 5 });
        expect(base.orders).toHaveLength(0);
    });
});
