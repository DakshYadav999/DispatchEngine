import { describe, expect, it } from "vitest";
import { buildNetwork } from "./roads.js";
import { runSimulation } from "./run.js";
import {
    addLinkedOrder, addScenarioPlace, createCustomScenario, moveScenarioPlace,
    nextPlaceId, SCENARIO_LIMITS, scheduleCustomDeliveries, withScenarioPlaces
} from "./customScenario.js";

const a = { x: 0, y: 0 }, b = { x: 10, y: 0 }, c = { x: 10, y: 10 };
const network = buildNetwork([a, b, c, { x: 100, y: 100 }, { x: 110, y: 100 }], [[0, 1], [1, 2], [3, 4]]);

describe("custom scenario setup", () => {
    it("starts a deterministic workload from placed customers without manual orders", () => {
        let layout = createCustomScenario(network);
        expect(() => scheduleCustomDeliveries(layout, 42)).toThrow(/driver, restaurant and customer/);
        layout = addScenarioPlace(layout, "driver", a);
        layout = addScenarioPlace(layout, "restaurant", b);
        layout = addScenarioPlace(layout, "customer", c);
        const scheduled = scheduleCustomDeliveries(layout, 42);
        expect(scheduled.orders[0]).toMatchObject({ createdAt: 0, restaurantId: "restaurant-01", customerId: "customer-01" });
        expect(scheduleCustomDeliveries(layout, 42)).toEqual(scheduled);
        expect(layout.orders).toHaveLength(0);
        const run = runSimulation(scheduled, { maxTicks: 100, driverSpeed: 10 });
        expect(run.completed).toBe(true);
        expect(run.history.some(s => s.drivers[0]!.location.x !== a.x || s.drivers[0]!.location.y !== a.y)).toBe(true);
        expect(run.finalState.orders[0]!.status).toBe("delivered");
    });

    it("starts empty and keeps the source network intact", () => {
        const empty = createCustomScenario(network);
        expect(empty).toMatchObject({ time: 0, drivers: [], restaurants: [], customers: [], orders: [] });
        expect(empty.network).toBe(network);
    });

    it("places and moves each entity type, updating linked orders by identity", () => {
        let s = createCustomScenario(network);
        s = addScenarioPlace(s, "driver", a);
        s = addScenarioPlace(s, "restaurant", b);
        s = addScenarioPlace(s, "customer", c);
        s = addLinkedOrder(s, { restaurantId: "restaurant-01", customerId: "customer-01", readyAt: 2 });
        s = moveScenarioPlace(s, "driver", "driver-1", b);
        s = moveScenarioPlace(s, "restaurant", "restaurant-01", a);
        s = moveScenarioPlace(s, "customer", "customer-01", b);
        expect(s.orders[0]).toMatchObject({ restaurantId: "restaurant-01", customerId: "customer-01", pickup: a, dropoff: b });
        expect(runSimulation(s, { maxTicks: 100, driverSpeed: 10 }).finalState.orders[0]?.status).toBe("delivered");
    });

    it("rejects off-road, disconnected, unknown and invalid linked locations", () => {
        let s = createCustomScenario(network);
        s = addScenarioPlace(s, "driver", a);
        expect(() => addScenarioPlace(s, "restaurant", { x: 1, y: 1 })).toThrow();
        expect(() => addScenarioPlace(s, "customer", { x: 100, y: 100 })).toThrow(/disconnected/);
        expect(() => moveScenarioPlace(s, "driver", "missing", b)).toThrow();
        s = addScenarioPlace(s, "restaurant", b);
        s = addScenarioPlace(s, "customer", b);
        expect(() => addLinkedOrder(s, { restaurantId: "restaurant-01", customerId: "customer-01" })).toThrow();
        expect(() => addLinkedOrder(s, { restaurantId: "missing", customerId: "customer-01" })).toThrow();
    });

    it("enforces limits and preserves stable IDs", () => {
        let s = createCustomScenario(network);
        for (let i = 0; i < SCENARIO_LIMITS.drivers; i++) s = addScenarioPlace(s, "driver", a);
        expect(() => addScenarioPlace(s, "driver", a)).toThrow(/limit/);
        for (let i = 0; i < SCENARIO_LIMITS.restaurants; i++) s = addScenarioPlace(s, "restaurant", b);
        expect(() => addScenarioPlace(s, "restaurant", b)).toThrow(/limit/);
        for (let i = 0; i < SCENARIO_LIMITS.orders; i++) s = addScenarioPlace(s, "customer", c);
        expect(() => addScenarioPlace(s, "customer", c)).toThrow(/limit/);
        for (let i = 0; i < SCENARIO_LIMITS.orders; i++) s = addLinkedOrder(s, {
            restaurantId: "restaurant-01", customerId: "customer-01"
        });
        expect(() => addLinkedOrder(s, { restaurantId: "restaurant-01", customerId: "customer-01" })).toThrow(/limit/);
        expect(nextPlaceId("order", s.orders)).toBe("order-101");
    });

    it("annotates generated locations without modifying the original state", () => {
        const original = { time: 0, network, drivers: [], orders: [
            { id: "order-1", pickup: a, dropoff: b, createdAt: 0, status: "created" as const },
            { id: "order-2", pickup: a, dropoff: c, createdAt: 1, status: "created" as const }
        ] };
        const result = withScenarioPlaces(original);
        expect(result.restaurants).toHaveLength(1);
        expect(result.orders.map(o => o.restaurantId)).toEqual(["restaurant-01", "restaurant-01"]);
        expect(original.orders[0]).not.toHaveProperty("restaurantId");
        expect(withScenarioPlaces(original)).toEqual(result);
    });
});
