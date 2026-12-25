import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import {
    computeMetrics,
    defaultRoadConfig,
    generateRoadNetwork,
    generateScenario,
    orderCountForLoad,
    placeOnNodes,
    runSimulation,
    strategyRegistry,
    type LoadedWorld,
    type RoadNetwork,
    type RunResult,
    type SimulationState
} from "@dispatchlab/engine";
import { ActivityPanel } from "./ActivityPanel";
import { DriverPanel } from "./DriverPanel";
import { MetricsPanel } from "./MetricsPanel";
import { OrderPanel } from "./OrderPanel";
import { Replay } from "./Replay";
import type { Backdrop } from "./drawState";
import { describeDriver } from "./driverView";
import { deriveAllEvents, recentEvents } from "./events";
import { VIEW_OPTIONS, gridToLatLng, initialView, resolveView } from "./geo";
import { availableWorlds } from "./maps/index";
import { buildCards } from "./metricsView";
import { buildOrderRows, highlightedOrder } from "./orderRows";
import { describeOrder } from "./orderView";
import type { Selection } from "./selection";
import { actionForKey } from "./shortcuts";
import { countState } from "./stateCounts";
import { SYNTHETIC_VIEWPORT, makeCameraViewport } from "./viewport";

// The built-in test city: a 20 x 20 grid where one unit is one tick of travel.
const AREA = { width: 20, height: 20, driverCount: 10, duration: 100 };
const SYNTHETIC_SPEED = 1;
const ROAD_SEED = 7;

// A real neighbourhood, measured in metres. Drivers travel 250 m per tick: about 15 km/h if one tick is a
// minute. That is an assumption, not a measurement.
const WORLD_RUN = { driverCount: 5, duration: 90 };
const WORLD_SPEED = 250;

const PREP = { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 };
const MAX_TICKS = 3000;
const SPEEDS = [1, 4, 12];
const LOADS = [0.6, 0.8, 0.95];
const BASELINE = strategyRegistry[0]!;

const WORLD_OPTIONS = availableWorlds.map((w) => ({ value: `world:${w.id}`, label: `${w.label} (real roads)` }));
const VIEW_CHOICES = [
    ...WORLD_OPTIONS,
    ...VIEW_OPTIONS.map((o) => (o.value === "roads" ? { ...o, label: "Synthetic roads (test city)" } : o))
];

type Source = { world: LoadedWorld | null; network: RoadNetwork | null };

function simulate(seed: number, load: number, strategyId: string, source: Source): RunResult {
    const info = strategyRegistry.find((s) => s.id === strategyId) ?? BASELINE;
    const { world, network } = source;

    if (world !== null) {
        // Real streets: places are road nodes, distances are metres, drivers move at WORLD_SPEED per tick.
        const area = { width: world.width, height: world.height, ...WORLD_RUN, driverSpeed: WORLD_SPEED };
        const base = generateScenario({
            seed,
            width: area.width,
            height: area.height,
            driverCount: area.driverCount,
            duration: area.duration,
            orderCount: orderCountForLoad(area, load),
            prep: PREP
        });
        return runSimulation(placeOnNodes(base, world.network, seed), {
            maxTicks: MAX_TICKS,
            driverSpeed: WORLD_SPEED,
            strategy: info.strategy
        });
    }

    const initial = generateScenario({
        ...AREA,
        seed,
        orderCount: orderCountForLoad(AREA, load),
        prep: PREP,
        ...(network === null ? {} : { network })
    });
    return runSimulation(initial, { maxTicks: MAX_TICKS, strategy: info.strategy });
}

