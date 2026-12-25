import { distance, type Point } from "./geometry.js";
import type { Driver, Order } from "./types.js";

// How far apart two places are: straight-line, or along the roads.
export type Measure = (a: Point, b: Point) => number;

export function findNearestDriver(
    drivers: Driver[],
    order: Order,
    measure: Measure = distance
): Driver | undefined {
    let best: Driver | undefined = undefined;
    let bestDistance = Infinity;

    for (const driver of drivers) {
        if (driver.status !== "idle") continue;
        const current = measure(driver.location, order.pickup);
        if (current < bestDistance) {
            best = driver;
            bestDistance = current;
        }
    }
    return best;
}

export type Assignment = { orderId: string; driverId: string };

export type StrategyContext = {
    // Prediction errors (predictedReadyAt - readyAt) of orders already picked up, oldest first.
    predictionErrors: number[];
    // The world's distance: straight-line by default, road distance when the world has roads.
    distance?: Measure;
    speed?: number; // world units a driver covers per tick; strategies use it to turn distance into time
};

export type AssignmentStrategy = (
    waitingOrders: Order[],
    idleDrivers: Driver[],
    time: number,
    context?: StrategyContext
) => Assignment[];

// Greedy: orders in array order (first come, first served), each takes the nearest free driver.
export const nearestDriverStrategy: AssignmentStrategy = (
    waitingOrders,
    idleDrivers,
    _time,
    context
) => {
    let available = idleDrivers;
    const assignments: Assignment[] = [];

    for (const order of waitingOrders) {
        const driver = findNearestDriver(available, order, context?.distance);
        if (driver === undefined) continue;
        assignments.push({ orderId: order.id, driverId: driver.id });
        available = available.filter((d) => d.id !== driver.id);
    }
    return assignments;
};