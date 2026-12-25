import {
    addLinkedOrder, addScenarioPlace, nextPlaceId, withScenarioPlaces,
    crossesBarrier, networkDistance, planRoute, snapToNetwork,
    type LoadedWorld, type Point, type ScenarioSetup, type SimulationState
} from "@dispatchlab/engine";
import { insideZone, serviceBounds } from "./serviceArea";

export type Restaurant = { id: string; point: Point };
export type Placement = { point: Point; route: Point[] };
export type ManualOrder = {
    id: string; restaurantId: string; customerId: string; dropoff: Point; newCustomer: boolean;
    createdAt: number; readyAt: number; predictedReadyAt: number;
};
export type PlacementResult = { ok: true; placement: Placement } | { ok: false; message: string };

export function restaurantsIn(state: SimulationState): Restaurant[] {
    if (state.restaurants) return state.restaurants.map(r => ({ id: r.id, point: r.location }));
    const points = new Map<string, Point>();
    for (const o of state.orders) points.set(String(o.pickup.x) + "," + String(o.pickup.y), o.pickup);
    return [...points.values()].sort((a, b) => a.x - b.x || a.y - b.y)
        .map((point, i) => ({ id: "Kitchen " + (i + 1), point }));
}

export function placeLabel(id: string): string {
    const match = /^(driver|restaurant|customer|order)-(\d+)$/.exec(id);
    if (!match) return id;
    const kind = match[1]!;
    return kind[0]!.toUpperCase() + kind.slice(1) + " " + match[2]!.padStart(kind === "order" ? 3 : 2, "0");
}

export function snapPlace(world: LoadedWorld, requested: Point): { ok: true; point: Point } | { ok: false; message: string } {
    if (!insideZone(serviceBounds(world), requested)) return { ok: false, message: "Choose a location inside Ashiyana." };
    const result = snapToNetwork(world.network, requested, { maxDistance: 60, barriers: world.barriers });
    if (!result.ok) return { ok: false, message: result.message };
    if (!insideZone(serviceBounds(world), result.point)) return { ok: false, message: "The road is outside the active zone." };
    return { ok: true, point: result.point };
}

export function appendManualOrder(initial: ScenarioSetup, order: ManualOrder): ScenarioSetup {
    let state = initial;
    if (order.newCustomer) {
        if (nextPlaceId("customer", state.customers) !== order.customerId) throw new Error("Customer identity changed.");
        state = addScenarioPlace(state, "customer", order.dropoff);
    }
    const customer = state.customers.find(c => c.id === order.customerId);
    if (!customer || customer.location.x !== order.dropoff.x || customer.location.y !== order.dropoff.y)
        throw new Error("Customer location changed. Select the destination again.");
    if (nextPlaceId("order", state.orders) !== order.id) throw new Error("Order identity changed.");
    return addLinkedOrder(state, order);
}

export function setupOf(state: SimulationState): ScenarioSetup {
    return state.restaurants && state.customers ? state as ScenarioSetup : withScenarioPlaces(state);
}

export function validatePlacement(world: LoadedWorld, pickup: Point, requested: Point): PlacementResult {
    const zone = serviceBounds(world);
    if (!insideZone(zone, requested)) return { ok: false, message: "Choose a destination inside the service area." };
    const snap = snapToNetwork(world.network, requested, { maxDistance: 60, barriers: world.barriers });
    if (!snap.ok) return { ok: false, message: snap.message };
    if (snap.point.x === pickup.x && snap.point.y === pickup.y)
        return { ok: false, message: "Choose a destination different from the restaurant." };
    // The engine routes between nodes. Prefer the closest reachable node, with stable ID tie breaks.
    const candidates = world.network.nodes.filter(n => insideZone(zone, n) &&
        Math.hypot(n.x - requested.x, n.y - requested.y) <= 60 &&
        !crossesBarrier(requested, n, world.barriers))
        .sort((a, b) => Math.hypot(a.x - requested.x, a.y - requested.y) -
            Math.hypot(b.x - requested.x, b.y - requested.y) || a.id - b.id);
    const point = candidates.find(n => (n.x !== pickup.x || n.y !== pickup.y) &&
        Number.isFinite(networkDistance(world.network, pickup, n)));
    if (!point) return { ok: false, message: "No different, reachable road node is within 60 m." };
    const destination = { x: point.x, y: point.y };
    try {
        return { ok: true, placement: { point: destination, route: [pickup, ...planRoute(world.network, pickup, destination)] } };
    } catch {
        return { ok: false, message: "No road route connects this restaurant and destination." };
    }
}
