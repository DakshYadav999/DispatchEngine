import type { SimulationState } from "@dispatchlab/engine";
import type { Entity } from "./selection";
import { SYNTHETIC_VIEWPORT, toCanvasX, toCanvasY, type Viewport } from "./viewport";
import { customersToShow, restaurantsToShow } from "./visibility";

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
    vp: Viewport = SYNTHETIC_VIEWPORT
): Entity | null {
    const driver = driverAtPoint(state, x, y, 14, vp);
    if (driver !== null) return { kind: "driver", id: driver };

    let best: Entity | null = null;
    let bestDistance = Infinity;
    for (const o of restaurantsToShow(state)) {
        const dist = Math.hypot(toCanvasX(vp, o.pickup.x) - x, toCanvasY(vp, o.pickup.y) - y);
        if (dist <= 14 && dist < bestDistance) {
            best = { kind: "restaurant", id: o.id };
            bestDistance = dist;
        }
    }
    for (const o of customersToShow(state)) {
        const dist = Math.hypot(toCanvasX(vp, o.dropoff.x) - x, toCanvasY(vp, o.dropoff.y) - y);
        if (dist <= 12 && dist < bestDistance) {
            best = { kind: "customer", id: o.id };
            bestDistance = dist;
        }
    }
    return best;
}
