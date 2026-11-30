# Economic model (Economic Intelligence)

All figures are scenario estimates built from downtime bands and cost assumptions entered in the browser. They are not forecasts or measured savings. The settings stay in localStorage and are never shared. Code: `src/economics.js`. Tests: the "Economics" group in `src/evaluation-tests.js`.

## Downtime from bands

Fingerprints carry a downtime band, not exact minutes. Each band maps to low / midpoint / high minutes:

| Band | Low | Mid | High |
|---|---|---|---|
| none | 0 | 0 | 0 |
| under 15 min | 1 | 8 | 14 |
| 15–60 min | 15 | 38 | 60 |
| 1–4 h | 61 | 150 | 240 |
| over 4 h | 241 | 300 | **cap** (editable, default 480) |

The "over 4 h" band has no natural upper limit, so its high value is an explicit, editable assumption. The app shows how many incidents depend on it.

## Definitions (per failure family F)

```
rate_F               = cost per downtime minute for F's equipment type          (assumption)
minutes_F[x]         = Σ band minutes of F's incidents, x ∈ {low, mid, high}
historical_cost_F[x] = minutes_F[x] × rate_F
gross_avoided_F[x]   = historical_cost_F[x] × reduction%                           (hypothetical)
net_benefit_F[x]     = gross_avoided_F[x] − intervention_cost_F                    (only if a cost is entered)
```

- **Historical burden** is the estimated cost of incidents that already happened.
- **Gross avoided loss** is a hypothetical future benefit: it assumes the same burden would recur and a fix would remove `reduction%` of it.
- **Net benefit** subtracts the intervention cost. It is shown only when you enter one; it is never invented.

## Pareto and frequency vs cost

Families are sorted by midpoint historical cost with a cumulative share. A callout appears when the most frequent family is not the most expensive one.

## Sensitivity

1. **Shared scenarios (heatmap).** Each family is ranked under 8 scenarios: low/mid/high downtime × cost multipliers 0.5, 1 and 1.5, plus one scenario with the same cost for every machine. A family is "robust top-2" if it ranks first or second in every scenario. These scenarios move every machine's cost together.
2. **Independent per-equipment uncertainty (Monte Carlo).** In each of 500 seeded draws:
   - every equipment type's cost per minute is multiplied by its own factor drawn uniformly from [0.5, 1.5];
   - every family's downtime is drawn uniformly between its low and high totals.

   Families are ranked in each draw. The app reports P(rank 1), P(top 2) and the mean rank. Seed 7 makes runs reproducible.

## Maintenance allocation (exact 0–1 knapsack)

Choose the set of families that maximises total benefit within the engineering-hours budget H:

```
maximise   Σ_F x_F · benefit_F
subject to Σ_F x_F · hours_F ≤ H,   x_F ∈ {0, 1}
benefit_F = net_benefit_F[mid] if an intervention cost is entered, else gross_avoided_F[mid]
```

- Families with benefit ≤ 0 are excluded and labelled as excluded.
- Hours are whole numbers (rounded up), so dynamic programming over hours gives the exact optimum. The test suite checks it against brute-force enumeration on 200 random cases.
- The panel also reports what a greedy pick by value per hour would reach, when that is lower.
- When a selected family has no intervention cost, the panel says that gross avoided loss was used.

## Safety obligations

Families with any safety-flagged incident are listed separately, above the allocation, as obligations. They are **not** part of the financial optimisation and are not traded off against payback.

## Value of knowledge reuse

```
hypothetical_value = measured reuse events × assumed minutes saved per reuse × average cost per minute
```

- Measured: reuse events recorded by operators. Synthetic demo events are counted and labelled.
- Assumed: minutes saved and cost per minute. Realised savings are not claimed.

## Limitations

- Band midpoints are a convention, not observed means.
- Costs per minute vary by plant, shift and product. Replace the defaults.
- Recurrence of past burden is assumed, not predicted.
