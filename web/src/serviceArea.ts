import type { LoadedWorld, Point, RoadNetwork } from "@dispatchlab/engine";

export type ServiceBounds = { minX: number; minY: number; maxX: number; maxY: number };
// Local metres, matching the residential cluster used by the original camera.
export const ASHIYANA_ZONE: ServiceBounds = { minX: 550, minY: 1800, maxX: 3350, maxY: 3550 };
export function serviceBounds(world: LoadedWorld): ServiceBounds {
    return world.id === "ashiyana" ? ASHIYANA_ZONE :
        { minX: 0, minY: 0, maxX: world.width, maxY: world.height };
}
export function insideZone(b: ServiceBounds, p: Point): boolean {
    return Number.isFinite(p.x) && Number.isFinite(p.y) &&
        p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

// Retain only complete edges inside the convex zone, then keep its largest
// connected component. The same graph is passed to simulation and drawing.
export function connectedZone(network: RoadNetwork, bounds: ServiceBounds): RoadNetwork {
    const adjacent: number[][] = network.nodes.map(() => []);
    const edges = network.edges.filter(e => insideZone(bounds, network.nodes[e.a]!) && insideZone(bounds, network.nodes[e.b]!));
    for (const e of edges) { adjacent[e.a]!.push(e.b); adjacent[e.b]!.push(e.a); }
    const seen = new Set<number>();
    let largest: number[] = [];
    for (const node of network.nodes) {
        if (!insideZone(bounds, node) || seen.has(node.id)) continue;
        const component = [node.id];
        seen.add(node.id);
        for (let i = 0; i < component.length; i++) {
            for (const next of adjacent[component[i]!]!) {
                if (!seen.has(next)) { seen.add(next); component.push(next); }
            }
        }
        if (component.length > largest.length) largest = component;
    }
    const ids = largest.sort((a, b) => a - b);
    const remap = new Map(ids.map((id, i) => [id, i]));
    return {
        nodes: ids.map((id, i) => ({ ...network.nodes[id]!, id: i })),
        edges: edges.flatMap(e => {
            const a = remap.get(e.a), b = remap.get(e.b);
            return a === undefined || b === undefined ? [] : [{ ...e, a, b }];
        })
    };
}
export function operationalWorld(world: LoadedWorld): LoadedWorld {
    if (world.id !== "ashiyana") return world;
    return { ...world, network: connectedZone(world.network, serviceBounds(world)) };
}
