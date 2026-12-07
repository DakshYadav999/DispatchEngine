import { useEffect, useMemo, useRef, useState } from "react";
import {
    generateScenario,
    orderCountForLoad,
    runSimulation,
    strategyRegistry
} from "@dispatchlab/engine";
import { CANVAS_SIZE, drawState } from "./drawState";
import { countState } from "./stateCounts";

const AREA = { width: 20, height: 20, driverCount: 10, duration: 100 };
const LOAD = 0.8;
const PREP = { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 };
const MAX_TICKS = 3000;
const SPEEDS = [1, 4, 12];

export function App() {
    const [seed, setSeed] = useState(1);
    const [strategyId, setStrategyId] = useState(strategyRegistry[0]!.id);
    const [tick, setTick] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(4);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    // The whole run is computed once per (seed, strategy). The UI only chooses which frame to show.
    const run = useMemo(() => {
        const info = strategyRegistry.find((s) => s.id === strategyId) ?? strategyRegistry[0]!;
        const initial = generateScenario({
            ...AREA,
            seed,
            orderCount: orderCountForLoad(AREA, LOAD),
            prep: PREP
        });
        return runSimulation(initial, { maxTicks: MAX_TICKS, strategy: info.strategy });
    }, [seed, strategyId]);

    const lastTick = run.history.length - 1;
    const state = run.history[Math.min(tick, lastTick)];
    const counts = state === undefined ? null : countState(state);

    useEffect(() => {
        if (!playing) return;
        const id = window.setInterval(() => {
            setTick((t) => Math.min(t + 1, lastTick));
        }, 1000 / speed);
        return () => window.clearInterval(id);
    }, [playing, speed, lastTick]);

    useEffect(() => {
        if (playing && tick >= lastTick) setPlaying(false);
    }, [playing, tick, lastTick]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (canvas === null || state === undefined) return;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return;
        drawState(ctx, state);
    }, [state]);

    function restart(): void {
        setTick(0);
        setPlaying(false);
    }

    return (
        <div className="app">
            <header>
                <h1>DispatchLab</h1>
                <p>
                    Replay of a simulated delivery run. A hollow square is a kitchen still cooking, a solid
                    square means the food is ready, and a red ring is a driver waiting at the restaurant.
                </p>
            </header>
            <div className="layout">
                <canvas ref={canvasRef} width={CANVAS_SIZE} height={CANVAS_SIZE} />
                <aside>
                    <label>
                        Seed
                        <input
                            type="number"
                            min={0}
                            value={seed}
                            onChange={(e) => {
                                const n = Number(e.target.value);
                                if (Number.isInteger(n) && n >= 0) {
                                    setSeed(n);
                                    restart();
                                }
                            }}
                        />
                    </label>
                    <label>
                        Strategy
                        <select
                            value={strategyId}
                            onChange={(e) => {
                                setStrategyId(e.target.value);
                                restart();
                            }}
                        >
                            {strategyRegistry.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="buttons">
                        <button
                            onClick={() => {
                                if (playing) {
                                    setPlaying(false);
                                } else {
                                    if (tick >= lastTick) setTick(0);
                                    setPlaying(true);
                                }
                            }}
                        >
                            {playing ? "Pause" : "Play"}
                        </button>
                        <button
                            onClick={() => {
                                setPlaying(false);
                                setTick((t) => Math.min(t + 1, lastTick));
                            }}
                        >
                            Step
                        </button>
                        <button onClick={restart}>Reset</button>
                    </div>
                    <label>
                        Speed (ticks per second)
                        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                            {SPEEDS.map((s) => (
                                <option key={s} value={s}>
                                    {s}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Tick {tick} / {lastTick}
                        <input
                            type="range"
                            min={0}
                            max={lastTick}
                            value={tick}
                            onChange={(e) => {
                                setPlaying(false);
                                setTick(Number(e.target.value));
                            }}
                        />
                    </label>
                    {counts !== null && (
                        <dl>
                            <dt>Orders waiting for a driver</dt>
                            <dd>{counts.waitingForDriver}</dd>
                            <dt>Orders in progress</dt>
                            <dd>{counts.inProgress}</dd>
                            <dt>Delivered</dt>
                            <dd>{counts.delivered}</dd>
                            <dt>Not yet arrived</dt>
                            <dd>{counts.notYetArrived}</dd>
                            <dt>Idle drivers</dt>
                            <dd>{counts.idleDrivers}</dd>
                            <dt>Drivers waiting at a restaurant</dt>
                            <dd>{counts.driversWaitingAtRestaurant}</dd>
                        </dl>
                    )}
                    {!run.completed && (
                        <p className="warning">Run stopped at the tick limit before every order finished.</p>
                    )}
                </aside>
            </div>
        </div>
    );
}