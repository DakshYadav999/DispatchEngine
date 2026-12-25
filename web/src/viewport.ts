export type WorldSize = { width: number; height: number };
export type GeoBounds = { north: number; south: number; west: number; east: number };
export type Camera = { x: number; y: number; width: number; height: number };

export type Viewport = {
    world: WorldSize;
    canvasWidth: number;
    canvasHeight: number;
    pad: number;
    scale: number;
    camera: Camera;
    geo?: GeoBounds;
};

const radians = Math.PI / 180;
const mercator = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + lat * radians / 2));
const latitude = (m: number): number => (2 * Math.atan(Math.exp(m)) - Math.PI / 2) / radians;

export function makeViewport(world: WorldSize, longSide: number, pad: number): Viewport {
    if (!(world.width > 0) || !(world.height > 0)) throw new RangeError("The world must have a positive width and height");
    if (!(longSide > 2 * pad) || !(pad >= 0)) throw new RangeError("The canvas must be larger than its padding");
    const scale = (longSide - 2 * pad) / Math.max(world.width, world.height);
    return {
        world, pad, scale,
        camera: { x: world.width / 2, y: world.height / 2, width: world.width, height: world.height },
        canvasWidth: Math.round(world.width * scale + 2 * pad),
        canvasHeight: Math.round(world.height * scale + 2 * pad)
    };
}

// Fixed display dimensions and camera width in world units. Geographic views use
// Web Mercator northing for display so OSM tiles and overlays share a projection.
export function makeCameraViewport(
    world: WorldSize, center: { x: number; y: number }, width: number,
    canvasWidth: number, canvasHeight: number, geo?: GeoBounds
): Viewport {
    if (![world.width, world.height, width, canvasWidth, canvasHeight].every(n => Number.isFinite(n) && n > 0) ||
        !Number.isFinite(center.x) || !Number.isFinite(center.y)) throw new RangeError("Invalid camera");
    const scale = canvasWidth / width;
    return {
        world, canvasWidth, canvasHeight, pad: 0, scale,
        camera: { x: center.x, y: center.y, width, height: canvasHeight / scale },
        ...(geo === undefined ? {} : { geo })
    };
}

function projectedY(vp: Viewport, y: number): number {
    if (!vp.geo) return y;
    const g = vp.geo;
    const lat = g.north + (g.south - g.north) * y / vp.world.height;
    return (mercator(g.north) - mercator(lat)) * vp.world.width / ((g.east - g.west) * radians);
}

function worldY(vp: Viewport, y: number): number {
    if (!vp.geo) return y;
    const g = vp.geo;
    const lat = latitude(mercator(g.north) - y * (g.east - g.west) * radians / vp.world.width);
    return (lat - g.north) * vp.world.height / (g.south - g.north);
}

export const toCanvasX = (vp: Viewport, x: number): number =>
    vp.canvasWidth / 2 + (x - vp.camera.x) * vp.scale;
export const toCanvasY = (vp: Viewport, y: number): number =>
    vp.canvasHeight / 2 + (projectedY(vp, y) - projectedY(vp, vp.camera.y)) * vp.scale;
export const toWorldX = (vp: Viewport, cx: number): number =>
    vp.camera.x + (cx - vp.canvasWidth / 2) / vp.scale;
export const toWorldY = (vp: Viewport, cy: number): number =>
    worldY(vp, projectedY(vp, vp.camera.y) + (cy - vp.canvasHeight / 2) / vp.scale);

export function visibleWorld(vp: Viewport) {
    return {
        minX: toWorldX(vp, 0), maxX: toWorldX(vp, vp.canvasWidth),
        minY: toWorldY(vp, 0), maxY: toWorldY(vp, vp.canvasHeight)
    };
}

export function cameraGeoBounds(vp: Viewport): GeoBounds {
    if (!vp.geo) throw new Error("A geographic viewport is required");
    const g = vp.geo;
    const b = visibleWorld(vp);
    return {
        west: g.west + (g.east - g.west) * b.minX / vp.world.width,
        east: g.west + (g.east - g.west) * b.maxX / vp.world.width,
        north: g.north + (g.south - g.north) * b.minY / vp.world.height,
        south: g.north + (g.south - g.north) * b.maxY / vp.world.height
    };
}

export const SYNTHETIC_VIEWPORT: Viewport = makeViewport({ width: 20, height: 20 }, 600, 18);