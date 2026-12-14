import type { MetricCard } from "./metricsView";

type Props = { cards: MetricCard[]; baselineLabel: string | null };

export function MetricsPanel({ cards, baselineLabel }: Props) {
    return (
        <section className="panel">
            <h2>Whole run, in ticks</h2>
            <div className="cards">
                {cards.map((c) => (
                    <div key={c.id} className="card">
                        <span className="card-label">{c.label}</span>
                        <span className="card-row">
                            <span className="card-value">{c.value}</span>
                            {c.delta !== null && (
                                <span
                                    className={`delta ${c.better === null ? "flat" : c.better ? "good" : "bad"}`}
                                >
                                    {c.delta}
                                </span>
                            )}
                        </span>
                    </div>
                ))}
            </div>
            <p className="note">
                {baselineLabel !== null ? `Change vs ${baselineLabel}. ` : ""}
                Single seed: a few tenths of a tick is noise.
            </p>
        </section>
    );
}