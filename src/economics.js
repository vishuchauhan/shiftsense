// Downtime economics. Deterministic arithmetic only: no AI, no invented probabilities.
import { rng } from "./stats.js";

// All plant-specific costs stay in this browser (localStorage) and are never synced.
//
// Downtime comes from fingerprint downtime bands, so every figure is a RANGE:
//   band          low   mid   high
//   none            0     0      0
//   under_15m       1     8     14
//   15_60m         15    38     60
//   1_4h           61   150    240
//   over_4h       241   300    cap   ← open-ended: the upper bound is an explicit, editable assumption
// These are scenario estimates, not forecasts or measured savings.

export const DEFAULT_SETTINGS = {
  costPerMin: { hydraulic_press: 150, cnc_machine: 120, conveyor: 60, compressor: 80, welding_robot: 140, injection_molder: 110, paint_line: 100, other: 100 },
  overFourHourCap: 480,
  reductionPct: 50,
  interventionCost: {}, // family id → $ (optional)
  hoursPerFix: {}, // family id → engineering hours (optional, default 16)
  budgetHours: 40,
  investigationMinAvoided: 60, // assumed minutes saved each time existing knowledge is reused
};

const KEY = "ss_econ_settings";
export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s ? { ...DEFAULT_SETTINGS, ...s, costPerMin: { ...DEFAULT_SETTINGS.costPerMin, ...(s.costPerMin || {}) } } : structuredClone(DEFAULT_SETTINGS);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}
export function saveSettings(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function bandMinutes(bucket, cap = DEFAULT_SETTINGS.overFourHourCap) {
  const B = { none: [0, 0, 0], under_15m: [1, 8, 14], "15_60m": [15, 38, 60], "1_4h": [61, 150, 240], over_4h: [241, 300, Math.max(241, cap)] };
  const [low, mid, high] = B[bucket] || [0, 0, 0];
  return { low, mid, high };
}

/**
 * Per failure family: downtime and cost ranges from the actual member fingerprints.
 * families: [{ id, title, equipment_type, members: [fingerprint] }]
 */
export function familyEconomics(families, settings = DEFAULT_SETTINGS) {
  return families.map((f) => {
    const rate = settings.costPerMin[f.equipment_type] ?? settings.costPerMin.other ?? 100;
    const mins = { low: 0, mid: 0, high: 0 };
    let openEnded = 0;
    for (const m of f.members) {
      const b = bandMinutes(m.downtime_bucket, settings.overFourHourCap);
      mins.low += b.low; mins.mid += b.mid; mins.high += b.high;
      if (m.downtime_bucket === "over_4h") openEnded++;
    }
    const cost = { low: mins.low * rate, mid: mins.mid * rate, high: mins.high * rate };
    const r = (settings.reductionPct ?? 50) / 100;
    const avoided = { low: cost.low * r, mid: cost.mid * r, high: cost.high * r };
    const ic = Number(settings.interventionCost?.[f.id]);
    const hasIC = Number.isFinite(ic) && ic > 0;
    return {
      id: f.id,
      title: f.title,
      equipment_type: f.equipment_type,
      incidents: f.members.length,
      open: f.members.filter((m) => m.status !== "resolved").length,
      safetyFlags: f.members.filter((m) => m.safety_flag === true).length,
      ratePerMin: rate,
      minutes: mins,
      openEnded,
      cost,
      avoided,
      interventionCost: hasIC ? ic : null,
      netBenefit: hasIC ? { low: avoided.low - ic, mid: avoided.mid - ic, high: avoided.high - ic } : null,
      hours: Number(settings.hoursPerFix?.[f.id]) > 0 ? Number(settings.hoursPerFix[f.id]) : 16,
    };
  });
}

/** Pareto: families sorted by midpoint cost with cumulative share. */
export function pareto(rows) {
  const sorted = [...rows].sort((a, b) => b.cost.mid - a.cost.mid);
  const total = sorted.reduce((t, r) => t + r.cost.mid, 0) || 1;
  let cum = 0;
  return sorted.map((r) => {
    cum += r.cost.mid;
    return { ...r, share: r.cost.mid / total, cumShare: cum / total };
  });
}

/**
 * Sensitivity: re-rank families under several cost/band scenarios and report which stay high priority.
 * A family is "robust" if it is in the top-K in every scenario.
 */
export function sensitivity(families, settings = DEFAULT_SETTINGS, { topK = 2 } = {}) {
  const scenarios = [
    { id: "low-0.5", short: "Low ×0.5", label: "Low downtime, costs ×0.5", band: "low", mult: 0.5 },
    { id: "low-1", short: "Low", label: "Low downtime, base costs", band: "low", mult: 1 },
    { id: "mid-0.5", short: "Mid ×0.5", label: "Midpoint, costs ×0.5", band: "mid", mult: 0.5 },
    { id: "mid-1", short: "Mid", label: "Midpoint, base costs", band: "mid", mult: 1 },
    { id: "mid-1.5", short: "Mid ×1.5", label: "Midpoint, costs ×1.5", band: "mid", mult: 1.5 },
    { id: "high-1", short: "High", label: "High downtime, base costs", band: "high", mult: 1 },
    { id: "high-1.5", short: "High ×1.5", label: "High downtime, costs ×1.5", band: "high", mult: 1.5 },
    { id: "flat", short: "Flat cost", label: "Same cost for every machine", band: "mid", flat: true },
  ];
  const rows = familyEconomics(families, settings);
  const avgRate = rows.length ? rows.reduce((t, r) => t + r.ratePerMin, 0) / rows.length : 0;
  const ranks = {};
  for (const s of scenarios) {
    const values = rows.map((r) => ({ id: r.id, v: s.flat ? r.minutes.mid * avgRate : r.cost[s.band] * s.mult }));
    values.sort((a, b) => b.v - a.v).forEach((x, i) => ((ranks[x.id] ||= {})[s.id] = i + 1));
  }
  const summary = rows.map((r) => {
    const rs = Object.values(ranks[r.id] || {});
    return {
      id: r.id,
      title: r.title,
      ranks: ranks[r.id],
      bestRank: Math.min(...rs),
      worstRank: Math.max(...rs),
      timesTop1: rs.filter((x) => x === 1).length,
      robust: rs.every((x) => x <= topK),
    };
  });
  return { scenarios, summary: summary.sort((a, b) => a.worstRank - b.worstRank || a.bestRank - b.bestRank) };
}

/** Benefit used for allocation: net benefit when an intervention cost is entered, otherwise gross avoided loss. */
function allocBenefit(r) {
  return r.netBenefit ? { value: r.netBenefit.mid, kind: "net" } : { value: r.avoided.mid, kind: "gross" };
}

/**
 * Exact 0–1 knapsack over engineering hours: choose the set of families that maximises total benefit
 * without exceeding the budget. Hours are whole numbers (rounded up), so dynamic programming over hours
 * is exact. Families with benefit ≤ 0 are never selected.
 * Safety obligations are NOT part of this optimisation: they are listed separately and must be handled regardless of payback.
 */
export function allocate(rows, budgetHours) {
  const B = Math.max(0, Math.floor(budgetHours));
  const items = rows.map((r) => {
    const { value, kind } = allocBenefit(r);
    const hours = Math.max(1, Math.ceil(r.hours));
    return { ...r, hours, benefit: value, benefitKind: kind, perHour: value / hours, eligible: value > 0 };
  });
  const cand = items.filter((i) => i.eligible);
  // dp[h] = best value with capacity h; keep[i][h] = item i taken at capacity h
  const dp = new Float64Array(B + 1);
  const keep = cand.map(() => new Uint8Array(B + 1));
  cand.forEach((it, i) => {
    for (let h = B; h >= it.hours; h--) {
      const v = dp[h - it.hours] + it.benefit;
      if (v > dp[h] + 1e-9) { dp[h] = v; keep[i][h] = 1; }
    }
  });
  const chosen = new Set();
  let h = B;
  for (let i = cand.length - 1; i >= 0; i--) if (keep[i][h]) { chosen.add(cand[i].id); h -= cand[i].hours; }
  const ranked = items.map((r) => ({ ...r, selected: chosen.has(r.id) })).sort((a, b) => Number(b.selected) - Number(a.selected) || b.benefit - a.benefit);
  const sel = ranked.filter((r) => r.selected);
  return {
    method: "exact 0–1 knapsack (dynamic programming over whole hours)",
    ranked,
    hoursUsed: sel.reduce((t, r) => t + r.hours, 0),
    benefit: sel.reduce((t, r) => t + r.benefit, 0),
    excludedNegative: items.filter((i) => !i.eligible).map((i) => i.id),
    usesGross: sel.some((r) => r.benefitKind === "gross"),
    greedy: greedyAllocate(items, B),
  };
}

/** Greedy by benefit per hour, kept only to show where it differs from the exact answer. */
export function greedyAllocate(items, B) {
  let left = B; const chosen = [];
  for (const r of [...items].filter((i) => i.eligible).sort((a, b) => b.perHour - a.perHour)) if (r.hours <= left) { chosen.push(r.id); left -= r.hours; }
  return { chosen, benefit: items.filter((i) => chosen.includes(i.id)).reduce((t, r) => t + r.benefit, 0) };
}

/** Brute force for tests: every subset (n ≤ 20). */
export function bruteForceBest(items, B) {
  let best = 0;
  const n = items.length;
  for (let m = 0; m < 1 << n; m++) {
    let h = 0, v = 0;
    for (let i = 0; i < n; i++) if (m & (1 << i)) { h += items[i].hours; v += items[i].benefit; }
    if (h <= B && v > best) best = v;
  }
  return best;
}

/** Families with any safety-flagged incident. These are obligations, handled outside the financial ranking. */
export function safetyObligations(rows) {
  return rows.filter((r) => r.safetyFlags > 0).map((r) => ({ id: r.id, title: r.title, safetyFlags: r.safetyFlags, incidents: r.incidents, open: r.open }));
}

/**
 * Monte Carlo sensitivity with independent uncertainty per equipment type:
 *   each equipment cost rate is multiplied by an independent factor drawn uniformly from [1 − spread, 1 + spread];
 *   each family's downtime is drawn uniformly between its low and high band totals.
 * Reports how often each family ranks first and in the top K. Seeded and reproducible.
 */
export function monteCarloSensitivity(families, settings = DEFAULT_SETTINGS, { draws = 500, spread = 0.5, topK = 2, seed = 7 } = {}) {
  const rows = familyEconomics(families, settings);
  const rand = rng(seed);
  const equip = [...new Set(rows.map((r) => r.equipment_type))];
  const top1 = Object.fromEntries(rows.map((r) => [r.id, 0]));
  const topk = { ...top1 };
  const rankSum = { ...top1 };
  for (let d = 0; d < draws; d++) {
    const mult = Object.fromEntries(equip.map((e) => [e, 1 - spread + 2 * spread * rand()]));
    const vals = rows.map((r) => {
      const mins = r.minutes.low + (r.minutes.high - r.minutes.low) * rand();
      return { id: r.id, v: mins * r.ratePerMin * mult[r.equipment_type] };
    }).sort((a, b) => b.v - a.v);
    vals.forEach((x, i) => { rankSum[x.id] += i + 1; if (i === 0) top1[x.id]++; if (i < topK) topk[x.id]++; });
  }
  return {
    draws, spread, topK, seed,
    equipment: equip,
    rows: rows.map((r) => ({ id: r.id, title: r.title, equipment_type: r.equipment_type, pTop1: top1[r.id] / draws, pTopK: topk[r.id] / draws, meanRank: rankSum[r.id] / draws }))
      .sort((a, b) => b.pTopK - a.pTopK || a.meanRank - b.meanRank),
  };
}

/**
 * Value of knowledge reuse. MEASURED: number of recorded reuse events. ASSUMED: minutes saved per reuse and cost per minute.
 */
export function knowledgeValue(reuseEvents, settings = DEFAULT_SETTINGS, { includeSynthetic = true } = {}) {
  const events = reuseEvents.filter((e) => includeSynthetic || !e.synthetic);
  const rates = Object.values(settings.costPerMin);
  const avgRate = rates.reduce((t, x) => t + x, 0) / Math.max(1, rates.length);
  return {
    measuredEvents: events.length,
    syntheticEvents: events.filter((e) => e.synthetic).length,
    assumedMinutesPerReuse: settings.investigationMinAvoided,
    assumedRatePerMin: avgRate,
    hypotheticalValue: events.length * settings.investigationMinAvoided * avgRate,
  };
}
