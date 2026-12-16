import { describe, it, expect } from "vitest";
import { TILE_TIMEOUT_MS, shouldFallBack } from "./tileHealth";

describe("shouldFallBack", () => {
    it("waits while tiles are still loading normally", () => {
        expect(shouldFallBack({ loaded: 0, failed: 0, elapsedMs: 1000 })).toBe(false);
        expect(shouldFallBack({ loaded: 6, failed: 0, elapsedMs: 3000 })).toBe(false);
    });

    it("gives up when nothing loaded and several requests failed", () => {
        expect(shouldFallBack({ loaded: 0, failed: 3, elapsedMs: 1000 })).toBe(false);
        expect(shouldFallBack({ loaded: 0, failed: 4, elapsedMs: 1000 })).toBe(true);
    });

    it("gives up when nothing arrives within the timeout", () => {
        expect(shouldFallBack({ loaded: 0, failed: 0, elapsedMs: TILE_TIMEOUT_MS - 1 })).toBe(false);
        expect(shouldFallBack({ loaded: 0, failed: 0, elapsedMs: TILE_TIMEOUT_MS })).toBe(true);
    });

    it("tolerates a few failures once tiles are loading", () => {
        expect(shouldFallBack({ loaded: 8, failed: 5, elapsedMs: 20000 })).toBe(false);
        expect(shouldFallBack({ loaded: 5, failed: 11, elapsedMs: 20000 })).toBe(false);
    });

    it("gives up when failures clearly dominate", () => {
        expect(shouldFallBack({ loaded: 5, failed: 12, elapsedMs: 20000 })).toBe(true);
        expect(shouldFallBack({ loaded: 6, failed: 12, elapsedMs: 20000 })).toBe(false);
    });
});