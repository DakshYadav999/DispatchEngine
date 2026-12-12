import type { MetricCard } from "./metricsView";

type Props = { cards: MetricCard[]; baselineLabel: string | null };

export function MetricsPanel({ cards, baselineLabel }: Props) {
    return (
        <section className="metrics">
            <h2>
                Whole-run metrics
                {baselineLabel !== null ? ` (change vs ${baselineLabel})` : ""}
            </h2>
            <div className="cards">
                {cards.map((c) => (
                    <div key={c.id} className="card">
                        <span className="card-label">{c.label}</span>
                        <span className="card-value">{c.value}</span>
                        {c.delta !== null && (
                            <span
                                className={`delta ${c.better === null ? "flat" : c.better ? "good" : "bad"}`}
                            >
                                {c.delta}
                            </span>
                        )}
                    </div>
                ))}
            </div>
            <p className="note">
                One seed only: differences of a few tenths of a tick are noise. The experiments average
                50 seeds.
            </p>
        </section>
    );
}