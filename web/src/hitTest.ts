import type { SimulationState } from "@dispatchlab/engine";
import type { Entity } from "./selection";
import { SYNTHETIC_VIEWPORT, toCanvasX, toCanvasY, type Viewport } from "./viewport";
import { mapPlaces } from "./visibility";
import type { Point } from "@dispatchlab/engine";

export function entityPosition(state: SimulationState, entity: Entity): Point | null {
    if (entity.kind === "driver") return state.drivers.find(d => d.id === entity.id)?.location ?? null;
    const places = mapPlaces(state, true);
    return (entity.kind === "restaurant" ? places.restaurants : places.customers).find(p => p.id === entity.id)?.location ?? null;
}

export function customerAtPoint(state: SimulationState, x: number, y: number, vp: Viewport): string | null {
    let best: string | null = null;
    let distance = 12;
    for (const c of mapPlaces(state, true).customers) {
        const d = Math.hypot(toCanvasX(vp, c.location.x) - x, toCanvasY(vp, c.location.y) - y);
        if (d <= distance) { best = c.id; distance = d; }
    }
    return best;
}

// x and y are in logical canvas units. Returns the id of the closest driver within `radius`, or null.
export function driverAtPoint(
    state: SimulationState,
    x: number,
    y: number,
    radius = 14,
    vp: Viewport = SYNTHETIC_VIEWPORT
): string | null {
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const d of state.drivers) {
        const dist = Math.hypot(toCanvasX(vp, d.location.x) - x, toCanvasY(vp, d.location.y) - y);
        if (dist <= radius && dist < bestDistance) {
            best = d.id;
            bestDistance = dist;
        }
    }
    return best;
}

// Drivers sit on top, so they win. Then the closest restaurant or home.
export function entityAtPoint(
    state: SimulationState,
    x: number,
    y: number,
    vp: Viewport = SYNTHETIC_VIEWPORT,
    allPlaces = false
): Entity | null {
    const driver = driverAtPoint(state, x, y, 14, vp);
    if (driver !== null) return { kind: "driver", id: driver };

    let best: Entity | null = null;
    let bestDistance = Infinity;
    const places = mapPlaces(state, allPlaces);
    for (const o of places.restaurants) {
        const dist = Math.hypot(toCanvasX(vp, o.location.x) - x, toCanvasY(vp, o.location.y) - y);
        if (dist <= 14 && dist < bestDistance) {
            best = { kind: "restaurant", id: o.id };
            bestDistance = dist;
        }
    }
    for (const o of places.customers) {
        const dist = Math.hypot(toCanvasX(vp, o.location.x) - x, toCanvasY(vp, o.location.y) - y);
        if (dist <= 12 && dist < bestDistance) {
            best = { kind: "customer", id: o.id };
            bestDistance = dist;
        }
    }
    return best;
}
