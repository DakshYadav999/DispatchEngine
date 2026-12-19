import type { Driver, RoadNetwork, SimulationState } from "@dispatchlab/engine";
import type { Entity, Selection } from "./selection";
import { customersToShow, restaurantsToShow, showsRestaurant, visibleOrders } from "./visibility";

export const WORLD = { width: 20, height: 20 };
export const CANVAS_SIZE = 600;
const PADDING = 18;

export type Backdrop = "grid" | "map" | "roads";

export type DrawOptions = {
    backdrop?: Backdrop;
    network?: RoadNetwork | null;
    selection?: Selection | null;
    hover?: Entity | null;
};

const COLORS = {
    background: "#0b0f14",
    grid: "#161d26",
    roadMinor: "#27313d",
    roadMajor: "#9a7b35",
    route: "#8b7cf6",
    area: "rgba(224, 160, 48, 0.45)",
    idle: "#6b8299",
    busy: "#8b7cf6",
    offline: "#3a4654",
    waitingRing: "#f06b5b",
    amber: "#e0a030",
    panel: "#10161d",
    muted: "#8b98a7",
    glyph: "#f1f5f9",
    outline: "#0b0f14",
    focus: "#f8fafc"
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

// ---------- icons: simple line drawings on a 24 x 24 grid ----------

const ICON_BOX = 24;
type Icons = { scooter: Path2D; restaurant: Path2D; home: Path2D };
let cachedIcons: Icons | null = null;

// Built on first use, so importing this file works where Path2D does not exist (for example in tests).
function icons(): Icons {
    if (cachedIcons !== null) return cachedIcons;

    const scooter = new Path2D();
    scooter.moveTo(8, 17.5);
    scooter.arc(5, 17.5, 3, 0, Math.PI * 2); // rear wheel
    scooter.moveTo(22, 17.5);
    scooter.arc(19, 17.5, 3, 0, Math.PI * 2); // front wheel
    scooter.moveTo(4, 10);
    scooter.lineTo(10, 10); // seat
    scooter.moveTo(7, 10);
    scooter.lineTo(5, 14.5); // seat post
    scooter.moveTo(7, 10);
    scooter.lineTo(10, 14);
    scooter.lineTo(18.9, 14); // body and floor
    scooter.moveTo(19, 14.5);
    scooter.lineTo(17, 5.5); // stem
    scooter.moveTo(15, 5.5);
    scooter.lineTo(19, 5.5); // handlebar

    const restaurant = new Path2D(); // fork and knife
    restaurant.moveTo(6.5, 4);
    restaurant.lineTo(6.5, 9);
    restaurant.moveTo(9, 4);
    restaurant.lineTo(9, 9);
    restaurant.moveTo(11.5, 4);
    restaurant.lineTo(11.5, 9);
    restaurant.moveTo(6.5, 9);
    restaurant.quadraticCurveTo(6.5, 11.5, 9, 11.5);
    restaurant.quadraticCurveTo(11.5, 11.5, 11.5, 9);
    restaurant.moveTo(9, 11.5);
    restaurant.lineTo(9, 20);
    restaurant.moveTo(16.5, 20);
    restaurant.lineTo(16.5, 4);
    restaurant.quadraticCurveTo(20, 6.5, 20, 11);
    restaurant.lineTo(16.5, 11);

    const home = new Path2D();
    home.moveTo(3.5, 11);
    home.lineTo(12, 4);
    home.lineTo(20.5, 11); // roof
    home.moveTo(5.5, 9.5);
    home.lineTo(5.5, 20);
    home.lineTo(18.5, 20);
    home.lineTo(18.5, 9.5); // walls
    home.moveTo(10, 20);
    home.lineTo(10, 14);
    home.lineTo(14, 14);
    home.lineTo(14, 20); // door

    cachedIcons = { scooter, restaurant, home };
    return cachedIcons;
}

function glyph(
    ctx: CanvasRenderingContext2D,
    path: Path2D,
    cx: number,
    cy: number,
    size: number,
    color: string
): void {
    const scale = size / ICON_BOX;
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8 / scale; // about 1.8 screen pixels at any icon size
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
    ctx.stroke(path);
    ctx.restore();
}

function roundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function ring(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
    width: number,
    alpha: number
): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
}

