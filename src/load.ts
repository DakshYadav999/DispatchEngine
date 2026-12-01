import { distance } from "./geometry.js";
import { createRng, randomPoint } from "./random.js";

type Area = { width: number; height: number; driverCount: number; duration: number; driverSpeed?: number };

// Average straight-line distance between two random points in the area.
// A fixed seed means the answer is always identical for the same area.
export function estimateMeanDistance(width: number, height: number, samples = 20000): number {
    const rng = createRng(12345);
    let total = 0;
    for (let i = 0; i < samples; i++) {
        total += distance(randomPoint(rng, width, height), randomPoint(rng, width, height));
    }
    return total / samples;
}

function checkArea(area: Area): void {
    if (!Number.isInteger(area.driverCount) || area.driverCount < 1) {
        throw new RangeError(`driverCount must be a whole number >= 1, got ${area.driverCount}`);
    }
    if (!Number.isInteger(area.duration) || area.duration < 1) {
        throw new RangeError(`duration must be a whole number >= 1, got ${area.duration}`);
    }
    if (area.driverSpeed !== undefined && !(area.driverSpeed > 0)) {
        throw new RangeError(`driverSpeed must be > 0, got ${area.driverSpeed}`);
    }
}

// Each order costs about two average trips (to the pickup, then to the dropoff).
// loadFactor = distance demanded / distance the drivers can cover while orders arrive.
// Around 1 means the drivers are just keeping up; above 1 a backlog builds.
export function loadFactor(config: Area & { orderCount: number }): number {
    checkArea(config);
    const speed = config.driverSpeed ?? 1;
    const meanDistance = estimateMeanDistance(config.width, config.height);
    const demand = config.orderCount * 2 * meanDistance;
    const capacity = config.driverCount * speed * config.duration;
    return demand / capacity;
}

export function orderCountForLoad(area: Area, targetLoad: number): number {
    checkArea(area);
    if (!Number.isFinite(targetLoad) || targetLoad < 0) {
        throw new RangeError(`targetLoad must be a number >= 0, got ${targetLoad}`);
    }
    const speed = area.driverSpeed ?? 1;
    const meanDistance = estimateMeanDistance(area.width, area.height);
    const capacity = area.driverCount * speed * area.duration;
    return Math.round((targetLoad * capacity) / (2 * meanDistance));
}