import { addDriver, addOrder, createEmptyState } from "./builders.js";
import type { Point } from "./geometry.js";
import { networkDistance, routerFor, type RoadNetwork } from "./roads.js";
import { createRng } from "./random.js";
import type { ScenarioPlace, SimulationState } from "./types.js";

export const SCENARIO_LIMITS = { drivers: 20, restaurants: 15, orders: 100 } as const;
export type ScenarioSetup = SimulationState & { restaurants: ScenarioPlace[]; customers: ScenarioPlace[] };
export type PlaceKind = "driver" | "restaurant" | "customer";

export function placeId(kind: PlaceKind | "order", n: number): string {
    return kind + "-" + (kind === "order" || kind === "driver" ? String(n) : String(n).padStart(2, "0"));
}
export function nextPlaceId(kind: PlaceKind | "order", items: readonly { id: string }[]): string {
    let n = 1;
    while (items.some(item => item.id === placeId(kind, n))) n++;
    return placeId(kind, n);
}
export function createCustomScenario(network: RoadNetwork): ScenarioSetup {
    return { ...createEmptyState(), network, restaurants: [], customers: [] };
}

// Give generated locations stable identities without changing any generated coordinates or times.
export function withScenarioPlaces(state: SimulationState): ScenarioSetup {
    const unique = new Map<string, Point>();
    for (const o of state.orders) unique.set(o.pickup.x + "," + o.pickup.y, o.pickup);
    const restaurants = [...unique.values()].sort((a, b) => a.x - b.x || a.y - b.y)
        .map((location, i) => ({ id: placeId("restaurant", i + 1), location }));
    const customers = state.orders.map((o, i) => ({ id: placeId("customer", i + 1), location: o.dropoff }));
    const byPoint = new Map(restaurants.map(r => [r.location.x + "," + r.location.y, r.id]));
    return { ...state, restaurants, customers, orders: state.orders.map((o, i) => ({
        ...o, restaurantId: byPoint.get(o.pickup.x + "," + o.pickup.y)!, customerId: customers[i]!.id
    })) };
}

