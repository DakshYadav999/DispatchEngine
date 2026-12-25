import { distance } from "./geometry.js";
import {
    findNearestDriver,
    nearestDriverStrategy,
    type Assignment,
    type AssignmentStrategy
} from "./assignment.js";
import type { Driver } from "./types.js";

export type ScoringOptions = { idleWeight: number };

// Lower score wins: distance to pickup, minus a bonus for drivers who have waited longer.
export function createScoringStrategy(options: ScoringOptions): AssignmentStrategy {
    const { idleWeight } = options;
    if (!Number.isFinite(idleWeight) || idleWeight < 0) {
        throw new RangeError(`idleWeight must be a number >= 0, got ${idleWeight}`);
    }

    return (waitingOrders, idleDrivers, time, context) => {
        let available = idleDrivers;
        const assignments: Assignment[] = [];

        for (const order of waitingOrders) {
            let best: Driver | undefined;
            let bestScore = Infinity;

            for (const driver of available) {
                const idleTime = Math.max(0, time - (driver.idleSince ?? 0));
                const score = (context?.distance ?? distance)(driver.location, order.pickup) / (context?.speed ?? 1) - idleWeight * idleTime;
                if (score < bestScore) {   // strict <, so ties go to the earlier driver
                    best = driver;
                    bestScore = score;
                }
            }

            if (best === undefined) continue;
            const chosen = best;
            assignments.push({ orderId: order.id, driverId: chosen.id });
            available = available.filter((d) => d.id !== chosen.id);
        }

        return assignments;
    };
}

export const DEFAULT_IDLE_WEIGHT = 0.5;

export type StrategyInfo = {
    id: string;
    label: string;
    description: string;
    strategy: AssignmentStrategy;
};

export type JitOptions = {
    buffer: number;        // ticks to dispatch earlier (positive) or later (negative) than the predicted need
    driverSpeed?: number;  // the speed the dispatcher assumes drivers travel at
};

// Same nearest-driver choice as the baseline. Only the TIMING differs: an order is held
// until a driver leaving now would arrive when the food is predicted to be ready.
export function createJustInTimeStrategy(options: JitOptions): AssignmentStrategy {
    const { buffer, driverSpeed = 1 } = options;
    if (!Number.isFinite(buffer)) {
        throw new RangeError(`buffer must be a finite number, got ${buffer}`);
    }
    if (!Number.isFinite(driverSpeed) || driverSpeed <= 0) {
        throw new RangeError(`driverSpeed must be a number > 0, got ${driverSpeed}`);
    }

    return (waitingOrders, idleDrivers, time, context) => {
        let available = idleDrivers;
        const assignments: Assignment[] = [];

        for (const order of waitingOrders) {
            const driver = findNearestDriver(available, order, context?.distance);
            if (driver === undefined) continue;

            if (order.predictedReadyAt !== undefined) {
                const travelTime = (context?.distance ?? distance)(driver.location, order.pickup) / (context?.speed ?? driverSpeed);
                const departAt = order.predictedReadyAt - travelTime - buffer;
                // Too early: hold the order and leave the driver free for other orders.
                if (time < departAt) continue;
            }

            assignments.push({ orderId: order.id, driverId: driver.id });
            available = available.filter((d) => d.id !== driver.id);
        }

        return assignments;
    };
}

export type BufferEstimatorOptions = {
    quantile: number;       // in (0, 1]: share of orders where the driver should be there by the time food is ready
    slack: number;          // extra ticks for whole-tick rounding
    windowSize: number;     // how many of the most recent errors to learn from
    warmup: number;         // observations needed before the estimate is trusted
    initialBuffer: number;  // buffer used until the warm-up is over
    minBuffer: number;
    maxBuffer: number;
};

// errors are predictedReadyAt - readyAt: positive = the platform guessed too late.
export function estimateBuffer(
    errors: readonly number[],
    options: BufferEstimatorOptions
): number {
    const recent = errors.slice(-options.windowSize);
    if (recent.length === 0 || recent.length < options.warmup) {
        return options.initialBuffer;
    }
    const sorted = [...recent].sort((a, b) => a - b);
    // nearest-rank quantile; the 1e-9 protects against floating-point noise like 7.000000000000001
    const rank = Math.max(1, Math.ceil(options.quantile * sorted.length - 1e-9));
    const q = sorted[rank - 1] ?? options.initialBuffer;
    return Math.min(options.maxBuffer, Math.max(options.minBuffer, options.slack + q));
}

