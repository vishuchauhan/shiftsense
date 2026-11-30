// Knowledge-sharing as a game. Everything here is computed from the parameters; no conclusion is hard-coded.
//
// One-shot, two plants, actions C (contribute) / D (withhold). Payoff to a plant:
//   both contribute (C,C):  V − c − r + s + b + k
//   I contribute, other withholds (C,D):  −c − r + s
//   I withhold, other contributes (D,C):  V·(1 − g) + f
//   both withhold (D,D):  0
// V  value of the knowledge I receive          c  cost of preparing a contribution
// r  perceived confidentiality risk            s  contribution incentive (ShiftSense credits / analytics)
// b  network participation benefit            k  reciprocal cooperation value (only when both share)
// f  extra benefit from free-riding
// g  share of the knowledge value reserved for contributors (non-critical analytics unlocked by
//    contribution tiers). Safety knowledge stays free, so g < 1. Withholders receive V·(1 − g).
// These are modelling assumptions for exploration, not measured values.
import { rng, gini, mean } from "./stats.js";

const sd = (a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length - 1)) : 0; };

export const DEFAULT_PARAMS = { V: 10, c: 3, r: 4, s: 0, b: 1, k: 1, f: 1, g: 0 };

export function payoffMatrix(p) {
  const CC = p.V - p.c - p.r + p.s + p.b + p.k;
  const CD = -p.c - p.r + p.s;
  const DC = p.V * (1 - (p.g || 0)) + p.f;
  const DD = 0;
  // matrix[myAction][theirAction] = [mine, theirs]
  return { C: { C: [CC, CC], D: [CD, DC] }, D: { C: [DC, CD], D: [DD, DD] } };
}

const A = ["C", "D"];

/** Best responses, dominant strategies, pure and mixed Nash equilibria, and the game's type. */
export function analyze(m) {
  const u = (a, b) => m[a][b][0]; // row player's payoff (symmetric game)
  const bestResponse = {};
  for (const other of A) {
    const best = Math.max(u("C", other), u("D", other));
    bestResponse[other] = A.filter((a) => u(a, other) === best);
  }
  const dominant = (() => {
    const cStrict = u("C", "C") > u("D", "C") && u("C", "D") > u("D", "D");
    const dStrict = u("D", "C") > u("C", "C") && u("D", "D") > u("C", "D");
    if (cStrict) return { action: "C", kind: "strictly dominant" };
    if (dStrict) return { action: "D", kind: "strictly dominant" };
    const cWeak = u("C", "C") >= u("D", "C") && u("C", "D") >= u("D", "D");
    const dWeak = u("D", "C") >= u("C", "C") && u("D", "D") >= u("C", "D");
    if (cWeak && !dWeak) return { action: "C", kind: "weakly dominant" };
    if (dWeak && !cWeak) return { action: "D", kind: "weakly dominant" };
    return null;
  })();
  const pure = [];
  for (const a of A) for (const b of A) {
    if (bestResponse[b].includes(a) && bestResponse[a].includes(b)) pure.push(a + b);
  }
  // Symmetric mixed equilibrium: probability q of C that makes the other plant indifferent.
  const denom = u("C", "C") - u("C", "D") - u("D", "C") + u("D", "D");
  let mixed = null;
  if (denom !== 0) {
    const q = (u("D", "D") - u("C", "D")) / denom;
    if (q > 0 && q < 1) mixed = { pC: q, payoff: q * u("C", "C") + (1 - q) * u("C", "D") };
  }
  const R = u("C", "C"), S = u("C", "D"), T = u("D", "C"), P = u("D", "D");
  let type = "Other";
  if (T > R && R > P && P > S) type = "Prisoner's Dilemma";
  else if (R > T && T >= P && P > S) type = "Stag Hunt (coordination)";
  else if (T > R && R > S && S > P) type = "Chicken / Snowdrift";
  else if (R >= T && S >= P) type = "Harmony (sharing pays)";
  else if (P >= R && P >= T) type = "Deadlock (withholding pays)";
  const welfare = { CC: 2 * R, CD: S + T, DD: 2 * P };
  const efficient = Object.entries(welfare).sort((a, b) => b[1] - a[1])[0][0];
  return { R, S, T, P, bestResponse, dominant, pure, mixed, type, welfare, efficient };
}

