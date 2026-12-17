import { distance, type Point } from "./geometry.js";
import { createRng } from "./random.js";

export type RoadNode = { id: number; x: number; y: number };
export type RoadEdge = { a: number; b: number; length: number; major: boolean };
// node ids equal their index in `nodes`. The network is plain data: no functions, no caches.
export type RoadNetwork = { nodes: RoadNode[]; edges: RoadEdge[] };

// ---------- a small binary min-heap (the priority queue behind Dijkstra) ----------

export class MinHeap<T> {
    private readonly items: T[] = [];
    private readonly less: (a: T, b: T) => boolean;

    constructor(less: (a: T, b: T) => boolean) {
        this.less = less;
    }

    get size(): number {
        return this.items.length;
    }

    push(item: T): void {
        const items = this.items;
        items.push(item);
        let i = items.length - 1;
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (!this.less(items[i]!, items[parent]!)) break;
            this.swap(i, parent);
            i = parent;
        }
    }

    pop(): T | undefined {
        const items = this.items;
        if (items.length === 0) return undefined;
        const top = items[0]!;
        const last = items.pop()!;
        if (items.length > 0) {
            items[0] = last;
            let i = 0;
            for (;;) {
                const left = 2 * i + 1;
                const right = left + 1;
                let smallest = i;
                if (left < items.length && this.less(items[left]!, items[smallest]!)) smallest = left;
                if (right < items.length && this.less(items[right]!, items[smallest]!)) smallest = right;
                if (smallest === i) break;
                this.swap(i, smallest);
                i = smallest;
            }
        }
        return top;
    }

    private swap(i: number, j: number): void {
        const tmp = this.items[i]!;
        this.items[i] = this.items[j]!;
        this.items[j] = tmp;
    }
}

// ---------- building and checking networks ----------

// Helper for hand-made networks (tests, and later imported real data). Lengths come from the coordinates.
export function buildNetwork(
    points: readonly Point[],
    links: readonly (readonly [number, number])[]
): RoadNetwork {
    const nodes: RoadNode[] = points.map((p, id) => ({ id, x: p.x, y: p.y }));
    const edges: RoadEdge[] = links.map(([a, b]) => {
        const from = nodes[a];
        const to = nodes[b];
        if (from === undefined || to === undefined) {
            throw new RangeError(`link ${a}-${b} points at a missing node`);
        }
        return { a, b, length: distance(from, to), major: false };
    });
    return { nodes, edges };
}

export function networkPoints(network: RoadNetwork): Point[] {
    return network.nodes.map((n) => ({ x: n.x, y: n.y }));
}

// Returns a list of problems; an empty list means the network is valid.
export function validateNetwork(network: RoadNetwork): string[] {
    const problems: string[] = [];
    const n = network.nodes.length;
    const coordinates = new Set<string>();

    network.nodes.forEach((node, i) => {
        if (node.id !== i) problems.push(`node at index ${i} has id ${node.id}`);
        if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
            problems.push(`node ${i} has a non-finite coordinate`);
        }
        const key = `${node.x},${node.y}`;
        if (coordinates.has(key)) problems.push(`node ${i} repeats the coordinates ${key}`);
        coordinates.add(key);
    });

    const seen = new Set<string>();
    for (const e of network.edges) {
        const valid =
            Number.isInteger(e.a) && Number.isInteger(e.b) && e.a >= 0 && e.b >= 0 && e.a < n && e.b < n;
        if (!valid) {
            problems.push(`edge ${e.a}-${e.b} points at a missing node`);
            continue;
        }
        if (e.a === e.b) problems.push(`edge ${e.a}-${e.b} joins a node to itself`);
        const key = e.a < e.b ? `${e.a}-${e.b}` : `${e.b}-${e.a}`;
        if (seen.has(key)) problems.push(`edge ${key} appears twice`);
        seen.add(key);
        const expected = distance(network.nodes[e.a]!, network.nodes[e.b]!);
        if (!(e.length > 0) || Math.abs(e.length - expected) > 1e-6) {
            problems.push(`edge ${key} has length ${e.length}, expected ${expected}`);
        }
    }
    return problems;
}

export function isConnected(network: RoadNetwork): boolean {
    const n = network.nodes.length;
    if (n <= 1) return true;
    const adjacent: number[][] = network.nodes.map(() => []);
    for (const e of network.edges) {
        adjacent[e.a]?.push(e.b);
        adjacent[e.b]?.push(e.a);
    }
    const seen = new Array<boolean>(n).fill(false);
    const stack = [0];
    seen[0] = true;
    let count = 1;
    while (stack.length > 0) {
        const current = stack.pop()!;
        for (const next of adjacent[current] ?? []) {
            if (!seen[next]) {
                seen[next] = true;
                count += 1;
                stack.push(next);
            }
        }
    }
    return count === n;
}

