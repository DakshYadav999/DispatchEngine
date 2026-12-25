import type { Point } from "./geometry.js";
import type { RoadNetwork } from "./roads.js";

export type DriverStatus = "idle" | "busy" | "offline";

export type Driver = {
    id: string;
    location: Point;
    status: DriverStatus;
    idleSince?: number;
    // Intersections still to drive through on the current leg (only in a world with roads).
    route?: Point[];
};

export type OrderStatus = "created" | "assigned" | "picked_up" | "delivered" | "cancelled";

export type Order = {
    id: string;
    pickup: Point;
    dropoff: Point;
    status: OrderStatus;
    createdAt: number;
    driverId?: string;
    assignedAt?: number;
    pickedUpAt?: number;
    deliveredAt?: number;
    readyAt?: number;
    predictedReadyAt?: number;
    arrivedAtPickupAt?: number;
    restaurantId?: string;
    customerId?: string;
};

export type ScenarioPlace = { id: string; location: Point };
export type SimulationState = {
    time: number;
    drivers: Driver[];
    orders: Order[];
    // When present, drivers travel along these roads instead of in straight lines.
    network?: RoadNetwork;
    // Persistent scenario locations, independent of the orders using them.
    restaurants?: ScenarioPlace[];
    customers?: ScenarioPlace[];
};