// ---------- repeated game ----------
export const STRATEGIES = {
  always_c: "Always contribute",
  always_d: "Always withhold",
  tft: "Tit-for-tat",
  conditional: "Conditional cooperator",
  incentive: "Incentive-responsive",
};

/**
 * Multi-plant repeated game.
 * Per round, with k of the other m = N−1 plants contributing (share = k/m):
 *   contribute: V·share − c − r + s + (b + k)·share
 *   withhold:   V·(1 − g)·share + f·share
 * With two plants this is exactly the matrix above.
 *
 * Strategies (decided from the previous round):
 *   tft          contribute in round 1, then contribute iff at least half of the others contributed
 *                (with 2 plants this mirrors the other plant exactly)
 *   conditional  contribute in round 1, then contribute iff the share of others contributing ≥ θ
 *   incentive    contribute iff contributing pays at least as much as withholding given last round's share
 * noise ε: each decision flips with probability ε (seeded, reproducible).
 */
export function simulate({ plants = 6, rounds = 30, strategies, params = DEFAULT_PARAMS, delta = 0.95, noise = 0.03, theta = 0.6, decay = 0.05, seed = 42 } = {}) {
  const N = plants;
  const strat = strategies?.length === N ? strategies : Array.from({ length: N }, (_, i) => Object.keys(STRATEGIES)[i % 5]);
  const rand = rng(seed);
  const m = Math.max(1, N - 1);
  let prev = null;
  const cum = Array(N).fill(0);
  const disc = Array(N).fill(0);
  const contributions = Array(N).fill(0);
  const freeRides = Array(N).fill(0);
  let stock = 0;
  let incentivePaid = 0, incentivePaidDisc = 0;
  const series = { coop: [], welfare: [], stock: [] };

  for (let t = 0; t < rounds; t++) {
    const acts = strat.map((s, i) => {
      let c;
      if (t === 0) c = s !== "always_d" && (s !== "incentive" || gain(params, 1) >= 0);
      else {
        const share = (prev.filter((x, j) => j !== i && x).length) / m;
        if (s === "always_c") c = true;
        else if (s === "always_d") c = false;
        else if (s === "tft") c = share >= 0.5;
        else if (s === "conditional") c = share >= theta;
        else if (s === "incentive") c = gain(params, share) >= 0;
      }
      if (rand() < noise) c = !c;
      return c;
    });
    let welfare = 0;
    acts.forEach((c, i) => {
      const share = acts.filter((x, j) => j !== i && x).length / m;
      const g = params.g || 0;
      const u = c ? params.V * share - params.c - params.r + params.s + (params.b + params.k) * share : params.V * (1 - g) * share + params.f * share;
      cum[i] += u;
      disc[i] += Math.pow(delta, t) * u;
      welfare += u;
      if (c) { contributions[i]++; incentivePaid += params.s || 0; incentivePaidDisc += Math.pow(delta, t) * (params.s || 0); }
      else if (share > 0) freeRides[i]++;
    });
    const nC = acts.filter(Boolean).length;
    stock = stock * (1 - decay) + nC;
    series.coop.push(nC / N);
    series.welfare.push(welfare);
    series.stock.push(stock);
    prev = acts;
  }

  const byStrategy = {};
  strat.forEach((s, i) => (byStrategy[s] ||= []).push(cum[i]));
  const participantUtility = cum.reduce((t, x) => t + x, 0);
  const participantDisc = disc.reduce((t, x) => t + x, 0);
  return {
    series,
    plants: strat.map((s, i) => ({ id: i + 1, strategy: s, cumulative: cum[i], discounted: disc[i], contributions: contributions[i], freeRides: freeRides[i] })),
    byStrategy: Object.fromEntries(Object.entries(byStrategy).map(([s, v]) => [s, mean(v)])),
    totals: {
      cooperationRate: mean(series.coop),
      // Participant utility includes incentives received; the incentive is a cost to whoever funds it.
      participantUtility,
      incentiveCost: incentivePaid,
      netSocialWelfare: participantUtility - incentivePaid,
      discountedParticipantUtility: participantDisc,
      discountedNetWelfare: participantDisc - incentivePaidDisc,
      finalStock: stock,
      // Utilities can be negative, so a Gini coefficient is not meaningful for them. Report spread instead.
      utilitySpread: { min: Math.min(...cum), max: Math.max(...cum), sd: sd(cum) },
      // Contribution counts are non-negative, so the Gini coefficient is valid here.
      contributionGini: gini(contributions),
      freeRideRate: freeRides.reduce((t, x) => t + x, 0) / (N * rounds),
    },
  };
}

