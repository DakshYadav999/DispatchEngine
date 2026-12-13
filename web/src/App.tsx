import { useEffect, useMemo, useState } from "react";
import {
    computeMetrics,
    generateScenario,
    orderCountForLoad,
    runSimulation,
    strategyRegistry,
    type RunResult,
    type SimulationState
} from "@dispatchlab/engine";
import { DriverPanel } from "./DriverPanel";
import { EventFeed } from "./EventFeed";
import { MetricsPanel } from "./MetricsPanel";
import { Replay } from "./Replay";
import { describeDriver } from "./driverView";
import { deriveAllEvents, recentEvents } from "./events";
import { buildCards } from "./metricsView";
import { countState } from "./stateCounts";

const AREA = { width: 20, height: 20, driverCount: 10, duration: 100 };
const PREP = { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 };
const MAX_TICKS = 3000;
const SPEEDS = [1, 4, 12];
const LOADS = [0.6, 0.8, 0.95];
const DRIVER_SPEED = 1; // the engine's default speed, used here for ETAs
const BASELINE = strategyRegistry[0]!;

function simulate(seed: number, load: number, strategyId: string): RunResult {
    const info = strategyRegistry.find((s) => s.id === strategyId) ?? BASELINE;
    const initial = generateScenario({
        ...AREA,
        seed,
        orderCount: orderCountForLoad(AREA, load),
        prep: PREP
    });
    return runSimulation(initial, { maxTicks: MAX_TICKS, strategy: info.strategy });
}

export function App() {
    const [seed, setSeed] = useState(1);
    const [load, setLoad] = useState(0.8);
    const [strategyId, setStrategyId] = useState(BASELINE.id);
    const [comparing, setComparing] = useState(true);
    const [tick, setTick] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(4);
    const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

    // Both runs use the same seed, so they start from exactly the same world.
    const selected = useMemo(() => simulate(seed, load, strategyId), [seed, load, strategyId]);
    const baseline = useMemo(() => simulate(seed, load, BASELINE.id), [seed, load]);
    const selectedMetrics = useMemo(() => computeMetrics(selected), [selected]);
    const baselineMetrics = useMemo(() => computeMetrics(baseline), [baseline]);
    const allEvents = useMemo(() => deriveAllEvents(selected.history), [selected]);

    const differs = strategyId !== BASELINE.id;
    const showBaseline = differs && comparing;
    const selectedLabel = strategyRegistry.find((s) => s.id === strategyId)?.label ?? strategyId;

    const lastTick =
        Math.max(selected.history.length, showBaseline ? baseline.history.length : 0) - 1;

    function frame(run: RunResult): SimulationState | undefined {
        return run.history[Math.min(tick, run.history.length - 1)];
    }

    const selectedFrame = frame(selected);
    const counts = selectedFrame === undefined ? null : countState(selectedFrame);
    const driverInfo =
        selectedFrame !== undefined && selectedDriverId !== null
            ? describeDriver(selectedFrame, selectedDriverId, DRIVER_SPEED)
            : null;
    const feed = recentEvents(allEvents, tick, 10);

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
                    Click a driver to inspect it.
                </p>
            </header>
            <div className="layout">
                <div className="stage">
                    {showBaseline && (
                        <Replay
                            state={frame(baseline)}
                            title={`${BASELINE.label} (baseline)`}
                            selectedDriverId={selectedDriverId}
                            onSelectDriver={setSelectedDriverId}
                        />
                    )}
                    <Replay
                        state={selectedFrame}
                        title={differs ? selectedLabel : BASELINE.label}
                        selectedDriverId={selectedDriverId}
                        onSelectDriver={setSelectedDriverId}
                    />
                </div>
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
                        Load (demand vs driver capacity)
                        <select
                            value={load}
                            onChange={(e) => {
                                setLoad(Number(e.target.value));
                                restart();
                            }}
                        >
                            {LOADS.map((l) => (
                                <option key={l} value={l}>
                                    {Math.round(l * 100)}%
                                </option>
                            ))}
                        </select>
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
                    {differs && (
                        <label className="check">
                            <input
                                type="checkbox"
                                checked={comparing}
                                onChange={(e) => setComparing(e.target.checked)}
                            />
                            Show the baseline run next to it
                        </label>
                    )}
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
                    {!selected.completed && (
                        <p className="warning">Run stopped at the tick limit before every order finished.</p>
                    )}
                </aside>
            </div>
            <div className="details">
                <DriverPanel info={driverInfo} />
                <EventFeed events={feed} />
            </div>
            <MetricsPanel
                cards={buildCards(selectedMetrics, differs ? baselineMetrics : null)}
                baselineLabel={differs ? BASELINE.label : null}
            />
        </div>
    );
}