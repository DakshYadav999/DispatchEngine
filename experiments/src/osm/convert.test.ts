import { describe, it, expect } from "vitest";
import { isConnected, networkDistance, validateNetwork } from "@dispatchlab/engine";
import { classifyWay, convertOsm, onewayOf } from "./convert.js";
import { parseOsm } from "./parseOsm.js";

// ---- a small hand-made neighbourhood, described in metres east (x) and north (y) of a base point ----
const LAT0 = 28.84;
const LON0 = 78.77;
const M_LAT = 111320;
const M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const lat = (y: number): string => (LAT0 + y / M_LAT).toFixed(7);
const lon = (x: number): string => (LON0 + x / M_LON).toFixed(7);

type N = [id: number, x: number, y: number];
const NODES: N[] = [
    [1, 0, 0], [2, 100, 0], [3, 200, 0], [4, 300, 0], [5, 400, 0], // a road running west to east
    [6, 200, 100], [7, 200, 200], [8, 200, -100],                  // a street crossing it at node 3
    [9, 300, 100], [10, 400, 100],                                  // ends of the excluded ways
    [11, 100, 100],                                                 // the corner of the one-way street
    [12, 300, -100], [30, 300, 0],                                  // node 30 sits exactly on node 4
    [20, 1000, 1000], [21, 1100, 1000],                             // a separate island of road
    [40, 0, 50], [41, 400, 50]                                      // the river
];

type Way = { id: number; refs: number[]; tags: Record<string, string> };
const WAYS: Way[] = [
    { id: 101, refs: [1, 2, 3, 4, 5], tags: { highway: "primary" } },
    { id: 102, refs: [7, 6, 3, 8], tags: { highway: "residential" } },
    { id: 103, refs: [4, 9], tags: { highway: "footway" } },
    { id: 104, refs: [5, 10], tags: { highway: "service", service: "parking_aisle" } },
    { id: 105, refs: [2, 11, 6], tags: { highway: "residential", oneway: "yes" } },
    { id: 106, refs: [20, 21], tags: { highway: "residential" } },
    { id: 107, refs: [5, 99, 4], tags: { highway: "residential" } },       // node 99 is not in the file
    { id: 108, refs: [1, 1, 2], tags: { highway: "residential" } },        // repeated node, and a duplicate of 1-2
    { id: 109, refs: [3, 9], tags: { highway: "unclassified", access: "private" } },
    { id: 110, refs: [30, 12], tags: { highway: "residential" } },
    { id: 111, refs: [40, 41], tags: { waterway: "river", name: "Ramganga &amp; Co" } }
];

function xml(nodes: N[], ways: Way[], bounds = true): string {
    const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<osm version="0.6">'];
    if (bounds) {
        out.push(`<bounds minlat="${lat(-150)}" minlon="${lon(-50)}" maxlat="${lat(250)}" maxlon="${lon(1200)}"/>`);
    }
    for (const [id, x, y] of nodes) out.push(`<node id="${id}" lat="${lat(y)}" lon="${lon(x)}"/>`);
    for (const w of ways) {
        out.push(`<way id="${w.id}">`);
        for (const r of w.refs) out.push(`<nd ref="${r}"/>`);
        for (const [k, v] of Object.entries(w.tags)) out.push(`<tag k="${k}" v="${v}"/>`);
        out.push("</way>");
    }
    out.push("</osm>");
    return out.join("\n");
}

const OPTIONS = { sourceName: "fixture.osm", sourceSha256: "0".repeat(64) };
const convert = (text: string) => convertOsm(parseOsm(text), OPTIONS);

