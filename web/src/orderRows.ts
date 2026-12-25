import type { SimulationState } from "@dispatchlab/engine";
import { describeOrder, type OrderStage } from "./orderView";
import type { Selection } from "./selection";
import { placeLabel } from "./orderPlacement";

export type Tone = "muted" | "amber" | "purple" | "red" | "green";
export type StageBadge = { label: string; tone: Tone };

export type OrderRow = {
    id: string;
    label: string; // "#12"
    restaurant: string; // "Kitchen 12"
    customer: string; // "Home 12"
    driver: string | null; // "Driver 3"
    stage: OrderStage;
    badge: StageBadge;
    finished: boolean;
};

function trailingNumber(id: string): string | null {
    return /(\d+)$/.exec(id)?.[1] ?? null;
}

export function orderLabel(id: string): string {
    const n = trailingNumber(id);
    return n === null ? id : `#${n}`;
}

export function entityLabel(prefix: string, id: string): string {
    return `${prefix} ${trailingNumber(id) ?? id}`;
}

const BADGES: Record<OrderStage, StageBadge> = {
    upcoming: { label: "Upcoming", tone: "muted" },
    "waiting for a driver": { label: "Unassigned", tone: "amber" },
    "driver heading to restaurant": { label: "To restaurant", tone: "purple" },
    "driver waiting for food": { label: "Driver waiting", tone: "red" },
    "on the way to customer": { label: "Delivering", tone: "purple" },
    delivered: { label: "Delivered", tone: "green" },
    cancelled: { label: "Cancelled", tone: "muted" }
};

export function stageBadge(stage: OrderStage): StageBadge {
    return BADGES[stage];
}

// "order-2" sorts before "order-10"
function compareIds(a: string, b: string): number {
    const na = trailingNumber(a);
    const nb = trailingNumber(b);
    if (na !== null && nb !== null && Number(na) !== Number(nb)) return Number(na) - Number(nb);
    return a < b ? -1 : a > b ? 1 : 0;
}

type SortableRow = OrderRow & { createdAt: number; finishedAt: number };

// Orders already placed: unfinished ones first (oldest first), then finished ones (latest first).
// Orders that have not been placed yet are only counted.
export function buildOrderRows(state: SimulationState): { rows: OrderRow[]; upcoming: number } {
    const rows: SortableRow[] = [];
    let upcoming = 0;

    for (const o of state.orders) {
        if (o.createdAt > state.time) {
            upcoming += 1;
            continue;
        }
        const info = describeOrder(state, o.id);
        if (info === null) continue;
        rows.push({
            id: o.id,
            label: o.restaurantId ? placeLabel(o.id) : orderLabel(o.id),
            restaurant: o.restaurantId ? placeLabel(o.restaurantId) : entityLabel("Kitchen", o.id),
            customer: o.customerId ? placeLabel(o.customerId) : entityLabel("Home", o.id),
            driver: info.driverId === null ? null : entityLabel("Driver", info.driverId),
            stage: info.stage,
            badge: stageBadge(info.stage),
            finished: info.stage === "delivered" || info.stage === "cancelled",
            createdAt: o.createdAt,
            finishedAt: o.deliveredAt ?? o.createdAt
        });
    }

    rows.sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? 1 : -1;
        if (!a.finished) return a.createdAt - b.createdAt || compareIds(a.id, b.id);
        return b.finishedAt - a.finishedAt || compareIds(a.id, b.id);
    });

    return {
        rows: rows.map(({ createdAt: _created, finishedAt: _finished, ...row }) => row),
        upcoming
    };
}

// The order to highlight in the table for the current selection.
export function highlightedOrder(state: SimulationState, selection: Selection | null): string | null {
    if (selection === null) return null;
    if (selection.kind === "order") {
        return state.orders.some((o) => o.id === selection.id) ? selection.id : null;
    }
    if (selection.kind !== "driver") return null;
    const active = state.orders.find(
        (o) => o.driverId === selection.id && (o.status === "assigned" || o.status === "picked_up")
    );
    return active?.id ?? null;
}
