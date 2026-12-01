import { describe, it, expect } from "vitest";
import { jainIndex, percentile, populationStdDev } from "./stats.js";

describe("percentile (nearest rank)", () => {
    const oneToHundred = Array.from({ length: 100 }, (_, i) => i + 1);

    it("p95 of 1..100 is 95, p50 is 50, p100 is 100", () => {
        expect(percentile(oneToHundred, 95)).toBe(95);
        expect(percentile(oneToHundred, 50)).toBe(50);
        expect(percentile(oneToHundred, 100)).toBe(100);
    });

    it("p95 of 1..20 is the 19th value", () => {
        const twenty = Array.from({ length: 20 }, (_, i) => i + 1);
        expect(percentile(twenty, 95)).toBe(19);
    });

    it("ignores one extreme outlier that the maximum would not", () => {
        const values = [...Array.from({ length: 99 }, () => 10), 1000];
        expect(percentile(values, 95)).toBe(10);
        expect(percentile(values, 100)).toBe(1000);
    });

    it("works on unsorted input without changing it", () => {
        const values = [5, 1, 3];
        expect(percentile(values, 50)).toBe(3);
        expect(values).toEqual([5, 1, 3]);
    });

    it("handles one value, no data, and a bad p", () => {
        expect(percentile([7], 95)).toBe(7);
        expect(percentile([], 95)).toBeNull();
        expect(() => percentile([1, 2], 0)).toThrow();
        expect(() => percentile([1, 2], 101)).toThrow();
    });
});

describe("populationStdDev", () => {
    it("matches the classic example", () => {
        expect(populationStdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2);
    });
    it("is 0 for identical values and null for no data", () => {
        expect(populationStdDev([3, 3, 3])).toBe(0);
        expect(populationStdDev([])).toBeNull();
    });
});

describe("jainIndex", () => {
    it("is 1 when everyone is equal and 1/n when one does everything", () => {
        expect(jainIndex([1, 1, 1, 1])).toBeCloseTo(1);
        expect(jainIndex([1, 0, 0, 0])).toBeCloseTo(0.25);
    });
    it("handles an uneven pair", () => {
        expect(jainIndex([3, 1])).toBeCloseTo(0.8);
    });
    it("is null for no data or no work", () => {
        expect(jainIndex([])).toBeNull();
        expect(jainIndex([0, 0])).toBeNull();
    });
});