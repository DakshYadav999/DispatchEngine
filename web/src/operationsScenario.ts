import {
    createRng, generateScenario, orderCountForLoad, placeOnNodes,
    type LoadedWorld, type SimulationState
} from "@dispatchlab/engine";

export type OperationsMode = "realistic" | "stress";
export const WORLD_SPEED = 250; // metres per tick, 15 km/h at 60 seconds per tick
export const WORLD_DRIVER_COUNT = 5;
export const WORLD_DURATION = 90;

// Presets are synthetic assumptions, not measured restaurant or fleet data.
// Stress increases arrivals with the same fleet and speed.
export function generateOperationsScenario(
    world: LoadedWorld, seed: number, load: number, mode: OperationsMode
): SimulationState {
    const area = {
        width: world.width, height: world.height, driverCount: WORLD_DRIVER_COUNT,
        duration: WORLD_DURATION, driverSpeed: WORLD_SPEED
    };
    const base = generateScenario({
        seed, width: area.width, height: area.height, driverCount: area.driverCount,
        duration: area.duration,
        orderCount: orderCountForLoad(area, load * (mode === "stress" ? 1.75 : 1)),
        prep: { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 }
    });
    const placed = placeOnNodes(base, world.network, seed);
    const arrivals = createRng(seed ^ 0x4d3c2b1a);
    const kitchens = createRng(seed ^ 0x751ad32f);
    // Reuse a small set of restaurant locations throughout a run.
    const restaurants = Array.from(new Map(
        placed.orders.map(o => [String(o.pickup.x) + "," + String(o.pickup.y), o.pickup])
    ).values()).slice(0, 12);
    const orders = placed.orders.map(o => {
        // A mixture of uniform and triangular arrivals creates a midday peak.
        const phase = arrivals() < 0.65 ? (arrivals() + arrivals()) / 2 : arrivals();
        const createdAt = Math.min(WORLD_DURATION - 1, Math.floor(phase * WORLD_DURATION));
        const pickup = restaurants[Math.floor(kitchens() * restaurants.length)] ?? o.pickup;
        let dropoff = o.dropoff;
        if (dropoff.x === pickup.x && dropoff.y === pickup.y) {
            const other = world.network.nodes.find(n => n.x !== pickup.x || n.y !== pickup.y);
            if (other) dropoff = { x: other.x, y: other.y };
        }
        return {
            ...o, pickup, dropoff, createdAt,
            ...(o.readyAt === undefined ? {} : { readyAt: createdAt + o.readyAt - o.createdAt }),
            ...(o.predictedReadyAt === undefined ? {} : {
                predictedReadyAt: createdAt + o.predictedReadyAt - o.createdAt
            })
        };
    }).sort((a, b) => a.createdAt - b.createdAt);
    return { ...placed, orders };
}
