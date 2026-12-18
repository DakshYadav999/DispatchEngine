import { useState } from "react";
import type { SimEvent } from "./events";
import { EventList } from "./EventFeed";
import { OrdersTable } from "./OrdersTable";
import type { OrderRow } from "./orderRows";

type Props = {
    events: SimEvent[];
    rows: OrderRow[];
    upcoming: number;
    highlightedId: string | null;
    onSelectOrder: (orderId: string) => void;
};

export function ActivityPanel({ events, rows, upcoming, highlightedId, onSelectOrder }: Props) {
    const [tab, setTab] = useState<"events" | "orders">("events");

    return (
        <section className="panel feed-panel">
            <div className="tabs" role="tablist" aria-label="Activity">
                <button
                    role="tab"
                    aria-selected={tab === "events"}
                    className={tab === "events" ? "tab active" : "tab"}
                    onClick={() => setTab("events")}
                >
                    Recent events
                </button>
                <button
                    role="tab"
                    aria-selected={tab === "orders"}
                    className={tab === "orders" ? "tab active" : "tab"}
                    onClick={() => setTab("orders")}
                >
                    Orders <span className="count">{rows.length}</span>
                </button>
            </div>
            <div className="tab-body" role="tabpanel">
                {tab === "events" ? (
                    <EventList events={events} />
                ) : (
                    <OrdersTable
                        rows={rows}
                        upcoming={upcoming}
                        highlightedId={highlightedId}
                        onSelect={onSelectOrder}
                    />
                )}
            </div>
        </section>
    );
}