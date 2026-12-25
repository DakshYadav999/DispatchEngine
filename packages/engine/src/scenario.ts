import { createRng, randomInt, randomPoint } from "./random.js";
import type { Driver, Order, SimulationState } from "./types.js";
import type { Point } from "./geometry.js";
import { routerFor, type RoadNetwork } from "./roads.js";
export type PrepConfig = {
    minPrep: number;          // shortest prep time in ticks
    maxPrep: number;          // longest prep time in ticks
    predictionNoise: number;  // prediction error is a whole number from -noise to +noise
    predictionBias: number;   // added to every prediction (negative = too optimistic)
};

export type ScenarioConfig = {
    seed: number;
    width: number;
    height: number;
    driverCount: number;
    orderCount: number;
    duration: number; // orders appear at times 0 .. duration - 1
    prep?: PrepConfig;
    network?: RoadNetwork;
};

type Rng = () => number;

function assertWholeNumber(name: string, value: number): void {
    if (!Number.isInteger(value) || value < 0) {
        throw new RangeError(`${name} must be a whole number >= 0, got ${value}`);
    }
}
function assertDimension(name: string, value: number): void {
    if (!Number.isFinite(value) || value < 0) {
        throw new RangeError(`${name} must be a finite number >= 0, got ${value}`);
    }
}

function assertPrep(prep: PrepConfig): void {
    assertWholeNumber("minPrep", prep.minPrep);
    assertWholeNumber("maxPrep", prep.maxPrep);
    assertWholeNumber("predictionNoise", prep.predictionNoise);
    if (!Number.isInteger(prep.predictionBias)) {
        throw new RangeError(`predictionBias must be a whole number, got ${prep.predictionBias}`);
    }
    if (prep.minPrep > prep.maxPrep) {
        throw new RangeError("minPrep must be <= maxPrep");
    }
}

export function generateDrivers(
    rng: Rng, count: number, width: number, height: number
): Driver[] {
    const drivers: Driver[] = [];
    for (let i = 0; i < count; i++) {
        drivers.push({
            id: `driver-${i + 1}`,
            location: randomPoint(rng, width, height),
            status: "idle"
        });
    }
    return drivers;
}

export function generateOrders(
    rng: Rng,
    count: number,
    width: number,
    height: number,
    duration: number,
    prep?: { config: PrepConfig; rng: Rng }
): Order[] {
    const orders: Order[] = [];
    for (let i = 0; i < count; i++) {
        // call order matters for reproducibility: pickup, dropoff, createdAt
        const pickup = randomPoint(rng, width, height);
        const dropoff = randomPoint(rng, width, height);
        const createdAt = randomInt(rng, 0, duration - 1);

        const order: Order = {
            id: `order-${i + 1}`,
            pickup,
            dropoff,
            status: "created",
            createdAt
        };

        if (prep !== undefined) {
            // Exactly two draws per order from the prep stream, whatever the settings,
            // so changing the noise never changes the true prep times.
            const prepTicks = randomInt(prep.rng, prep.config.minPrep, prep.config.maxPrep);
            const noise =
                randomInt(prep.rng, 0, 2 * prep.config.predictionNoise) -
                prep.config.predictionNoise;
            const readyAt = createdAt + prepTicks;
            order.readyAt = readyAt;
            // A prediction can never be earlier than the order itself.
            order.predictedReadyAt = Math.max(
                createdAt,
                readyAt + prep.config.predictionBias + noise
            );
        }

        orders.push(order);
    }
    // assignOrders is first-come-first-served in array order, so sort by arrival.
    // Array.sort is stable, so ties keep generation (id) order.
    return orders.sort((a, b) => a.createdAt - b.createdAt);
}

export function generateScenario(config: ScenarioConfig): SimulationState {
    const { seed, width, height, driverCount, orderCount, duration, prep } = config;
    assertDimension("width", width);
    assertDimension("height", height);
    assertWholeNumber("driverCount", driverCount);
    assertWholeNumber("orderCount", orderCount);
    assertWholeNumber("duration", duration);
    if (orderCount > 0 && duration < 1) {
        throw new RangeError("duration must be >= 1 when orderCount > 0");
    }
    if (prep !== undefined) assertPrep(prep);

    // Three independent streams, so changing one setting never shifts another's values.
    const driverRng = createRng(seed);
    const orderRng = createRng(seed ^ 0x9e3779b9);
    const prepRng = createRng(seed ^ 0x85ebca6b);

        const state: SimulationState = {
        time: 0,
        drivers: generateDrivers(driverRng, driverCount, width, height),
        orders: generateOrders(
            orderRng,
            orderCount,
            width,
            height,
            duration,
            prep === undefined ? undefined : { config: prep, rng: prepRng }
        )
    };
    const network = config.network;
    return network === undefined ? state : placeOnRoads(state, network);
}
// Put every driver, pickup and dropoff on the nearest intersection, and attach the network.
// The random draws are unchanged, so a scenario is the same with or without roads, just snapped.
export function placeOnRoads(state: SimulationState, network: RoadNetwork): SimulationState {
    const router = routerFor(network);
    const snap = (p: Point): Point => {
        const node = network.nodes[router.nearestNode(p)]!;
        return { x: node.x, y: node.y };
    };
    return {
        ...state,
        network,
        drivers: state.drivers.map((d) => ({ ...d, location: snap(d.location) })),
        orders: state.orders.map((o) => ({ ...o, pickup: snap(o.pickup), dropoff: snap(o.dropoff) }))
    };
}