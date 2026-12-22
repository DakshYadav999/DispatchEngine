import { isConnected, validateNetwork, type RoadEdge, type RoadNetwork, type RoadNode } from "@dispatchlab/engine";
import type { OsmBounds, OsmData } from "./parseOsm.js";

// ---------- what counts as a road for a delivery scooter ----------

const METRES_PER_DEGREE_LAT = 111320;

const DRIVABLE = new Set([
    "motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link",
    "secondary", "secondary_link", "tertiary", "tertiary_link",
    "unclassified", "residential", "living_street", "service"
]);
const MAJOR = new Set([
    "motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link",
    "secondary", "secondary_link", "tertiary", "tertiary_link"
]);
const PRIVATE_SERVICE = new Set(["parking_aisle", "driveway", "drive-through", "emergency_access"]);

const isDenied = (v: string | undefined): boolean => v === "no" || v === "private";

type Class = { ok: true; major: boolean } | { ok: false; reason: string };

export function classifyWay(tags: Record<string, string>): Class {
    const highway = tags["highway"];
    if (highway === undefined) return { ok: false, reason: "not a highway" };
    if (!DRIVABLE.has(highway)) return { ok: false, reason: `highway=${highway}` };
    if (tags["area"] === "yes") return { ok: false, reason: "mapped as an area" };
    const service = tags["service"];
    if (highway === "service" && service !== undefined && PRIVATE_SERVICE.has(service)) {
        return { ok: false, reason: `service=${service}` };
    }
    const motorcycle = tags["motorcycle"];
    const motor = tags["motor_vehicle"];
    const access = tags["access"];
    if (motorcycle !== undefined) {
        if (isDenied(motorcycle)) return { ok: false, reason: "no motorcycle access" };
    } else if (motor !== undefined) {
        if (isDenied(motor)) return { ok: false, reason: "no motor-vehicle access" };
    } else if (isDenied(access)) {
        return { ok: false, reason: "no public access" };
    }
    // an explicit motorcycle or motor_vehicle tag above takes precedence over a general `access=private`
    return { ok: true, major: MAJOR.has(highway) };
}

type Direction = "forward" | "reverse" | "none";

export function onewayOf(tags: Record<string, string>): Direction {
    const v = tags["oneway"];
    if (v === "yes" || v === "true" || v === "1") return "forward";
    if (v === "-1" || v === "reverse") return "reverse";
    if (v === "no" || v === "false" || v === "0") return "none";
    if (tags["junction"] === "roundabout") return "forward";
    if (tags["highway"] === "motorway" || tags["highway"] === "motorway_link") return "forward";
    return "none";
}

function waterOf(tags: Record<string, string>): { kind: string; barrier: boolean } | null {
    const w = tags["waterway"];
    if (w === "river" || w === "canal") return { kind: w, barrier: true };
    if (w === "stream" || w === "drain" || w === "ditch") return { kind: w, barrier: false };
    if (tags["natural"] === "water") return { kind: "water", barrier: true };
    return null;
}

// ---------- output types ----------

export type OnewayEdge = { a: number; b: number; direction: "a->b" | "b->a" };
export type WaterFeature = {
    osmId: number;
    kind: string;
    name: string | null;
    barrier: boolean; // true: roads do not cross it, so snapping must not cross it either
    closed: boolean;
    points: [number, number][];
};

export type ComponentStat = { nodes: number; edges: number; lengthM: number; kept: boolean };

export type ConvertStats = {
    nodeElements: number;
    nodesUsable: number;
    ways: number;
    relations: number;
    highwayWays: number;
    highwayByType: Record<string, number>;
    includedWays: number;
    excludedReasons: Record<string, number>;
    missingNodeRefs: number;
    mergedNodes: number;
    parseProblems: string[];
    components: ComponentStat[];
    keptNodes: number;
    keptEdges: number;
    keptLengthM: number;
    discardedLengthM: number;
    intersections: number; // nodes where three or more roads meet
    deadEnds: number;
    majorEdges: number;
    longestEdgeM: number;
    meanEdgeM: number;
    onewayEdges: number;
    onewayConflicts: number;
    waterFeatures: number;
    barrierFeatures: number;
    areaKm2: number;
    densityKmPerKm2: number;
};

