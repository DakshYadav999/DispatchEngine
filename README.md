# DispatchLab

DispatchLab is a deterministic last-mile dispatch simulator. Explore driver movement on the Ashiyana Colony road network, replay orders and compare dispatch policies on the same seeded scenario.

## Run locally

Install Node.js 22 or a compatible newer release, then from the repository root run

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Select a scenario, base load, seed and strategy. Play or step through the timeline. Select a driver, restaurant, home or order to inspect its state. For a non-baseline strategy, enable comparison to view the same seed alongside the baseline.

## Checks and production build

```sh
npm run typecheck
npm test
npm run build -w @dispatchlab/web
npm run preview -w @dispatchlab/web
```

The static output is in `web/dist`. The Vite configuration uses relative asset paths for static hosting. OSM tiles require a network connection. The local road rendering remains available if tiles fail to load. The network data attribution is in [DATA-LICENSE.md](web/src/maps/DATA-LICENSE.md).

## Simulation assumptions

The engine advances in discrete ticks. Each tick assigns eligible orders, moves drivers up to the configured speed and advances the clock. For the real-road demo, one tick represents one simulated minute and the assumed driving speed is 250 metres per tick, or 15 km/h. These are model assumptions, not measured traffic speeds. Preparation times, predictions and lifecycle timestamps use the same tick clock. Synthetic grid views remain unitless and display ticks.

Realistic operations uses five drivers, seeded arrivals over 90 minutes, a mixture of uniform and centrally peaked arrivals, up to 12 recurring pickup locations, and preparation times of 5–25 minutes with prediction noise of up to 3 minutes. Base load controls estimated demand relative to straight-line fleet capacity. Stress test increases the order count by 75% at the same fleet size. These are generated examples, not live delivery records or a calibrated demand forecast. Locations are sampled from the road network and routed along its edges.

## Reading the metrics

- Average delivery and 95% delivered within measure creation-to-delivery time for completed orders. The latter is the 95th percentile.
- Driver waiting measures pickup time minus arrival at the restaurant for picked-up orders.
- Food waiting measures pickup time minus actual readiness for picked-up orders with a known ready time. Zero is valid when pickup occurs at readiness.
- Orders delivered is delivered orders divided by all scenario orders.
- Workload balance is Jain's index of each available driver's busy fraction. Equal fractions give 1.

The engine reports unavailable averages as null. The interface displays these as n/a. Comparisons use the same seed and show differences against the baseline. Single-run results should not be treated as evidence of a general improvement.

## Project structure

- `packages/engine` contains the deterministic simulation, road routing, strategy interface and metrics.
- `web` contains the React replay, map camera, inspection panels and scenario controls.
- `experiments` contains repeatable comparison and tuning scripts.
- `docs` contains design and experiment notes.

## Limitations

Road speeds are constant, one-way restrictions are not enforced, and traffic, GPS errors and driver rejections are not modeled. The fixed camera can crop entities outside the visible neighborhood while the simulation continues. Full run histories use memory proportional to run length. OSM tile availability depends on the network connection. No backend, accounts or persistence are required.