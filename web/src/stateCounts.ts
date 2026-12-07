import type { SimulationState } from "@dispatchlab/engine";

export type StateCounts = {
    time: number;
    waitingForDriver: number;
    notYetArrived: number;
    inProgress: number;
    delivered: number;
    idleDrivers: number;
    driversWaitingAtRestaurant: number;
};

export function countState(state: SimulationState): StateCounts {
    let waitingForDriver = 0;
    let notYetArrived = 0;
    let inProgress = 0;
    let delivered = 0;
    let driversWaitingAtRestaurant = 0;

    for (const order of state.orders) {
        if (order.status === "created") {
            if (order.createdAt <= state.time) waitingForDriver++;
            else notYetArrived++;
        } else if (order.status === "assigned" || order.status === "picked_up") {
            inProgress++;
            // arrived at the restaurant but the food is not ready yet
            if (order.status === "assigned" && order.arrivedAtPickupAt !== undefined) {
                driversWaitingAtRestaurant++;
            }
        } else if (order.status === "delivered") {
            delivered++;
        }
    }

    return {
        time: state.time,
        waitingForDriver,
        notYetArrived,
        inProgress,
        delivered,
        idleDrivers: state.drivers.filter((d) => d.status === "idle").length,
        driversWaitingAtRestaurant
    };
}