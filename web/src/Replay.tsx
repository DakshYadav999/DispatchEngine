import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Point, PlaceKind, RoadNetwork, SimulationState, WaterShape } from "@dispatchlab/engine";
import { drawMap, drawState, type Backdrop } from "./drawState";
import type { GeoSetup } from "./geo";
import { entityAtPoint } from "./hitTest";
import { MapBackdrop } from "./MapBackdrop";
import { MapEntityTooltip } from "./MapEntityTooltip";
import { cameraView, fitCamera, panCamera, zoomCamera, type CameraPosition, type MapMode } from "./mapInteraction";
import { motionPaths, renderMotion, tickFraction, type PlaybackClock } from "./renderMotion";
import { sameEntity, selectionOf, type Entity, type Selection } from "./selection";
import type { ServiceBounds } from "./serviceArea";
import { SYNTHETIC_VIEWPORT, cameraGeoBounds, toCanvasX, toCanvasY, toWorldX, toWorldY, type Viewport } from "./viewport";

type Props = {
    state: SimulationState | undefined; nextState?: SimulationState | undefined;
    playing: boolean; clock: RefObject<PlaybackClock | null>; tick: number; title: string; selection: Selection | null;
    onSelect: (selection: Selection | null) => void; backdrop: Backdrop; geo: GeoSetup;
    network?: RoadNetwork | null; water?: readonly WaterShape[]; viewport?: Viewport;
    mapAvailable?: boolean; mode: MapMode; zone?: ServiceBounds;
    onPlace?: (point: Point) => void; onCancel: () => void; onMapUnavailable?: () => void;
    customEditing?: boolean; showAllPlaces?: boolean;
    driverSpeed?: number; secondsPerTick?: number;
    onCustomMove?: (kind: PlaceKind, id: string, point: Point) => void;
    resolvePlace?: (point: Point) => Point | null;
};
const ignore = (): void => {};

