import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState, tick } from "@dispatchlab/engine";
import { countState } from "./stateCounts";

function world() {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: { x: 0, y: 0 } });
    s = addOrder(s, {
        id: "o1", pickup: { x: 3, y: 0 }, dropoff: { x: 3, y: 4 }, readyAt: 10, predictedReadyAt: 10
    });
    return s;
}

describe("countState", () => {
    it("counts a fresh world", () => {
        const c = countState(world());
        expect(c.waitingForDriver).toBe(1);
        expect(c.inProgress).toBe(0);
        expect(c.delivered).toBe(0);
        expect(c.idleDrivers).toBe(1);
        expect(c.driversWaitingAtRestaurant).toBe(0);
    });

    it("sees a driver waiting at the restaurant for food that is not ready", () => {
        let s = world();
        for (let i = 0; i < 3; i++) s = tick(s); // driver arrives at tick 3, food is ready at 10
        const c = countState(s);
        expect(c.inProgress).toBe(1);
        expect(c.driversWaitingAtRestaurant).toBe(1);
    });

    it("counts the delivery and frees the driver", () => {
        let s = world();
        for (let i = 0; i < 14; i++) s = tick(s); // pickup at 10, then 4 more ticks
        const c = countState(s);
        expect(c.delivered).toBe(1);
        expect(c.inProgress).toBe(0);
        expect(c.idleDrivers).toBe(1);
        expect(c.driversWaitingAtRestaurant).toBe(0);
    });

    it("separates orders that have not arrived yet", () => {
        const s = addOrder(createEmptyState(), {
            id: "late", pickup: { x: 1, y: 1 }, dropoff: { x: 2, y: 2 }, createdAt: 5
        });
        const c = countState(s);
        expect(c.notYetArrived).toBe(1);
        expect(c.waitingForDriver).toBe(0);
    });
});