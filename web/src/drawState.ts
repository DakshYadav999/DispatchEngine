import type { Driver, RoadNetwork, SimulationState, WaterShape } from "@dispatchlab/engine";
import type { Entity, Selection } from "./selection";
import type { ServiceBounds } from "./serviceArea";
import { driverRoute } from "./renderMotion";
import { SYNTHETIC_VIEWPORT, toCanvasX, toCanvasY, type Viewport } from "./viewport";
import { mapPlaces, showsRestaurant, visibleOrders } from "./visibility";

// The original 20 x 20 test world. Other worlds bring their own viewport.
export const WORLD = SYNTHETIC_VIEWPORT.world;
export const CANVAS_SIZE = SYNTHETIC_VIEWPORT.canvasWidth;

export type Backdrop = "grid" | "map" | "roads" | "world";

export type DrawOptions = {
    backdrop?: Backdrop;
    network?: RoadNetwork | null;
    water?: readonly WaterShape[];
    viewport?: Viewport;
    worldTiles?: boolean;
    selection?: Selection | null;
    hover?: Entity | null;
    skipBase?: boolean;
    zone?: ServiceBounds;
    motionDriverIds?: ReadonlySet<string>;
    allPlaces?: boolean;
    highlightRestaurant?: string | null;
    highlightCustomer?: string | null;
};

const COLORS = {
    background: "#17212a",
    grid: "#293641",
    roadMinor: "#425461",
    roadMajor: "#8294a0",
    water: "#365d75",
    waterFill: "#223b4c",
    waterText: "#7798ae",
    route: "#ac9bf2",
    area: "rgba(224, 160, 48, 0.45)",
    idle: "#6b8299",
    busy: "#90b2cb",
    offline: "#3a4654",
    waitingRing: "#e78c7b",
    amber: "#e4a354",
    panel: "#25323d",
    muted: "#8b98a7",
    glyph: "#f1f5f9",
    outline: "#17212a",
    focus: "#ffe0a3"
};

// The part of the test world the whole canvas covers, padding included.
// A map behind the canvas must show exactly this area.
export const VISIBLE_WORLD = {
    minX: -SYNTHETIC_VIEWPORT.pad / SYNTHETIC_VIEWPORT.scale,
    maxX: WORLD.width + SYNTHETIC_VIEWPORT.pad / SYNTHETIC_VIEWPORT.scale,
    minY: -SYNTHETIC_VIEWPORT.pad / SYNTHETIC_VIEWPORT.scale,
    maxY: WORLD.height + SYNTHETIC_VIEWPORT.pad / SYNTHETIC_VIEWPORT.scale
};

export function sx(worldX: number): number {
    return toCanvasX(SYNTHETIC_VIEWPORT, worldX);
}

export function sy(worldY: number): number {
    return toCanvasY(SYNTHETIC_VIEWPORT, worldY);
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

type RoadStyle = { minor: number; major: number; frameAsMinor: boolean };

function drawRoads(
    ctx: CanvasRenderingContext2D,
    network: RoadNetwork,
    vp: Viewport,
    style: RoadStyle
): void {
    const maxX = Math.max(...network.nodes.map((n) => n.x));
    const maxY = Math.max(...network.nodes.map((n) => n.y));
    const onEdge = (n: { x: number; y: number }): boolean =>
        n.x === 0 || n.y === 0 || n.x === maxX || n.y === maxY;
    // In the generated test city the outermost streets form a frame; draw it like side streets.
    const arterial = (e: { a: number; b: number; major: boolean }): boolean =>
        e.major && !(style.frameAsMinor && onEdge(network.nodes[e.a]!) && onEdge(network.nodes[e.b]!));

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const major of [false, true]) {
        ctx.strokeStyle = major ? COLORS.roadMajor : COLORS.roadMinor;
        ctx.lineWidth = major ? style.major : style.minor;
        for (const e of network.edges) {
            if (arterial(e) !== major) continue;
            const a = network.nodes[e.a]!;
            const b = network.nodes[e.b]!;
            ctx.beginPath();
            ctx.moveTo(toCanvasX(vp, a.x), toCanvasY(vp, a.y));
            ctx.lineTo(toCanvasX(vp, b.x), toCanvasY(vp, b.y));
            ctx.stroke();
        }
    }
    ctx.lineCap = "butt";
}

