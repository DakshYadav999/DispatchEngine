// What is under the mouse: a driver, a restaurant or a customer's home.
// A restaurant or a home stands for an order, so its id is the order id.
export type Entity = { kind: "driver" | "restaurant" | "customer"; id: string };

// What the user has chosen to inspect.
export type Selection = { kind: "driver" | "order" | "restaurant" | "customer"; id: string };

export function selectionOf(entity: Entity, persistent = false): Selection {
    return { kind: persistent || entity.kind === "driver" ? entity.kind : "order", id: entity.id };
}

export function sameEntity(a: Entity | null, b: Entity | null): boolean {
    return a === b || (a !== null && b !== null && a.kind === b.kind && a.id === b.id);
}
