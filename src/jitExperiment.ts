import { nearestDriverStrategy } from "./assignment.js";
import { compareStrategies, type StrategyReport, type Summary } from "./compare.js";
import { orderCountForLoad } from "./load.js";
import { createJustInTimeStrategy, type StrategyInfo } from "./strategies.js";

// "tune" uses seeds 1-50: choose the buffer here.
// "eval" uses seeds 101-150: run it once, after the buffer is chosen.
const mode = process.argv[2] === "eval" ? "eval" : "tune";
const firstSeed = mode === "eval" ? 101 : 1;
const SEEDS = Array.from({ length: 50 }, (_, i) => firstSeed + i);

const area = { width: 20, height: 20, driverCount: 10, duration: 100 };
const loads = [0.6, 0.8, 0.95];
const buffers = [0, 3, 6,9,12];// buffer 0 behaves exactly like nearest-driver
const predictions = [
    { name: "exact predictions", noise: 0, bias: 0 },
    { name: "noise +-3", noise: 3, bias: 0 },
    { name: "noise +-6", noise: 6, bias: 0 },
    { name: "optimistic (bias -4), noise +-3", noise: 3, bias: -4 },
    { name: "pessimistic (bias +4), noise +-3", noise: 3, bias: 4 }
];

const strategies: StrategyInfo[] = [
    { id: "immediate", label: "immediate (nearest)", description: "", strategy: nearestDriverStrategy },
    ...buffers.map((b): StrategyInfo => ({
        id: `jit${b}`,
        label: `just-in-time, buffer ${b}`,
        description: "",
        strategy: createJustInTimeStrategy({ buffer: b })
    }))
];

const mean = (s: Summary | null): string => (s === null ? "n/a" : s.mean.toFixed(2));

function table(reports: StrategyReport[]): string {
    const header = [
        "Strategy", "Avg delivery", "p95", "Driver wait", "Food wait", "Completed",
        "vs immediate (better/worse/same)"
    ];
    const rows = reports.map((r) => [
        r.label,
        mean(r.avgDeliveryTime),
        mean(r.p95DeliveryTime),
        mean(r.avgDriverWait),
        mean(r.avgFoodWait),
        r.completionRate === null ? "n/a" : `${(r.completionRate.mean * 100).toFixed(1)}%`,
        r.vsBaseline === null
            ? "(baseline)"
            : `${r.vsBaseline.better}/${r.vsBaseline.worse}/${r.vsBaseline.same}`
    ]);
    const widths = header.map((h, c) => Math.max(h.length, ...rows.map((row) => row[c]!.length)));
    const line = (cells: string[]): string =>
        cells.map((cell, c) => cell.padEnd(widths[c]!)).join("  ");
    return [line(header), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

console.log(`Mode: ${mode} (seeds ${SEEDS[0]}-${SEEDS[SEEDS.length - 1]})`);

for (const load of loads) {
    const orderCount = orderCountForLoad(area, load);
    console.log(
        `\n=== Nominal load ${Math.round(load * 100)}% (${orderCount} orders, ${area.driverCount} drivers, prep 5-25) ===`
    );
    for (const p of predictions) {
        const reports = compareStrategies({
            baseConfig: {
                ...area,
                orderCount,
                prep: { minPrep: 5, maxPrep: 25, predictionNoise: p.noise, predictionBias: p.bias }
            },
            seeds: SEEDS,
            strategies,
            maxTicks: 3000
        });
        console.log(`\n${p.name}`);
        console.log(table(reports));
    }
}