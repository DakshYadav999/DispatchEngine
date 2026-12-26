import { formatDuration } from "./displayUnits";
import type { DriverInfo } from "./driverView";
import { placeLabel } from "./orderPlacement";

type Props = { info: DriverInfo | null; secondsPerTick?: number; restaurantId?: string; onOpenRestaurant?: (id: string) => void };

export function DriverPanel({ info, secondsPerTick, restaurantId, onOpenRestaurant }: Props) {
    if (info === null) {
        return (
            <section className="panel">
                <h2>Driver</h2>
                <p className="muted">Click a driver on the map to inspect it.</p>
            </section>
        );
    }
    return (
        <section className="panel">
            <h2>
                {placeLabel(info.id)} <span className="badge">{info.phase}</span>
            </h2>
            <dl>
                <dt>Current order</dt>
                <dd>{info.orderId ? placeLabel(info.orderId) : "none"}</dd>
                {info.etaTicks !== null && info.phase !== "waiting at restaurant" && (
                    <>
                        <dt>Travel ETA</dt>
                        <dd>{formatDuration(info.etaTicks, secondsPerTick)}</dd>
                    </>
                )}
                {info.foodReadyIn !== null && (
                    <>
                        <dt>Food ready in</dt>
                        <dd>{formatDuration(info.foodReadyIn, secondsPerTick)}</dd>
                    </>
                )}
                {info.idleFor !== null && (
                    <>
                        <dt>Idle for</dt>
                        <dd>{formatDuration(info.idleFor, secondsPerTick)}</dd>
                    </>
                )}
                <dt>Deliveries done</dt>
                <dd>{info.deliveriesDone}</dd>
                <dt>Position</dt>
                <dd>
                    {info.location.x.toFixed(1)}, {info.location.y.toFixed(1)}
                </dd>
            </dl>
            {restaurantId && onOpenRestaurant && <button className="text-button related-inspector"
                onClick={() => onOpenRestaurant(restaurantId)}>Inspect {restaurantId.startsWith("restaurant-") ? placeLabel(restaurantId) : "restaurant"}</button>}
        </section>
    );
}
