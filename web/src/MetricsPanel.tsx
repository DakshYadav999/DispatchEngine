import type { MetricCard } from "./metricsView";

const definitions: Record<string, string> = {
    delivery: "Mean time from order creation to successful delivery.",
    p95: "The 95th percentile of creation-to-delivery times for completed orders.",
    driverWait: "Mean time between arrival at the restaurant and pickup, for picked-up orders.",
    foodWait: "Mean time between food readiness and pickup, for orders with a known ready time.",
    completion: "Delivered orders divided by all orders in the scenario.",
    fairness: "Jain's index of driver busy fractions. A value of 1 means equal workload."
};

type Props = { cards: MetricCard[]; baselineLabel: string | null };

export function MetricsPanel({ cards, baselineLabel }: Props) {
    return (
        <section className="panel metrics-panel">
            <div className="panel-kicker">Run summary</div>
            <h2>Delivery performance</h2>
            <div className="metric-list">
                {cards.map(c => (
                    <div className="metric-row" key={c.id}>
                        <div className="metric-name">
                            <span>{c.label}</span>
                            <details className="metric-help">
                                <summary aria-label={"About " + c.label}>i</summary>
                                <p>{definitions[c.id]}</p>
                            </details>
                        </div>
                        <div className="metric-number">
                            <strong>{c.value}</strong>
                            {c.delta !== null && (
                                <span className={"delta " + (c.better === null ? "flat" : c.better ? "good" : "bad")}>
                                    {c.delta}
                                </span>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            <p className="note">
                {baselineLabel !== null ? "Change vs " + baselineLabel + ". " : ""}
                Single-seed results can vary. Food wait can be zero when pickup occurs at readiness.
            </p>
        </section>
    );
}
