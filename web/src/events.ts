import type { SimulationState } from "@dispatchlab/engine";

export type SimEventKind = "arrived" | "assigned" | "atRestaurant" | "pickedUp" | "delivered";

export type SimEvent = {
    tick: number;
    kind: SimEventKind;
    orderId: string;
    driverId: string | null;
    text: string;
};

// Events are read from the timestamps the engine already records, by comparing two consecutive
// states. Timestamps are used instead of status changes because one tick can contain several steps
// (a driver already at the restaurant is assigned and picks up in the same tick).
export function deriveEvents(prev: SimulationState, next: SimulationState): SimEvent[] {
    const before = new Map<string, (typeof prev.orders)[number]>();
    for (const o of prev.orders) before.set(o.id, o);

    const tick = next.time;
    const events: SimEvent[] = [];

    for (const o of next.orders) {
        const p = before.get(o.id);
        if (p === undefined) continue;
        const driverId = o.driverId ?? null;
        const who = driverId ?? "a driver";

        if (o.createdAt > prev.time && o.createdAt <= next.time) {
            events.push({ tick, kind: "arrived", orderId: o.id, driverId: null, text: `${o.id} placed` });
        }
        if (p.assignedAt === undefined && o.assignedAt !== undefined) {
            events.push({ tick, kind: "assigned", orderId: o.id, driverId, text: `${who} assigned to ${o.id}` });
        }
        if (p.arrivedAtPickupAt === undefined && o.arrivedAtPickupAt !== undefined) {
            events.push({ tick, kind: "atRestaurant", orderId: o.id, driverId, text: `${who} reached the restaurant for ${o.id}` });
        }
        if (p.pickedUpAt === undefined && o.pickedUpAt !== undefined) {
            const wait = o.arrivedAtPickupAt === undefined ? 0 : o.pickedUpAt - o.arrivedAtPickupAt;
            const text =
                wait > 0
                    ? `${who} picked up ${o.id} after waiting ${wait} ticks`
                    : `${who} picked up ${o.id}`;
            events.push({ tick, kind: "pickedUp", orderId: o.id, driverId, text });
        }
        if (p.deliveredAt === undefined && o.deliveredAt !== undefined) {
            events.push({ tick, kind: "delivered", orderId: o.id, driverId, text: `${o.id} delivered by ${who}` });
        }
    }
    return events;
}

export function deriveAllEvents(history: readonly SimulationState[]): SimEvent[] {
    const all: SimEvent[] = [];
    const first = history[0];
    if (first !== undefined) {
        // orders placed at the very start have no earlier state to compare with
        for (const o of first.orders) {
            if (o.createdAt <= first.time) {
                all.push({ tick: first.time, kind: "arrived", orderId: o.id, driverId: null, text: `${o.id} placed` });
            }
        }
    }
    for (let i = 1; i < history.length; i++) {
        all.push(...deriveEvents(history[i - 1]!, history[i]!));
    }
    return all;
}

// Newest first, only events that have already happened at this tick.
export function recentEvents(all: readonly SimEvent[], tick: number, count: number): SimEvent[] {
    return all.filter((e) => e.tick <= tick).slice(-count).reverse();
}