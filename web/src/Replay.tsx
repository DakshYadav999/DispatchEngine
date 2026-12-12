import { useEffect, useRef } from "react";
import type { SimulationState } from "@dispatchlab/engine";
import { CANVAS_SIZE, drawState } from "./drawState";

type Props = { state: SimulationState | undefined; title: string };

export function Replay({ state, title }: Props) {
    const ref = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
        const canvas = ref.current;
        if (canvas === null || state === undefined) return;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return;
        drawState(ctx, state);
    }, [state]);

    return (
        <figure className="replay">
            <figcaption>{title}</figcaption>
            <canvas ref={ref} width={CANVAS_SIZE} height={CANVAS_SIZE} />
        </figure>
    );
}