export type AdaptiveJitOptions = {
    quantile: number;
    slack: number;
    windowSize: number;
    warmup: number;
    initialBuffer: number;
    minBuffer?: number;
    maxBuffer?: number;
    driverSpeed?: number;
};

// Same hold rule as the fixed just-in-time strategy, but the buffer is re-estimated at every
// decision from how wrong the platform's recent predictions were.
export function createAdaptiveJitStrategy(options: AdaptiveJitOptions): AssignmentStrategy {
    const { quantile, slack, windowSize, warmup, initialBuffer } = options;
    const driverSpeed = options.driverSpeed ?? 1;
    const minBuffer = options.minBuffer ?? -10;
    const maxBuffer = options.maxBuffer ?? 30;

    if (!(quantile > 0 && quantile <= 1)) {
        throw new RangeError(`quantile must be in (0, 1], got ${quantile}`);
    }
    if (!Number.isFinite(slack)) {
        throw new RangeError(`slack must be a finite number, got ${slack}`);
    }
    if (!Number.isInteger(windowSize) || windowSize < 1) {
        throw new RangeError(`windowSize must be a whole number >= 1, got ${windowSize}`);
    }
    if (!Number.isInteger(warmup) || warmup < 0) {
        throw new RangeError(`warmup must be a whole number >= 0, got ${warmup}`);
    }
    if (!Number.isFinite(initialBuffer)) {
        throw new RangeError(`initialBuffer must be a finite number, got ${initialBuffer}`);
    }
    if (!Number.isFinite(minBuffer) || !Number.isFinite(maxBuffer) || minBuffer > maxBuffer) {
        throw new RangeError("minBuffer and maxBuffer must be finite, with minBuffer <= maxBuffer");
    }
    if (!Number.isFinite(driverSpeed) || driverSpeed <= 0) {
        throw new RangeError(`driverSpeed must be a number > 0, got ${driverSpeed}`);
    }

    return (waitingOrders, idleDrivers, time, context) => {
        const buffer = estimateBuffer(context?.predictionErrors ?? [], {
            quantile, slack, windowSize, warmup, initialBuffer, minBuffer, maxBuffer
        });
        return createJustInTimeStrategy({ buffer, driverSpeed })(waitingOrders, idleDrivers, time, context);
    };
}

// Provisional until chosen on the tuning seeds.
export const ADAPTIVE_DEFAULTS = { quantile: 0.85, slack: 1, windowSize: 30, warmup: 5 };
export const DEFAULT_JIT_BUFFER = 6; // placeholder until chosen on the tuning seeds

export const strategyRegistry: readonly StrategyInfo[] = [
    {
        id: "nearest",
        label: "Nearest driver",
        description: "Each order takes the closest free driver.",
        strategy: nearestDriverStrategy
    },
    {
        id: "scoring",
        label: "Distance + idle time",
        description: "Balances pickup distance against how long a driver has been waiting.",
        strategy: createScoringStrategy({ idleWeight: DEFAULT_IDLE_WEIGHT })
    },
    {
        id: "jit",
        label: "Just-in-time (nearest)",
        description: "Holds an order until a driver can arrive when the food is predicted to be ready.",
        strategy: createJustInTimeStrategy({ buffer: DEFAULT_JIT_BUFFER })
    },
    {
        id: "jit-adaptive",
        label: "Just-in-time (adaptive buffer)",
        description: "Learns its safety margin from how wrong recent ready-time predictions were.",
        strategy: createAdaptiveJitStrategy({ ...ADAPTIVE_DEFAULTS, initialBuffer: DEFAULT_JIT_BUFFER })
    }
];

export function getStrategy(id: string): AssignmentStrategy {
    const info = strategyRegistry.find((s) => s.id === id);
    if (info === undefined) {
        throw new Error(`Unknown strategy: ${id}`);
    }
    return info.strategy;
}