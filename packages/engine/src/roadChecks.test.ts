import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState } from "./builders.js";
import type { Point } from "./geometry.js";
import { computeMetrics } from "./metrics.js";
import { buildNetwork, defaultRoadConfig, generateRoadNetwork, type RoadNetwork } from "./roads.js";
import { runSimulation } from "./run.js";
import { generateScenario } from "./scenario.js";

function distanceToSegment(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function onNetwork(p: Point, net: RoadNetwork): boolean {
    return net.edges.some((e) => distanceToSegment(p, net.nodes[e.a]!, net.nodes[e.b]!) < 1e-6);
}

const config = { width: 20, height: 20, driverCount: 6, orderCount: 15, duration: 30 };

describe("a full run on generated roads", () => {
    const run = (seed: number) =>
        runSimulation(
            generateScenario({ ...config, seed, network: generateRoadNetwork(defaultRoadConfig(seed)) }),
            { maxTicks: 3000 }
        );

    it("keeps every driver on a road in every tick", () => {
        const net = generateRoadNetwork(defaultRoadConfig(11));
        const r = runSimulation(generateScenario({ ...config, seed: 11, network: net }), { maxTicks: 3000 });
        expect(r.completed).toBe(true);
        let offRoad = 0;
        for (const st of r.history) {
            for (const d of st.drivers) if (!onNetwork(d.location, net)) offRoad += 1;
        }
        expect(offRoad).toBe(0);
    });

    it("is deterministic: same seed gives the same history, a different seed does not", () => {
        expect(run(5)).toEqual(run(5));
        expect(run(5)).not.toEqual(run(6));
    });
});

describe("disconnected roads", () => {
    const L1 = { x: 0, y: 0 };
    const L2 = { x: 0, y: 4 };
    const R1 = { x: 10, y: 0 };
    const R2 = { x: 10, y: 4 };
    const split = buildNetwork([L1, L2, R1, R2], [[0, 1], [2, 3]]); // two separate roads

    function splitWorld(driverAt: Point, orders: { id: string; pickup: Point; dropoff: Point }[]) {
        let s = createEmptyState();
        s = addDriver(s, { id: "d1", location: driverAt });
        for (const o of orders) s = addOrder(s, o);
        return { ...s, network: split };
    }

    it("never sends a driver who cannot reach the restaurant", () => {
        const r = runSimulation(splitWorld(L1, [{ id: "o1", pickup: R1, dropoff: R2 }]), { maxTicks: 40 });
        expect(r.completed).toBe(false);
        expect(r.finalState.orders[0]!.status).toBe("created");
        expect(r.finalState.drivers[0]!.status).toBe("idle");
    });

    it("does not crash when the customer cannot be reached from the restaurant", () => {
        const world = splitWorld(R1, [{ id: "o1", pickup: R1, dropoff: L2 }]);
        expect(() => runSimulation(world, { maxTicks: 40 })).not.toThrow();
        expect(runSimulation(world, { maxTicks: 40 }).finalState.orders[0]!.status).toBe("created");
    });

    it("still serves reachable orders and reports the stuck one as unassigned", () => {
        const world = splitWorld(R1, [
            { id: "o1", pickup: R1, dropoff: L2 },
            { id: "o2", pickup: R2, dropoff: R1 }
        ]);
        const r = runSimulation(world, { maxTicks: 100 });
        const m = computeMetrics(r);
        expect(r.finalState.orders.find((o) => o.id === "o2")!.status).toBe("delivered");
        expect(m.delivered).toBe(1);
        expect(m.unassigned).toBe(1);
        expect(m.completed).toBe(false);
    });
});

describe("exact positions", () => {
    const A = { x: 0, y: 0 };
    const B = { x: 0, y: 4 };
    const C = { x: 3, y: 4 };
    const D = { x: 3, y: 0 };
    const U = buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3]]);

    it("lets a driver reach a restaurant and a customer that are not on an intersection", () => {
        let s = createEmptyState();
        s = addDriver(s, { id: "d1", location: { x: 0, y: 0.5 } });
        s = addOrder(s, { id: "o1", pickup: { x: 3, y: 1 }, dropoff: { x: 0, y: 2.5 } });
        const r = runSimulation({ ...s, network: U }, { maxTicks: 200 });
        expect(r.finalState.orders[0]!.status).toBe("delivered");
        expect(r.finalState.drivers[0]!.location).toEqual({ x: 0, y: 2.5 });
    });
});