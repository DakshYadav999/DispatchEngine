import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent } from "react";
import type { RoadNetwork, SimulationState, WaterShape } from "@dispatchlab/engine";
import { drawState, type Backdrop } from "./drawState";
import type { GeoSetup } from "./geo";
import { entityAtPoint } from "./hitTest";
import { MapBackdrop } from "./MapBackdrop";
import { sameEntity, selectionOf, type Entity, type Selection } from "./selection";
import { SYNTHETIC_VIEWPORT, cameraGeoBounds, type Viewport } from "./viewport";

type Props = {
    state: SimulationState | undefined;
    title: string;
    selection: Selection | null;
    onSelect: (selection: Selection | null) => void;
    backdrop: Backdrop;
    geo: GeoSetup;
    network?: RoadNetwork | null;
    water?: readonly WaterShape[];
    viewport?: Viewport;
    mapAvailable?: boolean;
    onMapUnavailable?: () => void;
};

const ignore = (): void => {};

export function Replay({
    state,
    title,
    selection,
    onSelect,
    backdrop,
    network,
    water,
    viewport,
    mapAvailable = true,
    onMapUnavailable
}: Props) {
    const ref = useRef<HTMLCanvasElement | null>(null);
    const [hover, setHover] = useState<Entity | null>(null);
    const vp = viewport ?? SYNTHETIC_VIEWPORT;

    // Draw at device resolution so the picture stays sharp on high-DPI screens.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(vp.canvasWidth * dpr);
    const pixelHeight = Math.round(vp.canvasHeight * dpr);

    useEffect(() => {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return;
        ctx.setTransform(pixelWidth / vp.canvasWidth, 0, 0, pixelHeight / vp.canvasHeight, 0, 0);
        drawState(ctx, state, { backdrop, network: network ?? null, water: water ?? [], viewport: vp, worldTiles: mapAvailable && vp.geo !== undefined, selection, hover });
    }, [state, selection, hover, pixelWidth, pixelHeight, backdrop, network, water, vp, mapAvailable]);

    // CSS resizes the canvas, so convert screen pixels to the logical drawing coordinates.
    function entityAt(e: MouseEvent<HTMLCanvasElement>): Entity | null {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return null;
        const rect = canvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) * vp.canvasWidth) / rect.width;
        const y = ((e.clientY - rect.top) * vp.canvasHeight) / rect.height;
        return entityAtPoint(state, x, y, vp);
    }

    const shape = { "--ar": vp.canvasWidth / vp.canvasHeight } as CSSProperties;

    return (
        <figure className="replay">
            <figcaption>{title}</figcaption>
            <div className="canvas-box" style={shape}>
                <div className="canvas-stack" style={shape}>
                    {(backdrop === "map" || backdrop === "world") && mapAvailable && vp.geo !== undefined && (
                        <MapBackdrop bounds={cameraGeoBounds(vp)} onUnavailable={onMapUnavailable ?? ignore} />
                    )}
                    <canvas
                        ref={ref}
                        className={hover === null ? undefined : "hovering"}
                        width={pixelWidth}
                        height={pixelHeight}
                        role="img"
                        aria-label={`${title}: simulation map. Click a scooter, a restaurant or a home to inspect it.`}
                        onMouseMove={(e) => {
                            const found = entityAt(e);
                            setHover((previous) => (sameEntity(previous, found) ? previous : found));
                        }}
                        onMouseLeave={() => setHover(null)}
                        onClick={(e) => {
                            const found = entityAt(e);
                            onSelect(found === null ? null : selectionOf(found));
                        }}
                    />
                    {(backdrop === "map" || backdrop === "world") && (
                        <a
                            className="map-credit"
                            href="https://www.openstreetmap.org/copyright"
                            target="_blank"
                            rel="noreferrer"
                        >
                            © OpenStreetMap contributors
                        </a>
                    )}
                </div>
            </div>
        </figure>
    );
}
