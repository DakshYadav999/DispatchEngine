import type { SimulationState } from "@dispatchlab/engine";
import { formatDuration } from "./displayUnits";
import { preparationLabel, restaurantKitchen, type KitchenOrder } from "./kitchenView";
import { placeLabel } from "./orderPlacement";

export function KitchenOrderRow({ order, secondsPerTick, onSelect }: {
    order: KitchenOrder; secondsPerTick?: number; onSelect?: (id: string) => void;
}) {
    return <div className="kitchen-order">
        {onSelect ? <button className="text-button" onClick={() => onSelect(order.id)}>{placeLabel(order.id)}</button>
            : <strong>{placeLabel(order.id)}</strong>}
        <span className={"kitchen-status " + order.preparation.replaceAll(" ", "-")}>{preparationLabel(order)}</span>
        {order.remaining !== null && <span>{formatDuration(order.remaining, secondsPerTick)} remaining</span>}
        <span className="muted">{order.driverId ? placeLabel(order.driverId) + (order.driverWaiting
            ? order.preparation === "preparing" ? " · waiting for food" : " · at restaurant"
            : order.preparation === "picked up" ? " · delivering" : " assigned") : "No driver assigned"}</span>
    </div>;
}

export function RestaurantPanel({ state, id, secondsPerTick, onSelectOrder }: {
    state: SimulationState; id: string; secondsPerTick?: number; onSelectOrder: (id: string) => void;
}) {
    const kitchen = restaurantKitchen(state, id);
    return <section className="panel restaurant-panel">
        <div className="panel-kicker">Kitchen inspector</div>
        <h2>{placeLabel(id)}</h2>
        <p className="muted">{kitchen.orders.length} active orders</p>
        {kitchen.orders.length === 0 ? <p className="empty-inspector">No active orders at this restaurant.</p> :
            ([["Preparing", kitchen.preparing], ["Ready for pickup", kitchen.ready], ["Out for delivery", kitchen.collected]] as const)
                .map(([label, orders]) => orders.length > 0 && <div className="kitchen-group" key={label}>
                    <h3>{label} · {orders.length}</h3>
                    {orders.map(order => <KitchenOrderRow key={order.id} order={order} onSelect={onSelectOrder}
                        {...(secondsPerTick === undefined ? {} : { secondsPerTick })} />)}
                </div>)}
    </section>;
}
