import type { DriverInfo } from "./driverView";

type Props = { info: DriverInfo | null };

export function DriverPanel({ info }: Props) {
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
                {info.id} <span className="badge">{info.phase}</span>
            </h2>
            <dl>
                <dt>Current order</dt>
                <dd>{info.orderId ?? "none"}</dd>
                {info.etaTicks !== null && info.phase !== "waiting at restaurant" && (
                    <>
                        <dt>Straight-line ETA (ticks)</dt>
                        <dd>{info.etaTicks}</dd>
                    </>
                )}
                {info.foodReadyIn !== null && (
                    <>
                        <dt>Food ready in (ticks)</dt>
                        <dd>{info.foodReadyIn}</dd>
                    </>
                )}
                {info.idleFor !== null && (
                    <>
                        <dt>Idle for (ticks)</dt>
                        <dd>{info.idleFor}</dd>
                    </>
                )}
                <dt>Deliveries done</dt>
                <dd>{info.deliveriesDone}</dd>
                <dt>Position</dt>
                <dd>
                    {info.location.x.toFixed(1)}, {info.location.y.toFixed(1)}
                </dd>
            </dl>
        </section>
    );
}