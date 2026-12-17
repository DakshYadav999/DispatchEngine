import { distance, networkDistance, type Point, type SimulationState } from "@dispatchlab/engine";

export type DriverPhase =
    | "idle"
    | "offline"
    | "busy"
    | "to restaurant"
    | "waiting at restaurant"
    | "to customer";

export type DriverInfo = {
    id: string;
    phase: DriverPhase;
    location: Point;
    orderId: string | null;
    etaTicks: number | null;    // ticks until the driver reaches the current target
    foodReadyIn: number | null; // ticks until the food is ready (only while waiting)
    idleFor: number | null;     // ticks since the last delivery (only while idle)
    deliveriesDone: number;
};

export function describeDriver(
    state: SimulationState,
    driverId: string,
    speed: number
): DriverInfo | null {
    if (!(speed > 0)) throw new RangeError(`speed must be > 0, got ${speed}`);

        const network = state.network;
    // Remaining road length when a route is planned, otherwise the world's distance.
    const travel = (d: { location: Point; route?: Point[] }, target: Point): number => {
        if (d.route !== undefined) {
            let total = 0;
            let previous = d.location;
            for (const p of d.route) {
                total += distance(previous, p);
                previous = p;
            }
            return total;
        }
        return network === undefined
            ? distance(d.location, target)
            : networkDistance(network, d.location, target);
    };

    const driver = state.drivers.find((d) => d.id === driverId);
    if (driver === undefined) return null;

    const location = { x: driver.location.x, y: driver.location.y };
    const deliveriesDone = state.orders.filter(
        (o) => o.driverId === driverId && o.status === "delivered"
    ).length;
    const active = state.orders.find(
        (o) => o.driverId === driverId && (o.status === "assigned" || o.status === "picked_up")
    );

    if (active === undefined) {
        const phase: DriverPhase =
            driver.status === "idle" ? "idle" : driver.status === "offline" ? "offline" : "busy";
        return {
            id: driver.id,
            phase,
            location,
            orderId: null,
            etaTicks: null,
            foodReadyIn: null,
            idleFor: driver.status === "idle" ? Math.max(0, state.time - (driver.idleSince ?? 0)) : null,
            deliveriesDone
        };
    }

    if (active.status === "picked_up") {
        return {
            id: driver.id,
            phase: "to customer",
            location,
            orderId: active.id,
            etaTicks: Math.ceil(travel(driver, active.dropoff) / speed),
            foodReadyIn: null,
            idleFor: null,
            deliveriesDone
        };
    }

    if (active.arrivedAtPickupAt !== undefined) {
        return {
            id: driver.id,
            phase: "waiting at restaurant",
            location,
            orderId: active.id,
            etaTicks: 0,
            foodReadyIn: active.readyAt === undefined ? 0 : Math.max(0, active.readyAt - state.time),
            idleFor: null,
            deliveriesDone
        };
    }

    return {
        id: driver.id,
        phase: "to restaurant",
        location,
        orderId: active.id,
        etaTicks: Math.ceil(travel(driver, active.pickup) / speed),
        foodReadyIn: null,
        idleFor: null,
        deliveriesDone
    };
}
