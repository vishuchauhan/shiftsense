# Game-theory model (Cooperative Intelligence)

The model asks whether plants have a reason to share what they learn, and which mechanism changes that. Payoffs are stylised utility units chosen for exploration. They are assumptions you can change, not estimates from data. Code: `src/gametheory.js`. Tests: the "Game theory" group in `src/evaluation-tests.js`.

## Parameters

| Symbol | Meaning |
|---|---|
| V | Value of the other plant's shared knowledge |
| c | Effort cost of contributing |
| r | Perceived confidentiality risk of contributing |
| s | Incentive paid per contribution |
| b | Network participation benefit (for contributors) |
| k | Extra value when both contribute (reciprocity) |
| f | Private benefit of free-riding |
| g | Share of V reserved for contributors (non-critical analytics only; safety knowledge is never reserved) |

## One-shot game (two plants)

Payoff to the row plant:

```
both contribute (R):           V − c − r + s + b + k
contribute alone (S):          −c − r + s
withhold, other contributes (T): V·(1 − g) + f
both withhold (P):             0
```

The code finds best responses, weakly or strictly dominant strategies, pure Nash equilibria, the mixed equilibrium where one exists, the welfare-maximising outcome, and the game type (Prisoner's Dilemma, Stag Hunt, Chicken, Harmony, Deadlock). No conclusion is hard-coded. With the defaults (V 10, c 3, r 4, b 1, k 1, f 1, s 0, g 0) the game is a Prisoner's Dilemma: withholding is strictly dominant and both withhold, even though both contributing is more efficient.

### Minimum incentive

Contributing is weakly dominant when it is at least as good whatever the other plant does: R ≥ T and S ≥ P. Solving for s:

```
R ≥ T  ⇔  s ≥ f + c + r − b − k − V·g
S ≥ P  ⇔  s ≥ c + r
s* = max(c + r, f + c + r − b − k − V·g, 0)
```

- Weak dominance: s ≥ s*. Strict dominance: s > s*.
- Defaults: s* = max(7, 6) = 7.
- The panel also flags **free-riding vulnerability** whenever T > R: withholding pays more than contributing when the other plant contributes.

## Repeated game (N plants)

Each round every plant contributes or withholds. A plant's benefit grows with the share of other plants contributing:

```
share_i  = (contributors other than i) / (N − 1)
u_i(C)   = V·share_i − c − r + s + (b + k)·share_i
u_i(D)   = V·(1 − g)·share_i + f·share_i
```

Strategies:
- **Always contribute** and **always withhold**.
- **Tit-for-tat**: contribute if at least half of the others contributed last round. With two plants this mirrors the other plant exactly.
- **Conditional cooperator**: contribute if last round's share was at least θ.
- **Incentive-responsive**: contribute if, at last round's share of contributors, contributing would pay at least as much as withholding.

Decision noise ε flips any choice with probability ε. The random number generator is seeded (mulberry32), so a seed always gives the same run. Knowledge stock decays 5% per round and adds that round's contributions.

### Reported quantities

| Quantity | Definition |
|---|---|
| Cooperation rate | Mean over rounds of the share of plants contributing |
| Participant utility | Σ over plants and rounds of u_i, **including incentives received** |
| Incentive cost | s × number of contributions (paid by whoever funds the programme) |
| Net social welfare | Participant utility − incentive cost. An incentive is a transfer, so it adds welfare only by changing behaviour. |
| Discounted values | Same sums with weight δ^t |
| Free-riding rate | Share of plant-rounds where a plant withheld while at least one other contributed |
| Utility spread | SD, minimum and maximum of cumulative utilities. Utilities can be negative, so a Gini coefficient is **not** used for them. |
| Contribution Gini | Gini of contribution counts (never negative, so Gini is valid) |

### Four scenarios

All four use the same plants, strategies, rounds, noise and seed:

| Scenario | s | g | r |
|---|---|---|---|
| Baseline | 0 | 0 | r |
| Privacy filter only | 0 | 0 | r × (1 − privacy reduction) |
| Incentives only | s | g | r |
| Combined (ShiftSense) | s | g | r × (1 − privacy reduction) |

The privacy reduction is a scenario assumption: deterministic fingerprints reduce what is shared, but how plants perceive the remaining risk cannot be measured here.

### Multi-seed variation

Each scenario is re-run with seeds 1–20. The table reports the mean ± SD of the cooperation rate and of net social welfare. The single-seed figures sit next to them so one lucky seed cannot carry the story.

Example with the default settings (6 plants, 40 rounds, s = 5, g = 0.3, privacy reduction 0.6). Recompute these in the app; they change with every setting.

| Scenario | One-shot type | Cooperation, 20 seeds | Net welfare, 20 seeds | Free-riding |
|---|---|---|---|---|
| Baseline | Prisoner's Dilemma | 33% ± 10.8 pts | 343 ± 126 | one-shot vulnerable |
| Privacy only | Prisoner's Dilemma | 33% ± 10.8 pts | 530 ± 188 | one-shot vulnerable |
| Incentives only | Stag Hunt | 75% ± 11.8 pts | 728 ± 153 | withholding still earns most |
| Combined | Harmony | 81% ± 1.1 pts | 1,271 ± 27 | not profitable |

Two things in this example are worth stating plainly:
- Privacy alone raises welfare, because contributors bear less risk, but it does not change behaviour in this strategy mix.
- Incentives alone raise cooperation, but always-withhold plants still earn the most. Only the combination makes contributing the best-paying strategy.

## Limitations

- Stylised payoffs, not calibrated to any real network.
- Strategies are a fixed menu; there is no learning beyond the incentive-responsive rule.
- Who funds the incentive, and whether contribution-gated analytics are worth g to a plant, are outside the model.
- Site identities are self-asserted under anonymous sign-in, so the incentive could be gamed by posing as several sites. Production needs verified organisation membership.
