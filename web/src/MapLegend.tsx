import { MapTooltip } from "./MapTooltip";

const items = [
    { id: "driver", label: "Driver", help: "Current driver location." },
    { id: "restaurant", label: "Restaurant", help: "Pickup location. A filled marker indicates at least one order is ready." },
    { id: "customer", label: "Customer", help: "Destination for an active order." },
    { id: "route", label: "Route", help: "Remaining path for the driver's current leg." },
    { id: "delivered", label: "Delivered", help: "Completed orders appear in the order list and event feed." }
] as const;
function SymbolIcon({ kind }: { kind: typeof items[number]["id"] }) {
    return <svg className={"legend-icon " + kind} viewBox="0 0 24 24" aria-hidden="true" fill="none"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {kind === "driver" && <><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M6 14l3-5h5l3 5H9l-2 3m7-8 2-3h3" /></>}
        {kind === "restaurant" && <path d="M6 3v7q3 3 6 0V3M9 3v18m9 0V3q-4 3-4 9h4" />}
        {kind === "customer" && <path d="m3 11 9-8 9 8m-16-1v11h14V10m-9 11v-7h4v7" />}
        {kind === "route" && <><circle cx="4" cy="18" r="2" /><path d="M6 18h5q5 0 5-6t4-6" /><circle cx="20" cy="4" r="2" /></>}
        {kind === "delivered" && <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>}
    </svg>;
}
export function MapLegend() {
    return <ul className="legend" aria-label="Map legend">{items.map(item => <li key={item.id}>
        <MapTooltip label={item.label} help={item.help} className="legend-item">
            <SymbolIcon kind={item.id} />{item.label}
        </MapTooltip>
    </li>)}</ul>;
}
