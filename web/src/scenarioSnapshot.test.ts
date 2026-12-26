import { expect, it } from "vitest";
import { addDriver, createEmptyState, runSimulation } from "@dispatchlab/engine";
import { runMetadata, scenarioSnapshot } from "./scenarioSnapshot";

it("captures serializable initial data and run metadata without canvas or network state", () => {
    const initial = addDriver(createEmptyState(), { id: "driver-1", location: { x: 1, y: 2 } });
    const snapshot = scenarioSnapshot("ashiyana", 42, initial);
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
    expect(snapshot).not.toHaveProperty("network");
    expect(snapshot.drivers[0]?.location).not.toBe(initial.drivers[0]?.location);
    const run = runSimulation(initial, { maxTicks: 10 });
    expect(runMetadata(snapshot, "nearest", run)).toMatchObject({ seed: 42, strategyId: "nearest", summary: { completed: true } });
    expect(() => scenarioSnapshot("ashiyana", 42, { ...initial, time: 1 })).toThrow();
});
