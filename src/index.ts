import { compareStrategies, formatComparisonTable } from "./compare.js";
import { orderCountForLoad } from "./load.js";
import { strategyRegistry } from "./strategies.js";

const EVALUATION_SEEDS = Array.from({ length: 50 }, (_, i) => 101 + i);
const area = { width: 20, height: 20, driverCount: 10, duration: 100 };
const loads = [0.3, 0.6, 0.8, 0.95, 1.1];

for (const load of loads) {
    const orderCount = orderCountForLoad(area, load);
    const reports = compareStrategies({
        baseConfig: { ...area, orderCount },
        seeds: EVALUATION_SEEDS,
        strategies: strategyRegistry,
        maxTicks: 3000
    });
    console.log(
        `\nLoad ${Math.round(load * 100)}% (${orderCount} orders, ${area.driverCount} drivers, ${EVALUATION_SEEDS.length} seeds)`
    );
    console.log(formatComparisonTable(reports));
}