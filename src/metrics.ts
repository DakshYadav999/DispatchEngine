import type { RunResult } from "./run.js";
import { jainIndex, percentile, populationStdDev } from "./stats.js";

export type Metrics = {
    totalOrders: number;
    delivered: number;
    cancelled: number;
    inProgress: number;      // assigned or picked up
    unassigned: number;      // arrived but never assigned
    notYetArrived: number;   // createdAt is after the final time
    avgAssignmentDelay: number | null;  // assignedAt - createdAt
    avgTimeToPickup: number | null;     // pickedUpAt - createdAt
    avgDeliveryTime: number | null;     // deliveredAt - createdAt
    maxDeliveryTime: number | null;
    p95DeliveryTime: number | null;     // 95% of delivered orders took this long or less
    completionRate: number | null;      // delivered / total orders
    oldestUnfinishedAge: number | null; // age of the oldest order that arrived but is not finished
    driverUtilization: number | null;   // busy driver-ticks / available driver-ticks
    workloadStdDev: number | null;      // spread of each driver's busy fraction
    driverFairness: number | null;      // Jain's index of each driver's busy fraction
    ticks: number;
    completed: boolean;
    avgDriverWaitAtPickup: number | null; // pickedUpAt - arrivedAtPickupAt
    avgFoodWait: number | null;           // pickedUpAt - readyAt (food waiting for the driver)
};

// An average of nothing is "unknown", not 0.
function mean(values: number[]): number | null {
    if (values.length === 0) return null;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function computeMetrics(result: RunResult): Metrics {
    const { history, finalState, completed } = result;

    let delivered = 0;
    let cancelled = 0;
    let inProgress = 0;
    let unassigned = 0;
    let notYetArrived = 0;
    let oldestUnfinishedAge: number | null = null;
    const assignmentDelays: number[] = [];
    const pickupTimes: number[] = [];
    const deliveryTimes: number[] = [];
    const driverWaits: number[] = [];
    const foodWaits: number[] = [];

    for (const order of finalState.orders) {
        if (order.status === "delivered") delivered++;
        else if (order.status === "cancelled") cancelled++;
        else if (order.status === "assigned" || order.status === "picked_up") inProgress++;
        else if (order.createdAt > finalState.time) notYetArrived++;
        else unassigned++;

        const unfinished = order.status !== "delivered" && order.status !== "cancelled";
        if (unfinished && order.createdAt <= finalState.time) {
            const age = finalState.time - order.createdAt;
            if (oldestUnfinishedAge === null || age > oldestUnfinishedAge) {
                oldestUnfinishedAge = age;
            }
        }

        if (order.assignedAt !== undefined) {
            assignmentDelays.push(order.assignedAt - order.createdAt);
        }
        if (order.pickedUpAt !== undefined) {
            pickupTimes.push(order.pickedUpAt - order.createdAt);
        }
        if (order.deliveredAt !== undefined) {
            deliveryTimes.push(order.deliveredAt - order.createdAt);
        }
        if (order.pickedUpAt !== undefined && order.arrivedAtPickupAt !== undefined) {
            driverWaits.push(order.pickedUpAt - order.arrivedAtPickupAt);
        }
        if (order.pickedUpAt !== undefined && order.readyAt !== undefined) {
            foodWaits.push(order.pickedUpAt - order.readyAt);
        }
    }

    // Per-driver busy time. history[0] is the start, not a tick, so skip it.
    // Offline drivers are not available, so they do not count.
    const busyTicks = new Map<string, number>();
    const availableTicks = new Map<string, number>();
    for (const state of history.slice(1)) {
        for (const driver of state.drivers) {
            if (driver.status === "offline") continue;
            availableTicks.set(driver.id, (availableTicks.get(driver.id) ?? 0) + 1);
            if (driver.status === "busy") {
                busyTicks.set(driver.id, (busyTicks.get(driver.id) ?? 0) + 1);
            }
        }
    }

    let busyStates = 0;
    let availableStates = 0;
    const busyFractions: number[] = [];
    for (const [id, available] of availableTicks) {
        const busy = busyTicks.get(id) ?? 0;
        busyStates += busy;
        availableStates += available;
        busyFractions.push(busy / available);
    }

    return {
        totalOrders: finalState.orders.length,
        delivered,
        cancelled,
        inProgress,
        unassigned,
        notYetArrived,
        avgAssignmentDelay: mean(assignmentDelays),
        avgTimeToPickup: mean(pickupTimes),
        avgDeliveryTime: mean(deliveryTimes),
        maxDeliveryTime: deliveryTimes.length === 0 ? null : Math.max(...deliveryTimes),
        p95DeliveryTime: percentile(deliveryTimes, 95),
        completionRate: finalState.orders.length === 0 ? null : delivered / finalState.orders.length,
        oldestUnfinishedAge,
        driverUtilization: availableStates === 0 ? null : busyStates / availableStates,
        workloadStdDev: populationStdDev(busyFractions),
        driverFairness: jainIndex(busyFractions),
        ticks: history.length - 1,
        completed,
        avgDriverWaitAtPickup: mean(driverWaits),
        avgFoodWait: mean(foodWaits),
    };
}