export type ConvertOptions = { sourceName: string; sourceSha256: string; margin?: number };

export type RoadDocument = {
    meta: {
        format: string;
        source: string;
        sourceSha256: string;
        attribution: string;
        units: string;
        projection: string;
        fileBounds: OsmBounds;
        world: { width: number; height: number; north: number; south: number; west: number; east: number };
        metresPerDegree: { lat: number; lon: number };
        oneWayHandling: string;
        counts: { nodes: number; edges: number; onewayEdges: number; waterFeatures: number };
    };
    network: RoadNetwork;
    oneway: OnewayEdge[];
    water: WaterFeature[];
};

export type ConvertResult = { document: RoadDocument; stats: ConvertStats; report: string };

const round2 = (v: number): number => Math.round(v * 100) / 100;
const round7 = (v: number): number => Math.round(v * 1e7) / 1e7;

function boundsOfNodes(data: OsmData): OsmBounds {
    let minLat = Infinity, minLon = Infinity, maxLat = -Infinity, maxLon = -Infinity;
    for (const n of data.nodes.values()) {
        minLat = Math.min(minLat, n.lat); maxLat = Math.max(maxLat, n.lat);
        minLon = Math.min(minLon, n.lon); maxLon = Math.max(maxLon, n.lon);
    }
    if (!Number.isFinite(minLat)) throw new Error("The file contains no nodes.");
    return { minLat, minLon, maxLat, maxLon };
}

type RawEdge = { u: number; v: number; major: boolean; dir: Direction };
type Rel = "both" | "lo->hi" | "hi->lo";
type Collapsed = { lo: number; hi: number; major: boolean; rel: Rel; conflict: boolean };

// ---------- the conversion ----------