// ---------- shortest paths ----------

type Adjacent = { to: number; length: number };
type FromSource = { dist: Float64Array; prev: Int32Array };

export type Router = {
    nearestNode(p: Point): number;
    nodeDistance(from: number, to: number): number;
    nodePath(from: number, to: number): number[];
};

function createRouter(network: RoadNetwork): Router {
    const nodes = network.nodes;
    const adjacency: Adjacent[][] = nodes.map(() => []);
    for (const e of network.edges) {
        adjacency[e.a]!.push({ to: e.b, length: e.length });
        adjacency[e.b]!.push({ to: e.a, length: e.length });
    }
    // sorted, so the search never depends on the order edges happen to be listed in
    for (const list of adjacency) list.sort((p, q) => p.to - q.to);

    const key = (x: number, y: number): string => `${x},${y}`;
    const exact = new Map<string, number>();
    for (const node of nodes) exact.set(key(node.x, node.y), node.id);

    const runs = new Map<number, FromSource>();

    function from(source: number): FromSource {
        const cached = runs.get(source);
        if (cached !== undefined) return cached;

        const dist = new Float64Array(nodes.length).fill(Infinity);
        const prev = new Int32Array(nodes.length).fill(-1);
        dist[source] = 0;

        // Ties are broken by node id, so the same network always gives the same routes.
        const heap = new MinHeap<{ node: number; d: number }>(
            (a, b) => a.d < b.d || (a.d === b.d && a.node < b.node)
        );
        heap.push({ node: source, d: 0 });
        for (;;) {
            const top = heap.pop();
            if (top === undefined) break;
            if (top.d > dist[top.node]!) continue; // an outdated entry
            for (const edge of adjacency[top.node]!) {
                const candidate = top.d + edge.length;
                if (candidate < dist[edge.to]!) {
                    dist[edge.to] = candidate;
                    prev[edge.to] = top.node;
                    heap.push({ node: edge.to, d: candidate });
                }
            }
        }
        const result = { dist, prev };
        runs.set(source, result);
        return result;
    }

    return {
        nearestNode(p) {
            const hit = exact.get(key(p.x, p.y));
            if (hit !== undefined) return hit;
            let best = 0;
            let bestDistance = Infinity;
            for (const node of nodes) {
                const d = distance(p, node);
                if (d < bestDistance) {
                    best = node.id;
                    bestDistance = d;
                }
            }
            return best;
        },
        nodeDistance(a, b) {
            return from(a).dist[b]!;
        },
        nodePath(a, b) {
            const { dist, prev } = from(a);
            if (dist[b] === Infinity) throw new Error(`No road route from node ${a} to node ${b}`);
            const path = [b];
            let current = b;
            while (current !== a) {
                current = prev[current]!;
                path.push(current);
            }
            return path.reverse();
        }
    };
}

// The router keeps a private cache. It lives outside the network data, so the network stays plain data.
const routers = new WeakMap<RoadNetwork, Router>();

export function routerFor(network: RoadNetwork): Router {
    const cached = routers.get(network);
    if (cached !== undefined) return cached;
    const problems = validateNetwork(network);
    if (problems.length > 0) throw new Error(`Invalid road network: ${problems[0]}`);
    const router = createRouter(network);
    routers.set(network, router);
    return router;
}

// Road distance between two points. Each point is snapped to its nearest intersection; the (usually
// zero) straight-line hops to and from the intersections are added. Infinity if no route exists.
export function networkDistance(network: RoadNetwork, a: Point, b: Point): number {
    const router = routerFor(network);
    const from = router.nearestNode(a);
    const to = router.nearestNode(b);
    return (
        distance(a, network.nodes[from]!) +
        router.nodeDistance(from, to) +
        distance(network.nodes[to]!, b)
    );
}

// The intersections to drive through, in order, ending at the intersection nearest `to`.
// The starting intersection is left out when `from` is already standing on it.
export function networkPath(network: RoadNetwork, from: Point, to: Point): Point[] {
    const router = routerFor(network);
    const ids = router.nodePath(router.nearestNode(from), router.nearestNode(to));
    const points = ids.map((id) => ({ x: network.nodes[id]!.x, y: network.nodes[id]!.y }));
    const first = points[0];
    if (first !== undefined && first.x === from.x && first.y === from.y) points.shift();
    return points;
}

// ---------- generating a city ----------

export type RoadConfig = {
    seed: number;
    width: number;
    height: number;
    cols: number;            // intersections across
    rows: number;            // intersections down
    jitter: number;          // 0 to 0.45: how far intersections wander off the perfect grid, as a share of a block
    keepProbability: number; // chance that a minor street beyond the spanning tree is kept
    diagonals: number;       // extra diagonal avenues to try to add
    arterialEvery: number;   // every n-th street (and the last) is an always-present main road
};

