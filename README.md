# DispatchLab

A delivery dispatch simulator written in TypeScript. It simulates drivers and delivery orders on a 2D grid, assigns drivers to orders using pluggable strategies, and measures how each strategy performs on identical, reproducible scenarios.

> **Status: in progress.** The simulation engine, metrics and strategy comparison work and are tested. There is no UI, backend or persistence yet. See [What is not built yet](#what-is-not-built-yet).
>
> The project is called **DispatchLab**; the repository and npm package keep the original name `DispatchEngine` / `dispatch-engine`.

## What works today

- **Tick-based simulation.** Each tick assigns waiting orders, moves drivers, then advances the clock by one.
- **Order lifecycle.** `created → assigned → picked_up → delivered` (a `cancelled` status exists in the types, but nothing cancels orders yet).
- **Driver movement.** Drivers move toward their pickup, then their dropoff, using straight-line distance (`moveToward`) and never overshoot.
- **Immutable state.** Every function returns a new `SimulationState`, so a run's full history can be stored and compared.
- **Pluggable assignment strategies.** A strategy receives the waiting orders, idle drivers and current time and returns `{ orderId, driverId }` pairs. The engine validates every answer (unknown order, non-idle driver, duplicate order or driver) before applying it.
  - `nearest`: orders are served first come, first served; each takes the closest idle driver.
  - `scoring`: lowest score wins, where score = distance to pickup − `idleWeight` × time the driver has been idle (default weight 0.5).
- **Reproducible scenarios.** A seeded random generator (mulberry32) builds drivers and orders. Drivers and orders use separate random streams, so changing one count does not change the other's values.
- **Metrics.** Per-order timestamps (`assignedAt`, `pickedUpAt`, `deliveredAt`) feed average assignment delay, time to pickup, delivery time, worst delivery time and driver utilization. A missing average is `null`, not 0.
- **Strategy comparison.** `compareStrategies` runs every strategy on the same seeded scenarios and reports mean, standard deviation, min and max per metric, plus a better/worse/same count against the first strategy.
- **Tests.** 112 Vitest tests across 10 files, and a strict TypeScript configuration.

## Quick start

Requires Node.js (tested with Node 22).

```bash
npm install
npm test                 # run the Vitest suite
npm run typecheck        # tsc --noEmit
npx tsx src/index.ts     # compare strategies on 50 seeds, two scenarios
npx tsx src/diagnose.ts  # how often did a dispatch decision have a real choice?
```

Running a single simulation:

```ts
import { generateScenario } from "./scenario.js";
import { runSimulation } from "./run.js";
import { computeMetrics } from "./metrics.js";
import { getStrategy } from "./strategies.js";

const initial = generateScenario({
    seed: 7, width: 20, height: 20, driverCount: 6, orderCount: 40, duration: 60
});
const result = runSimulation(initial, { maxTicks: 2000, strategy: getStrategy("scoring") });
console.log(computeMetrics(result));
```

`src/index.ts` is the comparison script, not a library entry point.

## Project structure

```text
src/
├── types.ts          Driver, Order, SimulationState
├── geometry.ts       distance, moveToward
├── random.ts         seeded RNG (mulberry32), randomInt, randomPoint
├── scenario.ts       generateScenario (random drivers and orders from a seed)
├── builders.ts       createEmptyState, addDriver, addOrder (manual scenarios)
├── assignment.ts     findNearestDriver, AssignmentStrategy type, nearestDriverStrategy
├── strategies.ts     createScoringStrategy, strategy registry, getStrategy
├── simulation.ts     assignOrders, advanceDeliveries, tick
├── run.ts            runSimulation (history, maxTicks, completed flag)
├── metrics.ts        computeMetrics
├── compare.ts        summarize, compareStrategies, formatComparisonTable
├── stats.ts          percentile, populationStdDev, jainIndex (see note below)
├── index.ts          runs the strategy comparison and prints tables
├── diagnose.ts       small diagnostic script
└── *.test.ts         Vitest tests, one file per module
```

Design decisions, with the alternatives that were considered, are in [`src/DECISIONS.md`](src/DECISIONS.md). A longer project-context note is in `PROECT_CONTEXT.md` (the file name has a typo that has been left as is).

## How a tick works

1. `assignOrders`: orders that are `created` and whose `createdAt` has been reached are offered to the strategy together with the idle drivers.
2. `advanceDeliveries`: each assigned or picked-up order moves its driver toward the pickup or dropoff by `driverSpeed`; arrival changes the order status, and a delivery makes the driver idle.
3. The clock advances by one.

Because assignment happens before movement, a driver that delivers in one tick can only take a new order in the next tick.

## Measured results

Output of `npx tsx src/index.ts`: 20×20 grid, 6 drivers, 40 orders, seeds 1–50. Figures are mean ± sample standard deviation over the 50 runs; delivery time is measured from order creation.

| Scenario | Strategy | Avg delivery time | Driver utilization | Better / worse / same vs. nearest |
|---|---|---|---|---|
| Normal load (orders over 60 ticks) | nearest | 57.09 ± 6.67 | 0.85 ± 0.03 | baseline |
| Normal load | scoring | 57.12 ± 6.63 | 0.85 ± 0.03 | 0 / 1 / 49 |
| Demand spike (orders over 10 ticks) | nearest | 77.97 ± 5.89 | 0.87 ± 0.03 | baseline |
| Demand spike | scoring | 77.97 ± 5.89 | 0.87 ± 0.03 | 0 / 0 / 50 |

**Reading these results:** in these scenarios the scoring strategy performs essentially the same as nearest-driver. `diagnose.ts` shows why: for seed 1 of the normal scenario, only 6 of 36 dispatch decisions had two or more idle drivers to choose between, because the fleet is busy most of the time (about 85–87% utilization). With so few real choices, the strategy rarely matters. A scenario with more drivers or lighter load would be needed to say anything more. These numbers describe simulated scenarios only, not real delivery platforms.

## What is not built yet

- **Global matching** (assigning many orders to many drivers at once instead of greedily). Mentioned in the design notes as a planned strategy; there is no implementation.
- **Offline drivers, reassignment and cancellation.** An order assigned to a driver who is missing from the state stays stuck. The `offline` and `cancelled` statuses exist in the types but are not produced by the simulation.
- **Richer comparison inputs.** The comparison uses two fixed scenarios. `stats.ts` (percentiles, population standard deviation, Jain's fairness index) exists but is not used by the metrics or comparison code and has no tests yet.
- **Visualization, backend API and persistence.** Planned only; none of it exists.

## Limitations

- Straight-line distance on a flat grid. No roads, traffic, GPS noise, preparation times or driver rejections.
- Synthetic demand and supply.
- Single-process, deterministic simulation.
- Any improvement claim depends on the scenarios and number of seeds tested.