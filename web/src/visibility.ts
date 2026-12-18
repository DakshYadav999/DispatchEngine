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