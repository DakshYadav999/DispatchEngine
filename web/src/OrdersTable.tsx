import { useState } from "react";
import type { KeyboardEvent } from "react";
import type { OrderRow } from "./orderRows";

type Props = {
    rows: OrderRow[];
    upcoming: number;
    highlightedId: string | null;
    onSelect: (orderId: string) => void;
};

export function OrdersTable({ rows, upcoming, highlightedId, onSelect }: Props) {
    const [showAll, setShowAll] = useState(false);
    const active = rows.filter((r) => !r.finished);
    const shown = showAll ? rows : active;

    function onRowKey(e: KeyboardEvent<HTMLTableRowElement>, id: string): void {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation(); // keep Space from also toggling playback
            onSelect(id);
        }
    }

    return (
        <div>
            <div className="orders-tools">
                <div className="seg" role="group" aria-label="Which orders to list">
                    <button className={showAll ? undefined : "on"} onClick={() => setShowAll(false)}>
                        Active {active.length}
                    </button>
                    <button className={showAll ? "on" : undefined} onClick={() => setShowAll(true)}>
                        All {rows.length}
                    </button>
                </div>
                {upcoming > 0 && <span className="muted">{upcoming} still to arrive</span>}
            </div>
            {rows.length === 0 ? (
                <p className="muted">No orders have been placed yet. Press Play or Step.</p>
            ) : shown.length === 0 ? (
                <p className="muted">No active orders right now. Choose All to see finished ones.</p>
            ) : (
                <table className="orders">
                    <colgroup>
                        <col style={{ width: "13%" }} />
                        <col style={{ width: "23%" }} />
                        <col style={{ width: "20%" }} />
                        <col style={{ width: "19%" }} />
                        <col style={{ width: "25%" }} />
                    </colgroup>
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Restaurant</th>
                            <th>Customer</th>
                            <th>Driver</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {shown.map((r) => (
                            <tr
                                key={r.id}
                                data-row
                                className={r.id === highlightedId ? "selected" : undefined}
                                aria-current={r.id === highlightedId ? "true" : undefined}
                                tabIndex={0}
                                onClick={() => onSelect(r.id)}
                                onKeyDown={(e) => onRowKey(e, r.id)}
                            >
                                <td title={r.id}>{r.label}</td>
                                <td>{r.restaurant}</td>
                                <td>{r.customer}</td>
                                <td>{r.driver ?? "—"}</td>
                                <td>
                                    <span className={`status tone-${r.badge.tone}`}>{r.badge.label}</span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <p className="note">Click a row to inspect the order. Times in the inspector are simulation ticks.</p>
        </div>
    );
}