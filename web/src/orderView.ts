import { distance, networkDistance, type SimulationState } from "@dispatchlab/engine";
import { kitchenOrder } from "./kitchenView";

export type OrderStage =
    | "upcoming"
    | "waiting for a driver"
    | "driver heading to restaurant"
    | "driver waiting for food"
    | "on the way to customer"
    | "delivered"
    | "cancelled";

export type LifecycleRow = { label: string; tick: number };

export type OrderInfo = {
    id: string;
    stage: OrderStage;
    kitchen: "none" | "cooking" | "ready";
    driverId: string | null;
    predictedReadyAt: number | null; // what the dispatcher believed
    readyAt: number | null; // the true ready time: shown in the replay, hidden from strategies
    readyIn: number | null; // ticks until the food is ready, while cooking
    readyFor: number | null; // ticks the food has been ready without being collected
    lifecycle: LifecycleRow[]; // what has happened so far, in time order
    waitedForDriver: number | null;
    driverWait: number | null; // the driver stood at the restaurant waiting for food
    foodWait: number | null; // the food sat ready, waiting to be collected
    deliveryTime: number | null;
};

const difference = (a: number | undefined, b: number | undefined): number | null =>
    a === undefined || b === undefined ? null : a - b;

export function orderRouteSummary(state: SimulationState, id: string): { target: string; distance: number } | null {
    const order = state.orders.find(o => o.id === id);
    if (!order || (order.status !== "assigned" && order.status !== "picked_up")) return null;
    const driver = state.drivers.find(d => d.id === order.driverId);
    if (!driver) return null;
    const target = order.status === "assigned" ? order.pickup : order.dropoff;
    let previous = driver.location;
    let length = 0;
    if (driver.route) {
        for (const point of driver.route) { length += distance(previous, point); previous = point; }
    } else length = state.network ? networkDistance(state.network, previous, target) : distance(previous, target);
    return Number.isFinite(length) ? { target: order.status === "assigned" ? "Restaurant" : "Customer", distance: length } : null;
}

export function describeOrder(state: SimulationState, orderId: string): OrderInfo | null {
    const o = state.orders.find((x) => x.id === orderId);
    if (o === undefined) return null;
    const time = state.time;

    let stage: OrderStage;
    if (o.status === "cancelled") stage = "cancelled";
    else if (o.status === "delivered") stage = "delivered";
    else if (o.createdAt > time) stage = "upcoming";
    else if (o.status === "picked_up") stage = "on the way to customer";
    else if (o.status === "assigned") {
        stage = o.arrivedAtPickupAt === undefined ? "driver heading to restaurant" : "driver waiting for food";
    } else stage = "waiting for a driver";

    const readyAt = o.readyAt ?? null;
    const preparation = kitchenOrder(o, time);
    const kitchen = readyAt === null ? "none" : preparation.preparation === "preparing" ? "cooking" : "ready";

    const lifecycle: LifecycleRow[] = [];
    if (o.createdAt <= time) lifecycle.push({ label: "Placed", tick: o.createdAt });
    if (readyAt !== null && readyAt <= time) lifecycle.push({ label: "Food ready", tick: readyAt });
    if (o.assignedAt !== undefined) lifecycle.push({ label: "Driver assigned", tick: o.assignedAt });
    if (o.arrivedAtPickupAt !== undefined) {
        lifecycle.push({ label: "Driver at restaurant", tick: o.arrivedAtPickupAt });
    }
    if (o.pickedUpAt !== undefined) lifecycle.push({ label: "Picked up", tick: o.pickedUpAt });
    if (o.deliveredAt !== undefined) lifecycle.push({ label: "Delivered", tick: o.deliveredAt });
    lifecycle.sort((a, b) => a.tick - b.tick); // stable, so events in the same tick keep this order

    return {
        id: o.id,
        stage,
        kitchen,
        driverId: o.driverId ?? null,
        predictedReadyAt: o.predictedReadyAt ?? null,
        readyAt,
        readyIn: preparation.remaining,
        readyFor:
            readyAt !== null && readyAt <= time && o.pickedUpAt === undefined ? time - readyAt : null,
        lifecycle,
        waitedForDriver: difference(o.assignedAt, o.createdAt),
        driverWait: difference(o.pickedUpAt, o.arrivedAtPickupAt),
        foodWait: o.pickedUpAt !== undefined && readyAt !== null ? o.pickedUpAt - readyAt : null,
        deliveryTime: difference(o.deliveredAt, o.createdAt)
    };
}
