import { describe, it, expect } from "vitest";
import { type StrategyContext } from "./assignment.js";
import { addDriver, addOrder, createEmptyState } from "./builders.js";
import { moveAlong } from "./geometry.js";
import { buildNetwork, defaultRoadConfig, generateRoadNetwork } from "./roads.js";
import { runSimulation } from "./run.js";
import { generateScenario } from "./scenario.js";
import { assignOrders, tick } from "./simulation.js";
import { createJustInTimeStrategy } from "./strategies.js";
import type { SimulationState } from "./types.js";

const A = { x: 0, y: 0 };
const B = { x: 0, y: 4 };
const C = { x: 3, y: 4 };
const D = { x: 3, y: 0 };
const U = buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3]]); // a U-shaped road: A to D is 11 by road, 3 in a line

function uWorld(extra: { readyAt?: number } = {}, withRoads = true): SimulationState {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: A });
    s = addOrder(s, {
        id: "o1",
        pickup: D,
        dropoff: A,
        ...(extra.readyAt === undefined ? {} : { readyAt: extra.readyAt, predictedReadyAt: extra.readyAt })
    });
    return withRoads ? { ...s, network: U } : s;
}

describe("moveAlong", () => {
    it("carries a leftover step round a corner", () => {
        const r = moveAlong(A, [B, C], 6);
        expect(r.location).toEqual({ x: 2, y: 4 });
        expect(r.route).toEqual([C]);
    });

    it("lands exactly on the last waypoint", () => {
        const r = moveAlong(A, [B], 10);
        expect(r.location).toEqual(B);
        expect(r.route).toEqual([]);
    });

    it("does nothing for an empty route or a zero step", () => {
        expect(moveAlong(A, [], 5)).toEqual({ location: A, route: [] });
        expect(moveAlong(A, [B], 0)).toEqual({ location: A, route: [B] });
    });

    it("does not change its inputs", () => {
        const route = [B, C];
        const copy = structuredClone(route);
        moveAlong(A, route, 5);
        expect(route).toEqual(copy);
    });
});

describe("drivers on roads", () => {
    it("follow the streets, not the straight line", () => {
        let s = uWorld();
        const at: Record<number, { x: number; y: number }> = {};
        for (let i = 1; i <= 22; i++) {
            s = tick(s);
            at[i] = s.drivers[0]!.location;
            if (i === 11) {
                expect(s.orders[0]!.status).toBe("picked_up");
                expect(s.orders[0]!.pickedUpAt).toBe(11);
            }
        }
        expect(at[4]).toEqual(B);
        expect(at[7]).toEqual(C);
        expect(at[11]).toEqual(D);
        expect(s.orders[0]!.status).toBe("delivered");
        expect(s.orders[0]!.deliveredAt).toBe(22);
        expect(s.drivers[0]!.status).toBe("idle");
    });

    it("take much longer than in the straight-line world for the same trip", () => {
        const roads = runSimulation(uWorld(), { maxTicks: 100 });
        const straight = runSimulation(uWorld({}, false), { maxTicks: 100 });
        expect(roads.finalState.time).toBe(22);
        expect(straight.finalState.time).toBe(6);
    });

    it("hold a route only while a leg is in progress", () => {
        let s = uWorld();
        for (let i = 0; i < 5; i++) s = tick(s);
        expect(s.drivers[0]!.route!.length).toBeGreaterThan(0);
        for (let i = 5; i < 11; i++) s = tick(s);
        expect("route" in s.drivers[0]!).toBe(false); // picked up: the next leg is planned fresh
    });

    it("wait at the restaurant with an empty route when the food is not ready", () => {
        let s = uWorld({ readyAt: 20 });
        for (let i = 0; i < 15; i++) s = tick(s);
        expect(s.orders[0]!.status).toBe("assigned");
        expect(s.orders[0]!.arrivedAtPickupAt).toBe(11);
        expect(s.drivers[0]!.location).toEqual(D);
        expect(s.drivers[0]!.route).toEqual([]);
        const done = runSimulation(uWorld({ readyAt: 20 }), { maxTicks: 100 });
        expect(done.finalState.orders[0]!.pickedUpAt).toBe(20);
        expect(done.finalState.orders[0]!.deliveredAt).toBe(31);
    });

    it("never change the road network", () => {
        const snapshot = structuredClone(U);
        runSimulation(uWorld(), { maxTicks: 100 });
        expect(U).toEqual(snapshot);
    });
});