export function convertOsm(data: OsmData, options: ConvertOptions): ConvertResult {
    const margin = options.margin ?? 20;
    const fileBounds = data.bounds ?? boundsOfNodes(data);
    const centreLat = (fileBounds.minLat + fileBounds.maxLat) / 2;
    const mLat = METRES_PER_DEGREE_LAT;
    const mLon = METRES_PER_DEGREE_LAT * Math.cos((centreLat * Math.PI) / 180);
    const project = (lat: number, lon: number): { x: number; y: number } => ({
        x: (lon - fileBounds.minLon) * mLon,
        y: (fileBounds.maxLat - lat) * mLat
    });

    const stats: ConvertStats = {
        nodeElements: data.nodeElements, nodesUsable: data.nodes.size, ways: data.ways.length,
        relations: data.relationCount, highwayWays: 0, highwayByType: {}, includedWays: 0,
        excludedReasons: {}, missingNodeRefs: 0, mergedNodes: 0, parseProblems: data.problems,
        components: [], keptNodes: 0, keptEdges: 0, keptLengthM: 0, discardedLengthM: 0,
        intersections: 0, deadEnds: 0, majorEdges: 0, longestEdgeM: 0, meanEdgeM: 0,
        onewayEdges: 0, onewayConflicts: 0, waterFeatures: 0, barrierFeatures: 0,
        areaKm2: 0, densityKmPerKm2: 0
    };
    const bump = (rec: Record<string, number>, key: string): void => {
        rec[key] = (rec[key] ?? 0) + 1;
    };

    // 1. choose the drivable ways and turn consecutive nodes into raw edges.
    // A way that mentions a node missing from the file is split there: roads are never joined across a gap.
    const ways = [...data.ways].sort((a, b) => a.id - b.id);
    const raw: RawEdge[] = [];
    for (const way of ways) {
        const highway = way.tags["highway"];
        if (highway === undefined) continue;
        stats.highwayWays += 1;
        bump(stats.highwayByType, highway);
        const cls = classifyWay(way.tags);
        if (!cls.ok) {
            bump(stats.excludedReasons, cls.reason);
            continue;
        }
        stats.includedWays += 1;
        const dir = onewayOf(way.tags);
        let previous: number | null = null;
        for (const ref of way.refs) {
            if (!data.nodes.has(ref)) {
                stats.missingNodeRefs += 1;
                previous = null;
                continue;
            }
            if (previous !== null && previous !== ref) raw.push({ u: previous, v: ref, major: cls.major, dir });
            previous = ref;
        }
    }
    if (raw.length === 0) throw new Error("The file has no drivable roads.");

    // 2. project, round to centimetres, and merge distinct OSM nodes that land on the same spot
    const usedIds = [...new Set(raw.flatMap((e) => [e.u, e.v]))].sort((a, b) => a - b);
    const rep = new Map<number, number>();
    const coords = new Map<number, { x: number; y: number }>();
    const byCoord = new Map<string, number>();
    for (const id of usedIds) {
        const node = data.nodes.get(id)!;
        const p = project(node.lat, node.lon);
        const x = round2(p.x);
        const y = round2(p.y);
        const key = `${x},${y}`;
        const existing = byCoord.get(key);
        if (existing === undefined) {
            byCoord.set(key, id);
            rep.set(id, id);
            coords.set(id, { x, y });
        } else {
            rep.set(id, existing);
            stats.mergedNodes += 1;
        }
    }

    // 3. collapse duplicate edges and settle one-way directions
    const collapsed = new Map<string, Collapsed>();
    for (const e of raw) {
        const ru = rep.get(e.u)!;
        const rv = rep.get(e.v)!;
        if (ru === rv) continue;
        const lo = Math.min(ru, rv);
        const hi = Math.max(ru, rv);
        let rel: Rel = "both";
        if (e.dir === "forward") rel = ru === lo ? "lo->hi" : "hi->lo";
        else if (e.dir === "reverse") rel = rv === lo ? "lo->hi" : "hi->lo";
        const key = `${lo}-${hi}`;
        const have = collapsed.get(key);
        if (have === undefined) {
            collapsed.set(key, { lo, hi, major: e.major, rel, conflict: false });
        } else {
            have.major = have.major || e.major;
            if (have.rel !== rel) {
                have.rel = "both";
                if (!have.conflict) {
                    have.conflict = true;
                    stats.onewayConflicts += 1;
                }
            }
        }
    }

    // 4. connected components over the merged graph
    const parent = new Map<number, number>();
    for (const c of collapsed.values()) {
        parent.set(c.lo, c.lo);
        parent.set(c.hi, c.hi);
    }
    const find = (x: number): number => {
        let r = x;
        while (parent.get(r) !== r) r = parent.get(r)!;
        let cur = x;
        while (parent.get(cur) !== r) {
            const next = parent.get(cur)!;
            parent.set(cur, r);
            cur = next;
        }
        return r;
    };
    for (const c of collapsed.values()) {
        const ra = find(c.lo);
        const rb = find(c.hi);
        if (ra !== rb) parent.set(Math.max(ra, rb), Math.min(ra, rb));
    }
    const lengthOf = (lo: number, hi: number): number => {
        const p = coords.get(lo)!;
        const q = coords.get(hi)!;
        return Math.hypot(q.x - p.x, q.y - p.y);
    };
    type Comp = { root: number; nodes: Set<number>; edges: number; length: number };
    const comps = new Map<number, Comp>();
    for (const id of parent.keys()) {
        const root = find(id);
        const comp = comps.get(root) ?? { root, nodes: new Set<number>(), edges: 0, length: 0 };
        comp.nodes.add(id);
        comps.set(root, comp);
    }
    for (const c of collapsed.values()) {
        const comp = comps.get(find(c.lo))!;
        comp.edges += 1;
        comp.length += lengthOf(c.lo, c.hi);
    }
    const ranked = [...comps.values()].sort(
        (a, b) => b.length - a.length || b.nodes.size - a.nodes.size || a.root - b.root
    );
    const kept = ranked[0]!;
    stats.components = ranked.map((c) => ({
        nodes: c.nodes.size, edges: c.edges, lengthM: round2(c.length), kept: c === kept
    }));
    stats.keptLengthM = round2(kept.length);
    stats.discardedLengthM = round2(ranked.slice(1).reduce((s, c) => s + c.length, 0));

    // 5. final ids (ascending OSM id), local coordinates shifted so the world starts at (0, 0) with a margin
    const keptIds = [...kept.nodes].sort((a, b) => a - b);
    const minX = Math.min(...keptIds.map((id) => coords.get(id)!.x));
    const minY = Math.min(...keptIds.map((id) => coords.get(id)!.y));
    const shiftX = round2(minX - margin);
    const shiftY = round2(minY - margin);
    const idOf = new Map<number, number>();
    const nodes: RoadNode[] = keptIds.map((id, index) => {
        idOf.set(id, index);
        const c = coords.get(id)!;
        return { id: index, x: round2(c.x - shiftX), y: round2(c.y - shiftY) };
    });
    const width = round2(Math.max(...nodes.map((n) => n.x)) + margin);
    const height = round2(Math.max(...nodes.map((n) => n.y)) + margin);

    const edges: RoadEdge[] = [];
    const oneway: OnewayEdge[] = [];
    const degree = new Array<number>(nodes.length).fill(0);
    for (const c of collapsed.values()) {
        if (find(c.lo) !== kept.root) continue;
        const a = idOf.get(c.lo)!;
        const b = idOf.get(c.hi)!;
        const p = nodes[a]!;
        const q = nodes[b]!;
        edges.push({ a, b, length: Math.hypot(q.x - p.x, q.y - p.y), major: c.major });
        degree[a] = degree[a]! + 1;
        degree[b] = degree[b]! + 1;
        if (c.rel !== "both") oneway.push({ a, b, direction: c.rel === "lo->hi" ? "a->b" : "b->a" });
    }
    edges.sort((p, q) => p.a - q.a || p.b - q.b);
    oneway.sort((p, q) => p.a - q.a || p.b - q.b);
    const network: RoadNetwork = { nodes, edges };

    // 6. rivers and lakes, in the same local coordinates
    const water: WaterFeature[] = [];
    for (const way of ways) {
        const w = waterOf(way.tags);
        if (w === null) continue;
        const runs: [number, number][][] = [];
        let current: [number, number][] = [];
        for (const ref of way.refs) {
            const n = data.nodes.get(ref);
            if (n === undefined) {
                if (current.length > 1) runs.push(current);
                current = [];
                continue;
            }
            const p = project(n.lat, n.lon);
            current.push([round2(round2(p.x) - shiftX), round2(round2(p.y) - shiftY)]);
        }
        if (current.length > 1) runs.push(current);
        const closed = way.refs.length > 3 && way.refs[0] === way.refs[way.refs.length - 1];
        for (const points of runs) {
            water.push({
                osmId: way.id, kind: w.kind, name: way.tags["name"] ?? null,
                barrier: w.barrier, closed: closed && runs.length === 1, points
            });
        }
    }
    stats.waterFeatures = water.length;
    stats.barrierFeatures = water.filter((f) => f.barrier).length;

    // 7. check the result against the engine's own rules
    const problems = validateNetwork(network);
    if (problems.length > 0) throw new Error(`The converted network is invalid: ${problems[0]}`);
    if (!isConnected(network)) throw new Error("The converted network is not connected.");

    stats.keptNodes = nodes.length;
    stats.keptEdges = edges.length;
    stats.intersections = degree.filter((d) => d >= 3).length;
    stats.deadEnds = degree.filter((d) => d === 1).length;
    stats.majorEdges = edges.filter((e) => e.major).length;
    stats.longestEdgeM = round2(Math.max(...edges.map((e) => e.length)));
    stats.meanEdgeM = round2(edges.reduce((s, e) => s + e.length, 0) / edges.length);
    stats.onewayEdges = oneway.length;
    stats.areaKm2 = round2((width * height) / 1e6);
    stats.densityKmPerKm2 = stats.areaKm2 > 0 ? round2(stats.keptLengthM / 1000 / stats.areaKm2) : 0;

    const west = fileBounds.minLon + shiftX / mLon;
    const north = fileBounds.maxLat - shiftY / mLat;
    const document: RoadDocument = {
        meta: {
            format: "dispatchlab-road-network/1",
            source: options.sourceName,
            sourceSha256: options.sourceSha256,
            attribution: "© OpenStreetMap contributors. Data under the Open Database Licence (ODbL) 1.0: https://www.openstreetmap.org/copyright",
            units: "metres",
            projection: "local equirectangular: x grows east, y grows south, origin at the north-west corner of the world rectangle",
            fileBounds,
            world: {
                width, height,
                north: round7(north), south: round7(north - height / mLat),
                west: round7(west), east: round7(west + width / mLon)
            },
            metresPerDegree: { lat: mLat, lon: round2(mLon) },
            oneWayHandling: "preserved in `oneway`; routing treats every road as two-way",
            counts: { nodes: nodes.length, edges: edges.length, onewayEdges: oneway.length, waterFeatures: water.length }
        },
        network,
        oneway,
        water
    };
    return { document, stats, report: formatReport(stats, document) };
}

