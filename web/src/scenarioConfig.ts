import {
    createRng, generateScenario, placeOnNodes, SCENARIO_LIMITS, withScenarioPlaces,
    type LoadedWorld, type ScenarioSetup
} from "@dispatchlab/engine";
import { WORLD_DURATION, WORLD_SPEED } from "./operationsScenario";

export const PRESETS = ["realistic", "stress", "lunch", "dinner", "shortage"] as const;
export type Preset = typeof PRESETS[number];
export type ScenarioConfig = { preset: Preset; drivers: number; restaurants: number; orders: number; seed: number };
export const PRESET_LABELS: Record<Preset, string> = {
    realistic: "Realistic operations", stress: "Stress test", lunch: "Lunch rush",
    dinner: "Dinner rush", shortage: "Driver shortage"
};
export const LIMITS = { ...SCENARIO_LIMITS, seed: 2147483647 } as const;

export function presetConfig(preset: Preset, seed = 1): ScenarioConfig {
    const counts = {
        realistic: [20, 15, 40], stress: [20, 15, 100], lunch: [15, 12, 60],
        dinner: [15, 12, 65], shortage: [6, 15, 50]
    }[preset]!;
    return { preset, drivers: counts[0]!, restaurants: counts[1]!, orders: counts[2]!, seed };
}

export function validateConfig(c: ScenarioConfig): string | null {
    if (!PRESETS.includes(c.preset)) return "Choose a supported preset.";
    for (const key of ["drivers", "restaurants", "orders"] as const) {
        if (!Number.isInteger(c[key]) || c[key] < 1 || c[key] > LIMITS[key])
            return key + " must be a whole number from 1 to " + LIMITS[key] + ".";
    }
    if (c.restaurants > c.orders) return "Restaurant count cannot exceed order count.";
    if (!Number.isInteger(c.seed) || c.seed < 0 || c.seed > LIMITS.seed)
        return "Seed must be a whole number from 0 to " + LIMITS.seed + ".";
    return null;
}

// Presets set defaults and arrival shape. Explicit counts always take precedence.
export function generateConfiguredScenario(world: LoadedWorld, c: ScenarioConfig): ScenarioSetup {
    const error = validateConfig(c);
    if (error) throw new RangeError(error);
    if (c.restaurants > world.network.nodes.length) throw new RangeError("Not enough road nodes for restaurants.");
    const duration = c.preset === "lunch" || c.preset === "dinner" ? 180 : WORLD_DURATION;
    const base = generateScenario({
        seed: c.seed, width: world.width, height: world.height, driverCount: c.drivers,
        orderCount: c.orders, duration,
        prep: { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 }
    });
    const placed = placeOnNodes(base, world.network, c.seed);
    const rng = createRng(c.seed ^ 0x1a7942b3);
    const nodes = world.network.nodes.filter(n => world.id !== "ashiyana" ||
        (n.x >= 550 && n.x <= 3350 && n.y >= 1800 && n.y <= 3550));
    if (nodes.length < c.restaurants) throw new RangeError("Not enough service-area road nodes for restaurants.");
    for (let i = 0; i < c.restaurants; i++) {
        const j = i + Math.floor(rng() * (nodes.length - i));
        [nodes[i], nodes[j]] = [nodes[j]!, nodes[i]!];
    }
    const kitchens = nodes.slice(0, c.restaurants).map(n => ({ x: n.x, y: n.y }));
    const orders = placed.orders.map((o, i) => {
        const u = rng();
        const v = rng();
        // Rushes concentrate arrivals around different points in the three-hour window.
        const phase = c.preset === "lunch" ? (u + v + u) / 3 * 0.75 :
            c.preset === "dinner" ? 0.25 + (u + v + v) / 3 * 0.75 :
            c.preset === "stress" ? 0.35 + u * 0.3 : (u + v) / 2;
        const createdAt = Math.min(duration - 1, Math.floor(phase * duration));
        const pickup = kitchens[i < kitchens.length ? i : Math.floor(rng() * kitchens.length)]!;
        let dropoff = o.dropoff;
        if (dropoff.x === pickup.x && dropoff.y === pickup.y) {
            const n = world.network.nodes.find(p => p.x !== pickup.x || p.y !== pickup.y);
            if (n) dropoff = { x: n.x, y: n.y };
        }
        return {
            ...o, pickup, dropoff, createdAt,
            readyAt: createdAt + (o.readyAt! - o.createdAt),
            predictedReadyAt: createdAt + (o.predictedReadyAt! - o.createdAt)
        };
    }).sort((a, b) => a.createdAt - b.createdAt);
    return withScenarioPlaces({ ...placed, orders });
}