describe("parseOsm", () => {
    it("reads nodes, ways, bounds and tags, decoding entities and both quote styles", () => {
        const data = parseOsm(
            `<osm><bounds minlat='1' minlon='2' maxlat='3' maxlon='4'/>` +
            `<node id="1" lat="1.5" lon="2.5"><tag k="amenity" v="x"/></node>` +
            `<node id='2' lat='1.6' lon='2.6'/>` +
            `<way id="9"><nd ref="1"/><nd ref="2"/><tag k="name" v="A &amp; B &quot;c&quot; &#169;"/></way>` +
            `<relation id="5"><member type="way" ref="9" role=""/></relation></osm>`
        );
        expect(data.bounds).toEqual({ minLat: 1, minLon: 2, maxLat: 3, maxLon: 4 });
        expect([...data.nodes.keys()]).toEqual([1, 2]);
        expect(data.ways).toHaveLength(1);
        expect(data.ways[0]!.refs).toEqual([1, 2]);
        expect(data.ways[0]!.tags["name"]).toBe('A & B "c" ©');
        expect(data.relationCount).toBe(1);
        expect(data.problems).toEqual([]);
    });

    it("ignores tags that belong to nodes, and skips deleted and malformed elements", () => {
        const data = parseOsm(
            `<osm><node id="1" lat="1" lon="1"><tag k="highway" v="primary"/></node>` +
            `<node id="2" lat="x" lon="1"/><node id="3" lat="1" lon="1" action="delete"/>` +
            `<node id="1" lat="9" lon="9"/>` +
            `<way id="7" action="delete"><nd ref="1"/></way><way id="8"><nd ref="1"/><nd ref="zz"/></way></osm>`
        );
        expect([...data.nodes.keys()]).toEqual([1]);
        expect(data.nodes.get(1)!.lat).toBe(1);
        expect(data.ways.map((w) => w.id)).toEqual([8]);
        expect(data.ways[0]!.refs).toEqual([1]);
        expect(data.ways[0]!.tags).toEqual({});
        expect(data.problems.length).toBe(3); // a bad node, a repeated node, a bad node reference
    });
});

describe("classifyWay and onewayOf", () => {
    it("accepts roads a scooter can use and rejects paths, parking aisles and private roads", () => {
        expect(classifyWay({ highway: "residential" })).toEqual({ ok: true, major: false });
        expect(classifyWay({ highway: "primary" })).toEqual({ ok: true, major: true });
        expect(classifyWay({ highway: "service" })).toEqual({ ok: true, major: false });
        for (const tags of [
            { highway: "footway" }, { highway: "steps" }, { highway: "cycleway" }, { highway: "track" },
            { highway: "service", service: "parking_aisle" }, { highway: "service", service: "driveway" },
            { highway: "residential", access: "private" }, { highway: "residential", motor_vehicle: "no" },
            { highway: "residential", area: "yes" }, {}
        ]) expect(classifyWay(tags).ok).toBe(false);
    });

    it("lets an explicit motorcycle tag override a general access restriction", () => {
        expect(classifyWay({ highway: "residential", access: "private", motorcycle: "yes" }).ok).toBe(true);
        expect(classifyWay({ highway: "residential", motorcycle: "no" }).ok).toBe(false);
    });

    it("reads one-way tags, roundabouts and reversed ways", () => {
        expect(onewayOf({ oneway: "yes" })).toBe("forward");
        expect(onewayOf({ oneway: "-1" })).toBe("reverse");
        expect(onewayOf({ oneway: "no", junction: "roundabout" })).toBe("none");
        expect(onewayOf({ junction: "roundabout" })).toBe("forward");
        expect(onewayOf({ highway: "motorway" })).toBe("forward");
        expect(onewayOf({ highway: "residential" })).toBe("none");
    });
});

