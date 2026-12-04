import { nearestDriverStrategy } from "./assignment.js";
import { compareStrategies, type StrategyReport, type Summary } from "./compare.js";
import { orderCountForLoad } from "./load.js";
import {
    DEFAULT_JIT_BUFFER,
    createAdaptiveJitStrategy,
    createJustInTimeStrategy,
    type StrategyInfo
} from "./strategies.js";

// "tune" uses seeds 1-50: choose the adaptive settings here.
// "eval" uses seeds 101-150: run it once, after CHOSEN is set from the tuning output.
const mode = process.argv[2] === "eval" ? "eval" : "tune";
const SEEDS = Array.from({ length: 50 }, (_, i) => (mode === "eval" ? 101 : 1) + i);

const CHOSEN = { quantile: 0.85, slack: 1 }; // edit after tuning, before eval
const PASS_MARGIN = 0.3; // ticks: roughly one standard error of a 50-seed mean, fixed before tuning

const area = { width: 20, height: 20, driverCount: 10, duration: 100 };
const loads = [0.6, 0.8, 0.95];
const conditions = [
    { name: "exact predictions", noise: 0, bias: 0 },
    { name: "noise +-3", noise: 3, bias: 0 },
    { name: "noise +-6", noise: 6, bias: 0 },
    { name: "optimistic (bias -4), noise +-3", noise: 3, bias: -4 },
    { name: "pessimistic (bias +4), noise +-3", noise: 3, bias: 4 }
];

function adaptive(quantile: number, slack: number): StrategyInfo {
    return {
        id: `adaptive-q${quantile}-s${slack}`,
        label: `adaptive q${quantile} slack ${slack}`,
        description: "",
        strategy: createAdaptiveJitStrategy({
            quantile, slack, windowSize: 30, warmup: 5, initialBuffer: DEFAULT_JIT_BUFFER
        })
    };
}

const immediate: StrategyInfo = {
    id: "immediate", label: "immediate (nearest)", description: "", strategy: nearestDriverStrategy
};
const fixed: StrategyInfo = {
    id: "fixed",
    label: `fixed buffer ${DEFAULT_JIT_BUFFER}`,
    description: "",
    strategy: createJustInTimeStrategy({ buffer: DEFAULT_JIT_BUFFER })
};
const variants: StrategyInfo[] =
    mode === "tune"
        ? [0.7, 0.85, 0.95].flatMap((q) => [0, 1, 2].map((s) => adaptive(q, s)))
        : [adaptive(CHOSEN.quantile, CHOSEN.slack)];
const strategies: StrategyInfo[] = [immediate, fixed, ...variants];

// ---------- small helpers ----------
const sum = (xs: number[]): number => xs.reduce((a, v) => a + v, 0);
const mean = (xs: number[]): number | null => (xs.length === 0 ? null : sum(xs) / xs.length);
const fmt = (v: number | null): string => (v === null ? "n/a" : v.toFixed(2));
const meanOf = (s: Summary | null): number | null => (s === null ? null : s.mean);