function drawRoads(ctx: CanvasRenderingContext2D, network: RoadNetwork): void {
    const maxX = Math.max(...network.nodes.map((n) => n.x));
    const maxY = Math.max(...network.nodes.map((n) => n.y));
    const onEdge = (n: { x: number; y: number }): boolean =>
        n.x === 0 || n.y === 0 || n.x === maxX || n.y === maxY;
    // The outermost streets form a frame. Draw them like side streets, so only real arterials stand out.
    const arterial = (e: { a: number; b: number; major: boolean }): boolean =>
        e.major && !(onEdge(network.nodes[e.a]!) && onEdge(network.nodes[e.b]!));
    ctx.lineCap = "round";
    for (const major of [false, true]) {
        ctx.strokeStyle = major ? COLORS.roadMajor : COLORS.roadMinor;
        ctx.lineWidth = major ? 6 : 3;
        for (const e of network.edges) {
            if (arterial(e) !== major) continue;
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

function focusOf(
    sel: Selection | null,
    state: SimulationState
): { driverId: string | null; orderId: string | null } {
    if (sel === null) return { driverId: null, orderId: null };
    if (sel.kind === "driver") {
        const active = state.orders.find(
            (o) => o.driverId === sel.id && (o.status === "assigned" || o.status === "picked_up")
        );
        return { driverId: sel.id, orderId: active?.id ?? null };
    }
    const order = state.orders.find((o) => o.id === sel.id);
    return { driverId: order?.driverId ?? null, orderId: sel.id };
}

function centerOf(state: SimulationState, entity: Entity): { x: number; y: number } | null {
    if (entity.kind === "driver") {
        const d = state.drivers.find((x) => x.id === entity.id);
        return d === undefined ? null : { x: sx(d.location.x), y: sy(d.location.y) };
    }
    const o = state.orders.find((x) => x.id === entity.id);
    if (o === undefined) return null;
    const p = entity.kind === "restaurant" ? o.pickup : o.dropoff;
    return { x: sx(p.x), y: sy(p.y) };
}

export function drawState(
    ctx: CanvasRenderingContext2D,
    state: SimulationState,
    options: DrawOptions = {}
): void {
    const backdrop = options.backdrop ?? "grid";
    const network = options.network ?? null;
    const selection = options.selection ?? null;
    const hover = options.hover ?? null;
    const icon = icons();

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
    const focus = focusOf(selection, state);
    const active = visibleOrders(state);

        // each busy driver's route, drawn with a dark casing so it never blends into the roads
    for (const o of active) {
        if (o.status !== "assigned" && o.status !== "picked_up") continue;
        const driver = o.driverId === undefined ? undefined : driverById.get(o.driverId);
        if (driver === undefined) continue;
        const target = o.status === "assigned" ? o.pickup : o.dropoff;
        const focused = o.id === focus.orderId;

        const path = new Path2D();
        path.moveTo(sx(driver.location.x), sy(driver.location.y));
        const route = driver.route;
        if (route !== undefined && route.length > 0) {
            for (const p of route) path.lineTo(sx(p.x), sy(p.y));
        } else {
            path.lineTo(sx(target.x), sy(target.y));
        }

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.setLineDash([]);
        ctx.globalAlpha = focused ? 1 : 0.8;
        ctx.strokeStyle = COLORS.outline;
        ctx.lineWidth = focused ? 7 : 5;
        ctx.stroke(path);
        ctx.strokeStyle = COLORS.route;
        ctx.lineWidth = focused ? 3.5 : 2.5;
        ctx.stroke(path);
        ctx.restore();
    }

    // customers' homes: purple while their food is on its way
    for (const o of customersToShow(state)) {
        const x = sx(o.dropoff.x);
        const y = sy(o.dropoff.y);
        const delivering = o.status === "picked_up";
        ctx.fillStyle = delivering ? COLORS.route : COLORS.panel;
        ctx.strokeStyle = delivering ? COLORS.route : COLORS.muted;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        glyph(ctx, icon.home, x, y, 13, delivering ? COLORS.outline : COLORS.muted);
    }

    // restaurants: outlined while cooking, filled once the food is ready
    for (const o of restaurantsToShow(state)) {
        const x = sx(o.pickup.x);
        const y = sy(o.pickup.y);
        const ready = o.readyAt === undefined || o.readyAt <= state.time;
        roundedRect(ctx, x - 12, y - 12, 24, 24, 6);
        ctx.fillStyle = ready ? COLORS.amber : COLORS.panel;
        ctx.fill();
        ctx.strokeStyle = COLORS.amber;
        ctx.lineWidth = 2;
        ctx.stroke();
        glyph(ctx, icon.restaurant, x, y, 15, ready ? COLORS.outline : COLORS.amber);
    }

    // drivers; a red ring means "arrived and waiting for the food"
    const waiting = new Set<string>();
    for (const o of active) {
        if (o.status === "assigned" && o.arrivedAtPickupAt !== undefined && o.driverId !== undefined) {
            waiting.add(o.driverId);
        }
    }
    for (const d of state.drivers) {
        const x = sx(d.location.x);
        const y = sy(d.location.y);
        ctx.fillStyle = COLORS[d.status];
        ctx.strokeStyle = COLORS.outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        glyph(ctx, icon.scooter, x, y, 15, COLORS.glyph);
        if (waiting.has(d.id)) ring(ctx, x, y, 16, COLORS.waitingRing, 3, 1);
    }

    // selection: a strong ring on what was chosen, soft rings on the things linked to it
    if (selection !== null) {
        const driverChosen = selection.kind === "driver";
        const strong = (x: number, y: number, r: number): void =>
            ring(ctx, x, y, r, COLORS.focus, 2.5, 1);
        const soft = (x: number, y: number, r: number): void =>
            ring(ctx, x, y, r, COLORS.focus, 1.5, 0.6);

        if (focus.driverId !== null) {
            const d = driverById.get(focus.driverId);
            if (d !== undefined) {
                (driverChosen ? strong : soft)(sx(d.location.x), sy(d.location.y), 19);
            }
        }
        const order = focus.orderId === null ? undefined : state.orders.find((o) => o.id === focus.orderId);
        if (order !== undefined && visibleOrders(state).some((o) => o.id === order.id)) {
            const mark = driverChosen ? soft : strong;
            if (showsRestaurant(order)) mark(sx(order.pickup.x), sy(order.pickup.y), 18);
            mark(sx(order.dropoff.x), sy(order.dropoff.y), 15);
        }
    }

    if (hover !== null) {
        const c = centerOf(state, hover);
        if (c !== null) ring(ctx, c.x, c.y, hover.kind === "customer" ? 14 : 17, COLORS.glyph, 1.5, 0.9);
    }
}