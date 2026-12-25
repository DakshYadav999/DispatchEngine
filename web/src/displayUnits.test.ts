import { describe, expect, it } from "vitest";
import { formatDuration, formatSeconds } from "./displayUnits";

describe("duration display", () => {
    it("formats seconds and minute boundaries", () => {
        expect(formatSeconds(0)).toBe("0 sec");
        expect(formatSeconds(59.8)).toBe("1 min");
        expect(formatSeconds(504)).toBe("8 min 24 sec");
        expect(formatSeconds(-1)).toBe("n/a");
    });
    it("only converts when the clock is specified", () => {
        expect(formatDuration(2)).toBe("2.0 ticks");
        expect(formatDuration(8.4, 60)).toBe("8 min 24 sec");
    });
});
