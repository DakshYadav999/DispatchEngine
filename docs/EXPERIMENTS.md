# Experiments: dispatch timing under uncertain food-preparation time

All results come from a deterministic simulation with synthetic demand. They describe these simulated
worlds. They are not measurements of any real delivery platform.

## 1. Question

When a restaurant's food-ready time is uncertain, when should a driver be sent?
Dispatching immediately leaves drivers standing at restaurants. Dispatching "just in time" frees them,
but errors in the predicted ready time can make the food or the customer wait instead.

## 2. Setup

- Map 20 x 20, 10 drivers, driver speed 1 cell per tick, orders arrive over 100 ticks.
- One tick is treated as roughly one minute. This is an assumption.
- Prep time is uniform between 5 and 25 ticks. Assumption, not data.
- The platform sees only `predictedReadyAt = readyAt + bias + noise` (noise uniform in plus or minus N). The true
  `readyAt` is hidden from strategies.
- A driver who arrives early waits at the restaurant. Pickup happens at max(arrival, readyAt).
- Load levels are nominal demand over capacity: 60%, 80% and 95% (28, 37 and 44 orders). Measured utilization
  is lower than the nominal figure, so treat these as labels.
- Metrics: average and p95 delivery time, driver wait at the restaurant, food wait, completion rate. All
  comparisons are paired: every strategy runs on the same seeds and scenarios.
- Seeds: tuning on 1-50, one evaluation on 101-150. Stress conditions were run afterwards on 101-150 and
  were not used for selection.
- Prediction conditions: exact; noise +-3; noise +-6; optimistic (bias -4, noise +-3); pessimistic
  (bias +4, noise +-3). Stress: bias +8; bias -8; noise +-10.

## 3. Strategies

| Name | Rule |
|---|---|
| immediate | Assign each order to the nearest idle driver as soon as it arrives (baseline) |
| fixed buffer B | Hold an order until `predictedReadyAt - travel time - B`, then assign the nearest idle driver |
| adaptive | Same hold rule, but B = slack + the q-th quantile of recent prediction errors (predicted minus true ready time), learned only from orders already picked up. Window 30, warm-up 5, starting buffer 6. This is online calibration, not machine learning |

## 4. Selection rule (written before looking at the tuning output)

For each family, choose the variant with the lowest mean driver wait among those whose worst-case mean delivery
time, over all five prediction conditions, is at most 0.3 ticks worse than immediate dispatch.
The 0.3 figure is a pre-set engineering tolerance, roughly one standard error of a 50-seed mean. It is not derived.

Results on tuning seeds: fixed buffer 9 and adaptive (quantile 0.85, slack 1) were chosen.

**Sensitivity of the choice to the margin** (from the tuning output):

| Margin | Fixed buffer chosen | Adaptive chosen (mean driver wait) |
|---|---|---|
| 0.1 | 9 | quantile 0.95, slack 1 (1.85) |
| 0.3 (used) | 9 | quantile 0.85, slack 1 (1.74) |
| 0.5 | 6 | quantile 0.7, slack 1 (1.52) |

The adaptive setting is not stable across margins. The conclusion about the family is more reliable than
the exact parameter values.

## 5. Results, evaluation seeds 101-150, pooled over 60/80/95% load

Average delivery time / mean driver wait in ticks. Immediate dispatch: 29.95 / 5.57 in every row.

| Prediction condition | fixed 6 | fixed 9 | adaptive |
|---|---|---|---|
| exact | 29.61 / 2.45 | 29.76 / 3.57 | 29.86 / 0.96 |
| noise +-3 | 29.67 / 2.49 | 29.74 / 3.62 | 29.84 / 1.76 |
| noise +-6 | 29.90 / 2.51 | 29.72 / 3.54 | 29.97 / 2.33 |
| optimistic (-4) | 29.77 / 3.91 | 29.85 / 4.66 | 29.79 / 2.34 |
| pessimistic (+4) | 30.15 / 0.85 | 29.66 / 2.06 | 29.92 / 1.16 |

Summary across the five conditions:

| | Worst delivery change vs immediate | Mean driver wait | Change in driver wait |
|---|---|---|---|
| fixed 6 | +0.20 | 2.44 | -56% |
| fixed 9 | -0.10 | 3.49 | -37% |
| adaptive | +0.02 | 1.71 | -69% |

Per-load paired differences in delivery time for the adaptive strategy are small. For example 60% load, exact
predictions: -0.04 with standard error 0.06. Most are within about two standard errors of zero, so on mean
customer time the adaptive strategy is indistinguishable from immediate dispatch in these conditions.

Tail: adaptive p95 delivery is 0.2 to 0.8 ticks above immediate in all five conditions. Fixed 9's p95 matches immediate.
No standard error was computed for p95, so part of this may be noise.

## 6. Stress conditions (not used for selection), seeds 101-150, pooled

Immediate dispatch: 29.95 delivery, 5.57 driver wait.

| Condition | fixed 6 | fixed 9 | adaptive |
|---|---|---|---|
| pessimistic +8 | 32.59 / 0.02 | 30.52 / 0.54 | 30.80 / 0.80 |
| optimistic -8 | 29.87 / 4.85 | 29.91 / 5.27 | 29.77 / 2.82 |
| noise +-10 | 30.52 / 2.63 | 30.03 / 3.42 | 30.36 / 2.90 |

No strategy stays within 0.3 ticks of immediate dispatch under all three stress conditions.
Worst case versus immediate: fixed 6 +2.64, fixed 9 +0.56, adaptive +0.85.

## 7. Findings

1. Just-in-time dispatch removes a large share of driver waiting. Adaptive calibration removed the most
   (69% in the main conditions) at no measurable cost in mean delivery time.
2. A fixed buffer is fragile: buffer 6 was worse than immediate dispatch under pessimistic bias, by 2.64 ticks
   at bias +8.
3. The adaptive strategy's clearest advantage is under optimistic bias, where fixed buffers save almost no driver time.
4. The adaptive strategy is not uniformly better than a well-chosen fixed buffer. Under strong pessimistic bias and heavy noise, fixed buffer 9 gave better
   customer delivery time.
5. In the earlier tuning data the best fixed buffer followed prediction bias and noise, not fleet load.

Hypothesis, not tested: the adaptive strategy lags under strong bias because each run is short (28 to 44 orders),
so the 5-order warm-up and delayed feedback cover a large share of it.
Possible future work: a better starting buffer, a shorter warm-up, or faster feedback.

## 8. Disclosures

- [Fill in: whether an evaluation was run before the fixed-9 baseline was added, and whether any run was repeated.]
- The stress conditions were run after the main evaluation and were not used to change any setting.
- Drivers and orders use independent random streams, so changing one setting does not change the others.

## 9. Limitations

- Synthetic demand, straight-line distance, a flat grid, uniform prep times and uniform noise, all assumptions.
- The adaptive strategy assumes the true ready time becomes known once food is picked up (for example from a
  "food ready" signal). Real platforms find this hard to collect.
- Errors are treated as independent and identically distributed. Real errors depend on the restaurant, the time of day
  and the kitchen's load.
- No batching, cancellations or drivers going offline.
- Pooling the three loads with equal weight is a presentation choice. Per-load tables are in the raw output.
- Only 50 seeds per condition, so small differences are not reliable.