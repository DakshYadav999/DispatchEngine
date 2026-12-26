import type { Order, SimulationState } from "@dispatchlab/engine";

export type KitchenOrder = {
    id: string;
    preparation: "preparing" | "ready" | "picked up" | "delivered" | "cancelled" | "upcoming";
    remaining: number | null;
    driverId: string | null;
    driverWaiting: boolean;
};

// Readiness is the same timestamp checked by advanceDeliveries. No wall clock is involved.
export function kitchenOrder(order: Order, time: number): KitchenOrder {
    const preparation = order.status === "cancelled" ? "cancelled" :
        order.status === "delivered" ? "delivered" :
        order.createdAt > time ? "upcoming" :
        order.status === "picked_up" ? "picked up" :
        order.readyAt !== undefined && order.readyAt > time ? "preparing" : "ready";
    return {
        id: order.id, preparation,
        remaining: preparation === "preparing" ? order.readyAt! - time : null,
        driverId: order.driverId ?? null,
        driverWaiting: order.status === "assigned" && order.arrivedAtPickupAt !== undefined
    };
}

export function restaurantKitchen(state: SimulationState, id: string) {
    const legacy = state.orders.find(o => o.id === id);
    const orders = state.orders.filter(o => o.createdAt <= state.time &&
        o.status !== "delivered" && o.status !== "cancelled" &&
        (o.restaurantId ? o.restaurantId === id : legacy !== undefined &&
            o.pickup.x === legacy.pickup.x && o.pickup.y === legacy.pickup.y))
        .map(o => kitchenOrder(o, state.time));
    return {
        orders,
        preparing: orders.filter(o => o.preparation === "preparing"),
        ready: orders.filter(o => o.preparation === "ready"),
        collected: orders.filter(o => o.preparation === "picked up")
    };
}

// A driver drawn over a kitchen must still provide access to that kitchen.
export function waitingDriverRestaurant(state: SimulationState, driverId: string): string | null {
    const order = state.orders.find(o => o.driverId === driverId && o.status === "assigned" &&
        o.arrivedAtPickupAt !== undefined && o.createdAt <= state.time);
    return order ? order.restaurantId ?? order.id : null;
}

export function preparationLabel(order: KitchenOrder): string {
    switch (order.preparation) {
        case "preparing": return "Preparing";
        case "ready": return "Ready · waiting for pickup";
        case "picked up": return "Picked up · out for delivery";
        case "delivered": return "Delivered";
        case "cancelled": return "Cancelled";
        case "upcoming": return "Upcoming";
    }
}
