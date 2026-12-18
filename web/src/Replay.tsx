import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import type { RoadNetwork, SimulationState } from "@dispatchlab/engine";
import { CANVAS_SIZE, drawState, type Backdrop } from "./drawState";
import type { GeoSetup } from "./geo";
import { entityAtPoint } from "./hitTest";
import { MapBackdrop } from "./MapBackdrop";
import { sameEntity, selectionOf, type Entity, type Selection } from "./selection";

type Props = {
    state: SimulationState | undefined;
    title: string;
    selection: Selection | null;
    onSelect: (selection: Selection | null) => void;
    backdrop: Backdrop;
    geo: GeoSetup;
    network?: RoadNetwork | null;
    onMapUnavailable?: () => void;
};

const ignore = (): void => {};

export function Replay({
    state,
    title,
    selection,
    onSelect,
    backdrop,
    geo,
    network,
    onMapUnavailable
}: Props) {
    const ref = useRef<HTMLCanvasElement | null>(null);
    const [hover, setHover] = useState<Entity | null>(null);

    // Draw at device resolution so the picture stays sharp on high-DPI screens.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.round(CANVAS_SIZE * dpr);

    useEffect(() => {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return;
        const scale = pixels / CANVAS_SIZE;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        drawState(ctx, state, { backdrop, network: network ?? null, selection, hover });
    }, [state, selection, hover, pixels, backdrop, network]);

    // CSS resizes the canvas, so convert screen pixels to the logical drawing coordinates.
    function entityAt(e: MouseEvent<HTMLCanvasElement>): Entity | null {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return null;
        const rect = canvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) * CANVAS_SIZE) / rect.width;
        const y = ((e.clientY - rect.top) * CANVAS_SIZE) / rect.height;
        return entityAtPoint(state, x, y);
    }

    return (
        <figure className="replay">
            <figcaption>{title}</figcaption>
            <div className="canvas-box">
                <div className="canvas-stack">
                    {backdrop === "map" && (
                        <MapBackdrop geo={geo} onUnavailable={onMapUnavailable ?? ignore} />
                    )}
                    <canvas
                        ref={ref}
                        className={hover === null ? undefined : "hovering"}
                        width={pixels}
                        height={pixels}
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
                    {backdrop === "map" && (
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