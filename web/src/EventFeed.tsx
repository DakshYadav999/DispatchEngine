import type { SimEvent } from "./events";

type Props = { events: SimEvent[] };

export function EventList({ events }: Props) {
    if (events.length === 0) {
        return <p className="muted">Nothing has happened yet. Press Play or Step.</p>;
    }
    return (
        <ul className="feed">
            {events.map((e) => (
                <li key={`${e.tick}-${e.kind}-${e.orderId}`}>
                    <span className="tick">t{e.tick}</span>
                    {e.text}
                </li>
            ))}
        </ul>
    );
}