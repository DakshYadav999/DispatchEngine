import type { Point } from "./geometry.js";
import { createRng } from "./random.js";
import { isConnected, validateNetwork, type RoadEdge, type RoadNetwork, type RoadNode } from "./roads.js";
import type { SimulationState } from "./types.js";

// A water feature in world units. Features with `barrier: true` are lines the roads do not cross.
export type WaterShape = {
    kind: string;
    name: string | null;
    barrier: boolean;
    closed: boolean;
    points: Point[];
};

// A real neighbourhood: its road network, its size and the water, all in the same local units (metres).
export type LoadedWorld = {
    id: string;
    label: string;
    network: RoadNetwork;
    width: number;
    height: number;
    water: WaterShape[];
    barriers: Point[][]; // the polylines of the water features that act as barriers
    geo: { north: number; south: number; west: number; east: number };
    attribution: string;
    onewayEdges: number; // one-way streets recorded in the data; routing does not use them yet
};

type Rec = Record<string, unknown>;

function record(v: unknown, where: string): Rec {
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error(`${where} must be an object`);
    return v as Rec;
}
function list(v: unknown, where: string): unknown[] {
    if (!Array.isArray(v)) throw new Error(`${where} must be a list`);
    return v;
}
function finite(v: unknown, where: string): number {
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where} must be a number`);
    return v;
}
function whole(v: unknown, where: string): number {
    const n = finite(v, where);
    if (!Number.isInteger(n)) throw new Error(`${where} must be a whole number`);
    return n;
}
function text(v: unknown, where: string): string {
    if (typeof v !== "string") throw new Error(`${where} must be text`);
    return v;
}
function flag(v: unknown, where: string): boolean {
    if (typeof v !== "boolean") throw new Error(`${where} must be true or false`);
    return v;
}

// Read and check a road-network file (the format written by the OSM converter).
// The file is external data, so every field is checked and the network is validated before use.
export function parseWorld(raw: unknown, id: string, label: string): LoadedWorld {
    const root = record(raw, "the file");
    const meta = record(root["meta"], "meta");
    if (meta["format"] !== "dispatchlab-road-network/1") {
        throw new Error(`Unsupported road-network format: ${String(meta["format"])}`);
    }
    const w = record(meta["world"], "meta.world");
    const width = finite(w["width"], "meta.world.width");
    const height = finite(w["height"], "meta.world.height");
    if (!(width > 0) || !(height > 0)) throw new Error("The world must have a positive width and height");

    const net = record(root["network"], "network");
    const nodes: RoadNode[] = list(net["nodes"], "network.nodes").map((n, i) => {
        const o = record(n, `nodes[${i}]`);
        return { id: whole(o["id"], `nodes[${i}].id`), x: finite(o["x"], `nodes[${i}].x`), y: finite(o["y"], `nodes[${i}].y`) };
    });
    const edges: RoadEdge[] = list(net["edges"], "network.edges").map((e, i) => {
        const o = record(e, `edges[${i}]`);
        return {
            a: whole(o["a"], `edges[${i}].a`), b: whole(o["b"], `edges[${i}].b`),
            length: finite(o["length"], `edges[${i}].length`), major: flag(o["major"], `edges[${i}].major`)
        };
    });
    const network: RoadNetwork = { nodes, edges };

    const problems = validateNetwork(network);
    if (problems.length > 0) throw new Error(`Invalid road network: ${problems[0]}`);
    if (!isConnected(network)) throw new Error("The road network is not one connected piece");
    for (const n of nodes) {
        if (n.x < -1e-6 || n.y < -1e-6 || n.x > width + 1e-6 || n.y > height + 1e-6) {
            throw new Error(`Road node ${n.id} lies outside the world rectangle`);
        }
    }

    const water: WaterShape[] = list(root["water"] ?? [], "water").map((s, i) => {
        const o = record(s, `water[${i}]`);
        const name = o["name"];
        return {
            kind: text(o["kind"], `water[${i}].kind`),
            name: name === null || name === undefined ? null : text(name, `water[${i}].name`),
            barrier: flag(o["barrier"], `water[${i}].barrier`),
            closed: flag(o["closed"], `water[${i}].closed`),
            points: list(o["points"], `water[${i}].points`).map((p, j) => {
                const pair = list(p, `water[${i}].points[${j}]`);
                return { x: finite(pair[0], `water[${i}].points[${j}][0]`), y: finite(pair[1], `water[${i}].points[${j}][1]`) };
            })
        };
    });

    return {
        id, label, network, width, height, water,
        barriers: water.filter((s) => s.barrier).map((s) => s.points),
        geo: {
            north: finite(w["north"], "meta.world.north"), south: finite(w["south"], "meta.world.south"),
            west: finite(w["west"], "meta.world.west"), east: finite(w["east"], "meta.world.east")
        },
        attribution: text(meta["attribution"], "meta.attribution"),
        onewayEdges: list(root["oneway"] ?? [], "oneway").length
    };
}

// Put every driver, pickup and dropoff of a scenario on a road node, chosen from its own seeded random
// stream, and attach the network. Drivers and orders use separate streams, so changing the number of drivers
// never moves any order. A pickup and its dropoff are never the same node.
export function placeOnNodes(state: SimulationState, network: RoadNetwork, seed: number): SimulationState {
    const count = network.nodes.length;
    if (count === 0) throw new RangeError("The road network has no nodes.");
    const driverRng = createRng(seed ^ 0x27d4eb2f);
    const orderRng = createRng(seed ^ 0x165667b1);
    const at = (index: number): Point => ({ x: network.nodes[index]!.x, y: network.nodes[index]!.y });
    const draw = (rng: () => number): number => Math.floor(rng() * count);

    return {
        ...state,
        network,
        drivers: state.drivers.map((d) => ({ ...d, location: at(draw(driverRng)) })),
        orders: state.orders.map((o) => {
            const pickup = draw(orderRng);
            let dropoff = draw(orderRng);
            if (dropoff === pickup && count > 1) dropoff = (dropoff + 1) % count;
            return { ...o, pickup: at(pickup), dropoff: at(dropoff) };
        })
    };
}
