import type { SimEvent } from "./events";

type Props = { events: SimEvent[] };

export function EventFeed({ events }: Props) {
    return (
        <section className="panel feed-panel">
            <h2>Recent events</h2>
            {events.length === 0 ? (
                <p className="muted">Nothing has happened yet. Press Play or Step.</p>
            ) : (
                <ul className="feed">
                    {events.map((e) => (
                        <li key={`${e.tick}-${e.kind}-${e.orderId}`}>
                            <span className="tick">t{e.tick}</span>
                            {e.text}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}