export function defaultRoadConfig(seed: number): RoadConfig {
    return {
        seed,
        width: 20,
        height: 20,
        cols: 11,
        rows: 11,
        jitter: 0.25,
        keepProbability: 0.8,
        diagonals: 6,
        arterialEvery: 5
    };
}

function assertConfig(c: RoadConfig): void {
    if (!(c.width > 0) || !(c.height > 0)) throw new RangeError("width and height must be > 0");
    if (!Number.isInteger(c.cols) || c.cols < 2 || !Number.isInteger(c.rows) || c.rows < 2) {
        throw new RangeError("cols and rows must be whole numbers >= 2");
    }
    if (!(c.jitter >= 0 && c.jitter <= 0.45)) throw new RangeError("jitter must be between 0 and 0.45");
    if (!(c.keepProbability >= 0 && c.keepProbability <= 1)) {
        throw new RangeError("keepProbability must be between 0 and 1");
    }
    if (!Number.isInteger(c.diagonals) || c.diagonals < 0) {
        throw new RangeError("diagonals must be a whole number >= 0");
    }
    if (!Number.isInteger(c.arterialEvery) || c.arterialEvery < 1) {
        throw new RangeError("arterialEvery must be a whole number >= 1");
    }
}

// A street grid with wandering intersections, some missing minor streets, main roads and diagonal avenues.
// It is always connected: a random spanning tree is kept first, and the other streets are added on top.
export function generateRoadNetwork(config: RoadConfig): RoadNetwork {
    assertConfig(config);
    const { width, height, cols, rows, jitter, keepProbability, diagonals, arterialEvery } = config;

    // its own random stream, independent of the scenario streams
    const rng = createRng(config.seed ^ 0xc2b2ae35);
    const cellW = width / (cols - 1);
    const cellH = height / (rows - 1);
    const round = (v: number): number => Math.round(v * 1000) / 1000;
    const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
    const idOf = (r: number, c: number): number => r * cols + c;

    const nodes: RoadNode[] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const onBorder = r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
            const dx = onBorder ? 0 : (rng() * 2 - 1) * jitter * cellW;
            const dy = onBorder ? 0 : (rng() * 2 - 1) * jitter * cellH;
            nodes.push({
                id: idOf(r, c),
                x: round(clamp(c * cellW + dx, 0, width)),
                y: round(clamp(r * cellH + dy, 0, height))
            });
        }
    }

    type Candidate = { a: number; b: number; major: boolean };
    const candidates: Candidate[] = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (c + 1 < cols) {
                candidates.push({
                    a: idOf(r, c),
                    b: idOf(r, c + 1),
                    major: r % arterialEvery === 0 || r === rows - 1
                });
            }
            if (r + 1 < rows) {
                candidates.push({
                    a: idOf(r, c),
                    b: idOf(r + 1, c),
                    major: c % arterialEvery === 0 || c === cols - 1
                });
            }
        }
    }

    // shuffle (Fisher-Yates), then keep a spanning tree plus the main roads plus a random share of the rest
    for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = candidates[i]!;
        candidates[i] = candidates[j]!;
        candidates[j] = tmp;
    }

    const parent = nodes.map((_, i) => i);
    const find = (x: number): number => {
        let root = x;
        while (parent[root] !== root) root = parent[root]!;
        let current = x;
        while (parent[current] !== root) {
            const next = parent[current]!;
            parent[current] = root;
            current = next;
        }
        return root;
    };

    const kept: Candidate[] = [];
    for (const cand of candidates) {
        const ra = find(cand.a);
        const rb = find(cand.b);
        if (ra !== rb) {
            parent[ra] = rb;
            kept.push(cand);
        } else if (cand.major || rng() < keepProbability) {
            kept.push(cand);
        }
    }

    const keyOf = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
    const present = new Set(kept.map((e) => keyOf(e.a, e.b)));
    const usedCells = new Set<string>();
    for (let k = 0; k < diagonals; k++) {
        const r = Math.floor(rng() * (rows - 1));
        const c = Math.floor(rng() * (cols - 1));
        const forward = rng() < 0.5;
        const cell = `${r},${c}`;
        if (usedCells.has(cell)) continue; // two diagonals in one block would cross without a junction
        const a = forward ? idOf(r, c) : idOf(r, c + 1);
        const b = forward ? idOf(r + 1, c + 1) : idOf(r + 1, c);
        const key = keyOf(a, b);
        if (present.has(key)) continue;
        usedCells.add(cell);
        present.add(key);
        kept.push({ a: Math.min(a, b), b: Math.max(a, b), major: false });
    }

    const edges: RoadEdge[] = kept
        .map((e) => ({
            a: e.a,
            b: e.b,
            length: distance(nodes[e.a]!, nodes[e.b]!),
            major: e.major
        }))
        .sort((p, q) => p.a - q.a || p.b - q.b);

    return { nodes, edges };
}