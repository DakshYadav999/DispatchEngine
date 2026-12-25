import { describe, it, expect } from "vitest";
import { distance } from "./geometry.js";
import { parseWorld, placeOnNodes } from "./world.js";
import type { Driver, Order, SimulationState } from "./types.js";

function doc(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        meta: {
            format: "dispatchlab-road-network/1",
            attribution: "© OpenStreetMap contributors",
            world: { width: 300, height: 200, north: 28.85, south: 28.848, west: 78.77, east: 78.773 }
        },
        network: {
            nodes: [{ id: 0, x: 20, y: 20 }, { id: 1, x: 120, y: 20 }, { id: 2, x: 220, y: 20 }, { id: 3, x: 120, y: 120 }],
            edges: [
                { a: 0, b: 1, length: 100, major: true },
                { a: 1, b: 2, length: 100, major: true },
                { a: 1, b: 3, length: 100, major: false }
            ]
        },
        oneway: [{ a: 1, b: 3, direction: "a->b" }],
        water: [{ osmId: 1, kind: "river", name: "Test", barrier: true, closed: false, points: [[0, 150], [300, 150]] }],
        ...overrides
    };
}

describe("parseWorld", () => {
    it("reads a valid file", () => {
        const w = parseWorld(doc(), "test", "Test world");
        expect(w).toMatchObject({ id: "test", label: "Test world", width: 300, height: 200, onewayEdges: 1 });
        expect(w.network.nodes).toHaveLength(4);
        expect(w.water[0]).toMatchObject({ kind: "river", name: "Test", barrier: true });
        expect(w.barriers).toEqual([[{ x: 0, y: 150 }, { x: 300, y: 150 }]]);
        expect(w.geo.north).toBeGreaterThan(w.geo.south);
        expect(w.attribution).toContain("OpenStreetMap");
    });

    it("treats missing water and one-way lists as empty", () => {
        const d = doc();
        delete d["water"];
        delete d["oneway"];
        const w = parseWorld(d, "t", "T");
        expect(w.water).toEqual([]);
        expect(w.onewayEdges).toBe(0);
    });

    it("keeps streams and lakes apart: only barrier water becomes a barrier", () => {
        const stream = { osmId: 2, kind: "stream", name: null, barrier: false, closed: false, points: [[0, 10], [50, 10]] };
        const w = parseWorld(doc({ water: [stream] }), "t", "T");
        expect(w.water).toHaveLength(1);
        expect(w.barriers).toEqual([]);
    });

    it("rejects files that are not in the expected format", () => {
        expect(() => parseWorld(null, "t", "T")).toThrow(/object/);
        expect(() => parseWorld({ ...doc(), meta: { ...(doc()["meta"] as object), format: "other" } }, "t", "T")).toThrow(/format/);
        expect(() => parseWorld(doc({ network: { nodes: "no", edges: [] } }), "t", "T")).toThrow(/list/);
        expect(() => parseWorld(doc({ water: [{ kind: 5 }] }), "t", "T")).toThrow();
    });

    it("rejects an invalid, disconnected or out-of-bounds network", () => {
        const base = doc()["network"] as { nodes: unknown[]; edges: unknown[] };
        const wrongLength = { nodes: base.nodes, edges: [{ a: 0, b: 1, length: 5, major: true }, ...base.edges.slice(1)] };
        expect(() => parseWorld(doc({ network: wrongLength }), "t", "T")).toThrow(/Invalid road network/);
        const split = { nodes: base.nodes, edges: [base.edges[0]] };
        expect(() => parseWorld(doc({ network: split }), "t", "T")).toThrow(/connected/);
        const outside = { nodes: [{ id: 0, x: 20, y: 20 }, { id: 1, x: 900, y: 20 }], edges: [{ a: 0, b: 1, length: 880, major: false }] };
        expect(() => parseWorld(doc({ network: outside }), "t", "T")).toThrow(/outside/);
    });
});

function scenario(drivers: number, orders: number): SimulationState {
    const ds: Driver[] = Array.from({ length: drivers }, (_, i) => ({ id: `driver-${i + 1}`, location: { x: 0.5, y: 0.5 }, status: "idle" }));
    const os: Order[] = Array.from({ length: orders }, (_, i) => ({
        id: `order-${i + 1}`, pickup: { x: 1.5, y: 1.5 }, dropoff: { x: 2.5, y: 2.5 }, status: "created", createdAt: i
    }));
    return { time: 0, drivers: ds, orders: os };
}

describe("placeOnNodes", () => {
    const net = parseWorld(doc(), "t", "T").network;
    const onNode = (p: { x: number; y: number }): boolean => net.nodes.some((n) => n.x === p.x && n.y === p.y);

    it("puts every driver, pickup and dropoff on a road node and attaches the network", () => {
        const s = placeOnNodes(scenario(6, 12), net, 3);
        expect(s.network).toBe(net);
        expect(s.drivers.every((d) => onNode(d.location))).toBe(true);
        expect(s.orders.every((o) => onNode(o.pickup) && onNode(o.dropoff))).toBe(true);
    });

    it("never sends a customer to the restaurant's own node", () => {
        const s = placeOnNodes(scenario(2, 200), net, 9);
        expect(s.orders.every((o) => distance(o.pickup, o.dropoff) > 0)).toBe(true);
    });

    it("is reproducible, and a different seed gives different places", () => {
        const a = placeOnNodes(scenario(5, 30), net, 1);
        expect(placeOnNodes(scenario(5, 30), net, 1)).toEqual(a);
        expect(placeOnNodes(scenario(5, 30), net, 2)).not.toEqual(a);
    });

    it("keeps order places the same when the number of drivers changes", () => {
        const few = placeOnNodes(scenario(2, 20), net, 4);
        const many = placeOnNodes(scenario(9, 20), net, 4);
        expect(many.orders.map((o) => [o.pickup, o.dropoff])).toEqual(few.orders.map((o) => [o.pickup, o.dropoff]));
    });

    it("keeps everything else about the scenario and does not change its input", () => {
        const input = scenario(3, 5);
        const copy = structuredClone(input);
        const s = placeOnNodes(input, net, 1);
        expect(input).toEqual(copy);
        expect(s.orders.map((o) => [o.id, o.createdAt])).toEqual(input.orders.map((o) => [o.id, o.createdAt]));
        expect(s.drivers.map((d) => d.id)).toEqual(input.drivers.map((d) => d.id));
    });

    it("rejects an empty network", () => {
        expect(() => placeOnNodes(scenario(1, 1), { nodes: [], edges: [] }, 1)).toThrow();
    });
});
