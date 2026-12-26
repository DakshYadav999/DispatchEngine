import { computeMetrics, type Metrics, type Point, type RunResult, type SimulationState } from "@dispatchlab/engine";

type SnapshotPlace = { id: string; location: Point };
type SnapshotOrder = {
    id: string; pickup: Point; dropoff: Point; createdAt: number;
    restaurantId?: string; customerId?: string; readyAt?: number; predictedReadyAt?: number;
};

// Plain data only. The world ID identifies the separately loaded road network.
export type ScenarioSnapshot = {
    version: 1; worldId: string; seed: number;
    drivers: SnapshotPlace[]; restaurants: SnapshotPlace[]; customers: SnapshotPlace[]; orders: SnapshotOrder[];
};
export type RunMetadata = {
    version: 1; scenario: ScenarioSnapshot; strategyId: string; seed: number; summary: Metrics;
};
const point = (p: Point): Point => ({ x: p.x, y: p.y });

export function scenarioSnapshot(worldId: string, seed: number, initial: SimulationState): ScenarioSnapshot {
    if (initial.time !== 0) throw new Error("Capture the initial scenario, before playback.");
    const places = (items: readonly SnapshotPlace[]) => items.map(p => ({ id: p.id, location: point(p.location) }));
    return {
        version: 1, worldId, seed, drivers: places(initial.drivers),
        restaurants: places(initial.restaurants ?? []), customers: places(initial.customers ?? []),
        orders: initial.orders.map(o => ({
            id: o.id, pickup: point(o.pickup), dropoff: point(o.dropoff), createdAt: o.createdAt,
            ...(o.restaurantId === undefined ? {} : { restaurantId: o.restaurantId }),
            ...(o.customerId === undefined ? {} : { customerId: o.customerId }),
            ...(o.readyAt === undefined ? {} : { readyAt: o.readyAt }),
            ...(o.predictedReadyAt === undefined ? {} : { predictedReadyAt: o.predictedReadyAt })
        }))
    };
}

export function runMetadata(scenario: ScenarioSnapshot, strategyId: string, run: RunResult): RunMetadata {
    return { version: 1, scenario, strategyId, seed: scenario.seed, summary: computeMetrics(run) };
}