/** Payoff gain from contributing vs withholding, given the share of others contributing. */
function gain(p, share) {
  return -p.c - p.r + p.s + (p.b + p.k) * share - p.f * share + p.V * (p.g || 0) * share;
}

/**
 * Four mechanism scenarios with the same simulation settings:
 *   baseline        no incentive, full confidentiality risk, all value shared with everyone
 *   privacy only    risk × (1 − privacyReduction)
 *   incentives only incentive s and contributor-reserved share g
 *   combined        both
 * The size of each effect is a scenario assumption, not a measured value.
 */
export function mechanismParams(params, { incentive = 5, privacyReduction = 0.6, gating = 0.3 } = {}) {
  const base = { ...params, s: 0, g: 0 };
  return {
    baseline: base,
    privacy: { ...base, r: params.r * (1 - privacyReduction) },
    incentives: { ...base, s: incentive, g: gating },
    combined: { ...base, s: incentive, g: gating, r: params.r * (1 - privacyReduction) },
  };
}
export const SCENARIO_LABELS = { baseline: "Baseline", privacy: "Privacy filter only", incentives: "Incentives only", combined: "ShiftSense (combined)" };

export function compareScenarios(opts, mech) {
  const P = mechanismParams(opts.params, mech);
  return Object.fromEntries(Object.entries(P).map(([k, p]) => [k, { params: p, matrix: analyze(payoffMatrix(p)), sim: simulate({ ...opts, params: p }) }]));
}

/** Backwards-compatible two-way comparison. */
export function compareMechanisms(opts, mech = {}) {
  const r = compareScenarios(opts, mech);
  return { baseline: r.baseline, shiftsense: r.combined };
}

/** Repeat the simulation over many seeds and report mean and spread of the cooperation rate. */
export function multiSeed(opts, mech, seeds = 20) {
  const P = mechanismParams(opts.params, mech);
  const out = {};
  for (const [k, p] of Object.entries(P)) {
    const rates = [], welfare = [];
    for (let i = 1; i <= seeds; i++) {
      const sim = simulate({ ...opts, params: p, seed: i });
      rates.push(sim.totals.cooperationRate);
      welfare.push(sim.totals.netSocialWelfare);
    }
    out[k] = { meanCoop: mean(rates), sdCoop: sd(rates), minCoop: Math.min(...rates), maxCoop: Math.max(...rates), meanNetWelfare: mean(welfare), sdNetWelfare: sd(welfare), seeds };
  }
  return out;
}

/**
 * Smallest incentive s that makes contributing dominant in the one-shot game (other parameters fixed):
 *   contribute vs withhold when the other contributes:  V − c − r + s + b + k  ≥  V·(1 − g) + f
 *   contribute vs withhold when the other withholds:    −c − r + s            ≥  0
 * Weak dominance needs s ≥ threshold; strict dominance needs s > threshold.
 */
export function minIncentive(p) {
  const g = p.g || 0;
  const t1 = p.f + p.c + p.r - p.b - p.k - p.V * g;
  const t2 = p.c + p.r;
  return { threshold: Math.max(t1, t2, 0), whenOtherContributes: t1, whenOtherWithholds: t2 };
}

/** Is the setting vulnerable to free-riding? One-shot and in the simulation. */
export function freeRiding(matrixAnalysis, sim) {
  const oneShot = matrixAnalysis.T > matrixAnalysis.R; // withholding beats contributing when the other contributes
  const others = Object.entries(sim.byStrategy).filter(([k]) => k !== "always_d").map(([, v]) => v);
  const dAvg = sim.byStrategy.always_d;
  const simulated = dAvg != null && others.length > 0 && dAvg > Math.max(...others) + 1e-6;
  return { oneShot, simulated, withholdAvg: dAvg ?? null, bestOtherAvg: others.length ? Math.max(...others) : null };
}
