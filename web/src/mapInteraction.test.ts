import { describe, expect, it } from "vitest";
import { buildNetwork, runSimulation, strategyRegistry, type SimulationState } from "@dispatchlab/engine";
import { availableWorlds } from "./maps/index";
import { cameraView, fitCamera, modeReducer, NAVIGATE, panCamera, zoomCamera } from "./mapInteraction";
import { makeCameraViewport, toCanvasX, toCanvasY, toWorldX, toWorldY } from "./viewport";
import { motionPaths, renderMotion } from "./renderMotion";
import { generateConfiguredScenario, presetConfig, validateConfig } from "./scenarioConfig";
import { validatePlacement } from "./orderPlacement";
import { WORLD_SPEED } from "./operationsScenario";

describe("exclusive map modes", () => {
    it("rejects conflicting edits and cancels or completes cleanly", () => {
        const place = modeReducer(NAVIGATE, { type: "place", tool: "driver" });
        expect(place).toEqual({ kind: "place", tool: "driver" });
        expect(modeReducer(place, { type: "place", tool: "restaurant" })).toEqual(place);
        expect(modeReducer(place, { type: "cancel" })).toEqual(NAVIGATE);
    });
});

describe("camera navigation", () => {
    const base = makeCameraViewport({ width: 4000, height: 6000 }, { x: 2000, y: 3000 }, 2800,
        1000, 625, { north: 28.9, south: 28.84, west: 78.7, east: 78.75 });
    it("keeps the zoom anchor and round trips after panning", () => {
        const anchor = { x: 700, y: 200 };
        const wx = toWorldX(base, anchor.x), wy = toWorldY(base, anchor.y);
        const zoomed = cameraView(base, zoomCamera(base, anchor.x, anchor.y, 1.5, 100, 10000), 1000, 625);
        expect(toCanvasX(zoomed, wx)).toBeCloseTo(anchor.x, 7);
        expect(toCanvasY(zoomed, wy)).toBeCloseTo(anchor.y, 7);
        const panned = cameraView(base, panCamera(zoomed, 80, -30), 1000, 625);
        expect(toCanvasX(panned, wx)).toBeCloseTo(anchor.x + 80, 7);
        expect(toCanvasY(panned, wy)).toBeCloseTo(anchor.y - 30, 7);
        expect(toWorldX(panned, toCanvasX(panned, wx))).toBeCloseTo(wx, 7);
        expect(toWorldY(panned, toCanvasY(panned, wy))).toBeCloseTo(wy, 7);
    });
    it("fits the whole service rectangle", () => {
        const vp = cameraView(base, fitCamera(base, 1000, 625), 1000, 625);
        expect(toCanvasX(vp, 0)).toBeGreaterThanOrEqual(0);
        expect(toCanvasX(vp, 4000)).toBeLessThanOrEqual(1000);
        expect(toCanvasY(vp, 0)).toBeGreaterThanOrEqual(0);
        expect(toCanvasY(vp, 6000)).toBeLessThanOrEqual(625);
    });
});

it("interpolates along corners without modifying simulation frames", () => {
    const network = buildNetwork([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], [[0, 1], [1, 2]]);
    const current: SimulationState = {
        time: 0, network, drivers: [{ id: "d", location: { x: 0, y: 0 }, status: "busy",
            route: [{ x: 10, y: 0 }, { x: 10, y: 10 }] }],
        orders: [{ id: "o", driverId: "d", pickup: { x: 10, y: 10 }, dropoff: { x: 0, y: 0 },
            status: "assigned", createdAt: 0 }]
    };
    const next: SimulationState = { ...current, time: 1, drivers: [{ ...current.drivers[0]!, location: { x: 10, y: 5 } }] };
    const before = JSON.stringify([current, next]);
    const paths = motionPaths(current, next);
    expect(renderMotion(current, paths, .5).drivers[0]!.location).toEqual({ x: 7.5, y: 0 });
    expect(renderMotion(current, paths, 1).drivers[0]!.location).toEqual({ x: 10, y: 5 });
    expect(JSON.stringify([current, next])).toBe(before);
});

it("generates and runs the maximum configuration deterministically", () => {
    const world = availableWorlds[0]!;
    const config = { ...presetConfig("stress", 42), drivers: 20, restaurants: 15, orders: 100 };
    expect(validateConfig(config)).toBeNull();
    const initial = generateConfiguredScenario(world, config);
    expect(generateConfiguredScenario(world, config)).toEqual(initial);
    expect(initial.drivers).toHaveLength(20);
    expect(initial.orders).toHaveLength(100);
    const order = initial.orders[0]!;
    expect(validatePlacement(world, order.pickup, order.pickup).ok).toBe(false);
    expect(validatePlacement(world, order.pickup, order.dropoff).ok).toBe(true);
    const result = runSimulation(initial, { maxTicks: 3000, driverSpeed: WORLD_SPEED, strategy: strategyRegistry[0]!.strategy });
    expect(result.completed).toBe(true);
}, 180000);

it("uses the pickup leg when assignment and pickup occur in the same tick", () => {
    const network = buildNetwork([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], [[0, 1], [1, 2]]);
    const current: SimulationState = {
        time: 0, network, drivers: [{ id: "d", location: { x: 0, y: 0 }, status: "idle" }],
        orders: [{ id: "o", pickup: { x: 10, y: 10 }, dropoff: { x: 0, y: 0 }, status: "created", createdAt: 0 }]
    };
    const next: SimulationState = {
        ...current, time: 1, drivers: [{ id: "d", location: { x: 10, y: 10 }, status: "busy" }],
        orders: [{ ...current.orders[0]!, driverId: "d", assignedAt: 0, status: "picked_up" }]
    };
    expect(renderMotion(current, motionPaths(current, next), .5).drivers[0]!.location).toEqual({ x: 10, y: 0 });
});