function assertEditable(state: SimulationState): void {
    if (state.time !== 0 || state.drivers.some(d => d.status !== "idle") ||
        state.orders.some(o => o.status !== "created")) throw new Error("Edit the initial scenario before playback.");
}
function assertRoadNode(state: SimulationState, p: Point): void {
    if (!state.network || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !state.network.nodes.length)
        throw new Error("Choose a valid road location.");
    const node = state.network.nodes[routerFor(state.network).nearestNode(p)]!;
    if (node.x !== p.x || node.y !== p.y) throw new Error("Location must be on a road node.");
    if (!state.network.edges.some(e => e.a === node.id || e.b === node.id))
        throw new Error("Choose a connected road node.");
    const anchor = state.drivers[0]?.location ?? state.restaurants?.[0]?.location ?? state.customers?.[0]?.location;
    if (anchor && !Number.isFinite(networkDistance(state.network, anchor, p)))
        throw new Error("This road is disconnected from the scenario.");
}
export function addScenarioPlace(state: ScenarioSetup, kind: PlaceKind, location: Point): ScenarioSetup {
    assertEditable(state);
    assertRoadNode(state, location);
    const items = kind === "driver" ? state.drivers : kind === "restaurant" ? state.restaurants : state.customers;
    const limit = kind === "driver" ? SCENARIO_LIMITS.drivers :
        kind === "restaurant" ? SCENARIO_LIMITS.restaurants : SCENARIO_LIMITS.orders;
    if (items.length >= limit) throw new Error(kind + " limit reached (" + limit + ").");
    const id = nextPlaceId(kind, items);
    if (kind === "driver") return { ...state, ...addDriver(state, { id, location }) };
    const place = { id, location: { ...location } };
    return kind === "restaurant" ? { ...state, restaurants: [...state.restaurants, place] } :
        { ...state, customers: [...state.customers, place] };
}
export function moveScenarioPlace(state: ScenarioSetup, kind: PlaceKind, id: string, location: Point): ScenarioSetup {
    assertEditable(state);
    assertRoadNode(state, location);
    const items = kind === "driver" ? state.drivers : kind === "restaurant" ? state.restaurants : state.customers;
    if (!items.some(p => p.id === id)) throw new Error("Unknown " + kind + ".");
    if (state.orders.some(o => (kind === "restaurant" && o.restaurantId === id &&
        o.dropoff.x === location.x && o.dropoff.y === location.y) ||
        (kind === "customer" && o.customerId === id && o.pickup.x === location.x && o.pickup.y === location.y)))
        throw new Error("Restaurant and customer must have different locations.");
    if (kind === "driver") return { ...state, drivers: state.drivers.map(d => d.id === id ? { ...d, location } : d) };
    const moved = (p: ScenarioPlace) => p.id === id ? { ...p, location: { ...location } } : p;
    return kind === "restaurant"
        ? { ...state, restaurants: state.restaurants.map(moved), orders: state.orders.map(o => o.restaurantId === id ? { ...o, pickup: { ...location } } : o) }
        : { ...state, customers: state.customers.map(moved), orders: state.orders.map(o => o.customerId === id ? { ...o, dropoff: { ...location } } : o) };
}
export function addLinkedOrder(state: ScenarioSetup, input: {
    restaurantId: string; customerId: string; createdAt?: number; readyAt?: number; predictedReadyAt?: number;
}): ScenarioSetup {
    if (state.orders.length >= SCENARIO_LIMITS.orders) throw new Error("Order limit reached (" + SCENARIO_LIMITS.orders + ").");
    if (!state.drivers.length) throw new Error("Add at least one driver before creating an order.");
    const restaurant = state.restaurants.find(r => r.id === input.restaurantId);
    const customer = state.customers.find(c => c.id === input.customerId);
    if (!restaurant || !customer) throw new Error("Choose an existing restaurant and customer.");
    assertRoadNode(state, restaurant.location);
    assertRoadNode(state, customer.location);
    if (!Number.isFinite(networkDistance(state.network!, restaurant.location, customer.location)))
        throw new Error("No connected road route joins these locations.");
    if (restaurant.location.x === customer.location.x && restaurant.location.y === customer.location.y)
        throw new Error("Choose a customer away from the restaurant.");
    const id = nextPlaceId("order", state.orders);
    const next = addOrder(state, { id, pickup: restaurant.location, dropoff: customer.location,
        ...(input.createdAt === undefined ? {} : { createdAt: input.createdAt }),
        ...(input.readyAt === undefined ? {} : { readyAt: input.readyAt }),
        ...(input.predictedReadyAt === undefined ? {} : { predictedReadyAt: input.predictedReadyAt }) });
    return { ...state, ...next, orders: next.orders.map(o => o.id === id ?
        { ...o, restaurantId: restaurant.id, customerId: customer.id } : o) };
}

// Build a repeatable delivery workload from the locations placed on the map.
export function scheduleCustomDeliveries(layout: ScenarioSetup, seed: number): ScenarioSetup {
    assertEditable(layout);
    if (!layout.drivers.length || !layout.restaurants.length || !layout.customers.length)
        throw new Error("Place at least one driver, restaurant and customer before starting.");
    const rng = createRng(seed);
    let state = layout;
    for (const customer of layout.customers) {
        if (state.orders.some(o => o.customerId === customer.id)) continue;
        const candidates = layout.restaurants.map(r => ({
            restaurant: r, distance: networkDistance(layout.network!, r.location, customer.location)
        })).filter(r => Number.isFinite(r.distance) && r.distance > 0)
            .sort((a, b) => a.distance - b.distance || a.restaurant.id.localeCompare(b.restaurant.id));
        const restaurant = candidates[0]?.restaurant;
        if (!restaurant) throw new Error("Customer " + customer.id + " needs a different reachable restaurant location.");
        const createdAt = state.orders.length === 0 ? 0 : Math.floor(rng() * 4) + state.orders.length * 3;
        const prep = 5 + Math.floor(rng() * 21);
        state = addLinkedOrder(state, { restaurantId: restaurant.id, customerId: customer.id,
            createdAt, readyAt: createdAt + prep, predictedReadyAt: createdAt + prep });
    }
    return state;
}
