import { compareStrategies, formatComparisonTable } from "./compare.js";
import { orderCountForLoad } from "./load.js";
import { strategyRegistry } from "./strategies.js";

// Exploration uses the tuning seeds (1-30), never the evaluation seeds.
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i);
const area = { width: 20, height: 20, driverCount: 10, duration: 100 };
const prep = { minPrep: 5, maxPrep: 25, predictionNoise: 0, predictionBias: 0 };

for (const load of [0.3, 0.6, 0.8]) {
    const orderCount = orderCountForLoad(area, load);
    const reports = compareStrategies({
        baseConfig: { ...area, orderCount, prep },
        seeds: SEEDS,
        strategies: strategyRegistry,
        maxTicks: 3000
    });
    console.log(
        `\nImmediate dispatch, prep 5-25 ticks, nominal load ${Math.round(load * 100)}% (${orderCount} orders, seeds 1-${SEEDS.length})`
    );
    console.log(formatComparisonTable(reports));
}