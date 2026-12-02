import type { Point } from "./geometry.js";

export type DriverStatus="idle" | "busy" | "offline" ;

export type Driver={
    id:string;
    location:Point;
    status:DriverStatus;
    idleSince?: number;
}

export type OrderStatus="created" | "assigned" | "picked_up" | "delivered" | "cancelled";

export type Order={
    id:string;
    pickup:Point;
    dropoff:Point;
    status:OrderStatus;
    createdAt:number;
    driverId?: string;
    assignedAt?: number;
    pickedUpAt?: number;
    deliveredAt?: number;
    readyAt?: number;            // true time the food is ready 
    predictedReadyAt?: number;   // what the platform believes
    arrivedAtPickupAt?: number;  // when the driver first reached the restaurant
}

export type SimulationState={
    time:number;
    drivers: Driver[];
    orders:Order[];
}