import {
    DEFAULT_JIT_BUFFER,
    compareStrategies,
    createAdaptiveJitStrategy,
    createJustInTimeStrategy,
    nearestDriverStrategy,
    orderCountForLoad,
    type PairedDifference,
    type StrategyInfo,
    type StrategyReport,
    type Summary
} from "@dispatchlab/engine";

// "tune" uses seeds 1-50: choose settings here.
// "eval" uses seeds 101-150: run it once, after the settings below are chosen from the tuning output.
const mode =
    process.argv[2] === "eval" ? "eval" : process.argv[2] === "stress" ? "stress" : "tune";
const SEEDS = Array.from({ length: 50 }, (_, i) => (mode === "tune" ? 1 : 101) + i);


const CHOSEN = { quantile: 0.85, slack: 1 }; // chosen on the tuning seeds; must not change
const CHOSEN_FIXED = 9;                      // best FIXED buffer under the same rule; set from the tuning output
const PASS_MARGIN = 0.3;                     // ticks: fixed before tuning

const area = { width: 20, height: 20, driverCount: 10, duration: 100 };
const loads = [0.6, 0.8, 0.95];
const baseConditions = [
    { name: "exact predictions", noise: 0, bias: 0 },
    { name: "noise +-3", noise: 3, bias: 0 },
    { name: "noise +-6", noise: 6, bias: 0 },
    { name: "optimistic (bias -4), noise +-3", noise: 3, bias: -4 },
    { name: "pessimistic (bias +4), noise +-3", noise: 3, bias: 4 }
];
const stressConditions = [
    { name: "STRESS: pessimistic bias +8, noise +-3", noise: 3, bias: 8 },
    { name: "STRESS: optimistic bias -8, noise +-3", noise: 3, bias: -8 },
    { name: "STRESS: noise +-10, no bias", noise: 10, bias: 0 }
];
const conditions = mode === "stress" ? stressConditions : baseConditions;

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
const fixedBuffer = (b: number): StrategyInfo => ({
    id: `fixed${b}`,
    label: `fixed buffer ${b}`,
    description: "",
    strategy: createJustInTimeStrategy({ buffer: b })
});
const fixedBuffers =
    mode === "tune" ? [6, 9, 12] : [...new Set([DEFAULT_JIT_BUFFER, CHOSEN_FIXED])];
const variants: StrategyInfo[] =
    mode === "tune"
        ? [0.7, 0.85, 0.95].flatMap((q) => [0, 1, 2].map((s) => adaptive(q, s)))
        : [adaptive(CHOSEN.quantile, CHOSEN.slack)];
const strategies: StrategyInfo[] = [immediate, ...fixedBuffers.map(fixedBuffer), ...variants];

// ---------- small helpers ----------
const sum = (xs: number[]): number => xs.reduce((a, v) => a + v, 0);
const mean = (xs: number[]): number | null => (xs.length === 0 ? null : sum(xs) / xs.length);
const fmt = (v: number | null): string => (v === null ? "n/a" : v.toFixed(2));
const meanOf = (s: Summary | null): number | null => (s === null ? null : s.mean);
const diff = (d: PairedDifference | null): string =>
    d === null ? "-" : `${d.mean >= 0 ? "+" : ""}${d.mean.toFixed(2)} ±${d.standardError.toFixed(2)}`;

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

const POOLED_HEADER = [
    "Strategy", "Avg delivery", "p95", "Driver wait", "Food wait", "vs immediate (better/worse/same)"
];
const pooledRow = (p: Pooled, i: number): string[] => [
    p.label, fmt(p.delivery), fmt(p.p95), fmt(p.driverWait), fmt(p.foodWait),
    i === 0 ? "(baseline)" : `${p.better}/${p.worse}/${p.same}`
];

const LOAD_HEADER = [
    "Strategy", "Avg delivery", "p95", "Driver wait", "Food wait",
    "Delta delivery vs immediate", "Delta driver wait vs immediate", "Better/worse/same"
];
const reportRow = (r: StrategyReport): string[] => [
    r.label,
    fmt(meanOf(r.avgDeliveryTime)),
    fmt(meanOf(r.p95DeliveryTime)),
    fmt(meanOf(r.avgDriverWait)),
    fmt(meanOf(r.avgFoodWait)),
    diff(r.deliveryDiff),
    diff(r.driverWaitDiff),
    r.vsBaseline === null
        ? "(baseline)"
        : `${r.vsBaseline.better}/${r.vsBaseline.worse}/${r.vsBaseline.same}`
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

    if (mode === "tune") {
        loads.forEach((load, l) => {
            console.log(`  load ${Math.round(load * 100)}%`);
            console.log(renderTable(LOAD_HEADER, perLoad[l]!.map(reportRow)));
        });
    }
}

// ---------- selection summary ----------
const results = [...summary.entries()].map(([label, s]) => ({
    label,
    worst: Math.max(...s.penalties),
    driver: mean(s.driverWaits),
    food: mean(s.foodWaits)
}));

console.log("\nSELECTION SUMMARY (all prediction conditions)");
console.log(
    renderTable(
        [
            "Strategy", "Worst delivery penalty vs immediate", "Mean driver wait", "Mean food wait",
            "<= 0.1?", `<= ${PASS_MARGIN}? (the rule)`, "<= 0.5?"
        ],
        results.map((r) => [
            r.label,
            r.worst.toFixed(2),
            fmt(r.driver),
            fmt(r.food),
            r.worst <= 0.1 ? "yes" : "no",
            r.worst <= PASS_MARGIN ? "yes" : "no",
            r.worst <= 0.5 ? "yes" : "no"
        ])
    )
);

function bestUnderRule(prefix: string): string {
    const passing = results
        .filter((r) => r.label.startsWith(prefix) && r.worst <= PASS_MARGIN && r.driver !== null)
        .sort((a, b) => a.driver! - b.driver!);
    return passing[0]?.label ?? "none passes";
}
console.log(`\nRULE RESULT (lowest mean driver wait among rows within ${PASS_MARGIN}):`);
console.log(`  fixed buffer: ${bestUnderRule("fixed")}`);
console.log(`  adaptive:     ${bestUnderRule("adaptive")}`);