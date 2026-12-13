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

    useEffect(() => {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return;
        drawState(ctx, state, selectedDriverId);
    }, [state, selectedDriverId]);

    function handleClick(e: MouseEvent<HTMLCanvasElement>): void {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const rect = canvas.getBoundingClientRect();
        // CSS scales the canvas, so convert from screen pixels to canvas pixels.
        const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
        const y = ((e.clientY - rect.top) * canvas.height) / rect.height;
        onSelectDriver(driverAtPoint(state, x, y));
    }

    return (
        <figure className="replay">
            <figcaption>{title}</figcaption>
            <canvas ref={ref} width={CANVAS_SIZE} height={CANVAS_SIZE} onClick={handleClick} />
        </figure>
    );
}