import { describe, it, expect } from "vitest";
import { addDriver, addOrder, createEmptyState, runSimulation } from "@dispatchlab/engine";
import { deriveAllEvents, deriveEvents, recentEvents } from "./events";

function world(pickupX: number, readyAt?: number) {
    let s = createEmptyState();
    s = addDriver(s, { id: "d1", location: { x: 0, y: 0 } });
    s = addOrder(s, {
        id: "o1",
        pickup: { x: pickupX, y: 0 },
        dropoff: { x: pickupX, y: 4 },
        ...(readyAt !== undefined ? { readyAt, predictedReadyAt: readyAt } : {})
    });
    return s;
}

describe("deriveAllEvents", () => {
    it("lists a full journey in order, with the driver's wait", () => {
        const history = runSimulation(world(3, 6), { maxTicks: 100 }).history;
        const events = deriveAllEvents(history);
        expect(events.map((e) => [e.tick, e.kind])).toEqual([
            [0, "arrived"],
            [1, "assigned"],
            [3, "atRestaurant"],
            [6, "pickedUp"],
            [10, "delivered"]
        ]);
        expect(events[3]!.text).toContain("waiting 3 ticks");
    });

    it("keeps several steps of one tick in order", () => {
        const history = runSimulation(world(0), { maxTicks: 100 }).history; // driver starts at the restaurant
        const first = deriveAllEvents(history).filter((e) => e.tick === 1);
        expect(first.map((e) => e.kind)).toEqual(["assigned", "atRestaurant", "pickedUp"]);
    });
});

describe("deriveEvents", () => {
    it("finds nothing when nothing changed", () => {
        const s = world(3, 6);
        expect(deriveEvents(s, s)).toEqual([]);
    });
});

describe("recentEvents", () => {
    it("returns only events that already happened, newest first, limited", () => {
        const history = runSimulation(world(3, 6), { maxTicks: 100 }).history;
        const events = deriveAllEvents(history);
        expect(recentEvents(events, 6, 2).map((e) => e.kind)).toEqual(["pickedUp", "atRestaurant"]);
        expect(recentEvents(events, 2, 10).map((e) => e.kind)).toEqual(["assigned", "arrived"]);
    });
});