// ---------- the human-readable report ----------

const list = (rec: Record<string, number>): string =>
    Object.entries(rec).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}: ${v}`).join(", ") || "none";

export function formatReport(s: ConvertStats, doc: RoadDocument): string {
    const pct = s.keptLengthM + s.discardedLengthM > 0
        ? ((100 * s.keptLengthM) / (s.keptLengthM + s.discardedLengthM)).toFixed(1)
        : "0";
    const top = s.components.slice(0, 6).map(
        (c, i) => `  ${i + 1}. ${c.nodes} nodes, ${c.edges} edges, ${(c.lengthM / 1000).toFixed(3)} km${c.kept ? "  <- kept" : ""}`
    );
    const w = doc.meta.world;
    return [
        "OSM CONVERSION REPORT",
        `source: ${doc.meta.source}  (sha256 ${doc.meta.sourceSha256.slice(0, 16)}...)`,
        "",
        "FILE",
        `  node elements: ${s.nodeElements} (${s.nodesUsable} usable), ways: ${s.ways}, relations: ${s.relations}`,
        `  highway ways: ${s.highwayWays}  (${list(s.highwayByType)})`,
        `  bounds: lat ${doc.meta.fileBounds.minLat}..${doc.meta.fileBounds.maxLat}, lon ${doc.meta.fileBounds.minLon}..${doc.meta.fileBounds.maxLon}`,
        `  parse problems: ${s.parseProblems.length}${s.parseProblems.length > 0 ? " (first: " + s.parseProblems[0] + ")" : ""}`,
        "",
        "ROAD SELECTION",
        `  ways used as roads: ${s.includedWays} of ${s.highwayWays}`,
        `  excluded: ${list(s.excludedReasons)}`,
        `  node references missing from the file: ${s.missingNodeRefs} (ways were split there)`,
        `  distinct nodes merged because they landed on the same spot: ${s.mergedNodes}`,
        "",
        "CONNECTED COMPONENTS",
        `  ${s.components.length} component(s). The largest is kept.`,
        ...top,
        `  road length kept: ${(s.keptLengthM / 1000).toFixed(3)} km (${pct}% of all selected road length)`,
        `  road length discarded: ${(s.discardedLengthM / 1000).toFixed(3)} km`,
        "",
        "KEPT NETWORK",
        `  nodes: ${s.keptNodes}, edges: ${s.keptEdges} (${s.majorEdges} on main roads)`,
        `  intersections (3+ roads): ${s.intersections}, dead ends: ${s.deadEnds}`,
        `  edge length: mean ${s.meanEdgeM} m, longest ${s.longestEdgeM} m`,
        `  world: ${w.width} m x ${w.height} m = ${s.areaKm2} km2, road density ${s.densityKmPerKm2} km per km2`,
        `  geographic rectangle: N ${w.north}, S ${w.south}, W ${w.west}, E ${w.east}`,
        "",
        "ONE-WAY ROADS",
        `  edges marked one-way: ${s.onewayEdges} (kept in the file; routing ignores them)`,
        `  edges with conflicting directions treated as two-way: ${s.onewayConflicts}`,
        "",
        "WATER",
        `  water features: ${s.waterFeatures} (${s.barrierFeatures} act as barriers when placing points)`
    ].join("\n");
}
