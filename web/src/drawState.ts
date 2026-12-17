import type { Driver, RoadNetwork, SimulationState } from "@dispatchlab/engine";
export const WORLD = { width: 20, height: 20 };
export const CANVAS_SIZE = 600;
const PADDING = 30;

export type Backdrop = "grid" | "map" | "roads";

const COLORS = {
    background: "#0b0f14",
    grid: "#161d26",
    line: "#8b7cf6",
    idle: "#6b8299",
    busy: "#5ab0ff",
    offline: "#3a4654",
    waitingRing: "#f06b5b",
    restaurant: "#e0a030",
    customer: "#d7dee6",
    outline: "#0b0f14",
    area: "rgba(224, 160, 48, 0.45)",
    roadMinor: "#27313d",
    roadMajor: "#2b3a4b"
};

const PX_PER_UNIT_X = (CANVAS_SIZE - 2 * PADDING) / WORLD.width;
const PX_PER_UNIT_Y = (CANVAS_SIZE - 2 * PADDING) / WORLD.height;

// The part of the world the whole canvas covers, padding included.
// A map behind the canvas must show exactly this area.
export const VISIBLE_WORLD = {
    minX: -PADDING / PX_PER_UNIT_X,
    maxX: WORLD.width + PADDING / PX_PER_UNIT_X,
    minY: -PADDING / PX_PER_UNIT_Y,
    maxY: WORLD.height + PADDING / PX_PER_UNIT_Y
};

export function sx(worldX: number): number {
    return PADDING + worldX * PX_PER_UNIT_X;
}

export function sy(worldY: number): number {
    return PADDING + worldY * PX_PER_UNIT_Y;
}

function drawRoads(ctx: CanvasRenderingContext2D, network: RoadNetwork): void {
    ctx.lineCap = "round";
    for (const major of [false, true]) {
        ctx.strokeStyle = major ? COLORS.roadMajor : COLORS.roadMinor;
        ctx.lineWidth = major ? 6 : 3;
        for (const e of network.edges) {
            if (e.major !== major) continue;
            const a = network.nodes[e.a]!;
            const b = network.nodes[e.b]!;
            ctx.beginPath();
            ctx.moveTo(sx(a.x), sy(a.y));
            ctx.lineTo(sx(b.x), sy(b.y));
            ctx.stroke();
        }
    }
    ctx.lineCap = "butt";
}


export function drawState(
    ctx: CanvasRenderingContext2D,
    state: SimulationState,
    selectedId: string | null = null,
    backdrop: Backdrop = "grid",
    network: RoadNetwork | null = null
): void {
    ctx.setLineDash([]);

        if (backdrop === "roads" && network !== null) {
        ctx.fillStyle = COLORS.background;
        ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        drawRoads(ctx, network);
        } else if (backdrop === "map") {
        // transparent, so the map shows through; mark the simulated area
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        ctx.strokeStyle = COLORS.area;
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(sx(0), sy(0), sx(WORLD.width) - sx(0), sy(WORLD.height) - sy(0));
        ctx.setLineDash([]);
    } else {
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
                const route = driver.route;
        if (route !== undefined && route.length > 0) {
            for (const p of route) ctx.lineTo(sx(p.x), sy(p.y));
        } else {
            const route = driver.route;
            if (route !== undefined && route.length > 0) {
                for (const p of route) ctx.lineTo(sx(p.x), sy(p.y));
            } else {
                ctx.lineTo(sx(target.x), sy(target.y));
            }
        }
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // restaurants: dark square with an outline = still cooking, solid square = food ready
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
            ctx.fillStyle = COLORS.background;
            ctx.fillRect(x, y, 12, 12);
            ctx.strokeRect(x, y, 12, 12);
        }
    }

    // customers waiting for food that is on its way
    for (const o of visible) {
        if (o.status !== "picked_up") continue;
        ctx.fillStyle = COLORS.customer;
        ctx.strokeStyle = COLORS.outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx(o.dropoff.x), sy(o.dropoff.y), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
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
        ctx.strokeStyle = COLORS.outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx(d.location.x), sy(d.location.y), 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (waiting.has(d.id)) {
            ctx.strokeStyle = COLORS.waitingRing;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(sx(d.location.x), sy(d.location.y), 12, 0, Math.PI * 2);
            ctx.stroke();
        }
        if (d.id === selectedId) {
            ctx.strokeStyle = "#f8fafc";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(sx(d.location.x), sy(d.location.y), 17, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
}