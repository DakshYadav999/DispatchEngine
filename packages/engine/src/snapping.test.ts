import { describe, it, expect } from "vitest";
import { buildNetwork } from "./roads.js";
import { DEFAULT_MAX_SNAP_DISTANCE, crossesBarrier, segmentsIntersect, snapToNetwork } from "./snapping.js";

// two roads: one north of a river and one south of it, joined far to the east
const net = buildNetwork(
    [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }],
    [[0, 1], [2, 3], [1, 3]]
);
const river = [[{ x: -50, y: 50 }, { x: 150, y: 50 }]];

describe("segmentsIntersect", () => {
    it("detects crossings, touching and non-crossing", () => {
        expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toBe(true);
        expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 })).toBe(true);
        expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 0 })).toBe(false);
        expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 })).toBe(false);
    });

    it("checks a whole polyline", () => {
        const line = [{ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 10, y: 20 }];
        expect(crossesBarrier({ x: 12, y: 10 }, { x: 8, y: 10 }, [line])).toBe(true);
        expect(crossesBarrier({ x: 12, y: 0 }, { x: 14, y: 0 }, [line])).toBe(false);
    });
});

describe("snapToNetwork", () => {
    it("moves a nearby point onto the nearest node and says how far", () => {
        const r = snapToNetwork(net, { x: 12, y: 5 }, { maxDistance: 30 });
        expect(r).toMatchObject({ ok: true, node: 0, moved: true });
        if (r.ok) {
            expect(r.point).toEqual({ x: 0, y: 0 });
            expect(r.original).toEqual({ x: 12, y: 5 });
            expect(r.distance).toBeCloseTo(13, 5);
        }
    });

    it("reports a point already on a node as not moved", () => {
        const r = snapToNetwork(net, { x: 100, y: 0 }, { maxDistance: 5 });
        expect(r).toMatchObject({ ok: true, node: 1, moved: false });
    });

    it("rejects a point that is too far from any road, naming the nearest road", () => {
        const r = snapToNetwork(net, { x: 500, y: 500 }, { maxDistance: 60 });
        expect(r.ok).toBe(false);
        if (!r.ok) {
            expect(r.reason).toBe("too-far");
            expect(r.message).toContain("60");
        }
    });

    it("never snaps across the river: it takes the nearest road on its own side", () => {
        // 5 m south of the river, closer to nothing on its own side than 45 m: the north road is only 45 m away
        const south = snapToNetwork(net, { x: 20, y: 55 }, { maxDistance: 80, barriers: river });
        expect(south).toMatchObject({ ok: true, node: 2 });
        const north = snapToNetwork(net, { x: 20, y: 45 }, { maxDistance: 80, barriers: river });
        expect(north).toMatchObject({ ok: true, node: 0 });
    });

    it("rejects a point whose reachable roads are all across the river", () => {
        const r = snapToNetwork(net, { x: 20, y: 55 }, { maxDistance: 60, barriers: [[{ x: -50, y: 80 }, { x: 150, y: 80 }]] });
        // the road at y=100 is 45 m away but behind a river at y=80; the road at y=0 is 55 m away and clear
        expect(r).toMatchObject({ ok: true, node: 0 });
        const blocked = snapToNetwork(net, { x: 20, y: 55 }, {
            maxDistance: 60,
            barriers: [[{ x: -50, y: 80 }, { x: 150, y: 80 }], [{ x: -50, y: 25 }, { x: 150, y: 25 }]]
        });
        expect(blocked.ok).toBe(false);
        if (!blocked.ok) expect(blocked.reason).toBe("blocked-by-barrier");
    });

    it("breaks ties by node id, so the result is deterministic", () => {
        const r = snapToNetwork(net, { x: 50, y: 0 }, { maxDistance: 60 });
        expect(r).toMatchObject({ ok: true, node: 0 });
    });

    it("handles an empty network, bad input and has a documented default", () => {
        expect(snapToNetwork({ nodes: [], edges: [] }, { x: 0, y: 0 }, { maxDistance: 10 })).toMatchObject({ ok: false, reason: "no-roads" });
        expect(() => snapToNetwork(net, { x: NaN, y: 0 }, { maxDistance: 10 })).toThrow();
        expect(() => snapToNetwork(net, { x: 0, y: 0 }, { maxDistance: -1 })).toThrow();
        expect(DEFAULT_MAX_SNAP_DISTANCE).toBe(60);
    });

    it("does not change the network or the point it is given", () => {
        const copy = structuredClone(net);
        const p = { x: 12, y: 5 };
        snapToNetwork(net, p, { maxDistance: 30, barriers: river });
        expect(net).toEqual(copy);
        expect(p).toEqual({ x: 12, y: 5 });
    });
});
