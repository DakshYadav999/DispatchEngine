import { makeCameraViewport, toCanvasY, toWorldX, toWorldY, type Viewport } from "./viewport";
import type { ServiceBounds } from "./serviceArea";
import type { PlaceKind } from "@dispatchlab/engine";

export type MapMode = { kind: "navigate" } | { kind: "place"; tool: PlaceKind };
export type ModeAction = { type: "place"; tool: PlaceKind } | { type: "cancel" };
export const NAVIGATE: MapMode = { kind: "navigate" };

// Only one placement tool can own the map at a time.
export function modeReducer(mode: MapMode, action: ModeAction): MapMode {
    if (action.type === "cancel") return NAVIGATE;
    return mode.kind === "navigate" ? { kind: "place", tool: action.tool } : mode;
}

export type CameraPosition = { x: number; y: number; width: number };
export function cameraView(base: Viewport, camera: CameraPosition, width: number, height: number): Viewport {
    return makeCameraViewport(base.world, camera, camera.width, width, height, base.geo);
}
function clampCenter(base: Viewport, point: { x: number; y: number }, width: number): CameraPosition {
    return { x: Math.max(0, Math.min(base.world.width, point.x)),
        y: Math.max(0, Math.min(base.world.height, point.y)), width };
}
export function panCamera(vp: Viewport, dx: number, dy: number): CameraPosition {
    return clampCenter(vp, {
        x: toWorldX(vp, vp.canvasWidth / 2 - dx),
        y: toWorldY(vp, vp.canvasHeight / 2 - dy)
    }, vp.camera.width);
}
export function zoomCamera(vp: Viewport, x: number, y: number, factor: number, minWidth: number, maxWidth: number): CameraPosition {
    const width = Math.max(minWidth, Math.min(maxWidth, vp.camera.width / factor));
    const offset = 1 - width / vp.camera.width;
    return clampCenter(vp, {
        x: toWorldX(vp, vp.canvasWidth / 2 + (x - vp.canvasWidth / 2) * offset),
        y: toWorldY(vp, vp.canvasHeight / 2 + (y - vp.canvasHeight / 2) * offset)
    }, width);
}
export function fitCamera(base: Viewport, width: number, height: number, zone?: ServiceBounds): CameraPosition {
    const b = zone ?? { minX: 0, minY: 0, maxX: base.world.width, maxY: base.world.height };
    const top = toCanvasY(base, b.minY), bottom = toCanvasY(base, b.maxY);
    const projectedHeight = (bottom - top) / base.scale;
    return { x: (b.minX + b.maxX) / 2, y: toWorldY(base, (top + bottom) / 2),
        width: Math.max(b.maxX - b.minX, projectedHeight * width / height) * 1.04 };
}
