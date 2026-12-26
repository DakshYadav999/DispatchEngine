import { createPortal } from "react-dom";
import { useMemo } from "react";
import type { SimulationState } from "@dispatchlab/engine";
import { formatDuration } from "./displayUnits";
import { describeDriver } from "./driverView";
import { preparationLabel, restaurantKitchen, waitingDriverRestaurant, type KitchenOrder } from "./kitchenView";
import { placeLabel } from "./orderPlacement";
import type { Entity } from "./selection";

export function KitchenTooltipContent({ orders, secondsPerTick }: { orders: KitchenOrder[]; secondsPerTick?: number }) {
    return <>
        <span className="muted">{orders.length} active orders</span>
        {orders.slice(0, 3).map(o => <div className="tooltip-order" key={o.id}>
            <b>{placeLabel(o.id)}</b>
            <span>{preparationLabel(o)}{o.remaining === null ? "" : " · " + formatDuration(o.remaining, secondsPerTick) + " left"}</span>
            <span className="muted">{o.driverId ? placeLabel(o.driverId) + (o.driverWaiting
                ? o.preparation === "preparing" ? " · waiting for food" : " · at restaurant"
                : o.preparation === "picked up" ? " · delivering" : " assigned") : "No driver assigned"}</span>
        </div>)}
        {orders.length > 3 && <span className="muted">+ {orders.length - 3} more</span>}
        {!orders.length && <span className="muted">No active orders</span>}
    </>;
}

export function MapEntityTooltip({ entity, state, position, secondsPerTick, driverSpeed, onHold, onRelease, onSelect, onSelectRestaurant }: {
    entity: Entity; state: SimulationState; position: { x: number; y: number };
    secondsPerTick?: number; driverSpeed: number; onHold: () => void; onRelease: () => void; onSelect: () => void;
    onSelectRestaurant: (id: string) => void;
}) {
    const kitchen = useMemo(() => entity.kind === "restaurant" ? restaurantKitchen(state, entity.id) : null, [state, entity]);
    const driver = useMemo(() => entity.kind === "driver" ? describeDriver(state, entity.id, driverSpeed) : null, [state, entity, driverSpeed]);
    const waitingRestaurant = entity.kind === "driver" ? waitingDriverRestaurant(state, entity.id) : null;
    const waitingKitchen = useMemo(() => waitingRestaurant ? restaurantKitchen(state, waitingRestaurant) : null, [state, waitingRestaurant]);
    const customerOrders = entity.kind === "customer" ? state.orders.filter(o =>
        (o.customerId === entity.id || (!o.customerId && o.id === entity.id)) &&
        o.createdAt <= state.time && o.status !== "cancelled") : [];
    const width = Math.min(250, window.innerWidth - 16);
    const left = Math.max(8, Math.min(position.x + 18, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(position.y + 16, window.innerHeight - 296));
    return createPortal(<div className="entity-tooltip" role="region" aria-label="Map preview"
        style={{ left, top, width }} onPointerEnter={onHold} onPointerLeave={onRelease}
        onFocus={onHold} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) onRelease(); }}>
        <strong>{entity.kind === "customer" && !entity.id.startsWith("customer-") ? "Customer destination" : placeLabel(entity.id)}</strong>
        {kitchen && <KitchenTooltipContent orders={kitchen.orders} {...(secondsPerTick === undefined ? {} : { secondsPerTick })} />}
        {driver && <><span>{driver.phase}</span><span className="muted">
            {driver.orderId ? placeLabel(driver.orderId) : "No current order"}</span>
            {driver.foodReadyIn !== null && driver.foodReadyIn > 0 && <span>
                Food ready in {formatDuration(driver.foodReadyIn, secondsPerTick)}</span>}
        </>}
        {waitingRestaurant && waitingKitchen && <div className="tooltip-kitchen">
            <strong>{waitingRestaurant.startsWith("restaurant-") ? placeLabel(waitingRestaurant) : "Restaurant kitchen"}</strong>
            <KitchenTooltipContent orders={waitingKitchen.orders} {...(secondsPerTick === undefined ? {} : { secondsPerTick })} />
            <button className="text-button" onClick={() => onSelectRestaurant(waitingRestaurant)}>Open restaurant inspector</button>
        </div>}
        {entity.kind === "customer" && <span className="muted">{customerOrders.length} associated orders</span>}
        <button className="text-button" onClick={onSelect}>{entity.kind === "driver" ? "Open driver inspector" : "Open inspector"}</button>
    </div>, document.body);
}
