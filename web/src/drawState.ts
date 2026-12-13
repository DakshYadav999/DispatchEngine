import type { Driver, SimulationState } from "@dispatchlab/engine";

export const WORLD = { width: 20, height: 20 };
export const CANVAS_SIZE = 600;
const PADDING = 30;

const COLORS = {
    background: "#0f172a",
    grid: "#1e293b",
    line: "#64748b",
    idle: "#22c55e",
    busy: "#3b82f6",
    offline: "#64748b",
    waitingRing: "#ef4444",
    restaurant: "#f59e0b",
    customer: "#e2e8f0"

};
export function sx(worldX: number): number {
    return PADDING + (worldX / WORLD.width) * (CANVAS_SIZE - 2 * PADDING);
}

export function sy(worldY: number): number {
    return PADDING + (worldY / WORLD.height) * (CANVAS_SIZE - 2 * PADDING);
}

export function drawState(
    ctx: CanvasRenderingContext2D,
    state: SimulationState,
    selectedId: string | null = null
): void {
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // grid lines every 5 units
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    for (let v = 0; v <= WORLD.width; v += 5) {
        ctx.beginPath();
        ctx.moveTo(sx(v), sy(0));
        ctx.lineTo(sx(v), sy(WORLD.height));
        ctx.stroke();
    }
    for (let v = 0; v <= WORLD.height; v += 5) {
        ctx.beginPath();
        ctx.moveTo(sx(0), sy(v));
        ctx.lineTo(sx(WORLD.width), sy(v));
        ctx.stroke();
    }

    const driverById = new Map<string, Driver>();
    for (const d of state.drivers) driverById.set(d.id, d);

    const visible = state.orders.filter(
        (o) => o.createdAt <= state.time && o.status !== "delivered" && o.status !== "cancelled"
    );

    // dashed guide line from each busy driver to where it is heading
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const o of visible) {
        if (o.status !== "assigned" && o.status !== "picked_up") continue;
        const driver = o.driverId === undefined ? undefined : driverById.get(o.driverId);
        if (driver === undefined) continue;
        const target = o.status === "assigned" ? o.pickup : o.dropoff;
        ctx.beginPath();
        ctx.moveTo(sx(driver.location.x), sy(driver.location.y));
        ctx.lineTo(sx(target.x), sy(target.y));
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // restaurants: hollow square = still cooking, solid square = food ready
    for (const o of visible) {
        if (o.status !== "created" && o.status !== "assigned") continue;
        const ready = o.readyAt !== undefined && o.readyAt <= state.time;
        const x = sx(o.pickup.x) - 6;
        const y = sy(o.pickup.y) - 6;
        ctx.lineWidth = 2;
        ctx.strokeStyle = COLORS.restaurant;
        if (ready) {
            ctx.fillStyle = COLORS.restaurant;
            ctx.fillRect(x, y, 12, 12);
        } else {
            ctx.strokeRect(x, y, 12, 12);
        }
    }

    // customers waiting for food that is on its way
    ctx.fillStyle = COLORS.customer;
    for (const o of visible) {
        if (o.status !== "picked_up") continue;
        ctx.beginPath();
        ctx.arc(sx(o.dropoff.x), sy(o.dropoff.y), 5, 0, Math.PI * 2);
        ctx.fill();
    }

    // drivers; a red ring means "arrived and waiting for the food"
    const waiting = new Set<string>();
    for (const o of visible) {
        if (o.status === "assigned" && o.arrivedAtPickupAt !== undefined && o.driverId !== undefined) {
            waiting.add(o.driverId);
        }
    }
    for (const d of state.drivers) {
        ctx.fillStyle = COLORS[d.status];
        ctx.beginPath();
        ctx.arc(sx(d.location.x), sy(d.location.y), 7, 0, Math.PI * 2);
        ctx.fill();
        if (waiting.has(d.id)) {
            if (d.id === selectedId) {
                ctx.strokeStyle = "#f8fafc";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(sx(d.location.x), sy(d.location.y), 17, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.strokeStyle = COLORS.waitingRing;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(sx(d.location.x), sy(d.location.y), 12, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
}