describe("strategies use the world's distance", () => {
    const X = { x: 0, y: 0 };
    const P1 = { x: 1, y: 0 };
    const P2 = { x: 0, y: 3 };
    const K = { x: 1, y: 3 };
    const detour = buildNetwork([X, P1, P2, K], [[0, 2], [2, 3], [3, 1]]); // P1 is 7 away by road, P2 is 3

    function chooseWorld(withRoads: boolean): SimulationState {
        let s = createEmptyState();
        s = addDriver(s, { id: "near-by-air", location: P1 });
        s = addDriver(s, { id: "near-by-road", location: P2 });
        s = addOrder(s, { id: "o1", pickup: X, dropoff: X });
        return withRoads ? { ...s, network: detour } : s;
    }

    it("nearest driver means nearest by road when the world has roads", () => {
        expect(assignOrders(chooseWorld(false)).orders[0]!.driverId).toBe("near-by-air");
        expect(assignOrders(chooseWorld(true)).orders[0]!.driverId).toBe("near-by-road");
    });

    it("just-in-time uses the road travel time to decide when to leave", () => {
        const order = {
            id: "o", pickup: X, dropoff: P1, status: "created" as const, createdAt: 0, predictedReadyAt: 20
        };
        const driver = { id: "d", location: P1, status: "idle" as const };
        const roadContext: StrategyContext = { predictionErrors: [], distance: () => 10 };
        const jit = createJustInTimeStrategy({ buffer: 0 });
        expect(jit([order], [driver], 9, roadContext)).toEqual([]);
        expect(jit([order], [driver], 10, roadContext)).toHaveLength(1);
        expect(jit([order], [driver], 18)).toEqual([]); // straight-line: 1 tick of travel, leave at 19
        expect(jit([order], [driver], 19)).toHaveLength(1);
    });
});

describe("generateScenario with roads", () => {
    const net = generateRoadNetwork(defaultRoadConfig(7));
    const config = { seed: 7, width: 20, height: 20, driverCount: 5, orderCount: 12, duration: 30 };
    const keys = new Set(net.nodes.map((n) => `${n.x},${n.y}`));
    const onNode = (p: { x: number; y: number }): boolean => keys.has(`${p.x},${p.y}`);

    it("puts drivers, pickups and dropoffs on intersections and attaches the network", () => {
        const s = generateScenario({ ...config, network: net });
        expect(s.network).toBe(net);
        expect(s.drivers.every((d) => onNode(d.location))).toBe(true);
        expect(s.orders.every((o) => onNode(o.pickup) && onNode(o.dropoff))).toBe(true);
    });

    it("keeps ids and counts, is reproducible, and adds nothing without a network", () => {
        const plain = generateScenario(config);
        const roads = generateScenario({ ...config, network: net });
        expect("network" in plain).toBe(false);
        expect(roads.orders.map((o) => o.id)).toEqual(plain.orders.map((o) => o.id));
        expect(generateScenario({ ...config, network: net })).toEqual(roads);
    });

    it("runs to completion and keeps busy drivers equal to orders in progress", () => {
        const result = runSimulation(generateScenario({ ...config, network: net }), { maxTicks: 3000 });
        expect(result.completed).toBe(true);
        for (const st of result.history) {
            const busy = st.drivers.filter((d) => d.status === "busy").length;
            const active = st.orders.filter((o) => o.status === "assigned" || o.status === "picked_up").length;
            expect(busy).toBe(active);
        }
    });
});