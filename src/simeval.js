// Evaluation of feature similarity and clustering on data/similarity-eval.json (harder, held-out).
// Reports what the fixed similarity function and thresholds achieve; nothing here tunes them.
import SIM from "../data/similarity-eval.json";
import { similarity, MATCH_THRESHOLD } from "./matching.js";
import { clusterFingerprints, CLUSTER_THRESHOLD } from "./clustering.js";

const prf = (tp, fp, fn) => {
  const precision = tp + fp ? tp / (tp + fp) : null, recall = tp + fn ? tp / (tp + fn) : null;
  return { tp, fp, fn, precision, recall, f1: precision != null && recall != null && precision + recall ? (2 * precision * recall) / (precision + recall) : null };
};
const choose2 = (n) => (n * (n - 1)) / 2;

/** Adjusted Rand Index between two labelings (arrays of equal length). */
export function adjustedRand(a, b) {
  const n = a.length, cont = new Map(), ra = new Map(), rb = new Map();
  for (let i = 0; i < n; i++) {
    const k = a[i] + "\u0000" + b[i];
    cont.set(k, (cont.get(k) || 0) + 1); ra.set(a[i], (ra.get(a[i]) || 0) + 1); rb.set(b[i], (rb.get(b[i]) || 0) + 1);
  }
  const sumC = [...cont.values()].reduce((t, x) => t + choose2(x), 0);
  const sumA = [...ra.values()].reduce((t, x) => t + choose2(x), 0), sumB = [...rb.values()].reduce((t, x) => t + choose2(x), 0);
  const expected = (sumA * sumB) / choose2(n), max = (sumA + sumB) / 2;
  return max === expected ? 1 : (sumC - expected) / (max - expected);
}

export function evaluateSimilarity(data = SIM, { matchThreshold = MATCH_THRESHOLD, clusterThreshold = CLUSTER_THRESHOLD } = {}) {
  const xs = data.incidents;
  // Pairwise: does "similar enough to show as a match" agree with "same true mechanism"?
  let tp = 0, fp = 0, fn = 0, tn = 0;
  const errors = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const same = xs[i].family === xs[j].family, s = similarity(xs[i], xs[j]).score, pred = s >= matchThreshold;
    if (pred && same) tp++; else if (pred && !same) { fp++; errors.push({ a: xs[i].id, b: xs[j].id, kind: "false match", score: s }); }
    else if (!pred && same) { fn++; errors.push({ a: xs[i].id, b: xs[j].id, kind: "missed match", score: s }); } else tn++;
  }
  // Clustering with minimum size 1 so every incident gets a label.
  const clusters = clusterFingerprints(xs, { threshold: clusterThreshold, minSize: 1 });
  const pred = new Map();
  clusters.forEach((c, k) => c.members.forEach((m) => pred.set(m.id, k)));
  const truth = xs.map((x) => x.family), got = xs.map((x) => pred.get(x.id));
  const purity = clusters.reduce((t, c) => {
    const counts = {}; c.members.forEach((m) => (counts[m.family] = (counts[m.family] || 0) + 1));
    return t + Math.max(...Object.values(counts));
  }, 0) / xs.length;
  // Pairwise clustering precision/recall
  let ctp = 0, cfp = 0, cfn = 0;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const same = truth[i] === truth[j], together = got[i] === got[j];
    if (together && same) ctp++; else if (together) cfp++; else if (same) cfn++;
  }
  const hardIds = new Set(xs.filter((x) => x.hard).map((x) => x.id));
  return {
    dataset: { incidents: xs.length, families: Object.keys(data.families).length, hardCases: hardIds.size, created: data.created },
    matching: { threshold: matchThreshold, ...prf(tp, fp, fn), tn, pairs: tp + fp + fn + tn },
    clustering: { threshold: clusterThreshold, clustersFound: clusters.length, purity, ari: adjustedRand(truth, got), ...prf(ctp, cfp, cfn) },
    errors: errors.sort((a, b) => b.score - a.score).slice(0, 12),
    hardErrors: errors.filter((e) => hardIds.has(e.a) || hardIds.has(e.b)).length,
  };
}
