import { describe, it, expect } from "vitest";
import { addDriver, createEmptyState } from "@dispatchlab/engine";
import { driverAtPoint } from "./hitTest";

// the world point (10, 10) is the canvas pixel (300, 300)
describe("driverAtPoint", () => {
    const one = addDriver(createEmptyState(), { id: "d1", location: { x: 10, y: 10 } });

    it("finds a driver at and near its position", () => {
        expect(driverAtPoint(one, 300, 300)).toBe("d1");
        expect(driverAtPoint(one, 308, 305)).toBe("d1");
    });

    it("finds nothing far away", () => {
        expect(driverAtPoint(one, 400, 400)).toBeNull();
    });

    it("picks the closest of two overlapping drivers", () => {
        const two = addDriver(one, { id: "d2", location: { x: 10.2, y: 10 } }); // pixel 305.4
        expect(driverAtPoint(two, 304, 300)).toBe("d2");
        expect(driverAtPoint(two, 301, 300)).toBe("d1");
    });
});