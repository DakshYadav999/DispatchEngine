import { distance, type Point } from "./geometry.js";
import type { RoadNetwork } from "./roads.js";

// A line the roads do not cross, for example a river. Drawn from its points in world units.
export type Barrier = readonly Point[];

// How far, in world units, a point may be from a road and still be moved onto it. In the real Ashiyana
// world one unit is one metre. 60 m is a starting guess for a dense neighbourhood, not a measured value.
export const DEFAULT_MAX_SNAP_DISTANCE = 60;

export type SnapOptions = {
    maxDistance: number;
    barriers?: readonly Barrier[];
};

export type SnapFailure = "too-far" | "blocked-by-barrier" | "no-roads";

export type SnapResult =
    | {
          ok: true;
          node: number;     // id of the road node the point was moved onto
          point: Point;     // that node's position
          original: Point;  // where the point was
          distance: number; // how far it was moved
          moved: boolean;   // false when it was already on the node
      }
    | { ok: false; reason: SnapFailure; message: string };

function orientation(a: Point, b: Point, c: Point): number {
    const v = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
    return Math.abs(v) < 1e-9 ? 0 : v > 0 ? 1 : 2;
}

function onSegment(a: Point, b: Point, c: Point): boolean {
    return (
        Math.min(a.x, c.x) - 1e-9 <= b.x && b.x <= Math.max(a.x, c.x) + 1e-9 &&
        Math.min(a.y, c.y) - 1e-9 <= b.y && b.y <= Math.max(a.y, c.y) + 1e-9
    );
}

// True when the two segments cross or touch. Touching counts, so the check errs on the safe side.
export function segmentsIntersect(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
    const o1 = orientation(p1, p2, q1);
    const o2 = orientation(p1, p2, q2);
    const o3 = orientation(q1, q2, p1);
    const o4 = orientation(q1, q2, p2);
    if (o1 !== o2 && o3 !== o4) return true;
    if (o1 === 0 && onSegment(p1, q1, p2)) return true;
    if (o2 === 0 && onSegment(p1, q2, p2)) return true;
    if (o3 === 0 && onSegment(q1, p1, q2)) return true;
    if (o4 === 0 && onSegment(q1, p2, q2)) return true;
    return false;
}

export function crossesBarrier(a: Point, b: Point, barriers: readonly Barrier[]): boolean {
    for (const line of barriers) {
        for (let i = 0; i + 1 < line.length; i++) {
            if (segmentsIntersect(a, b, line[i]!, line[i + 1]!)) return true;
        }
    }
    return false;
}

// Move a point onto the nearest road node that is close enough AND reachable without crossing a barrier.
// If the nearest node is across the river, the next nearest on the same side is used; if none qualifies,
// the placement is rejected with a reason. It never connects separate road pieces: the network handed in is
// the single connected piece the converter kept.
export function snapToNetwork(network: RoadNetwork, p: Point, options: SnapOptions): SnapResult {
    if (!(options.maxDistance >= 0)) throw new RangeError(`maxDistance must be >= 0, got ${options.maxDistance}`);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new RangeError("point must have finite coordinates");
    if (network.nodes.length === 0) {
        return { ok: false, reason: "no-roads", message: "The map has no roads to snap to." };
    }
    const barriers = options.barriers ?? [];

    const near = network.nodes
        .map((node) => ({ node, d: distance(p, node) }))
        .filter((c) => c.d <= options.maxDistance)
        .sort((a, b) => a.d - b.d || a.node.id - b.node.id);

    if (near.length === 0) {
        const nearest = network.nodes.reduce((best, node) => (distance(p, node) < distance(p, best) ? node : best));
        return {
            ok: false,
            reason: "too-far",
            message: `No road within ${options.maxDistance} m (the nearest is ${Math.round(distance(p, nearest))} m away).`
        };
    }
    for (const c of near) {
        if (!crossesBarrier(p, c.node, barriers)) {
            return {
                ok: true,
                node: c.node.id,
                point: { x: c.node.x, y: c.node.y },
                original: { x: p.x, y: p.y },
                distance: c.d,
                moved: c.d > 1e-9
            };
        }
    }
    return {
        ok: false,
        reason: "blocked-by-barrier",
        message: "Every nearby road is on the other side of the river, so this spot cannot be reached."
    };
}
