import { useEffect, useRef } from "react";
import type { MouseEvent } from "react";
import type { SimulationState } from "@dispatchlab/engine";
import { CANVAS_SIZE, drawState } from "./drawState";
import { driverAtPoint } from "./hitTest";

type Props = {
    state: SimulationState | undefined;
    title: string;
    selectedDriverId: string | null;
    onSelectDriver: (id: string | null) => void;
};

export function Replay({ state, title, selectedDriverId, onSelectDriver }: Props) {
    const ref = useRef<HTMLCanvasElement | null>(null);

    // Draw at device resolution so the picture stays sharp on high-DPI screens.
    // The drawing code keeps using the logical 600 x 600 coordinates.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.round(CANVAS_SIZE * dpr);

    useEffect(() => {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return;
        const scale = pixels / CANVAS_SIZE;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        drawState(ctx, state, selectedDriverId);
    }, [state, selectedDriverId, pixels]);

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
                <canvas
                    ref={ref}
                    width={pixels}
                    height={pixels}
                    role="img"
                    aria-label={`${title}: simulation map. Click a driver to inspect it.`}
                    onClick={handleClick}
                />
            </div>
        </figure>
    );
}