import type { SimulationState } from "@dispatchlab/engine";
import { sx, sy } from "./drawState";

// x and y are in canvas pixels. Returns the id of the closest driver within `radius`, or null.
export function driverAtPoint(
    state: SimulationState,
    x: number,
    y: number,
    radius = 14
): string | null {
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const d of state.drivers) {
        const dist = Math.hypot(sx(d.location.x) - x, sy(d.location.y) - y);
        if (dist <= radius && dist < bestDistance) {
            best = d.id;
            bestDistance = dist;
        }
    }
    return best;
}