function renderTable(header: string[], rows: string[][]): string {
    const widths = header.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c]!.length)));
    const line = (cells: string[]): string =>
        cells.map((cell, c) => cell.padEnd(widths[c]!)).join("  ");
    return [line(header), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

type Pooled = {
    label: string;
    delivery: number | null;
    p95: number | null;
    driverWait: number | null;
    foodWait: number | null;
    better: number;
    worse: number;
    same: number;
};

// Average each strategy's per-load means (equal weight per load) and add up its paired counts.
function pool(perLoad: StrategyReport[][]): Pooled[] {
    return perLoad[0]!.map((_, i) => {
        const reports = perLoad.map((r) => r[i]!);
        const avgOf = (pick: (r: StrategyReport) => Summary | null): number | null =>
            mean(
                reports
                    .map((r) => meanOf(pick(r)))
                    .filter((v): v is number => v !== null)
            );
        return {
            label: reports[0]!.label,
            delivery: avgOf((r) => r.avgDeliveryTime),
            p95: avgOf((r) => r.p95DeliveryTime),
            driverWait: avgOf((r) => r.avgDriverWait),
            foodWait: avgOf((r) => r.avgFoodWait),
            better: sum(reports.map((r) => r.vsBaseline?.better ?? 0)),
            worse: sum(reports.map((r) => r.vsBaseline?.worse ?? 0)),
            same: sum(reports.map((r) => r.vsBaseline?.same ?? 0))
        };
    });
}

const POOLED_HEADER = ["Strategy", "Avg delivery", "p95", "Driver wait", "Food wait", "vs immediate (better/worse/same)"];
const pooledRow = (p: Pooled, i: number): string[] => [
    p.label, fmt(p.delivery), fmt(p.p95), fmt(p.driverWait), fmt(p.foodWait),
    i === 0 ? "(baseline)" : `${p.better}/${p.worse}/${p.same}`
];

const LOAD_HEADER = ["Strategy", "Avg delivery", "p95", "Driver wait", "Food wait", "vs immediate (better/worse/same)"];
const reportRow = (r: StrategyReport): string[] => [
    r.label,
    fmt(meanOf(r.avgDeliveryTime)),
    fmt(meanOf(r.p95DeliveryTime)),
    fmt(meanOf(r.avgDriverWait)),
    fmt(meanOf(r.avgFoodWait)),
    r.vsBaseline === null ? "(baseline)" : `${r.vsBaseline.better}/${r.vsBaseline.worse}/${r.vsBaseline.same}`
];

// ---------- the experiment ----------
const summary = new Map<string, { penalties: number[]; driverWaits: number[]; foodWaits: number[] }>();

console.log(
    `Mode: ${mode} (seeds ${SEEDS[0]}-${SEEDS[SEEDS.length - 1]}), pooled over loads ${loads
        .map((l) => `${Math.round(l * 100)}%`)
        .join(", ")}`
);

for (const c of conditions) {
    const perLoad: StrategyReport[][] = loads.map((load) =>
        compareStrategies({
            baseConfig: {
                ...area,
                orderCount: orderCountForLoad(area, load),
                prep: { minPrep: 5, maxPrep: 25, predictionNoise: c.noise, predictionBias: c.bias }
            },
            seeds: SEEDS,
            strategies,
            maxTicks: 3000
        })
    );

    const pooled = pool(perLoad);
    console.log(`\n${c.name}`);
    console.log(renderTable(POOLED_HEADER, pooled.map(pooledRow)));

    const baseDelivery = pooled[0]!.delivery;
    pooled.forEach((p, i) => {
        if (i === 0 || p.delivery === null || baseDelivery === null) return;
        const entry = summary.get(p.label) ?? { penalties: [], driverWaits: [], foodWaits: [] };
        entry.penalties.push(p.delivery - baseDelivery);
        if (p.driverWait !== null) entry.driverWaits.push(p.driverWait);
        if (p.foodWait !== null) entry.foodWaits.push(p.foodWait);
        summary.set(p.label, entry);
    });

    if (mode === "eval") {
        loads.forEach((load, l) => {
            console.log(`  load ${Math.round(load * 100)}%`);
            console.log(renderTable(LOAD_HEADER, perLoad[l]!.map(reportRow)));
        });
    }
}

console.log("\nSELECTION SUMMARY (all prediction conditions)");
const summaryRows = [...summary.entries()].map(([label, s]) => {
    const worst = Math.max(...s.penalties);
    return [
        label,
        worst.toFixed(2),
        fmt(mean(s.driverWaits)),
        fmt(mean(s.foodWaits)),
        worst <= PASS_MARGIN ? "yes" : "no"
    ];
});
console.log(
    renderTable(
        ["Strategy", "Worst delivery penalty vs immediate", "Mean driver wait", "Mean food wait", `Within ${PASS_MARGIN}?`],
        summaryRows
    )
);
console.log('Rule: among strategies marked "yes", choose the lowest mean driver wait.');