describe("convertOsm on the fixture", () => {
    const result = convert(xml(NODES, WAYS));
    const { document: doc, stats } = result;

    it("keeps only usable roads and reports why the others were left out", () => {
        expect(stats.highwayWays).toBe(10);
        expect(stats.includedWays).toBe(7);
        expect(stats.excludedReasons).toEqual({
            "highway=footway": 1, "service=parking_aisle": 1, "no public access": 1
        });
        expect(stats.missingNodeRefs).toBe(1);
        expect(stats.mergedNodes).toBe(1); // node 30 merged into node 4
    });

    it("builds a valid, connected network that the engine accepts", () => {
        expect(validateNetwork(doc.network)).toEqual([]);
        expect(isConnected(doc.network)).toBe(true);
        expect(doc.network.nodes).toHaveLength(10);
        expect(doc.network.edges).toHaveLength(10);
        expect(stats.intersections).toBe(4); // nodes 2, 3, 4 and 6
        expect(stats.deadEnds).toBe(5);
    });

    it("splits at shared nodes, keeps geometry in metres, and marks main roads", () => {
        expect(stats.majorEdges).toBe(4);
        expect(stats.keptLengthM).toBeGreaterThan(995);
        expect(stats.keptLengthM).toBeLessThan(1005);
        for (const e of doc.network.edges) {
            expect(e.length).toBeGreaterThan(98);
            expect(e.length).toBeLessThan(102);
        }
    });

    it("reports the connected components and what was discarded", () => {
        expect(stats.components).toHaveLength(2);
        expect(stats.components[0]).toMatchObject({ nodes: 10, edges: 10, kept: true });
        expect(stats.components[1]).toMatchObject({ nodes: 2, edges: 1, kept: false });
        expect(stats.discardedLengthM).toBeGreaterThan(98);
        expect(stats.discardedLengthM).toBeLessThan(102);
    });

    it("routes along the real geometry, and the island is unreachable because it was dropped", () => {
        const first = doc.network.nodes[0]!; // OSM node 1
        const last = doc.network.nodes[4]!; // OSM node 5
        const d = networkDistance(doc.network, first, last);
        expect(d).toBeGreaterThan(398);
        expect(d).toBeLessThan(402);
    });

    it("preserves one-way streets in the metadata without using them for routing", () => {
        expect(stats.onewayEdges).toBe(2);
        // OSM ids ascending: 1,2,3,4,5,6,7,8,11,12 become 0..9, so node 11 is 8 and node 6 is 5.
        expect(doc.oneway).toEqual([
            { a: 1, b: 8, direction: "a->b" },  // 2 -> 11
            { a: 5, b: 8, direction: "b->a" }   // 11 -> 6
        ]);
        expect(doc.meta.oneWayHandling).toContain("two-way");
    });

    it("shifts the world to start at (0, 0) with a margin, and gives its geographic rectangle", () => {
        const xs = doc.network.nodes.map((n) => n.x);
        const ys = doc.network.nodes.map((n) => n.y);
        expect(Math.min(...xs)).toBeCloseTo(20, 1);
        expect(Math.min(...ys)).toBeCloseTo(20, 1);
        expect(doc.meta.world.width).toBeCloseTo(440, 0);
        expect(doc.meta.world.height).toBeCloseTo(340, 0);
        expect(doc.meta.world.north).toBeGreaterThan(doc.meta.world.south);
        expect(doc.meta.world.east).toBeGreaterThan(doc.meta.world.west);
        expect(doc.meta.metresPerDegree.lat).toBe(111320);
        expect(doc.meta.units).toBe("metres");
    });

    it("keeps the river in the same coordinates, as a barrier, with its decoded name", () => {
        expect(doc.water).toHaveLength(1);
        const river = doc.water[0]!;
        expect(river).toMatchObject({ kind: "river", barrier: true, name: "Ramganga & Co" });
        // the river is 50 m north of node 1, which is 20 m from the top edge of the world minus the 200 m span
        expect(river.points[0]![1]).toBeCloseTo(20 + 200 - 50, 0);
        expect(river.points[1]![0] - river.points[0]![0]).toBeCloseTo(400, 0);
    });

    it("carries the attribution and the hash of its source", () => {
        expect(doc.meta.attribution).toContain("OpenStreetMap");
        expect(doc.meta.attribution).toContain("ODbL");
        expect(doc.meta.sourceSha256).toBe("0".repeat(64));
        expect(result.report).toContain("OSM CONVERSION REPORT");
        expect(result.report).toContain("2 component(s)");
    });
});

describe("determinism and robustness", () => {
    it("gives identical output however the file orders its elements", () => {
        const a = convert(xml(NODES, WAYS));
        const b = convert(xml([...NODES].reverse(), [...WAYS].reverse()));
        expect(b.document).toEqual(a.document);
        expect(b.report).toEqual(a.report);
    });

    it("works without a bounds element, using the extent of the nodes", () => {
        const r = convert(xml(NODES, WAYS, false));
        expect(r.document.network.nodes).toHaveLength(10);
        expect(validateNetwork(r.document.network)).toEqual([]);
    });

    it("keeps the larger component by road length, not by its position in the file", () => {
        const r = convert(xml(NODES, [...WAYS, { id: 112, refs: [20, 21, 20], tags: { highway: "residential" } }]));
        expect(r.stats.components[0]!.kept).toBe(true);
        expect(r.document.network.nodes).toHaveLength(10);
    });

    it("treats a road that two ways describe in opposite directions as two-way", () => {
        const ways: Way[] = [
            { id: 1, refs: [1, 2], tags: { highway: "residential", oneway: "yes" } },
            { id: 2, refs: [2, 1], tags: { highway: "residential", oneway: "yes" } }
        ];
        const r = convert(xml(NODES, ways));
        expect(r.stats.onewayConflicts).toBe(1);
        expect(r.document.oneway).toEqual([]);
    });

    it("refuses a file with no drivable roads", () => {
        expect(() => convert(xml(NODES, [WAYS[2]!]))).toThrow(/no drivable roads/);
        expect(() => convertOsm(parseOsm("<osm></osm>"), OPTIONS)).toThrow();
    });
});