export function App() {
    const [seed, setSeed] = useState(1);
    const [load, setLoad] = useState(0.8);
    const [strategyId, setStrategyId] = useState(BASELINE.id);
    const [comparing, setComparing] = useState(true);
    const [view, setView] = useState(() => {
        const requested = initialView(window.location.search);
        // ?map=off starts on the plain grid; otherwise prefer a real neighbourhood when one is available
        return requested === "grid" ? "grid" : (WORLD_OPTIONS[0]?.value ?? requested);
    });
    const [mapFailed, setMapFailed] = useState(false);
    const [tick, setTick] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(4);
    const [selection, setSelection] = useState<Selection | null>(null);

    const roads = useMemo(() => generateRoadNetwork(defaultRoadConfig(ROAD_SEED)), []);
    const world = useMemo(() => availableWorlds.find((w) => `world:${w.id}` === view) ?? null, [view]);
    const resolved = resolveView(view);
    const geo = resolved.geo;
    const backdrop: Backdrop = world !== null ? "world" : mapFailed ? "grid" : resolved.backdrop;
    const activeNetwork = world === null && backdrop === "roads" ? roads : null;
    const driverSpeed = world !== null ? WORLD_SPEED : SYNTHETIC_SPEED;
    const viewport = useMemo(() => {
        if (world !== null) {
            // Ashiyana's dense residential street cluster, in local metres.
            // Other imported worlds default to a centred, bounded window.
            const center = world.id === "ashiyana"
                ? { x: 1950, y: 2675 }
                : { x: world.width / 2, y: world.height / 2 };
            return makeCameraViewport(world, center, Math.min(2800, world.width), 1000, 625, world.geo);
        }
        if (backdrop === "map") {
            const nw = gridToLatLng({ x: 0, y: 0 }, SYNTHETIC_VIEWPORT.world, geo);
            const se = gridToLatLng({ x: 20, y: 20 }, SYNTHETIC_VIEWPORT.world, geo);
            return makeCameraViewport(SYNTHETIC_VIEWPORT.world, { x: 10, y: 10 }, 20 * 600 / 564, 600, 600,
                { north: nw.lat, south: se.lat, west: nw.lng, east: se.lng });
        }
        return SYNTHETIC_VIEWPORT;
    }, [world, backdrop, geo]);
    const source = useMemo<Source>(() => ({ world, network: activeNetwork }), [world, activeNetwork]);

    // Both runs use the same seed, so they start from exactly the same world.
    const selected = useMemo(
        () => simulate(seed, load, strategyId, source),
        [seed, load, strategyId, source]
    );
    const baseline = useMemo(() => simulate(seed, load, BASELINE.id, source), [seed, load, source]);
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
        selectedFrame !== undefined && selection?.kind === "driver"
            ? describeDriver(selectedFrame, selection.id, driverSpeed)
            : null;
    const orderInfo =
        selectedFrame !== undefined && selection?.kind === "order"
            ? describeOrder(selectedFrame, selection.id)
            : null;
    const feed = recentEvents(allEvents, tick, 12);
    const orderList = selectedFrame === undefined ? { rows: [], upcoming: 0 } : buildOrderRows(selectedFrame);
    const highlightedId = selectedFrame === undefined ? null : highlightedOrder(selectedFrame, selection);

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
        function onKeyDown(e: KeyboardEvent): void {
            const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
            const action = actionForKey(e.key, tag);
            if (action === null) return;
            e.preventDefault();
            if (action === "toggle") {
                if (playing) {
                    setPlaying(false);
                } else {
                    if (tick >= lastTick) setTick(0);
                    setPlaying(true);
                }
            } else if (action === "next") {
                setPlaying(false);
                setTick((t) => Math.min(t + 1, lastTick));
            } else {
                setPlaying(false);
                setTick((t) => Math.max(t - 1, 0));
            }
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [playing, tick, lastTick]);

    function restart(): void {
        setTick(0);
        setPlaying(false);
    }

    const stageStyle = { "--cols": showBaseline ? 2 : 1 } as CSSProperties;
    const mapProps = {
        selection,
        onSelect: setSelection,
        backdrop,
        geo,
        network: world !== null ? world.network : activeNetwork,
        water: world?.water ?? [],
        viewport,
        mapAvailable: !mapFailed,
        onMapUnavailable: () => setMapFailed(true)
    };

    return (
        <div className="app">
            <header className="topbar">
                <div className="brand">DispatchLab</div>
                <div className="tagline">When to send a driver when food-ready times are uncertain</div>
                <label className="field">
                    <span>Seed</span>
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
                <label className="field">
                    <span>Load</span>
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
                <label className="field">
                    <span>Strategy</span>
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
                <label className="field">
                    <span>Map</span>
                    <select
                        value={view}
                        onChange={(e) => {
                            setView(e.target.value);
                            setMapFailed(false);
                            restart();
                        }}
                    >
                        {VIEW_CHOICES.map((o) => (
                            <option key={o.value} value={o.value}>
                                {o.label}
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
                        Compare with baseline
                    </label>
                )}
            </header>

            <main className="main">
                <section className="left">
                    <div className="stage" style={stageStyle}>
                        {showBaseline && (
                            <Replay
                                state={frame(baseline)}
                                title={`${BASELINE.label} (baseline)`}
                                {...mapProps}
                            />
                        )}
                        <Replay
                            state={selectedFrame}
                            title={differs ? selectedLabel : BASELINE.label}
                            {...mapProps}
                        />
                    </div>
                    <div className="below">
                        <ul className="legend">
                            <li><span className="sw cook" />kitchen cooking</li>
                            <li><span className="sw ready" />food ready</li>
                            <li><span className="sw ring" />driver waiting for food</li>
                            <li><span className="sw idle" />idle driver</li>
                            <li><span className="sw busy" />busy driver</li>
                        </ul>
                        {mapFailed && (
                            <p className="map-note warn">
                                Map tiles could not be loaded. The local map rendering remains available. The simulation is
                                unaffected. Choose a map again to retry.
                            </p>
                        )}
                        {world !== null && (
                            <p className="map-note">
                                Real streets of {world.label}, from OpenStreetMap. 1 tick is about 1 minute and
                                drivers cover {WORLD_SPEED} m per tick (an assumption). One-way restrictions
                                are ignored, so a driver may use a one-way street in both directions.
                            </p>
                        )}
                        {world === null && backdrop === "roads" && (
                            <p className="map-note">
                                Generated test city: drivers follow the streets, and distances and ETAs are
                                road distances.
                            </p>
                        )}
                        {backdrop === "map" && (
                            <p className="map-note">
                                {geo.label} backdrop. 1 cell is about {Math.round(geo.kmPerUnit * 1000)} m and
                                1 tick about 1 minute (both display assumptions). Drivers move in straight lines,
                                so distances and ETAs are straight-line, not road-routed.
                            </p>
                        )}
                    </div>
                </section>
                <aside className="side">
                    <MetricsPanel
                        cards={buildCards(selectedMetrics, differs ? baselineMetrics : null)}
                        baselineLabel={differs ? BASELINE.label : null}
                    />
                    {selection === null ? (
                        <section className="panel">
                            <h2>Inspector</h2>
                            <p className="muted">Click a scooter, a restaurant or a home on the map.</p>
                        </section>
                    ) : selection.kind === "driver" ? (
                        <DriverPanel info={driverInfo} />
                    ) : (
                        <OrderPanel info={orderInfo} />
                    )}
                    <ActivityPanel
                        events={feed}
                        rows={orderList.rows}
                        upcoming={orderList.upcoming}
                        highlightedId={highlightedId}
                        onSelectOrder={(id) => setSelection({ kind: "order", id })}
                    />
                </aside>
            </main>

            <footer className="timeline">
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
                    <button onClick={restart} title="Stop and return to tick 0">
                        Stop
                    </button>
                </div>
                <label className="field">
                    <span>Speed (ticks/s)</span>
                    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                        {SPEEDS.map((s) => (
                            <option key={s} value={s}>
                                {s}
                            </option>
                        ))}
                    </select>
                </label>
                <input
                    type="range"
                    aria-label="Timeline"
                    min={0}
                    max={lastTick}
                    value={tick}
                    onChange={(e) => {
                        setPlaying(false);
                        setTick(Number(e.target.value));
                    }}
                />
                <span className="readout">
                    tick {tick} / {lastTick}
                </span>
                {counts !== null && (
                    <div className="counts">
                        <span><b>{counts.waitingForDriver}</b> waiting for a driver</span>
                        <span><b>{counts.inProgress}</b> in progress</span>
                        <span><b>{counts.delivered}</b> delivered</span>
                        <span><b>{counts.notYetArrived}</b> upcoming</span>
                        <span><b>{counts.idleDrivers}</b> idle drivers</span>
                        <span className={counts.driversWaitingAtRestaurant > 0 ? "attn" : ""}>
                            <b>{counts.driversWaitingAtRestaurant}</b> waiting at a restaurant
                        </span>
                    </div>
                )}
                {!selected.completed && (
                    <p className="warning">Run stopped at the tick limit before every order finished.</p>
                )}
            </footer>
        </div>
    );
}

