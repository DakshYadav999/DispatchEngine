import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildNetwork, isConnected, moveAlong, planRoute, runSimulation, tick, type LoadedWorld, type SimulationState } from "@dispatchlab/engine";
import { availableWorlds } from "./maps/index";
import { ASHIYANA_ZONE, connectedZone, insideZone, operationalWorld } from "./serviceArea";
import { validatePlacement } from "./orderPlacement";
import { generateConfiguredScenario, presetConfig } from "./scenarioConfig";
import { driverRoute, motionPaths, renderMotion } from "./renderMotion";
import { WORLD_SPEED } from "./operationsScenario";
import { cameraView, fitCamera } from "./mapInteraction";
import { makeCameraViewport, toCanvasX, toCanvasY } from "./viewport";

it("fits the operational zone rather than the surrounding map", () => {
    const base = makeCameraViewport({ width: 5000, height: 7000 }, { x: 1950, y: 2675 }, 2800, 1000, 625,
        { north: 28.9, south: 28.84, west: 78.7, east: 78.75 });
    const vp = cameraView(base, fitCamera(base, 1000, 625, ASHIYANA_ZONE), 1000, 625);
    expect(toCanvasX(vp, ASHIYANA_ZONE.minX)).toBeGreaterThanOrEqual(0);
    expect(toCanvasX(vp, ASHIYANA_ZONE.maxX)).toBeLessThanOrEqual(1000);
    expect(toCanvasY(vp, ASHIYANA_ZONE.minY)).toBeGreaterThanOrEqual(0);
    expect(toCanvasY(vp, ASHIYANA_ZONE.maxY)).toBeLessThanOrEqual(625);
    expect(vp.camera.width).toBeLessThan(5000);
});

describe("operational graph", () => {
    it("excludes boundary-crossing edges and disconnected islands without changing source data", () => {
        const original = buildNetwork([{ x: 1, y: 1 }, { x: 9, y: 1 }, { x: 15, y: 1 },
            { x: 5, y: 8 }, { x: 6, y: 8 }], [[0, 1], [1, 2], [3, 4]]);
        const before = JSON.stringify(original);
        const zone = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
        const clipped = connectedZone(original, zone);
        expect(isConnected(clipped)).toBe(true);
        expect(clipped.nodes).toHaveLength(2);
        expect(clipped.edges).toHaveLength(1);
        expect(clipped.nodes.every(p => insideZone(zone, p))).toBe(true);
        expect(JSON.stringify(original)).toBe(before);
    });
    it("keeps every generated and simulated position in Ashiyana", () => {
        const world = operationalWorld(availableWorlds[0]!);
        const config = { ...presetConfig("realistic", 17), drivers: 3, restaurants: 2, orders: 4 };
        const initial = generateConfiguredScenario(world, config);
        expect(generateConfiguredScenario(world, config)).toEqual(initial);
        expect(world.network.nodes.every(p => insideZone(ASHIYANA_ZONE, p))).toBe(true);
        const result = runSimulation(initial, { maxTicks: 500, driverSpeed: WORLD_SPEED });
        expect(result.completed).toBe(true);
        for (const state of result.history) {
            expect(state.drivers.every(d => insideZone(ASHIYANA_ZONE, d.location))).toBe(true);
            expect(state.orders.every(o => insideZone(ASHIYANA_ZONE, o.pickup) && insideZone(ASHIYANA_ZONE, o.dropoff))).toBe(true);
        }
    });
});

it("snaps to a reachable node instead of a closer disconnected component", () => {
    const network = buildNetwork([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 3 }, { x: 90, y: 3 }], [[0, 1], [2, 3]]);
    const world: LoadedWorld = { id: "fixture", label: "Fixture", width: 100, height: 100,
        network, water: [], barriers: [], geo: { north: 1, south: 0, west: 0, east: 1 }, attribution: "", onewayEdges: 0 };
    const result = validatePlacement(world, { x: 0, y: 0 }, { x: 40, y: 3 });
    expect(result).toMatchObject({ ok: true, placement: { point: { x: 40, y: 0 } } });
    expect(validatePlacement(world, { x: 0, y: 0 }, { x: 101, y: 3 }).ok).toBe(false);
});

it("renders and interpolates the engine leg across a corner", () => {
    const network = buildNetwork([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], [[0, 1], [1, 2]]);
    const current: SimulationState = { time: 0, network,
        drivers: [{ id: "d", location: { x: 0, y: 0 }, status: "busy" }],
        orders: [{ id: "o", driverId: "d", status: "picked_up", createdAt: 0,
            pickup: { x: 0, y: 0 }, dropoff: { x: 10, y: 10 } }] };
    const target = current.orders[0]!.dropoff;
    const route = planRoute(network, current.drivers[0]!.location, target);
    expect(driverRoute(current, current.drivers[0]!, target)).toEqual(route);
    const next = tick(current, 15);
    const paths = motionPaths(current, next);
    const halfway = renderMotion(current, paths, .5);
    expect(halfway.drivers[0]!.location).toEqual(moveAlong(current.drivers[0]!.location, route, 7.5).location);
    expect(halfway.drivers[0]!.route).toEqual(moveAlong(current.drivers[0]!.location, route, 7.5).route);
    expect(renderMotion(current, paths, 1).drivers[0]!.location).toEqual(next.drivers[0]!.location);
    expect(current.drivers[0]!.location).toEqual({ x: 0, y: 0 });
});

it("keeps the floating editor out of the map workspace grid sizing rules", () => {
    const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    expect(css).not.toMatch(/\.left:has\(\.placement-panel\)/);
    expect(css).toMatch(/\.map-workspace\s*\{[^}]*grid-template-rows:\s*minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.placement-panel\s*\{[^}]*position:\s*absolute/);
});
