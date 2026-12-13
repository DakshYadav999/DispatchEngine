import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState, runSimulation } from "@dispatchlab/engine";
import { describeDriver } from "./driverView";

function history() {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: { x: 0, y: 0 } });
    s = addDriver(s, { id: "d2", location: { x: 19, y: 19 } });
    s = addOrder(s, {
        id: "o1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt: 6, predictedReadyAt: 6
    });
    return runSimulation(s, { maxTicks: 100 }).history;
}

describe("describeDriver", () => {
    const h = history();

    it("describes an idle driver before anything happens", () => {
        const info = describeDriver(h[0]!, "d1", 1)!;
        expect(info.phase).toBe("idle");
        expect(info.orderId).toBeNull();
        expect(info.etaTicks).toBeNull();
    });

    it("describes a driver heading to the restaurant", () => {
        const info = describeDriver(h[1]!, "d1", 1)!;
        expect(info.phase).toBe("to restaurant");
        expect(info.orderId).toBe("o1");
        expect(info.etaTicks).toBe(2);
    });

    it("describes a driver waiting for food, and when it is ready", () => {
        const info = describeDriver(h[4]!, "d1", 1)!;
        expect(info.phase).toBe("waiting at restaurant");
        expect(info.foodReadyIn).toBe(2);
    });

    it("describes a driver on the way to the customer", () => {
        const info = describeDriver(h[7]!, "d1", 1)!;
        expect(info.phase).toBe("to customer");
        expect(info.etaTicks).toBe(3);
    });

    it("describes a driver after the delivery", () => {
        const info = describeDriver(h[h.length - 1]!, "d1", 1)!;
        expect(info.phase).toBe("idle");
        expect(info.deliveriesDone).toBe(1);
        expect(info.idleFor).toBe(0);
    });

    it("tracks how long an unused driver has been idle", () => {
        expect(describeDriver(h[5]!, "d2", 1)!.idleFor).toBe(5);
    });

    it("returns null for an unknown driver and rejects a bad speed", () => {
        expect(describeDriver(h[0]!, "nobody", 1)).toBeNull();
        expect(() => describeDriver(h[0]!, "d1", 0)).toThrow();
    });
});