import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
    addScenarioPlace, createCustomScenario, moveScenarioPlace, nextPlaceId, scheduleCustomDeliveries, SCENARIO_LIMITS,
    computeMetrics,
    defaultRoadConfig,
    generateRoadNetwork,
    generateScenario,
    orderCountForLoad,
    runSimulation, withScenarioPlaces,
    strategyRegistry,
    type LoadedWorld,
    type RoadNetwork,
    type RunResult,
    type SimulationState, type ScenarioSetup, type PlaceKind
} from "@dispatchlab/engine";
import { ActivityPanel } from "./ActivityPanel";
import { DriverPanel } from "./DriverPanel";
import { MetricsPanel } from "./MetricsPanel";
import { OrderPanel } from "./OrderPanel";
import { RestaurantPanel } from "./RestaurantPanel";
import { kitchenOrder, waitingDriverRestaurant } from "./kitchenView";
import { orderRouteSummary } from "./orderView";
import { Replay } from "./Replay";
import { MapLegend } from "./MapLegend";
import { MapTooltip } from "./MapTooltip";
import { operationalWorld, serviceBounds } from "./serviceArea";
import type { Backdrop } from "./drawState";
import { describeDriver } from "./driverView";
import { deriveAllEvents, recentEvents } from "./events";
import { VIEW_OPTIONS, gridToLatLng, initialView, resolveView } from "./geo";
import { availableWorlds } from "./maps/index";
import { buildCards } from "./metricsView";
import { WORLD_SECONDS_PER_TICK } from "./displayUnits";
import { WORLD_SPEED } from "./operationsScenario";
import { generateConfiguredScenario, presetConfig, PRESET_LABELS, type ScenarioConfig } from "./scenarioConfig";
import { ScenarioBuilder } from "./ScenarioBuilder";
import { playbackPosition, type PlaybackClock } from "./renderMotion";
import { placeLabel, snapPlace } from "./orderPlacement";
import type { Point } from "@dispatchlab/engine";
import { modeReducer, NAVIGATE } from "./mapInteraction";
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

const PREP = { minPrep: 5, maxPrep: 25, predictionNoise: 3, predictionBias: 0 };
const MAX_TICKS = 3000;
const SPEEDS = [1, 4, 12];
const LOADS = [0.6, 0.8, 0.95];
const BASELINE = strategyRegistry[0]!;

const WORLD_OPTIONS = availableWorlds.filter(w => w.id === "ashiyana").map((w) => ({ value: `world:${w.id}`, label: `${w.label} (real roads)` }));
const VIEW_CHOICES = [
    ...WORLD_OPTIONS,
    ...VIEW_OPTIONS.map((o) => (o.value === "roads" ? { ...o, label: "Synthetic roads (test city)" } : o))
];

type Source = { world: LoadedWorld | null; network: RoadNetwork | null };

