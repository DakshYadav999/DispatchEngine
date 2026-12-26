import { formatDuration } from "./displayUnits";
import type { OrderInfo } from "./orderView";
import { placeLabel } from "./orderPlacement";
import { preparationLabel, type KitchenOrder } from "./kitchenView";

type Props = { info: OrderInfo | null; secondsPerTick?: number; restaurantId?: string; customerId?: string;
    kitchen?: KitchenOrder; route?: { target: string; distance: number } | null; distanceUnit?: string };

function kitchenText(info: OrderInfo, secondsPerTick?: number): string {
    if (info.kitchen === "none") return "no prep time modelled";
    if (info.kitchen === "cooking") return "Cooking, ready in " + formatDuration(info.readyIn ?? 0, secondsPerTick);
    return info.readyFor !== null && info.readyFor > 0
        ? "Ready, waiting " + formatDuration(info.readyFor, secondsPerTick) + " for a driver"
        : "ready";
}

export function OrderPanel({ info, secondsPerTick, restaurantId, customerId, kitchen, route, distanceUnit }: Props) {
    if (info === null) {
        return (
            <section className="panel">
                <h2>Order</h2>
                <p className="muted">This order is not part of the current run.</p>
            </section>
        );
    }

    const times: [string, number | null][] = [
        ["Waited for a driver", info.waitedForDriver],
        ["Driver waited at restaurant", info.driverWait],
        ["Food waited for driver", info.foodWait],
        ["Total delivery time", info.deliveryTime]
    ];

    return (
        <section className="panel">
            <h2>
                {placeLabel(info.id)} <span className="badge">{info.stage}</span>
            </h2>
            <dl>
                {restaurantId && <><dt>Restaurant</dt><dd>{placeLabel(restaurantId)}</dd></>}
                {customerId && <><dt>Customer</dt><dd>{placeLabel(customerId)}</dd></>}
                <dt>Preparation</dt>
                <dd>{kitchen ? preparationLabel(kitchen) + (kitchen.remaining === null ? "" :
                    " · " + formatDuration(kitchen.remaining, secondsPerTick) + " left") : kitchenText(info, secondsPerTick)}</dd>
                {kitchen?.driverWaiting && <><dt>Driver at kitchen</dt><dd>{kitchen.preparation === "preparing" ? "Waiting for food" : "Awaiting pickup"}</dd></>}
                <dt>Driver</dt>
                <dd>{info.driverId ? placeLabel(info.driverId) : "none yet"}</dd>
                {route && <><dt>Route to {route.target.toLowerCase()}</dt><dd>{Math.round(route.distance)} {distanceUnit}</dd></>}
                {info.predictedReadyAt !== null && (
                    <>
                        <dt>Predicted ready</dt>
                        <dd>t{info.predictedReadyAt}</dd>
                    </>
                )}
                {info.readyAt !== null && (
                    <>
                        <dt>Actual ready</dt>
                        <dd>t{info.readyAt}</dd>
                    </>
                )}
            </dl>
            <h3>So far</h3>
            <ol className="lifecycle">
                {info.lifecycle.map((row) => (
                    <li key={row.label}>
                        <span className="tick">t{row.tick}</span>
                        {row.label}
                    </li>
                ))}
            </ol>
            {times.some(([, value]) => value !== null) && (
                <>
                    <h3>Time breakdown</h3>
                    <dl>
                        {times.map(([label, value]) =>
                            value === null ? null : (
                                <div key={label} className="row">
                                    <dt>{label}</dt>
                                    <dd>{formatDuration(value, secondsPerTick)}</dd>
                                </div>
                            )
                        )}
                    </dl>
                </>
            )}
            <p className="note">Actual ready time is revealed in the replay. Dispatch strategies never see it.</p>
        </section>
    );
}
