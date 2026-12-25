import { formatSeconds } from "./displayUnits";
import type { Metrics } from "@dispatchlab/engine";

export type MetricCard = {
    id: string;
    label: string;
    value: string;
    delta: string | null;   // change versus the baseline, null when there is nothing to compare
    better: boolean | null; // null when there is no baseline or no visible change
};

type Spec = {
    id: string;
    label: string;
    pick: (m: Metrics) => number | null;
    format: (v: number) => string;
    lowerIsBetter: boolean;
    deltaScale: number;
    deltaDecimals: number;
    deltaSuffix: string;
};

const ticks = (v: number): string => v.toFixed(1);

const SPECS: Spec[] = [
    { id: "delivery", label: "Avg delivery time (ticks)", pick: (m) => m.avgDeliveryTime, format: ticks, lowerIsBetter: true, deltaScale: 1, deltaDecimals: 1, deltaSuffix: "" },
    { id: "p95", label: "p95 delivery time (ticks)", pick: (m) => m.p95DeliveryTime, format: ticks, lowerIsBetter: true, deltaScale: 1, deltaDecimals: 1, deltaSuffix: "" },
    { id: "driverWait", label: "Driver wait at restaurant (ticks)", pick: (m) => m.avgDriverWaitAtPickup, format: ticks, lowerIsBetter: true, deltaScale: 1, deltaDecimals: 1, deltaSuffix: "" },
    { id: "foodWait", label: "Food wait (ticks)", pick: (m) => m.avgFoodWait, format: ticks, lowerIsBetter: true, deltaScale: 1, deltaDecimals: 1, deltaSuffix: "" },
    { id: "completion", label: "Completion rate", pick: (m) => m.completionRate, format: (v) => `${(v * 100).toFixed(1)}%`, lowerIsBetter: false, deltaScale: 100, deltaDecimals: 1, deltaSuffix: " pts" },
    { id: "fairness", label: "Driver fairness (Jain, 0 to 1)", pick: (m) => m.driverFairness, format: (v) => v.toFixed(2), lowerIsBetter: false, deltaScale: 1, deltaDecimals: 2, deltaSuffix: "" }
];

export function buildCards(selected: Metrics, baseline: Metrics | null, secondsPerTick?: number): MetricCard[] {
    return SPECS.map((spec) => {
        const value = spec.pick(selected);
        const base = baseline === null ? null : spec.pick(baseline);
        const duration = ["delivery", "p95", "driverWait", "foodWait"].includes(spec.id);
        const card: MetricCard = {
            id: spec.id,
            label: ({ delivery: "Average delivery", p95: "95% delivered within", driverWait: "Driver waiting", foodWait: "Food waiting", completion: "Orders delivered", fairness: "Workload balance" } as Record<string, string>)[spec.id] ?? spec.label,
            value: value === null ? "n/a" : duration && secondsPerTick !== undefined ? formatSeconds(value * secondsPerTick) : spec.format(value) + (duration ? " ticks" : ""),
            delta: null,
            better: null
        };
        if (value !== null && base !== null) {
            const d = (value - base) * spec.deltaScale;
            const text = d.toFixed(spec.deltaDecimals);
            if (duration && secondsPerTick !== undefined && Math.round(Math.abs(d) * secondsPerTick) > 0) {
                card.delta = (d > 0 ? "+" : "-") + formatSeconds(Math.abs(d) * secondsPerTick);
                card.better = spec.lowerIsBetter ? d < 0 : d > 0;
            } else if (Number(text) === 0 || (duration && secondsPerTick !== undefined)) {
                // nothing visible changed at the displayed precision
                card.delta = duration && secondsPerTick !== undefined ? "0 sec" : (0).toFixed(spec.deltaDecimals) + spec.deltaSuffix;
            } else {
                card.delta = (d > 0 ? "+" : "") + text + spec.deltaSuffix;
                card.better = spec.lowerIsBetter ? d < 0 : d > 0;
            }
        }
        return card;
    });
}