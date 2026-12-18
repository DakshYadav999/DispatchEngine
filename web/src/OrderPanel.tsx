import type { OrderInfo } from "./orderView";

type Props = { info: OrderInfo | null };

function kitchenText(info: OrderInfo): string {
    if (info.kitchen === "none") return "no prep time modelled";
    if (info.kitchen === "cooking") return `cooking, ready in ${info.readyIn} ticks`;
    return info.readyFor !== null && info.readyFor > 0
        ? `ready, waiting ${info.readyFor} ticks for a driver`
        : "ready";
}

export function OrderPanel({ info }: Props) {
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
                {info.id} <span className="badge">{info.stage}</span>
            </h2>
            <dl>
                <dt>Kitchen</dt>
                <dd>{kitchenText(info)}</dd>
                <dt>Driver</dt>
                <dd>{info.driverId ?? "none yet"}</dd>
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
                    <h3>How long (ticks)</h3>
                    <dl>
                        {times.map(([label, value]) =>
                            value === null ? null : (
                                <div key={label} className="row">
                                    <dt>{label}</dt>
                                    <dd>{value}</dd>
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