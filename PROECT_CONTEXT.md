# DispatchLab — Project Context

## 1. Project Vision

DispatchLab is a last-mile delivery dispatch simulator.

The goal is to simulate drivers and delivery orders in a city-like environment, assign suitable drivers to orders, visualize their movement, and eventually compare different dispatch strategies using measurable performance metrics.

**Project positioning:**

A last-mile delivery dispatch simulator that evaluates driver assignment strategies under changing demand and fleet availability.

The project is intended to demonstrate practical software engineering, TypeScript, backend fundamentals, simulation logic, and problem-solving for SDE-1 roles.

## 2. Current Technology Stack

### Current implementation
- TypeScript
- Node.js
- Vitest
- tsx

### Planned technologies
- React + TypeScript + Vite for the frontend
- Leaflet + OpenStreetMap for map visualization
- Node.js + Express + TypeScript for the backend
- PostgreSQL + Prisma for persistence
- Zod for validation
- Socket.IO for real-time updates, if needed

Do not introduce technologies just to make the project look more advanced. Add them when the project genuinely needs them.

## 3. Current Project Structure

```text
dispatch-engine/
├── src/
│   ├── types.ts / geometry.ts / random.ts
│   ├── scenario.ts / builders.ts
│   ├── assignment.ts / strategies.ts
│   ├── simulation.ts / run.ts / metrics.ts
│   ├── compare.ts / stats.ts
│   ├── index.ts (strategy comparison script) / diagnose.ts
│   ├── DECISIONS.md
│   └── *.test.ts (one test file per module)
├── README.md
├── package.json
├── tsconfig.json
└── PROECT_CONTEXT.md   (this file; the name has a typo and has been left unchanged)
```

## 4. Core Types

### Point
Represents a position in the simulation using `x` and `y` coordinates.

### Driver
Contains:
- `id`
- `location`
- `status`
- Optional `idleSince` (the time the driver last became idle)

Driver statuses:
- `idle`
- `busy`
- `offline`

### Order
Contains:
- `id`
- `pickup`
- `dropoff`
- `status`
- `createdAt`
- Optional `driverId`
- Optional `assignedAt`, `pickedUpAt`, `deliveredAt` timestamps

Order statuses:

`created → assigned → picked_up → delivered`

Orders can also have a `cancelled` status.

The order's `driverId` is the source of truth for its assigned driver. We do not maintain a separate `orderId` on the Driver.

### SimulationState
Contains:
- `time`
- `drivers`
- `orders`

## 5. Implemented Functionality

### Geometry — `geometry.ts`

**`distance(a, b)`**
- Calculates Euclidean distance between two points.

**`moveToward(from, to, maxStep)`**
- Moves a point towards a target by at most `maxStep`.
- Uses the distance function.
- Calculates a normalized direction.
- Prevents overshooting the destination.
- Returns the exact target when the remaining distance is less than or equal to the maximum step.
- Does not mutate the original points.

### Driver Assignment — `assignment.ts`

**`findNearestDriver(drivers, order)`**
- Finds the nearest eligible idle driver to an order's pickup.
- Ignores busy and offline drivers.
- Returns `undefined` if no eligible driver exists.
- Keeps the first driver in case of equal distances.

### Simulation — `simulation.ts`

**`assignOrders(state)`**
- Processes orders with `created` status.
- Finds the nearest idle driver.
- Assigns the driver to the order.
- Changes the order status to `assigned`.
- Changes the driver's status to `busy`.
- Handles multiple orders without assigning the same driver twice.
- Does not increment simulation time.

**`advanceDeliveries(state, driverSpeed)`**
- Processes orders in `assigned` or `picked_up` status.
- Finds the assigned driver using `driverId`.
- Moves the driver towards the pickup when the order is `assigned`.
- Moves the driver towards the dropoff when the order is `picked_up`.
- Changes the order to `picked_up` when the driver reaches the pickup.
- Changes the order to `delivered` when the driver reaches the dropoff.
- Makes the driver `idle` after delivery.
- Leaves orders unchanged if their assigned driver cannot be found.
- Does not increment simulation time.

**`tick(state, driverSpeed = 1)`**

Combines the simulation phases in this order:

1. Assign waiting orders.
2. Move drivers and update delivery statuses.
3. Increment simulation time once.

### Important Tick Behaviour

- A driver assigned during a tick can move towards the pickup in that same tick.
- A driver reaching the pickup becomes `picked_up`; it does not start travelling towards the dropoff until the next tick.
- A driver completing delivery becomes idle during the movement phase.
- That driver can only receive another order in the following tick because assignment happens before movement.

### Added after the first simulation tasks

**Strategies — `assignment.ts`, `strategies.ts`**
- `tick`, `assignOrders` and `runSimulation` take an `AssignmentStrategy`: `(waitingOrders, idleDrivers, time) => { orderId, driverId }[]`.
- `assignOrders` validates the strategy's answer (unknown order, non-idle driver, duplicate order or driver) and throws on a bad answer.
- `nearestDriverStrategy` is the default (first come, first served; each order takes the nearest idle driver).
- `createScoringStrategy({ idleWeight })` scores each driver as distance to pickup minus `idleWeight` times idle time (lower wins; ties go to the earlier driver). The default weight is 0.5.
- `strategyRegistry` and `getStrategy(id)` expose the strategies by id (`nearest`, `scoring`).

