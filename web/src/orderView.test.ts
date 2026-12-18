import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState, runSimulation } from "@dispatchlab/engine";
import { describeOrder } from "./orderView";

function history(readyAt: number) {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: { x: 0, y: 0 } });
    s = addOrder(s, {
        id: "o1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt, predictedReadyAt: readyAt
    });
    return runSimulation(s, { maxTicks: 100 }).history;
}

const labels = (info: ReturnType<typeof describeOrder>) => info!.lifecycle.map((r) => r.label);

describe("describeOrder", () => {
    const h = history(6);

    it("starts waiting for a driver while the kitchen cooks", () => {
        const info = describeOrder(h[0]!, "o1")!;
        expect(info.stage).toBe("waiting for a driver");
        expect(info.kitchen).toBe("cooking");
        expect(info.readyIn).toBe(6);
        expect(info.driverId).toBeNull();
        expect(labels(info)).toEqual(["Placed"]);
    });

    it("shows the driver heading to the restaurant once assigned", () => {
        const info = describeOrder(h[2]!, "o1")!;
        expect(info.stage).toBe("driver heading to restaurant");
        expect(info.driverId).toBe("d1");
        expect(labels(info)).toEqual(["Placed", "Driver assigned"]);
        expect(info.waitedForDriver).toBe(0);
    });

    it("shows the driver waiting for food that is not ready", () => {
        const info = describeOrder(h[4]!, "o1")!;
        expect(info.stage).toBe("driver waiting for food");
        expect(info.readyIn).toBe(2);
        expect(labels(info)).toEqual(["Placed", "Driver assigned", "Driver at restaurant"]);
    });

    it("after pickup, lists the stages in time order and measures the driver's wait", () => {
        const info = describeOrder(h[7]!, "o1")!;
        expect(info.stage).toBe("on the way to customer");
        expect(info.kitchen).toBe("ready");
        expect(labels(info)).toEqual([
            "Placed", "Driver assigned", "Driver at restaurant", "Food ready", "Picked up"
        ]);
        expect(info.driverWait).toBe(3);
        expect(info.foodWait).toBe(0);
        expect(info.deliveryTime).toBeNull();
    });

    it("reports the total delivery time once delivered", () => {
        const info = describeOrder(h[10]!, "o1")!;
        expect(info.stage).toBe("delivered");
        expect(info.deliveryTime).toBe(10);
        expect(labels(info)).toContain("Delivered");
    });

    it("measures food that waits for a driver", () => {
        const early = history(1);
        const info = describeOrder(early[2]!, "o1")!;
        expect(info.kitchen).toBe("ready");
        expect(info.readyFor).toBe(1);
        expect(describeOrder(early[3]!, "o1")!.foodWait).toBe(2);
    });

    it("treats an order placed in the future as upcoming, and an unknown id as missing", () => {
        const s = addOrder(createEmptyState(), {
            id: "late", pickup: { x: 1, y: 1 }, dropoff: { x: 2, y: 2 }, createdAt: 5
        });
        const info = describeOrder(s, "late")!;
        expect(info.stage).toBe("upcoming");
        expect(info.lifecycle).toEqual([]);
        expect(describeOrder(s, "nobody")).toBeNull();
    });
});