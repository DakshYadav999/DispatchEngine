import { useEffect, useRef } from "react";
import type { MouseEvent } from "react";
import type { RoadNetwork, SimulationState } from "@dispatchlab/engine";
import { CANVAS_SIZE, drawState, type Backdrop } from "./drawState";
import type { GeoSetup } from "./geo";
import { driverAtPoint } from "./hitTest";
import { MapBackdrop } from "./MapBackdrop";

type Props = {
    state: SimulationState | undefined;
    title: string;
    selectedDriverId: string | null;
    onSelectDriver: (id: string | null) => void;
    backdrop: Backdrop;
    geo: GeoSetup;
    onMapUnavailable?: () => void;
    network?: RoadNetwork | null;
};

const ignore = (): void => {};

export function Replay({
    state,
    title,
    selectedDriverId,
    onSelectDriver,
    backdrop,
    geo,
    onMapUnavailable,
    network
}: Props) {
    const ref = useRef<HTMLCanvasElement | null>(null);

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
        drawState(ctx, state, selectedDriverId, backdrop, network ?? null);
    }, [state, selectedDriverId, pixels, backdrop, network]);

    function handleClick(e: MouseEvent<HTMLCanvasElement>): void {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const rect = canvas.getBoundingClientRect();
        // CSS resizes the canvas, so convert screen pixels to the logical drawing coordinates.
        const x = ((e.clientX - rect.left) * CANVAS_SIZE) / rect.width;
        const y = ((e.clientY - rect.top) * CANVAS_SIZE) / rect.height;
        onSelectDriver(driverAtPoint(state, x, y));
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
                        width={pixels}
                        height={pixels}
                        role="img"
                        aria-label={`${title}: simulation map. Click a driver to inspect it.`}
                        onClick={handleClick}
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