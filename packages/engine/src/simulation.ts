import { nearestDriverStrategy, type AssignmentStrategy } from "./assignment.js";
import { moveAlong, moveToward, type Point } from "./geometry.js";
import { networkDistance, networkPath, type RoadNetwork } from "./roads.js";
import type { Driver, Order, SimulationState } from "./types.js";
export function tick(
    state: SimulationState,
    driverSpeed: number = 1,
    strategy: AssignmentStrategy = nearestDriverStrategy
): SimulationState {
    const assignedState = assignOrders(state, strategy, driverSpeed);
    const movedState = advanceDeliveries(assignedState, driverSpeed);

    return {
        ...movedState,
        time: state.time + 1
    };
}

// Strategies must never see the true ready time, only the prediction.
function hideTruth(order: Order): Order {
    const visible: Order = { ...order };
    delete visible.readyAt;
    return visible;
}

// What the platform has learned so far: how wrong its predictions were for orders already
// picked up. Assumes the true ready time becomes known once an order is picked up
// (for example through a "food ready" signal from the restaurant).
function observedPredictionErrors(state: SimulationState): number[] {
    return state.orders
        .filter(
            (o) =>
                o.pickedUpAt !== undefined &&
                o.readyAt !== undefined &&
                o.predictedReadyAt !== undefined
        )
        .sort((a, b) => {
            const byTime = a.pickedUpAt! - b.pickedUpAt!;
            if (byTime !== 0) return byTime;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        })
        .map((o) => o.predictedReadyAt! - o.readyAt!);
}

export function assignOrders(
    state: SimulationState,
    strategy: AssignmentStrategy = nearestDriverStrategy,
    driverSpeed: number = 1
): SimulationState {
        // On a road network, an order whose customer cannot be reached from its restaurant could never
    // be delivered, so it is never assigned. It stays "created" and counts as unassigned.
    const deliverable = (o: Order): boolean =>
        state.network === undefined ||
        Number.isFinite(networkDistance(state.network, o.pickup, o.dropoff));
    const waiting = state.orders.filter(
        (o) => o.status === "created" && o.createdAt <= state.time && deliverable(o)
    );
    const idle = state.drivers.filter((d) => d.status === "idle");

    if (waiting.length === 0 || idle.length === 0) {
        return { ...state };
    }

    const network = state.network;
    const assignments = strategy(waiting.map(hideTruth), idle, state.time, {
        predictionErrors: observedPredictionErrors(state),
        speed: driverSpeed,
        ...(network === undefined
            ? {}
            : { distance: (a: Point, b: Point) => networkDistance(network, a, b) })
    });

    // Never trust a strategy: check its answer before applying it.
    const waitingIds = new Set(waiting.map((o) => o.id));
    const idleIds = new Set(idle.map((d) => d.id));
    const driverByOrder = new Map<string, string>();
    const usedDrivers = new Set<string>();

    for (const a of assignments) {
        if (!waitingIds.has(a.orderId)) {
            throw new Error(`Strategy assigned an order that is not waiting: ${a.orderId}`);
        }
        if (!idleIds.has(a.driverId)) {
            throw new Error(`Strategy assigned a driver that is not idle: ${a.driverId}`);
        }
        if (driverByOrder.has(a.orderId)) {
            throw new Error(`Strategy assigned order twice: ${a.orderId}`);
        }
        if (usedDrivers.has(a.driverId)) {
            throw new Error(`Strategy assigned driver twice: ${a.driverId}`);
        }
        driverByOrder.set(a.orderId, a.driverId);
        usedDrivers.add(a.driverId);
    }

    return {
        ...state,
        drivers: state.drivers.map((d): Driver =>
            usedDrivers.has(d.id) ? { ...d, status: "busy" } : d
        ),
        orders: state.orders.map((o): Order => {
            const driverId = driverByOrder.get(o.id);
            return driverId === undefined
                ? o
                : { ...o, status: "assigned", driverId, assignedAt: state.time };
        })
    };
}

// for...in gives array property keys as strings ("0", "1", etc.).
// for...of gives the actual array elements.
function withRoute(driver: Driver, route: Point[] | undefined): Driver {
    const { route: _previous, ...rest } = driver;
    return route === undefined ? rest : { ...rest, route };
}

// The intersections to drive through to reach `target`, ending exactly on it.
export function planRoute(network: RoadNetwork, from: Point, target: Point): Point[] {
    const path = networkPath(network, from, target);
    const last = path[path.length - 1] ?? from;
    if (last.x !== target.x || last.y !== target.y) path.push({ x: target.x, y: target.y });
    return path;
}

export function advanceDeliveries(
    state: SimulationState,
    driverSpeed: number
): SimulationState {
    const completionTime = state.time + 1;
    let workingDrivers = state.drivers;
    const updatedOrders: Order[] = [];

    for (const order of state.orders) {
        if (order.status !== "assigned" && order.status !== "picked_up") {
            updatedOrders.push(order);
            continue;
        }

        const driver = workingDrivers.find(
            (currentDriver) => currentDriver.id === order.driverId
        );
        if (!driver) {
            updatedOrders.push(order);
            continue;
        }

        const target = order.status === "assigned" ? order.pickup : order.dropoff;

        let newLocation: Point;
        let remaining: Point[] | undefined;
        if (state.network === undefined) {
            newLocation = moveToward(driver.location, target, driverSpeed);
            remaining = undefined;
        } else {
            const leg = driver.route ?? planRoute(state.network, driver.location, target);
            const moved = moveAlong(driver.location, leg, driverSpeed);
            newLocation = moved.location;
            remaining = moved.route;
        }
        const arrived =
            remaining === undefined
                ? newLocation.x === target.x && newLocation.y === target.y
                : remaining.length === 0;

        let newOrderStatus: Order["status"] = order.status;
        let newDriverStatus: Driver["status"] = driver.status;
        let timestamps: {
            arrivedAtPickupAt?: number;
            pickedUpAt?: number;
            deliveredAt?: number;
        } = {};
        let idleUpdate: { idleSince?: number } = {};

        if (order.status === "assigned" && arrived) {
            const arrivedAt = order.arrivedAtPickupAt ?? completionTime;
            const foodReady =
                order.readyAt === undefined || completionTime >= order.readyAt;

            if (foodReady) {
                newOrderStatus = "picked_up";
                timestamps = { arrivedAtPickupAt: arrivedAt, pickedUpAt: completionTime };
            } else {
                // Stay "assigned" and keep waiting at the restaurant for the food.
                timestamps = { arrivedAtPickupAt: arrivedAt };
            }
        } else if (order.status === "picked_up" && arrived) {
            newOrderStatus = "delivered";
            newDriverStatus = "idle";
            timestamps = { deliveredAt: completionTime };
            idleUpdate = { idleSince: completionTime };
        }

        // a finished leg clears the route, so the next leg is planned fresh
        const nextRoute = newOrderStatus === order.status ? remaining : undefined;

        workingDrivers = workingDrivers.map((currentDriver) => {
            if (currentDriver.id === driver.id) {
                return withRoute(
                    {
                        ...currentDriver,
                        location: newLocation,
                        status: newDriverStatus,
                        ...idleUpdate
                    },
                    nextRoute
                );
            }
            return currentDriver;
        });

        updatedOrders.push({
            ...order,
            status: newOrderStatus,
            ...timestamps
        });
    }

    return {
        ...state,
        drivers: workingDrivers,
        orders: updatedOrders
    };
}