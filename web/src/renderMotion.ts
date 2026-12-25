import { moveAlong, planRoute, type Driver, type Point, type SimulationState } from "@dispatchlab/engine";

export type MotionPath = { id: string; start: Point; route: Point[]; distance: number };
export type PlaybackClock = { startedAt: number; startTick: number; speed: number };
export function playbackPosition(clock: PlaybackClock, now: number): number {
    return clock.startTick + Math.max(0, now - clock.startedAt) * clock.speed / 1000;
}
export function tickFraction(clock: PlaybackClock, tick: number, now: number): number {
    return Math.max(0, Math.min(1, playbackPosition(clock, now) - tick));
}
export function driverRoute(state: SimulationState, driver: Driver, target: Point): Point[] {
    return driver.route ?? (state.network ? planRoute(state.network, driver.location, target) : [target]);
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Measure the actual tick displacement along the engine's planned polyline.
export function motionPaths(current: SimulationState, next: SimulationState): MotionPath[] {
    return current.drivers.flatMap(driver => {
        const end = next.drivers.find(d => d.id === driver.id)?.location;
        if (!end || distance(end, driver.location) < 1e-9) return [];
        const active = current.orders.find(o => o.driverId === driver.id && (o.status === "assigned" || o.status === "picked_up"));
        const order = active ?? next.orders.find(o => o.driverId === driver.id && o.assignedAt === current.time);
        if (!order) return [];
        const target = active?.status === "picked_up" ? order.dropoff : order.pickup;
        const route = driverRoute(current, driver, target);
        let previous = driver.location, travelled = 0;
        for (const point of route) {
            const segment = distance(previous, point);
            if (Math.abs(distance(previous, end) + distance(end, point) - segment) < 1e-6) {
                return [{ id: driver.id, start: driver.location, route, distance: travelled + distance(previous, end) }];
            }
            travelled += segment;
            previous = point;
        }
        // Never invent a connector if the frames do not match the planned leg.
        return [];
    });
}

export function renderMotion(state: SimulationState, paths: MotionPath[], fraction: number): SimulationState {
    const t = Math.max(0, Math.min(1, fraction));
    if (!paths.length) return state;
    const byId = new Map(paths.map(p => [p.id, p]));
    return { ...state, drivers: state.drivers.map(d => {
        const path = byId.get(d.id);
        if (!path) return d;
        const moved = moveAlong(path.start, path.route, path.distance * t);
        return { ...d, location: moved.location, route: moved.route };
    }) };
}
