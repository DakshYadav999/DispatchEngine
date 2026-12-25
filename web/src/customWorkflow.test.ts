import { describe, expect, it } from "vitest";
import { addScenarioPlace, buildNetwork, createCustomScenario, runSimulation, type LoadedWorld } from "@dispatchlab/engine";
import { appendManualOrder, placeLabel, restaurantsIn, snapPlace, validatePlacement } from "./orderPlacement";
import { mapPlaces } from "./visibility";
import { customerAtPoint, entityAtPoint } from "./hitTest";
import { makeCameraViewport, toCanvasX, toCanvasY } from "./viewport";
import { modeReducer, NAVIGATE } from "./mapInteraction";
import { buildOrderRows } from "./orderRows";
import { selectionOf } from "./selection";

const a = { x: 10, y: 10 }, b = { x: 90, y: 10 }, c = { x: 90, y: 90 };
const network = buildNetwork([a, b, c], [[0, 1], [1, 2]]);
const world: LoadedWorld = { id: "test", label: "Test", width: 100, height: 100, network,
    barriers: [], water: [], geo: { north: 1, south: 0, west: 0, east: 1 }, attribution: "test", onewayEdges: 0 };

describe("custom placement and order workflow", () => {
    it("keeps restaurant identity and markers visible before any orders exist", () => {
        let s = createCustomScenario(network);
        s = addScenarioPlace(s, "driver", a);
        s = addScenarioPlace(s, "restaurant", b);
        s = addScenarioPlace(s, "customer", c);
        expect(restaurantsIn(s)).toEqual([{ id: "restaurant-01", point: b }]);
        expect(mapPlaces(s, true).customers[0]?.id).toBe("customer-01");
        const vp = makeCameraViewport(world, { x: 50, y: 50 }, 100, 500, 500);
        expect(entityAtPoint(s, toCanvasX(vp, b.x), toCanvasY(vp, b.y), vp, true)).toEqual({ kind: "restaurant", id: "restaurant-01" });
        expect(customerAtPoint(s, toCanvasX(vp, c.x), toCanvasY(vp, c.y), vp)).toBe("customer-01");
        expect(selectionOf({ kind: "customer", id: "customer-01" }, true)).toEqual({ kind: "customer", id: "customer-01" });
        expect(validatePlacement(world, b, c).ok).toBe(true);
        const order = { id: "order-1", restaurantId: "restaurant-01", customerId: "customer-01",
            dropoff: c, newCustomer: false, createdAt: 0, readyAt: 2, predictedReadyAt: 2 };
        const next = appendManualOrder(s, order);
        expect(next.orders[0]).toMatchObject({ restaurantId: "restaurant-01", customerId: "customer-01", pickup: b, dropoff: c });
        expect(buildOrderRows(next).rows[0]).toMatchObject({ restaurant: "Restaurant 01", customer: "Customer 01" });
        expect(runSimulation(next, { maxTicks: 200, driverSpeed: 20 }).completed).toBe(true);
        expect(s.orders).toHaveLength(0);
        expect(() => appendManualOrder(s, { ...order, restaurantId: "missing" })).toThrow();
        expect(() => appendManualOrder(s, { ...order, dropoff: b })).toThrow();
    });

    it("validates placement and cancels without mutating the setup", () => {
        const empty = createCustomScenario(network);
        expect(snapPlace(world, { x: -1, y: 10 }).ok).toBe(false);
        expect(snapPlace(world, { x: 89, y: 89 })).toEqual({ ok: true, point: c });
        const mode = modeReducer(NAVIGATE, { type: "place", tool: "restaurant" });
        expect(modeReducer(mode, { type: "place", tool: "driver" })).toEqual(mode);
        expect(modeReducer(mode, { type: "cancel" })).toEqual(NAVIGATE);
        expect(empty.orders).toEqual([]);
        expect(placeLabel("order-21")).toBe("Order 021");
    });
});
