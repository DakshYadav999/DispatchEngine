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
    const readyRestaurants = new Set<string>();
    const activeCustomers = new Set<string>();
    const deliveringCustomers = new Set<string>();
    for (const o of active) {
        if (o.restaurantId && showsRestaurant(o) && (o.readyAt === undefined || o.readyAt <= state.time))
            readyRestaurants.add(o.restaurantId);
        if (o.customerId) {
            activeCustomers.add(o.customerId);
            if (o.status === "picked_up") deliveringCustomers.add(o.customerId);
        }
    }
    const restaurants = state.restaurants?.map(r => ({
        id: r.id, location: r.location, ready: readyRestaurants.has(r.id)
    })) ?? restaurantsToShow(state).map(o => ({
        id: o.id, location: o.pickup, ready: o.readyAt === undefined || o.readyAt <= state.time
    }));
    const customers = state.customers?.filter(c => all || activeCustomers.has(c.id)).map(c => ({
        id: c.id, location: c.location, delivering: deliveringCustomers.has(c.id)
    })) ?? customersToShow(state).map(o => ({
        id: o.id, location: o.dropoff, delivering: o.status === "picked_up"
    }));
    return { restaurants, customers };
}
