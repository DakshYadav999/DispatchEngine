import { describe, it, expect } from "vitest";
import { distance } from "./geometry.js";
import { createRng } from "./random.js";
import {
    MinHeap,
    buildNetwork,
    defaultRoadConfig,
    generateRoadNetwork,
    isConnected,
    networkDistance,
    networkPath,
    validateNetwork,
    type RoadNetwork
} from "./roads.js";

const A = { x: 0, y: 0 };
const B = { x: 0, y: 4 };
const C = { x: 3, y: 4 };
const D = { x: 3, y: 0 };

describe("MinHeap", () => {
    it("pops values in sorted order", () => {
        const heap = new MinHeap<number>((a, b) => a < b);
        const rng = createRng(5);
        const values = Array.from({ length: 200 }, () => Math.floor(rng() * 50));
        for (const v of values) heap.push(v);
        expect(heap.size).toBe(200);
        const out: number[] = [];
        for (;;) {
            const v = heap.pop();
            if (v === undefined) break;
            out.push(v);
        }
        expect(out).toEqual([...values].sort((a, b) => a - b));
        expect(heap.size).toBe(0);
        expect(heap.pop()).toBeUndefined();
    });
});

describe("validateNetwork", () => {
    it("accepts a well-formed network", () => {
        expect(validateNetwork(buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3]]))).toEqual([]);
    });

    it("reports each kind of problem", () => {
        const wrongId: RoadNetwork = { nodes: [{ id: 0, x: 0, y: 0 }, { id: 5, x: 1, y: 0 }], edges: [] };
        expect(validateNetwork(wrongId).length).toBeGreaterThan(0);

        const missing: RoadNetwork = {
            nodes: [{ id: 0, x: 0, y: 0 }],
            edges: [{ a: 0, b: 3, length: 1, major: false }]
        };
        expect(validateNetwork(missing).length).toBeGreaterThan(0);

        const badLength: RoadNetwork = {
            nodes: [{ id: 0, x: 0, y: 0 }, { id: 1, x: 3, y: 4 }],
            edges: [{ a: 0, b: 1, length: 2, major: false }]
        };
        expect(validateNetwork(badLength).length).toBeGreaterThan(0);

        const twice: RoadNetwork = {
            nodes: [{ id: 0, x: 0, y: 0 }, { id: 1, x: 3, y: 4 }],
            edges: [
                { a: 0, b: 1, length: 5, major: false },
                { a: 1, b: 0, length: 5, major: false }
            ]
        };
        expect(validateNetwork(twice).length).toBeGreaterThan(0);

        const sameSpot: RoadNetwork = {
            nodes: [{ id: 0, x: 1, y: 1 }, { id: 1, x: 1, y: 1 }],
            edges: []
        };
        expect(validateNetwork(sameSpot).length).toBeGreaterThan(0);
    });

    it("makes the router refuse an invalid network", () => {
        const bad: RoadNetwork = { nodes: [{ id: 3, x: 0, y: 0 }], edges: [] };
        expect(() => networkDistance(bad, A, D)).toThrow();
    });
});

describe("shortest paths", () => {
    it("follows the roads, which can be much longer than the straight line", () => {
        const u = buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3]]);
        expect(distance(A, D)).toBe(3);
        expect(networkDistance(u, A, D)).toBe(11);
        expect(networkPath(u, A, D)).toEqual([B, C, D]);
    });

    it("uses a shortcut when one exists", () => {
        const withShortcut = buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3], [0, 3]]);
        expect(networkDistance(withShortcut, A, D)).toBe(3);
        expect(networkPath(withShortcut, A, D)).toEqual([D]);
    });

    it("prefers the shorter of two routes", () => {
        const P = { x: 0, y: 0 };
        const Q = { x: 10, y: 0 };
        const R = { x: 5, y: 1 };
        const net = buildNetwork([P, Q, R], [[0, 2], [2, 1], [0, 1]]);
        expect(networkDistance(net, P, Q)).toBe(10);
        expect(networkPath(net, P, Q)).toEqual([Q]);
    });

    it("breaks ties the same way every time (lower node id first)", () => {
        const square = buildNetwork(
            [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
            [[0, 1], [0, 2], [1, 3], [2, 3]]
        );
        expect(networkPath(square, { x: 0, y: 0 }, { x: 1, y: 1 })).toEqual([{ x: 1, y: 0 }, { x: 1, y: 1 }]);
    });

    it("snaps a point that is not on an intersection and adds the hop", () => {
        const u = buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3]]);
        expect(networkDistance(u, { x: 0, y: 0.5 }, D)).toBeCloseTo(11.5, 9);
    });

    it("gives zero distance and an empty path from a place to itself", () => {
        const u = buildNetwork([A, B, C, D], [[0, 1], [1, 2], [2, 3]]);
        expect(networkDistance(u, B, B)).toBe(0);
        expect(networkPath(u, B, B)).toEqual([]);
    });

    it("reports an unreachable place as infinitely far and refuses to build a path", () => {
        const split = buildNetwork([A, B, C], [[0, 1]]);
        expect(isConnected(split)).toBe(false);
        expect(networkDistance(split, A, C)).toBe(Infinity);
        expect(() => networkPath(split, A, C)).toThrow();
    });
});

