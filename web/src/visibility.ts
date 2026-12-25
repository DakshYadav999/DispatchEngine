import type { Order, SimulationState } from "@dispatchlab/engine";

// Orders that have been placed and are not finished.
export function visibleOrders(state: SimulationState): Order[] {
    return state.orders.filter(
        (o) => o.createdAt <= state.time && o.status !== "delivered" && o.status !== "cancelled"
    );
}

// A restaurant marker is shown until the food has been collected.
export function showsRestaurant(o: Order): boolean {
    return o.status === "created" || o.status === "assigned";
}

export function restaurantsToShow(state: SimulationState): Order[] {
    return visibleOrders(state).filter(showsRestaurant);
}

// A customer's home is shown until the order is delivered.
export function customersToShow(state: SimulationState): Order[] {
    return visibleOrders(state);
}

// Locations are independent of orders, so an unused restaurant remains selectable.
export function mapPlaces(state: SimulationState, all = false) {
    const active = visibleOrders(state);
    const restaurants = state.restaurants?.map(r => ({
        id: r.id, location: r.location,
        ready: active.some(o => o.restaurantId === r.id && showsRestaurant(o) &&
            (o.readyAt === undefined || o.readyAt <= state.time))
    })) ?? restaurantsToShow(state).map(o => ({
        id: o.id, location: o.pickup, ready: o.readyAt === undefined || o.readyAt <= state.time
    }));
    const customers = state.customers?.filter(c => all || active.some(o => o.customerId === c.id)).map(c => ({
        id: c.id, location: c.location, delivering: active.some(o => o.customerId === c.id && o.status === "picked_up")
    })) ?? customersToShow(state).map(o => ({
        id: o.id, location: o.dropoff, delivering: o.status === "picked_up"
    }));
    return { restaurants, customers };
}