export function Replay({ state, nextState, playing, clock, tick, title, selection, onSelect, backdrop, network,
    water, viewport, mapAvailable = true, mode, zone, onPlace, onCancel, onMapUnavailable,
    customEditing = false, showAllPlaces = false, onCustomMove, resolvePlace, driverSpeed = 1, secondsPerTick }: Props) {
    const stack = useRef<HTMLDivElement>(null);
    const baseCanvas = useRef<HTMLCanvasElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const pointer = useRef<{ x: number; y: number; lastX: number; lastY: number; moved: boolean; drag: Entity | null } | null>(null);
    const [dragPreview, setDragPreview] = useState<Point | null>(null);
    const [placePreview, setPlacePreview] = useState<Point | null>(null);
    const [size, setSize] = useState({ width: 1000, height: 625 });
    const base = viewport ?? SYNTHETIC_VIEWPORT;
    const [stored, setStored] = useState<{ base: Viewport; camera: CameraPosition } | null>(null);
    const camera = stored?.base === base ? stored.camera :
        { ...base.camera, width: base.canvasWidth / base.scale };
    const vp = useMemo(() => cameraView(base, camera, size.width, size.height),
        [base, camera.x, camera.y, camera.width, size.width, size.height]);
    const bounds = useMemo(() => vp.geo ? cameraGeoBounds(vp) : undefined, [vp]);
    const [hover, setHover] = useState<Entity | null>(null);
    const [hoverAnchor, setHoverAnchor] = useState<{ x: number; y: number } | null>(null);
    const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    function holdHover() {
        if (hoverTimer.current !== null) clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
    }
    function releaseHover() {
        if (hoverTimer.current !== null) return;
        hoverTimer.current = setTimeout(() => {
            setHover(null); setHoverAnchor(null); hoverTimer.current = null;
        }, 250);
    }
    useEffect(() => () => { if (hoverTimer.current !== null) clearTimeout(hoverTimer.current); }, []);
    const [fraction, setFraction] = useState(0);
    const paths = useMemo(() => state && nextState ? motionPaths(state, nextState) : [], [state, nextState]);
    const rendered = useMemo(() => state && fraction > 0 ? renderMotion(state, paths, fraction) : state,
        [state, paths, fraction]);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(size.width * dpr), h = Math.round(size.height * dpr);

    useEffect(() => {
        const el = stack.current;
        if (!el) return;
        const measure = () => {
            const r = el.getBoundingClientRect();
            if (r.width && r.height) setSize({ width: Math.round(r.width), height: Math.round(r.height) });
        };
        const observer = new ResizeObserver(measure);
        observer.observe(el); measure();
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        setFraction(clock.current ? tickFraction(clock.current, tick, performance.now()) : 0);
        if (!playing || !nextState) return;
        let frame = 0;
        const animate = (now: number) => {
            const t = clock.current ? tickFraction(clock.current, tick, now) : 0;
            setFraction(t);
            frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(frame);
    }, [state, nextState, playing, clock, tick]);
    useEffect(() => {
        const ctx = baseCanvas.current?.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(w / size.width, 0, 0, h / size.height, 0, 0);
        drawMap(ctx, { backdrop, network: network ?? null, water: water ?? [], viewport: vp,
            worldTiles: mapAvailable && vp.geo !== undefined, ...(zone ? { zone } : {}) });
    }, [w, h, size, backdrop, network, water, vp, mapAvailable, zone]);
    useEffect(() => {
        const ctx = canvas.current?.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(w / size.width, 0, 0, h / size.height, 0, 0);
        ctx.clearRect(0, 0, size.width, size.height);
        if (rendered) drawState(ctx, rendered, { viewport: vp, selection, hover, skipBase: true,
            allPlaces: showAllPlaces,
            motionDriverIds: new Set(playing || fraction > 0 ? paths.map(p => p.id) : []) });
        const preview = dragPreview ?? placePreview;
        if (preview) {
            ctx.save(); ctx.strokeStyle = "#f0b264"; ctx.lineWidth = 3; ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.arc(toCanvasX(vp, preview.x), toCanvasY(vp, preview.y), 16, 0, Math.PI * 2);
            ctx.stroke(); ctx.restore();
        }
    }, [rendered, vp, w, h, size, selection, hover, playing, fraction, paths, showAllPlaces, dragPreview, placePreview]);

    useEffect(() => { setPlacePreview(null); }, [mode.kind]);

    function update(c: CameraPosition) { setStored({ base, camera: c }); }
    const fit = () => fitCamera(base, size.width, size.height, zone);
    function zoom(factor: number, x = size.width / 2, y = size.height / 2) {
        update(zoomCamera(vp, x, y, factor, base.camera.width / 12, Math.max(fit().width, base.camera.width) * 1.5));
    }
    useEffect(() => {
        const el = canvas.current;
        if (!el) return;
        const wheel = (e: WheelEvent) => {
            if (mode.kind !== "navigate") return;
            e.preventDefault();
            const r = el.getBoundingClientRect();
            const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
            update(zoomCamera(vp, e.clientX - r.left, e.clientY - r.top, Math.exp(-Math.max(-150, Math.min(150, delta)) * .002),
                base.camera.width / 12, Math.max(fitCamera(base, size.width, size.height, zone).width, base.camera.width) * 1.5));
        };
        el.addEventListener("wheel", wheel, { passive: false });
        return () => el.removeEventListener("wheel", wheel);
    }, [vp, base, size, mode.kind, zone]);
    function local(e: { clientX: number; clientY: number }) {
        const r = canvas.current!.getBoundingClientRect();
        return { x: (e.clientX - r.left) * size.width / r.width, y: (e.clientY - r.top) * size.height / r.height };
    }
    function hit(x: number, y: number) { return rendered ? entityAtPoint(rendered, x, y, vp, showAllPlaces) : null; }

    return <figure className="replay">
        <figcaption>{title}</figcaption>
        <div className="canvas-box"><div className="canvas-stack" ref={stack}>
            {(backdrop === "map" || backdrop === "world") && mapAvailable && bounds &&
                <MapBackdrop bounds={bounds} onUnavailable={onMapUnavailable ?? ignore} />}
            <canvas ref={baseCanvas} className="map-base" width={w} height={h} aria-hidden="true" />
            <canvas ref={canvas} className={"map-input " + (mode.kind !== "navigate" ? "editing" : hover ? "hovering" : "")}
                width={w} height={h} role="img" aria-label={title + ": interactive simulation map"}
                onPointerDown={e => {
                    if (e.button !== 0) return;
                    holdHover(); setHover(null); setHoverAnchor(null);
                    const p = local(e);
                    pointer.current = { x: p.x, y: p.y, lastX: p.x, lastY: p.y, moved: false,
                        drag: customEditing && mode.kind === "navigate" ? hit(p.x, p.y) : null };
                    e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={e => {
                    const p = local(e), d = pointer.current;
                    if (d && Math.hypot(p.x - d.x, p.y - d.y) > 5) d.moved = true;
                    if (mode.kind === "place") {
                        setPlacePreview(resolvePlace?.({ x: toWorldX(vp, p.x), y: toWorldY(vp, p.y) }) ?? null);
                    }
                    if (d?.drag && d.moved) {
                        const point = { x: toWorldX(vp, p.x), y: toWorldY(vp, p.y) };
                        setDragPreview(resolvePlace ? resolvePlace(point) : point);
                    } else if (d && mode.kind === "navigate") {
                        if (d.moved) { update(panCamera(vp, p.x - d.lastX, p.y - d.lastY)); d.lastX = p.x; d.lastY = p.y; }
                    } else if (mode.kind === "navigate") {
                        const found = hit(p.x, p.y);
                        if (found) {
                            holdHover();
                            if (!sameEntity(hover, found)) {
                                setHover(found); setHoverAnchor({ x: e.clientX, y: e.clientY });
                            }
                        } else releaseHover();
                    }
                }}
                onPointerUp={e => {
                    const d = pointer.current; pointer.current = null;
                    setDragPreview(null);
                    if (d?.drag && d.moved) {
                        const p = local(e);
                        onCustomMove?.(d.drag.kind, d.drag.id, { x: toWorldX(vp, p.x), y: toWorldY(vp, p.y) });
                        return;
                    }
                    if (!d || d.moved) return;
                    const p = local(e);
                    if (Math.hypot(p.x - d.x, p.y - d.y) > 5) return;
                    if (mode.kind !== "navigate") onPlace?.({ x: toWorldX(vp, p.x), y: toWorldY(vp, p.y) });
                    else {
                        const found = hit(p.x, p.y);
                        onSelect(found ? selectionOf(found, !!state?.restaurants) : null);
                    }
                }}
                onPointerCancel={() => { pointer.current = null; setDragPreview(null); }}
                onPointerLeave={() => { releaseHover(); setPlacePreview(null); }}
            />
            <div className="map-tools" aria-label="Map navigation">
                <button title="Zoom in" disabled={mode.kind !== "navigate"} onClick={() => zoom(1.5)}>+</button>
                <button title="Zoom out" disabled={mode.kind !== "navigate"} onClick={() => zoom(1 / 1.5)}>−</button>
                <button title="Fit service area" disabled={mode.kind !== "navigate"} onClick={() => update(fit())}>Fit</button>
            </div>
            {mode.kind !== "navigate" && <div className="mode-indicator" role="status">
                {mode.kind === "place" ? "Place " + mode.tool : "Editing"} <button onClick={onCancel}>Cancel</button>
            </div>}
            {(backdrop === "map" || backdrop === "world") && <a className="map-credit"
                href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}
        </div></div>
        {hover && hoverAnchor && state && mode.kind === "navigate" && <MapEntityTooltip
            entity={hover} state={state} position={hoverAnchor} driverSpeed={driverSpeed}
            {...(secondsPerTick === undefined ? {} : { secondsPerTick })}
            onSelectRestaurant={id => {
                onSelect(state.restaurants ? { kind: "restaurant", id } : { kind: "order", id });
                holdHover(); setHover(null); setHoverAnchor(null);
            }}
            onHold={holdHover} onRelease={releaseHover} onSelect={() => {
                onSelect(selectionOf(hover, !!state.restaurants));
                holdHover(); setHover(null); setHoverAnchor(null);
            }} />}
    </figure>;
}
