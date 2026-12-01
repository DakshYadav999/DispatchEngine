import { compareStrategies, formatComparisonTable } from "./compare.js";
import { orderCountForLoad } from "./load.js";
import { createScoringStrategy, type StrategyInfo } from "./strategies.js";

const TUNING_SEEDS = Array.from({ length: 50 }, (_, i) => 1 + i);
const area = { width: 20, height: 20, driverCount: 10, duration: 100 };
const loads = [0.6, 0.8, 0.95];
const weights = [0, 0.1, 0.25, 0.5, 1]; // weight 0 behaves exactly like nearest-driver

const candidates: StrategyInfo[] = weights.map((w) => ({
    id: `w${w}`,
    label: w === 0 ? "weight 0 (nearest)" : `idle weight ${w}`,
    description: "",
    strategy: createScoringStrategy({ idleWeight: w })
}));

for (const load of loads) {
    const orderCount = orderCountForLoad(area, load);
    const reports = compareStrategies({
        baseConfig: { ...area, orderCount },
        seeds: TUNING_SEEDS,
        strategies: candidates,
        maxTicks: 3000
    });
    console.log(`\nTUNING: load ${Math.round(load * 100)}% (${orderCount} orders, seeds 1-50)`);
    console.log(formatComparisonTable(reports));
}