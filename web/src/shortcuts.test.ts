import { describe, it, expect } from "vitest";
import { actionForKey } from "./shortcuts";

describe("actionForKey", () => {
    it("space toggles play", () => {
        expect(actionForKey(" ", "BODY")).toBe("toggle");
    });

    it("arrows step forward and back", () => {
        expect(actionForKey("ArrowRight", "BODY")).toBe("next");
        expect(actionForKey("ArrowLeft", "BODY")).toBe("prev");
    });

    it("ignores keys while a form control has focus, whatever the tag's case", () => {
        for (const tag of ["INPUT", "select", "TextArea", "button"]) {
            expect(actionForKey(" ", tag)).toBeNull();
            expect(actionForKey("ArrowRight", tag)).toBeNull();
        }
    });

    it("ignores other keys", () => {
        expect(actionForKey("a", "BODY")).toBeNull();
        expect(actionForKey("Enter", "BODY")).toBeNull();
    });

    it("works when the focus is on the page or the canvas", () => {
        expect(actionForKey(" ", "CANVAS")).toBe("toggle");
        expect(actionForKey("ArrowLeft", "DIV")).toBe("prev");
    });
});