import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { addDriver, addOrder, createEmptyState, runSimulation, type Order, type SimulationState } from "@dispatchlab/engine";
import { kitchenOrder, restaurantKitchen, waitingDriverRestaurant } from "./kitchenView";
import { DriverPanel } from "./DriverPanel";
import { describeDriver } from "./driverView";
import { RestaurantPanel } from "./RestaurantPanel";
import { KitchenTooltipContent } from "./MapEntityTooltip";
import { describeOrder, orderRouteSummary } from "./orderView";
import { tickFraction } from "./renderMotion";

const order = (id: string, readyAt: number): Order => ({
    id, restaurantId: "restaurant-01", customerId: "customer-01", pickup: { x: 3, y: 0 },
    dropoff: { x: 3, y: 4 }, createdAt: 0, readyAt, status: "created"
});

describe("kitchen operations", () => {
    it("uses simulation time, stops at readiness and keeps driver waiting separate", () => {
        const waiting = { ...order("order-1", 8), status: "assigned" as const, driverId: "driver-1", arrivedAtPickupAt: 2 };
        expect(kitchenOrder(waiting, 4)).toMatchObject({ preparation: "preparing", remaining: 4, driverWaiting: true });
        expect(kitchenOrder(waiting, 8)).toMatchObject({ preparation: "ready", remaining: null, driverWaiting: true });
        expect(kitchenOrder({ ...waiting, status: "picked_up" }, 9))
            .toMatchObject({ preparation: "picked up", remaining: null, driverWaiting: false });
        expect(kitchenOrder({ ...order("order-2", 2), status: "assigned", driverId: "driver-2" }, 3))
            .toMatchObject({ preparation: "ready", remaining: null, driverWaiting: false });
    });

    it("renders multiple independent orders and an empty kitchen", () => {
        const state: SimulationState = { time: 4, drivers: [], restaurants: [{ id: "restaurant-01", location: { x: 3, y: 0 } }],
            orders: [order("order-1", 8), order("order-2", 2), { ...order("order-3", 2), status: "picked_up" },
                { ...order("order-4", 2), status: "delivered" }] };
        const kitchen = restaurantKitchen(state, "restaurant-01");
        expect(kitchen.orders).toHaveLength(3);
        expect(kitchen.preparing).toHaveLength(1);
        expect(kitchen.ready).toHaveLength(1);
        expect(kitchen.collected).toHaveLength(1);
        const tooltip = renderToStaticMarkup(createElement(KitchenTooltipContent, { orders: kitchen.orders, secondsPerTick: 60 }));
        expect(tooltip).toContain("Order 001");
        expect(tooltip).toContain("4 min");
        expect(tooltip).toContain("Ready");
        const panel = renderToStaticMarkup(createElement(RestaurantPanel, {
            state, id: "restaurant-01", secondsPerTick: 60, onSelectOrder: () => {}
        }));
        expect(panel).toContain("Out for delivery");
        expect(panel).toContain("3 active orders");
        expect(renderToStaticMarkup(createElement(RestaurantPanel, {
            state, id: "restaurant-02", onSelectOrder: () => {}
        }))).toContain("No active orders");
    });

    it("follows engine arrivals and readiness across paused, stepped and seeded runs", () => {
        let initial = addDriver(createEmptyState(), { id: "driver-1", location: { x: 0, y: 0 } });
        initial = addOrder(initial, { id: "order-1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt: 8 });
        const run = runSimulation(initial, { maxTicks: 30 });
        expect(runSimulation(initial, { maxTicks: 30 })).toEqual(run);
        const at = (tick: number) => kitchenOrder(run.history[tick]!.orders[0]!, run.history[tick]!.time);
        expect(at(4)).toMatchObject({ remaining: 4, driverWaiting: true });
        expect(at(4)).toEqual(at(4)); // Pausing leaves the simulation frame unchanged.
        expect(at(5).remaining).toBe(3);
        expect(at(7).remaining).toBe(1);
        // The engine collects immediately on the tick that reaches readyAt.
        expect(at(8).preparation).toBe("picked up");
        expect(tickFraction({ startedAt: 1000, startTick: 4.5, speed: 0 }, 4, 9000)).toBe(.5);
        expect(tickFraction({ startedAt: 1000, startTick: 4, speed: 12 }, 4, 1025)).toBeCloseTo(.3);
        expect(describeOrder(run.history[4]!, "order-1")?.stage).toBe("driver waiting for food");
        expect(orderRouteSummary(run.history[1]!, "order-1")).toEqual({ target: "Restaurant", distance: 2 });
    });

    it("shows food ready before the driver arrives", () => {
        let initial = addDriver(createEmptyState(), { id: "driver-1", location: { x: 0, y: 0 } });
        initial = addOrder(initial, { id: "order-1", pickup: { x: 8, y: 0 }, dropoff: { x: 8, y: 2 }, readyAt: 2 });
        const frame = runSimulation(initial, { maxTicks: 30 }).history[3]!;
        expect(kitchenOrder(frame.orders[0]!, frame.time)).toMatchObject({
            preparation: "ready", remaining: null, driverWaiting: false
        });
    });

    it("keeps the restaurant accessible from a driver waiting on the same marker", () => {
        let initial = addDriver(createEmptyState(), { id: "driver-1", location: { x: 3, y: 0 } });
        initial = addOrder(initial, { id: "order-1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt: 8 });
        initial = { ...initial, restaurants: [{ id: "restaurant-01", location: { x: 3, y: 0 } }],
            orders: initial.orders.map(o => ({ ...o, restaurantId: "restaurant-01" })) };
        const run = runSimulation(initial, { maxTicks: 30 });
        const frame = run.history[4]!;
        expect(waitingDriverRestaurant(frame, "driver-1")).toBe("restaurant-01");
        expect(restaurantKitchen(frame, "restaurant-01").preparing[0]?.remaining).toBe(4);
        const panel = renderToStaticMarkup(createElement(DriverPanel, {
            info: describeDriver(frame, "driver-1", 1), secondsPerTick: 60,
            restaurantId: "restaurant-01", onOpenRestaurant: () => {}
        }));
        expect(panel).toContain("Food ready in");
        expect(panel).toContain("Inspect Restaurant 01");
        expect(waitingDriverRestaurant(run.finalState, "driver-1")).toBeNull();
    });
});
