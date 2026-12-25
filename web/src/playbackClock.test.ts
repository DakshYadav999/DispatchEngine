import { describe, expect, it } from "vitest";
import { playbackPosition, tickFraction } from "./renderMotion";

describe("shared playback clock", () => {
    const clock = { startedAt: 1000, startTick: 4, speed: 4 };
    it("keeps interpolation continuous across tick boundaries", () => {
        expect(playbackPosition(clock, 1375)).toBe(5.5);
        expect(tickFraction(clock, 4, 1249)).toBeCloseTo(.996);
        expect(tickFraction(clock, 5, 1250)).toBe(0);
        expect(tickFraction(clock, 5, 1375)).toBe(.5);
    });
    it("clamps stale frames and resumes from the selected tick", () => {
        expect(tickFraction(clock, 4, 2000)).toBe(1);
        expect(tickFraction(clock, 5, 1000)).toBe(0);
        expect(playbackPosition({ startedAt: 3000, startTick: 8, speed: 12 }, 3125)).toBe(9.5);
    });
});