function drawWater(ctx: CanvasRenderingContext2D, water: readonly WaterShape[], vp: Viewport): void {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
    for (const w of water) {
        if (w.points.length < 2) continue;
        ctx.beginPath();
        w.points.forEach((p, i) => {
            const x = toCanvasX(vp, p.x);
            const y = toCanvasY(vp, p.y);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        if (w.closed && w.barrier) {
            ctx.closePath();
            ctx.fillStyle = COLORS.waterFill;
            ctx.fill();
        }
        ctx.strokeStyle = COLORS.water;
        ctx.lineWidth = w.barrier ? Math.max(6, 22 * vp.scale) : Math.max(2, 5 * vp.scale);
        ctx.stroke();
    }
    ctx.fillStyle = COLORS.waterText;
    ctx.font = "11px 'IBM Plex Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const w of water) {
        if (w.name === null || w.points.length < 2) continue;
        const mid = w.points[Math.floor(w.points.length / 2)]!;
        ctx.fillText(w.name, toCanvasX(vp, mid.x), toCanvasY(vp, mid.y) - 12);
    }
    ctx.restore();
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
    if (sel.kind !== "order") return { driverId: null, orderId: null };
    const order = state.orders.find((o) => o.id === sel.id);
    return { driverId: order?.driverId ?? null, orderId: sel.id };
}

function centerOf(
    state: SimulationState,
    entity: Entity,
    vp: Viewport
): { x: number; y: number } | null {
    if (entity.kind === "driver") {
        const d = state.drivers.find((x) => x.id === entity.id);
        return d === undefined ? null : { x: toCanvasX(vp, d.location.x), y: toCanvasY(vp, d.location.y) };
    }
    const place = (entity.kind === "restaurant" ? state.restaurants : state.customers)?.find(p => p.id === entity.id);
    if (place) return { x: toCanvasX(vp, place.location.x), y: toCanvasY(vp, place.location.y) };
    const o = state.orders.find((x) => x.id === entity.id);
    if (o === undefined) return null;
    const p = entity.kind === "restaurant" ? o.pickup : o.dropoff;
    return { x: toCanvasX(vp, p.x), y: toCanvasY(vp, p.y) };
}

export function drawMap(ctx: CanvasRenderingContext2D, options: DrawOptions = {}): void {
    const backdrop = options.backdrop ?? "grid";
    const network = options.network ?? null;
    const selection = options.selection ?? null;
    const hover = options.hover ?? null;
    const vp = options.viewport ?? SYNTHETIC_VIEWPORT;
    const px = (x: number): number => toCanvasX(vp, x);
    const py = (y: number): number => toCanvasY(vp, y);

    ctx.setLineDash([]);

    if (backdrop === "world" && network !== null) {
        if (options.worldTiles) {
            ctx.clearRect(0, 0, vp.canvasWidth, vp.canvasHeight);
        } else {
            ctx.fillStyle = COLORS.background;
            ctx.fillRect(0, 0, vp.canvasWidth, vp.canvasHeight);
        }
        drawWater(ctx, options.water ?? [], vp);
        drawRoads(ctx, network, vp, {
            minor: Math.max(2, 6 * vp.scale),
            major: Math.max(3.5, 11 * vp.scale),
            frameAsMinor: false
        });
        if (options.zone) {
            const b = options.zone;
            const left = px(b.minX), top = py(b.minY), width = px(b.maxX) - left, height = py(b.maxY) - top;
            ctx.save();
            ctx.fillStyle = "rgba(14, 21, 27, .36)";
            ctx.beginPath(); ctx.rect(0, 0, vp.canvasWidth, vp.canvasHeight);
            ctx.rect(left, top, width, height); ctx.fill("evenodd");
            ctx.strokeStyle = "rgba(228, 163, 84, .8)";
            ctx.lineWidth = 1.5; ctx.setLineDash([7, 5]); ctx.strokeRect(left, top, width, height);
            ctx.restore();
        }
    } else if (backdrop === "roads" && network !== null) {
        ctx.fillStyle = COLORS.background;
        ctx.fillRect(0, 0, vp.canvasWidth, vp.canvasHeight);
        drawRoads(ctx, network, vp, { minor: 3, major: 6, frameAsMinor: true });
    } else if (backdrop === "map") {
        // transparent, so the map shows through; mark the simulated area
        ctx.clearRect(0, 0, vp.canvasWidth, vp.canvasHeight);
        ctx.strokeStyle = COLORS.area;
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(px(0), py(0), px(vp.world.width) - px(0), py(vp.world.height) - py(0));
        ctx.setLineDash([]);
    } else {
        ctx.fillStyle = COLORS.background;
        ctx.fillRect(0, 0, vp.canvasWidth, vp.canvasHeight);
        ctx.strokeStyle = COLORS.grid;
        ctx.lineWidth = 1;
        for (let v = 0; v <= vp.world.width; v += 5) {
            ctx.beginPath();
            ctx.moveTo(px(v), py(0));
            ctx.lineTo(px(v), py(vp.world.height));
            ctx.stroke();
        }
        for (let v = 0; v <= vp.world.height; v += 5) {
            ctx.beginPath();
            ctx.moveTo(px(0), py(v));
            ctx.lineTo(px(vp.world.width), py(v));
            ctx.stroke();
        }
    }

}

export function drawState(ctx: CanvasRenderingContext2D, state: SimulationState, options: DrawOptions = {}): void {
    if (!options.skipBase) drawMap(ctx, options);
    const selection = options.selection ?? null;
    const hover = options.hover ?? null;
    const vp = options.viewport ?? SYNTHETIC_VIEWPORT;
    const icon = icons();
    const px = (x: number): number => toCanvasX(vp, x);
    const py = (y: number): number => toCanvasY(vp, y);

    const driverById = new Map<string, Driver>();
    for (const d of state.drivers) driverById.set(d.id, d);
    const focus = focusOf(selection, state);
    const active = visibleOrders(state);
    const places = mapPlaces(state, options.allPlaces);

    // Draw the same remaining leg the engine will follow, including newly planned legs.
    for (const driver of state.drivers) {
        const order = active.find(o => o.driverId === driver.id && (o.status === "assigned" || o.status === "picked_up"));
        const moving = options.motionDriverIds?.has(driver.id) ?? false;
        if (!order && !moving) continue;
        const target = order && (order.status === "assigned" ? order.pickup : order.dropoff);
        const route = moving ? driver.route ?? [] : target ? driverRoute(state, driver, target) : [];
        if (!route.length) continue;
        const focused = order?.id === focus.orderId || driver.id === focus.driverId;
        const path = new Path2D();
        path.moveTo(px(driver.location.x), py(driver.location.y));
        for (const p of route) path.lineTo(px(p.x), py(p.y));
        ctx.save();
        ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.setLineDash([]);
        ctx.strokeStyle = COLORS.outline; ctx.lineWidth = focused ? 8 : 7; ctx.stroke(path);
        ctx.strokeStyle = COLORS.route; ctx.lineWidth = focused ? 4.5 : 3.5; ctx.stroke(path);
        ctx.restore();
    }

    // customers' homes: purple while their food is on its way
    for (const o of places.customers) {
        const x = px(o.location.x);
        const y = py(o.location.y);
        const delivering = o.delivering;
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
    for (const o of places.restaurants) {
        const x = px(o.location.x);
        const y = py(o.location.y);
        const ready = o.ready;
        roundedRect(ctx, x - 12, y - 12, 24, 24, 6);
        ctx.fillStyle = ready ? COLORS.amber : COLORS.panel;
        ctx.fill();
        ctx.strokeStyle = COLORS.amber;
        ctx.lineWidth = 2;
        ctx.stroke();
        glyph(ctx, icon.restaurant, x, y, 15, ready ? COLORS.outline : COLORS.amber);
    }

    for (const [id, list] of [[options.highlightRestaurant, places.restaurants], [options.highlightCustomer, places.customers]] as const) {
        const place = list.find(p => p.id === id);
        if (place) ring(ctx, px(place.location.x), py(place.location.y), 19, COLORS.focus, 3, 1);
    }

    // drivers; a red ring means "arrived and waiting for the food"
    const waiting = new Set<string>();
    for (const o of active) {
        if (o.status === "assigned" && o.arrivedAtPickupAt !== undefined && o.driverId !== undefined) {
            waiting.add(o.driverId);
        }
    }
    for (const d of state.drivers) {
        const x = px(d.location.x);
        const y = py(d.location.y);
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
        if (selection.kind === "restaurant" || selection.kind === "customer") {
            const place = (selection.kind === "restaurant" ? places.restaurants : places.customers).find(p => p.id === selection.id);
            if (place) ring(ctx, px(place.location.x), py(place.location.y), 19, COLORS.focus, 2.5, 1);
        }
        const driverChosen = selection.kind === "driver";
        const strong = (x: number, y: number, r: number): void =>
            ring(ctx, x, y, r, COLORS.focus, 2.5, 1);
        const soft = (x: number, y: number, r: number): void =>
            ring(ctx, x, y, r, COLORS.focus, 1.5, 0.6);

        if (focus.driverId !== null) {
            const d = driverById.get(focus.driverId);
            if (d !== undefined) (driverChosen ? strong : soft)(px(d.location.x), py(d.location.y), 19);
        }
        const order = focus.orderId === null ? undefined : state.orders.find((o) => o.id === focus.orderId);
        if (order !== undefined && visibleOrders(state).some((o) => o.id === order.id)) {
            const mark = driverChosen ? soft : strong;
            if (showsRestaurant(order)) mark(px(order.pickup.x), py(order.pickup.y), 18);
            mark(px(order.dropoff.x), py(order.dropoff.y), 15);
        }
    }

    if (hover !== null) {
        const c = centerOf(state, hover, vp);
        if (c !== null) ring(ctx, c.x, c.y, hover.kind === "customer" ? 14 : 17, COLORS.glyph, 1.5, 0.9);
    }
}