describe("generateRoadNetwork", () => {
    const config = defaultRoadConfig(7);
    const net = generateRoadNetwork(config);

    it("produces a valid, connected network", () => {
        expect(validateNetwork(net)).toEqual([]);
        expect(isConnected(net)).toBe(true);
    });

    it("is reproducible and depends on the seed", () => {
        expect(generateRoadNetwork(config)).toEqual(net);
        expect(generateRoadNetwork(defaultRoadConfig(8))).not.toEqual(net);
    });

    it("places one intersection per grid position, inside the world, with an exact border", () => {
        expect(net.nodes).toHaveLength(config.rows * config.cols);
        const cellW = config.width / (config.cols - 1);
        for (const node of net.nodes) {
            expect(node.x).toBeGreaterThanOrEqual(0);
            expect(node.x).toBeLessThanOrEqual(config.width);
            expect(node.y).toBeGreaterThanOrEqual(0);
            expect(node.y).toBeLessThanOrEqual(config.height);
            const c = node.id % config.cols;
            const r = Math.floor(node.id / config.cols);
            expect(Math.abs(node.x - c * cellW)).toBeLessThanOrEqual(config.jitter * cellW + 0.001);
            if (r === 0) expect(node.y).toBe(0);
            if (c === 0) expect(node.x).toBe(0);
        }
    });

    it("keeps every main road and adds some diagonal avenues", () => {
        // 11 x 11 with a main road every 5th street: streets 0, 5, 10 in each direction
        // = 3 rows x 10 segments + 3 columns x 10 segments
        expect(net.edges.filter((e) => e.major)).toHaveLength(60);
        const diagonal = net.edges.filter((e) => {
            const gap = e.b - e.a;
            return gap === config.cols + 1 || gap === config.cols - 1;
        });
        expect(diagonal.length).toBeGreaterThan(0);
        expect(diagonal.length).toBeLessThanOrEqual(config.diagonals);
    });

    it("has road distances that are symmetric and never shorter than the straight line", () => {
        for (const a of net.nodes) {
            for (const b of net.nodes) {
                const forward = networkDistance(net, a, b);
                const back = networkDistance(net, b, a);
                expect(Math.abs(forward - back)).toBeLessThan(1e-9);
                expect(forward).toBeGreaterThanOrEqual(distance(a, b) - 1e-9);
            }
        }
    });

    it("never changes the network data when it is queried", () => {
        const copy = structuredClone(net);
        networkDistance(net, net.nodes[0]!, net.nodes[50]!);
        networkPath(net, net.nodes[3]!, net.nodes[90]!);
        expect(net).toEqual(copy);
    });

    it("rejects invalid settings", () => {
        expect(() => generateRoadNetwork({ ...config, cols: 1 })).toThrow();
        expect(() => generateRoadNetwork({ ...config, jitter: 0.6 })).toThrow();
        expect(() => generateRoadNetwork({ ...config, keepProbability: 1.5 })).toThrow();
        expect(() => generateRoadNetwork({ ...config, diagonals: -1 })).toThrow();
        expect(() => generateRoadNetwork({ ...config, arterialEvery: 0 })).toThrow();
        expect(() => generateRoadNetwork({ ...config, width: 0 })).toThrow();
    });
});