function simulate(seed: number, load: number, strategyId: string, source: Source, config: ScenarioConfig, custom: ScenarioSetup | null): RunResult {
    const info = strategyRegistry.find((s) => s.id === strategyId) ?? BASELINE;
    const { world, network } = source;

    if (world !== null) {
        const initial = custom ?? generateConfiguredScenario(world, { ...config, seed });
        return runSimulation(initial, {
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
    return runSimulation(withScenarioPlaces(initial), { maxTicks: MAX_TICKS, strategy: info.strategy });
}

export function App() {
    const [seed, setSeed] = useState(1);
    const [load, setLoad] = useState(0.8);
    const [config, setConfig] = useState<ScenarioConfig>(() => presetConfig("realistic"));
    const [builderOpen, setBuilderOpen] = useState(false);
    const [custom, setCustom] = useState<ScenarioSetup | null>(null);
    const [customActive, setCustomActive] = useState(false);
    const [customEditing, setCustomEditing] = useState(false);
    const [customRun, setCustomRun] = useState<ScenarioSetup | null>(null);
    const [mode, dispatchMode] = useReducer(modeReducer, NAVIGATE);
    const placing = mode.kind !== "navigate";
    const [placementError, setPlacementError] = useState<string | null>(null);
    const [strategyId, setStrategyId] = useState(BASELINE.id);
    const [comparing, setComparing] = useState(true);
    const [view, setView] = useState(() => {
        const requested = initialView(window.location.search);
        // ?map=off starts on the plain grid; otherwise prefer a real neighbourhood when one is available
        return requested === "grid" ? "grid" : (WORLD_OPTIONS[0]?.value ?? requested);
    });
    const [mapFailed, setMapFailed] = useState(false);
    const [tick, setTick] = useState(0);
    const tickRef = useRef(tick);
    tickRef.current = tick;
    const clock = useRef<PlaybackClock | null>(null);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(4);
    const [selection, setSelection] = useState<Selection | null>(null);

    const roads = useMemo(() => generateRoadNetwork(defaultRoadConfig(ROAD_SEED)), []);
    const importedWorld = useMemo(() => availableWorlds.find((w) => w.id === "ashiyana" && `world:${w.id}` === view) ?? null, [view]);
    const world = useMemo(() => importedWorld ? operationalWorld(importedWorld) : null, [importedWorld]);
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
        () => simulate(seed, load, strategyId, source, config, customActive ? (customEditing ? custom : customRun ?? custom) : null),
        [seed, load, strategyId, source, config, customActive, custom, customRun, customEditing]
    );
    const baseline = useMemo(() => strategyId === BASELINE.id ? selected : simulate(seed, load, BASELINE.id, source, config, customActive ? (customEditing ? custom : customRun ?? custom) : null), [selected, strategyId, seed, load, source, config, customActive, custom, customRun, customEditing]);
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

    function cancelPlacement(): void {
        dispatchMode({ type: "cancel" });
        setPlacementError(null);
    }
    function placeDestination(point: Point): void {
        if (mode.kind !== "place" || !world || !custom || !customEditing) return;
        const result = snapPlace(world, point);
        if (!result.ok) { setPlacementError(result.message); return; }
        try {
            const items = mode.tool === "driver" ? custom.drivers : mode.tool === "restaurant" ? custom.restaurants : custom.customers;
            const id = nextPlaceId(mode.tool, items);
            setCustom(addScenarioPlace(custom, mode.tool, result.point));
            setSelection({ kind: mode.tool, id });
            cancelPlacement();
        } catch (e) { setPlacementError(e instanceof Error ? e.message : "Unable to place entity."); }
    }
    function finishCustom(): void {
        if (!custom || placing) return;
        try {
            const run = scheduleCustomDeliveries(custom, seed);
            clock.current = null;
            setCustomRun(run); setCustomEditing(false); setTick(0); setPlaying(true);
            setSelection(null); cancelPlacement();
        } catch (e) { setPlacementError(e instanceof Error ? e.message : "Unable to start scenario."); }
    }
    function startCustom(): void {
        if (!world) return;
        if (custom && (custom.drivers.length || custom.restaurants.length || custom.customers.length || custom.orders.length) &&
            !window.confirm("Start a fresh custom scenario? This replaces your current custom setup.")) return;
        setCustom(createCustomScenario(world.network)); setCustomRun(null); setCustomActive(true); setCustomEditing(true);
        setPlaying(false); setTick(0); setSelection(null); setBuilderOpen(false); cancelPlacement();
    }
    function moveCustom(kind: PlaceKind, id: string, point: Point): void {
        if (!world || !custom || !customEditing || mode.kind !== "navigate") return;
        const result = snapPlace(world, point);
        if (!result.ok) { setPlacementError(result.message); return; }
        try {
            setCustom(moveScenarioPlace(custom, kind, id, result.point));
            setSelection({ kind, id }); setPlacementError(null);
        } catch (e) { setPlacementError(e instanceof Error ? e.message : "Unable to move entity."); }
    }
    const selectedFrame = frame(selected);
    const counts = selectedFrame === undefined ? null : countState(selectedFrame);
    const driverInfo =
        selectedFrame !== undefined && selection?.kind === "driver"
            ? describeDriver(selectedFrame, selection.id, driverSpeed)
            : null;
    const waitingRestaurant = selectedFrame && selection?.kind === "driver"
        ? waitingDriverRestaurant(selectedFrame, selection.id) : null;
    const orderInfo =
        selectedFrame !== undefined && selection?.kind === "order"
            ? describeOrder(selectedFrame, selection.id)
            : null;
    const inspectedOrder = selectedFrame && selection?.kind === "order"
        ? selectedFrame.orders.find(o => o.id === selection.id) : undefined;
    const feed = recentEvents(allEvents, tick, 12);
    const orderList = selectedFrame === undefined ? { rows: [], upcoming: 0 } : buildOrderRows(selectedFrame);
    const highlightedId = selectedFrame === undefined ? null : highlightedOrder(selectedFrame, selection);

    useEffect(() => {
        if (!playing) return;
        const paused = clock.current;
        const startTick = paused?.speed === 0 && Math.floor(paused.startTick) === tickRef.current
            ? paused.startTick : tickRef.current;
        const current = { startedAt: performance.now(), startTick, speed };
        clock.current = current;
        let frame = 0;
        const advance = (now: number) => {
            const next = Math.min(lastTick, Math.floor(playbackPosition(current, now)));
            if (next !== tickRef.current) setTick(next);
            if (next < lastTick) frame = requestAnimationFrame(advance);
        };
        frame = requestAnimationFrame(advance);
        return () => {
            cancelAnimationFrame(frame);
            if (clock.current === current) clock.current = {
                startedAt: performance.now(), startTick: Math.min(lastTick, playbackPosition(current, performance.now())), speed: 0
            };
        };
    }, [playing, speed, lastTick]);

    useEffect(() => {
        if (playing && tick >= lastTick) setPlaying(false);
    }, [playing, tick, lastTick]);

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent): void {
            if (e.key === "Escape" && placing) { cancelPlacement(); return; }
            const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
            if (placing || customEditing) return;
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
    }, [playing, tick, lastTick, placing, customEditing]);

    function restart(): void {
        clock.current = null;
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
        ...(world ? { zone: serviceBounds(world) } : {}),
        viewport,
        driverSpeed,
        ...(world ? { secondsPerTick: WORLD_SECONDS_PER_TICK } : {}),
        mapAvailable: !mapFailed,
        onMapUnavailable: () => setMapFailed(true)
    };

    return (
        <div className="app">
            <header className="topbar">
                <div className="brand">DispatchLab</div>
                <div className="tagline">When to send a driver when food-ready times are uncertain</div>
                {world === null && (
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
                )}
                {world !== null && (
                    <div className="builder-anchor">
                        <button aria-expanded={builderOpen} onClick={() => { setBuilderOpen(!builderOpen); setPlaying(false); cancelPlacement(); }}>
                            Configure · {customActive ? "Custom scenario" : PRESET_LABELS[config.preset]}
                        </button>
                        {builderOpen && <ScenarioBuilder config={{ ...config, seed }} onClose={() => setBuilderOpen(false)}
                            onApply={next => {
                                setConfig(next); setSeed(next.seed); setBuilderOpen(false);
                                setCustomActive(false); setCustomEditing(false);
                                cancelPlacement(); setSelection(null); restart();
                            }} />}
                    </div>
                )}
                {world !== null && (
                    <button onClick={startCustom}>Build Custom Scenario</button>
                )}
                {world !== null && custom && !customActive && <button onClick={() => {
                    setCustomActive(true); setCustomEditing(true); setPlaying(false); setTick(0);
                    setSelection(null); setBuilderOpen(false); cancelPlacement();
                }}>Resume custom setup</button>}
                {world !== null && customActive && <button disabled={placing} onClick={() => {
                    if (customEditing) finishCustom();
                    else { setCustomEditing(true); restart(); cancelPlacement(); setSelection(null); }
                }}>{customEditing ? "Finish & run" : "Edit custom setup"}</button>}
                {world === null && (                <label className="field">
                    <span>Base load</span>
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
                )}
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
                            cancelPlacement(); setBuilderOpen(false); setSelection(null);
                            setCustomActive(false); setCustomEditing(false);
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
                    <div className="map-workspace">
                    <div className="stage" style={stageStyle}>
                        {showBaseline && (
                            <Replay
                                state={frame(baseline)}
                                nextState={baseline.history[Math.min(tick + 1, baseline.history.length - 1)]}
                                playing={playing} clock={clock} tick={tick} mode={mode} onCancel={cancelPlacement}
                                title={`${BASELINE.label} (baseline)`}
                                {...mapProps}
                            />
                        )}
                        <Replay
                            {...(placing ? { onPlace: placeDestination } : {})}
                            customEditing={customEditing} showAllPlaces={customEditing}
                            onCustomMove={moveCustom}
                            resolvePlace={point => {
                                if (!world) return null;
                                const result = snapPlace(world, point);
                                return result.ok ? result.point : null;
                            }}
                            mode={mode} onCancel={cancelPlacement} playing={playing} clock={clock} tick={tick}
                            nextState={selected.history[Math.min(tick + 1, selected.history.length - 1)]}
                            state={selectedFrame}
                            title={differs ? selectedLabel : BASELINE.label}
                            {...mapProps}
                        />
                    </div>
                    {customEditing && <section className="custom-tools" aria-label="Custom scenario tools">
                        <strong>Custom setup</strong>
                        <p>Place resources and destinations. Drag markers to reposition them. Finish & run creates a delivery for each customer using the nearest reachable restaurant.</p>
                        <small>{custom?.drivers.length ?? 0}/{SCENARIO_LIMITS.drivers} drivers · {custom?.restaurants.length ?? 0}/{SCENARIO_LIMITS.restaurants} restaurants · {custom?.customers.length ?? 0}/{SCENARIO_LIMITS.orders} customers</small>
                        {(["driver", "restaurant", "customer"] as const).map(tool => <button key={tool}
                            disabled={placing} onClick={() => {
                                setPlacementError(null); dispatchMode({ type: "place", tool });
                            }}>+ Add {tool}</button>)}
                        {mode.kind === "place" && <button onClick={cancelPlacement}>Cancel placement</button>}
                        {placementError && <p role="alert" className="warning">{placementError}</p>}
                    </section>}
                    <div className="map-hud">
                        {world?.id === "ashiyana" && <MapTooltip className="zone-label"
                            label="Active simulation zone Ashiyana Colony"
                            help="The simulator currently uses a validated road network for Ashiyana Colony. Surrounding areas are shown for geographical context and are not yet operational simulation zones.">
                            Active simulation zone - Ashiyana Colony
                        </MapTooltip>}
                        <MapLegend />
                        {mapFailed && <span className="map-status">Map tiles unavailable. Local roads remain visible.</span>}
                    </div>
                    </div>

                </section>
                <aside className="side">
                    <MetricsPanel
                        cards={buildCards(selectedMetrics, differs ? baselineMetrics : null, world === null ? undefined : WORLD_SECONDS_PER_TICK)}
                        baselineLabel={differs ? BASELINE.label : null}
                    />
                    {selection === null ? (
                        <section className="panel">
                            <h2>Inspector</h2>
                            <p className="muted">Click a scooter, a restaurant or a home on the map.</p>
                        </section>
                    ) : selection.kind === "driver" ? (
                        <DriverPanel info={driverInfo} {...(world === null ? {} : { secondsPerTick: WORLD_SECONDS_PER_TICK })}
                            {...(waitingRestaurant ? { restaurantId: waitingRestaurant } : {})}
                            onOpenRestaurant={id => setSelection(selectedFrame?.restaurants
                                ? { kind: "restaurant", id } : { kind: "order", id })} />
                    ) : selection.kind === "restaurant" && selectedFrame ? (
                        <RestaurantPanel state={selectedFrame} id={selection.id}
                            {...(world ? { secondsPerTick: WORLD_SECONDS_PER_TICK } : {})}
                            onSelectOrder={id => setSelection({ kind: "order", id })} />
                    ) : selection.kind === "customer" ? (
                        <section className="panel"><h2>{placeLabel(selection.id)}</h2>
                            <p className="muted">Customer delivery destination</p>
                            {selectedFrame?.orders.filter(o => o.customerId === selection.id && o.createdAt <= selectedFrame.time)
                                .map(o => <button className="text-button" key={o.id}
                                    onClick={() => setSelection({ kind: "order", id: o.id })}>{placeLabel(o.id)}</button>)}
                        </section>
                    ) : (
                        <><OrderPanel info={orderInfo} {...(world === null ? {} : { secondsPerTick: WORLD_SECONDS_PER_TICK })}
                            {...(inspectedOrder && selectedFrame ? {
                                kitchen: kitchenOrder(inspectedOrder, selectedFrame.time),
                                route: orderRouteSummary(selectedFrame, inspectedOrder.id),
                                distanceUnit: world ? "m" : "units"
                            } : {})}
                            {...(inspectedOrder?.restaurantId ? { restaurantId: inspectedOrder.restaurantId } : {})}
                            {...(inspectedOrder?.customerId ? { customerId: inspectedOrder.customerId } : {})} />
</>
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
                <div className="timeline-controls">
                <div className="buttons">
                    <button disabled={placing || customEditing}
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
                    <button disabled={placing || customEditing}
                        onClick={() => {
                            setPlaying(false);
                            setTick((t) => Math.min(t + 1, lastTick));
                        }}
                    >
                        Step
                    </button>
                    <button disabled={placing} onClick={restart} title="Stop and return to tick 0">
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
                    disabled={placing || customEditing}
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
                </div>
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
