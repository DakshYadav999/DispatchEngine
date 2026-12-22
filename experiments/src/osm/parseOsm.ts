export type OsmBounds = { minLat: number; minLon: number; maxLat: number; maxLon: number };
export type OsmNode = { id: number; lat: number; lon: number };
export type OsmWay = { id: number; refs: number[]; tags: Record<string, string> };

export type OsmData = {
    bounds: OsmBounds | null;
    nodes: Map<number, OsmNode>;
    ways: OsmWay[];
    nodeElements: number; // node elements seen in the file
    relationCount: number;
    problems: string[]; // malformed or duplicated elements that were skipped
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function codePoint(n: number, whole: string): string {
    try {
        return String.fromCodePoint(n);
    } catch {
        return whole;
    }
}

function decode(text: string): string {
    return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, body: string) => {
        if (body.startsWith("#x")) return codePoint(parseInt(body.slice(2), 16), whole);
        if (body.startsWith("#")) return codePoint(parseInt(body.slice(1), 10), whole);
        return ENTITIES[body] ?? whole;
    });
}

function attributes(text: string): Record<string, string> {
    const out: Record<string, string> = {};
    const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
        out[m[1]!] = decode(m[2] ?? m[3] ?? "");
    }
    return out;
}

// A small reader for the OSM XML that openstreetmap.org's Export button produces. It understands nodes,
// ways, bounds and tags, which is all the converter needs, and it skips elements marked as deleted.
export function parseOsm(xml: string): OsmData {
    const data: OsmData = {
        bounds: null,
        nodes: new Map(),
        ways: [],
        nodeElements: 0,
        relationCount: 0,
        problems: []
    };
    const wayIds = new Set<number>();
    let context: "node" | "way" | "relation" | null = null;
    let way: OsmWay | null = null;
    let deleted = false;

    const finishWay = (): void => {
        if (way !== null && !deleted) {
            if (wayIds.has(way.id)) data.problems.push(`way ${way.id} appears twice; the first one is kept`);
            else {
                wayIds.add(way.id);
                data.ways.push(way);
            }
        }
        way = null;
        context = null;
        deleted = false;
    };

    const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g;
    for (let m = tagRe.exec(xml); m !== null; m = tagRe.exec(xml)) {
        const closing = m[1] === "/";
        const name = m[2]!;
        const selfClosing = m[4] === "/";

        if (closing) {
            if (name === "way" && context === "way") finishWay();
            else if (name === context) {
                context = null;
                deleted = false;
            }
            continue;
        }

        const a = attributes(m[3] ?? "");
        switch (name) {
            case "bounds": {
                const b = {
                    minLat: Number(a["minlat"]), minLon: Number(a["minlon"]),
                    maxLat: Number(a["maxlat"]), maxLon: Number(a["maxlon"])
                };
                if (Object.values(b).every(Number.isFinite)) data.bounds = b;
                else data.problems.push("the bounds element has bad numbers and was ignored");
                break;
            }
            case "node": {
                data.nodeElements += 1;
                const id = Number(a["id"]);
                const lat = Number(a["lat"]);
                const lon = Number(a["lon"]);
                const isDeleted = a["action"] === "delete";
                if (!isDeleted) {
                    if (!Number.isInteger(id) || !Number.isFinite(lat) || !Number.isFinite(lon)) {
                        data.problems.push(`a node has bad attributes (id=${a["id"]})`);
                    } else if (data.nodes.has(id)) {
                        data.problems.push(`node ${id} appears twice; the first one is kept`);
                    } else {
                        data.nodes.set(id, { id, lat, lon });
                    }
                }
                context = selfClosing ? null : "node";
                break;
            }
            case "way": {
                const id = Number(a["id"]);
                if (!Number.isInteger(id)) data.problems.push(`a way has a bad id (${a["id"]})`);
                way = { id, refs: [], tags: {} };
                deleted = a["action"] === "delete" || !Number.isInteger(id);
                context = "way";
                if (selfClosing) finishWay();
                break;
            }
            case "relation":
                data.relationCount += 1;
                context = selfClosing ? null : "relation";
                break;
            case "nd":
                if (context === "way" && way !== null) {
                    const ref = Number(a["ref"]);
                    if (Number.isInteger(ref)) way.refs.push(ref);
                    else data.problems.push(`way ${way.id} has a bad node reference (${a["ref"]})`);
                }
                break;
            case "tag":
                if (context === "way" && way !== null && a["k"] !== undefined) way.tags[a["k"]] = a["v"] ?? "";
                break;
            default:
                break;
        }
    }
    return data;
}