**Seeded randomness and scenarios — `random.ts`, `scenario.ts`, `builders.ts`**
- `createRng(seed)` (mulberry32), `randomInt`, `randomPoint`.
- `generateScenario(config)` builds drivers and orders from a seed, using separate random streams for drivers and orders.
- `createEmptyState`, `addDriver`, `addOrder` build scenarios by hand and validate their input.

**Running and measuring — `run.ts`, `metrics.ts`**
- `runSimulation(initial, { maxTicks, driverSpeed, strategy })` returns the full state history, the final state and a `completed` flag.
- `computeMetrics(result)` returns order counts, average assignment delay, time to pickup and delivery time, worst delivery time and driver utilization.

**Comparison — `compare.ts`, `index.ts`**
- `compareStrategies` runs every strategy on the same seeded scenarios and summarizes each metric (mean, sample standard deviation, min, max), with a better/worse/same count against the first strategy.
- `formatComparisonTable` prints the result; `index.ts` runs it for a normal-load and a demand-spike scenario over 50 seeds.

**Present but not wired in**
- `stats.ts` (`percentile`, `populationStdDev`, `jainIndex`) is not used by the metrics or comparison code and has no tests yet.
- `diagnose.ts` is a one-off diagnostic script.

## 6. Engineering Decisions and Concepts Learned

- The simulation engine uses TypeScript and is kept separate from the frontend.
- Functions return updated state rather than mutating the original state.
- Tests cover expected behaviour and edge cases.
- Relative imports use `.js` extensions because the project uses NodeNext module resolution.
- Type-only imports use `import type`.
- `for...of` is used where sequential processing is important.
- Optional properties are omitted when undefined. For example:

```typescript
...(driverId !== undefined ? { driverId } : {})
```

- The first eligible driver wins when distances are equal.
- Driver assignment currently uses a greedy nearest-driver strategy.
- Movement currently uses straight-line distance on a simple 2D coordinate grid.

## 7. Current Progress

| Area | Status |
|---|---|
| Project setup and TypeScript configuration | Complete |
| Geometry, core types, nearest-driver assignment | Complete |
| Tick, order lifecycle and driver movement | Complete |
| Seeded random generator, scenarios and builders | Complete |
| `runSimulation` with history and invariant tests | Complete |
| Order timestamps and `computeMetrics` | Complete |
| Pluggable strategies with validation | Complete |
| Scoring strategy (distance and idle time) and registry | Complete |
| Strategy comparison harness over many seeds | Implemented for two fixed scenarios |
| Percentile and fairness statistics (`stats.ts`) | Written, not yet used or tested |
| Global matching strategy | Not started |
| Offline drivers, reassignment, cancellation | Not started |
| Visualization, backend, persistence | Not started |

Verified at the time of this update: `npm test` passes (112 tests in 10 files) and `npm run typecheck` is clean.

In the current comparison the scoring strategy performs essentially the same as nearest-driver (see the README for the numbers and the explanation). Do not describe it as an improvement.

## 8. Roadmap

The broader project direction is:

1. Finish the core simulation engine.
2. Build a visual 2D simulation showing drivers, orders, pickups, dropoffs, and movement.
3. Add useful simulation metrics. Done: average delivery time, average pickup time, assignment delay, worst delivery time, unassigned orders and driver utilization. Not done: total distance travelled and driver workload distribution.
4. Add a global matching strategy and compare it with the existing greedy and scoring strategies.
5. Test different scenarios, including peak demand and limited driver availability.
6. Add backend APIs and persistence.
7. Explore meaningful extensions such as demand-aware driver repositioning or dynamic batching when the core system is ready.

Follow the next task instructions before adding new functionality. Do not jump ahead.

## 9. Current Limitations

- Uses a simple 2D coordinate grid, not real geographic roads.
- Movement is straight-line rather than road-network-based.
- Driver speed is fixed unless supplied to `tick`.
- Assignment is greedy and does not guarantee globally optimal matching.
- Does not currently model real traffic, GPS accuracy, or real-world ETA predictions.
- An order assigned to a driver who no longer exists or goes offline during delivery can remain stuck indefinitely.
- Driver reassignment and order cancellation for these situations are not implemented yet. This is not planned in detail yet.
These are intentional simplifications for the current stage.

## 10. Development Principles

- Understand the problem before implementing a solution.
- Keep the implementation aligned with the current task.
- Avoid unnecessary abstractions and complexity.
- Write tests for normal cases, edge cases, and state transitions.
- Preserve immutability.
- Understand every function rather than blindly copying code.
- Prefer measurable improvements over adding technologies for appearance.
- Keep the simulation engine independent of the UI.

**Immediate next step:** decide how to handle the global matching strategy and richer comparison scenarios, without expanding the scope prematurely.