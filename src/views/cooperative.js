// Cooperative Intelligence: the free-rider problem in knowledge sharing, and how ShiftSense's mechanism changes it.
import { state, subscribe, siteLabel, isSynthetic } from "../state.js";
import { scoreRecords, ledger, DEFAULT_WEIGHTS, REWARD_TIERS } from "../contribution.js";
import { payoffMatrix, analyze, compareScenarios, multiSeed, minIncentive, freeRiding, SCENARIO_LABELS, STRATEGIES, DEFAULT_PARAMS } from "../gametheory.js";
import { seedDemoReuse } from "../seed.js";
import { recordReuse } from "../store.js";
import { esc, num, pct, render } from "../ui/dom.js";
import { panel, pageHead, btn, badge, emptyState, callout, kpi, toast, table, sortRows } from "../ui/components.js";
import { line, hbar } from "../ui/charts.js";

const W = { ...DEFAULT_WEIGHTS };
const P = { ...DEFAULT_PARAMS };
const G = { plants: 6, rounds: 40, delta: 0.95, noise: 0.03, theta: 0.6, seed: 42, incentive: 5, privacyReduction: 0.6, gating: 0.3, mix: { always_c: 1, always_d: 1, tft: 2, conditional: 1, incentive: 1 } };
let recSort = { key: "K", dir: "desc" };
let showAll = false;

const PARAM_INFO = {
  V: ["Value of shared knowledge", 0, 20, 0.5], c: ["Contribution cost", 0, 10, 0.5], r: ["Perceived confidentiality risk", 0, 10, 0.5],
  s: ["Contribution incentive", 0, 10, 0.5], g: ["Value reserved for contributors (share)", 0, 0.9, 0.05], b: ["Network participation benefit", 0, 10, 0.5], k: ["Reciprocal cooperation value", 0, 10, 0.5], f: ["Free-riding benefit", -5, 10, 0.5],
};

export default {
  mount(el) {
    const draw = () => render(el, view());
    draw();
    const unsub = subscribe(() => { if (!el.querySelector("input:focus")) draw(); });
    // While a slider is dragged only its read-out changes; everything is recomputed when it is released.
    const apply = (t) => {
      if (t.dataset.w) W[t.dataset.w] = Number(t.value);
      else if (t.dataset.p) P[t.dataset.p] = Number(t.value);
      else if (t.dataset.g) G[t.dataset.g] = Number(t.value);
      else if (t.dataset.mix) G.mix[t.dataset.mix] = Math.max(0, Math.round(Number(t.value)));
      else return false;
      return true;
    };
    const onInput = (e) => {
      if (e.target.type === "range" && apply(e.target)) {
        const out = e.target.parentElement.querySelector("output");
        if (out) out.textContent = e.target.value;
      }
    };
    const onChange = (e) => { if (apply(e.target)) draw(); };
    const onClick = async (e) => {
      const th = e.target.closest("th[data-sort]");
      if (th) { recSort = { key: th.dataset.sort, dir: recSort.key === th.dataset.sort && recSort.dir === "desc" ? "asc" : "desc" }; return draw(); }
      const a = e.target.closest("[data-action]")?.dataset.action;
      if (a === "seed-reuse") {
        const verified = state.cards.filter((c) => c.verification?.status === "verified");
        if (!verified.length) return toast("Write knowledge cards first (Knowledge Library).", "amber");
        const n = await seedDemoReuse(verified, recordReuse);
        toast(`${n} synthetic reuse events recorded (labelled synthetic)`, "green");
      }
      if (a === "reset-game") { Object.assign(P, DEFAULT_PARAMS); draw(); }
      if (a === "toggle-all") { showAll = !showAll; draw(); }
    };
    el.addEventListener("input", onInput);
    el.addEventListener("change", onChange);
    el.addEventListener("click", onClick);
    return () => { unsub(); el.removeEventListener("input", onInput); el.removeEventListener("change", onChange); el.removeEventListener("click", onClick); };
  },
};

const slider = (attr, key, val, [label, min, max, step]) =>
  `<label class="field">${esc(label)}<div class="slider"><input type="range" id="${attr}-${key}" data-${attr}="${key}" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${esc(label)}"/><output>${val}</output></div></label>`;

function view() {
  return `${pageHead("Cooperative Intelligence", "Every plant benefits from shared knowledge, but contributing has costs: effort, confidentiality risk, competitive concerns. This workspace measures contributions and models the incentives, with every number computed from the data and parameters shown.")}
  ${contributionSection()}
  ${dilemmaSection()}
  ${repeatedSection()}
  ${assumptions()}`;
}

// ---------------- A + B: contribution scoring and ledger ----------------
function contributionSection() {
  if (!state.pool.length) return panel("Knowledge contribution ledger", emptyState("No shared incidents yet", "Load the demo network in Network Intelligence."));
  const rawSum = W.Q + W.N + W.V + W.R;
  const sumW = rawSum || 1;
  const w = { Q: W.Q / sumW, N: W.N / sumW, V: W.V / sumW, R: W.R / sumW };
  const rows = scoreRecords(state.pool, state.cards, state.reuse, w, { exemptFromDuplicates: isSynthetic });
  const led = ledger(rows, state.pool);
  const dups = rows.filter((r) => r.duplicateOf).length;
  const scored = rows.filter((r) => !r.duplicateOf);
  const cols = [
    { key: "id", label: "Incident", render: (r) => `<span class="mono">${esc(/^FP-/.test(r.id) ? r.id : "LIVE-" + r.id.slice(0, 5))}</span>` },
    { key: "site", label: "Site", render: (r) => esc(siteLabel(r.site)) },
    { key: "K", label: "K", align: "r", render: (r) => `<b>${num(r.K)}</b>` },
    { key: "Q", label: "Q", align: "r", render: (r) => pct(r.Q) },
    { key: "N", label: "N", align: "r", render: (r) => pct(r.N) },
    { key: "V", label: "V", align: "r", render: (r) => pct(r.V) },
    { key: "R", label: "R", align: "r", render: (r) => pct(r.R) },
    { key: "reasons", label: "Why", sortable: false, render: (r) => `<span class="small muted">${esc(r.reasons.join(" · "))}</span>` },
  ];
  const syntheticReuse = state.reuse.filter((e) => e.synthetic).length;
  return `<div class="grid g4">
      ${kpi("Scored contributions", num(scored.length), `${dups} duplicate${dups === 1 ? "" : "s"} rejected`)}
      ${kpi("Verified outcomes", num(scored.filter((r) => r.V >= 0.6).length), `${scored.filter((r) => r.V === 1).length} corroborated at another site`, "green")}
      ${kpi("Novel contributions", num(scored.filter((r) => r.N >= 0.5).length), "novelty ≥ 50%")}
      ${kpi("Reuse events", num(state.reuse.length), syntheticReuse ? `${syntheticReuse} synthetic demo events` : "recorded by operators", "blue")}
    </div>
    <div class="grid g2 mt2">
      ${panel("Contribution score", `${rawSum === 0 ? callout("amber", "All weights are zero, so every score is zero. Set at least one weight above zero.", "alert") : Math.abs(rawSum - 1) > 1e-9 ? `<p class="muted small">Slider weights sum to ${rawSum.toFixed(2)}; they are normalised to sum to 1 below.</p>` : ""}<div class="formula">K = 100 × (${w.Q.toFixed(2)}·Q + ${w.N.toFixed(2)}·N + ${w.V.toFixed(2)}·V + ${w.R.toFixed(2)}·R)</div>
        <div class="grid g2 mt">${["Q", "N", "V", "R"].map((k) => slider("w", k, W[k], [{ Q: "Q · evidence quality", N: "N · novelty", V: "V · verified outcome", R: "R · reuse by other sites" }[k], 0, 1, 0.05])).join("")}</div>
        <details class="inspector mt"><summary>How each component is computed</summary><ul class="small">
          <li><b>Q</b>: share of informative fields filled in (confirmed cause, trigger, symptoms, downtime, fix when resolved).</li>
          <li><b>N</b>: 1 − highest feature similarity to any earlier shared incident.</li>
          <li><b>V</b>: 1.0 if a verified fix is corroborated by the same fix verified at another site; 0.6 if only self-verified (self-confirmation is capped); 0.3 resolved without a verified fix; 0.2 cause confirmed but still open.</li>
          <li><b>R</b>: number of other sites that recorded reuse of a card citing this incident, capped at 3. Events from the contributor's own site do not count.</li>
          <li>Duplicates (same content, same site, within 10 minutes) earn nothing. Scores are recomputed from immutable shared records; no client submits credit values.</li>
          <li>Weights are adjustable assumptions, not validated coefficients. They are normalised to sum to 1.</li></ul></details>`, { sub: "Transparent and deterministic" })}
      ${panel("Site ledger", `${table([
        { key: "site", label: "Site", render: (s) => esc(siteLabel(s.site)) },
        { key: "incidents", label: "Incidents", align: "r" }, { key: "verified", label: "Verified", align: "r" }, { key: "novel", label: "Novel", align: "r" },
        { key: "reuse", label: "Reused by", align: "r", render: (s) => `${s.reuse} site${s.reuse === 1 ? "" : "s"}` }, { key: "duplicates", label: "Dupes", align: "r" },
        { key: "total", label: "Score", align: "r", render: (s) => `<b>${num(s.total)}</b>` },
        { key: "tier", label: "Tier", render: (s) => badge(s.tier.name, s.tier.min >= 800 ? "green" : s.tier.min >= 300 ? "blue" : "neutral") },
      ], led)}
        <p class="muted small mt">Tiers unlock non-critical analytics only: ${REWARD_TIERS.map((t) => `<b>${esc(t.name)}</b> (${t.min}+): ${esc(t.unlocks)}`).join("; ")}. Safety knowledge is never gated.</p>
        <div class="row mt">${btn("Record synthetic demo reuse events", { action: "seed-reuse", tone: "sm" })}<span class="muted small">Labelled synthetic; real events come from operators pressing “This helped”.</span></div>`, { sub: "Aggregated from scored contributions" })}
    </div>
    ${panel("Contribution ledger by incident", table(cols, sortRows(rows, cols, recSort.key, recSort.dir).slice(0, showAll ? 9999 : 12), { sortKey: recSort.key, sortDir: recSort.dir }) + (rows.length > 12 ? `<div class="row mt">${btn(showAll ? "Show top 12" : `Show all ${rows.length}`, { action: "toggle-all", tone: "sm" })}</div>` : ""), { sub: "Every score with the reasons it earned it", cls: "mt2" })}`;
}

// ---------------- C: one-shot dilemma ----------------
function dilemmaSection() {
  const m = payoffMatrix(P);
  const a = analyze(m);
  const cell = (r, c) => {
    const [x, y] = m[r][c];
    const ne = a.pure.includes(r + c);
    const brR = a.bestResponse[c].includes(r), brC = a.bestResponse[r].includes(c);
    return `<td class="${ne ? "ne" : ""}"><b class="${brR ? "br" : ""}">${fmt(x)}</b> , <b class="${brC ? "br" : ""}">${fmt(y)}</b>${ne ? `<div class="small" style="color:var(--green)">Nash equilibrium</div>` : ""}</td>`;
  };
  return panel("The sharing dilemma (one round, two plants)", `
    <div class="grid g2">
      <div>
        <p>A plant chooses to <b>contribute</b> knowledge or <b>withhold</b> it. If withholding pays more whatever the other plant does, every plant withholds and the network learns nothing, even though both would be better off sharing. That is the free-rider problem.</p>
        <div class="grid g2 mt">${Object.entries(PARAM_INFO).map(([k, info]) => slider("p", k, P[k], info)).join("")}</div>
        <div class="row mt">${btn("Reset parameters", { action: "reset-game", tone: "sm" })}</div>
      </div>
      <div>
        <table class="matrix" aria-label="Payoff matrix"><thead><tr><th>Plant A ↓ / Plant B →</th><th>B contributes</th><th>B withholds</th></tr></thead>
          <tbody><tr><th>A contributes</th>${cell("C", "C")}${cell("C", "D")}</tr><tr><th>A withholds</th>${cell("D", "C")}${cell("D", "D")}</tr></tbody></table>
        <p class="muted small mt">Payoffs (A, B). Blue = best response. Green = Nash equilibrium.</p>
        <dl class="kv mt">
          <dt>Game type</dt><dd>${badge(a.type, a.type.startsWith("Prisoner") || a.type.startsWith("Deadlock") ? "red" : a.type.startsWith("Harmony") ? "green" : "amber")}</dd>
          <dt>Dominant strategy</dt><dd>${a.dominant ? `${a.dominant.action === "C" ? "Contribute" : "Withhold"} (${a.dominant.kind})` : "None: the best choice depends on the other plant"}</dd>
          <dt>Pure equilibria</dt><dd>${a.pure.length ? a.pure.map((x) => ({ CC: "both contribute", CD: "A contributes, B withholds", DC: "A withholds, B contributes", DD: "both withhold" }[x])).join("; ") : "none"}</dd>
          <dt>Mixed equilibrium</dt><dd>${a.mixed ? `each contributes with probability ${pct(a.mixed.pC)}` : "none"}</dd>
          <dt>Most efficient outcome</dt><dd>${{ CC: "both contribute", CD: "one contributes", DD: "both withhold" }[a.efficient]} (total ${fmt(a.welfare[a.efficient])})</dd>
        </dl>
        ${minIncentiveBlock(P, a)}
        ${a.pure.includes("CC") ? "" : a.efficient === "CC" ? callout("amber", "Both plants would be better off sharing, but no plant has a reason to share on its own. Raise the incentive or lower the confidentiality risk to see when this changes.", "alert") : ""}
      </div>
    </div>
    <details class="inspector mt"><summary>The payoff formulas</summary><div class="formula">
      both contribute: V − c − r + s + b + k = ${fmt(a.R)}<br>contribute alone: −c − r + s = ${fmt(a.S)}<br>free-ride: V·(1 − g) + f = ${fmt(a.T)}<br>both withhold: 0<br><br>Payoffs include the incentive s a plant receives. The incentive is a transfer paid by whoever funds the programme, so it is subtracted again when net social welfare is reported below.</div></details>`, { cls: "mt2", sub: "Computed from the parameters; no conclusion is hard-coded" });
}

function minIncentiveBlock(p, a) {
  const m = minIncentive(p);
  const fr = a.T > a.R;
  const line = (cond, txt) => `<li>${cond ? "✓" : "✗"} ${txt}</li>`;
  return `<div class="mt"><b class="small">Minimum incentive for contributing to dominate</b>
    <div class="formula small">s ≥ max(c + r, f + c + r − b − k − V·g) = max(${fmt(m.whenOtherWithholds)}, ${fmt(m.whenOtherContributes)}) = <b>${fmt(m.threshold)}</b></div>
    <ul class="small plain">
      ${line(p.s >= m.threshold, `Weakly dominant needs s ≥ ${fmt(m.threshold)}; current s = ${fmt(p.s)}`)}
      ${line(p.s > m.threshold, `Strictly dominant needs s &gt; ${fmt(m.threshold)}`)}
    </ul>
    ${fr ? callout("amber", `Free-riding vulnerability: when the other plant contributes, withholding pays ${fmt(a.T)} against ${fmt(a.R)} for contributing.`, "alert") : ""}</div>`;
}

// ---------------- D–F: repeated game ----------------
const SC_COLORS = { baseline: "var(--muted)", privacy: "var(--c3)", incentives: "var(--c5)", combined: "var(--c1)" };
function repeatedSection() {
  const strategies = Object.entries(G.mix).flatMap(([s, n]) => Array(n).fill(s));
  if (strategies.length < 2) return panel("Repeated game", callout("amber", "Add at least two plants to the strategy mix.", "alert"), { cls: "mt2" });
  const opts = { plants: strategies.length, rounds: G.rounds, strategies, params: P, delta: G.delta, noise: G.noise, theta: G.theta, seed: G.seed };
  const mech = { incentive: G.incentive, privacyReduction: G.privacyReduction, gating: G.gating };
  const sc = compareScenarios(opts, mech);
  const ms = multiSeed(opts, mech, 20);
  const b = sc.baseline.sim, s = sc.combined.sim;
  const sweep = [0, 0.2, 0.4, 0.6, 0.8, 1].map((pr) => compareScenarios(opts, { ...mech, privacyReduction: pr }).combined.sim.totals.cooperationRate);
  const best = Object.entries(s.byStrategy).sort((x, y) => y[1] - x[1])[0];
  const stratNames = [...new Set(strategies)];
  const keys = Object.keys(SCENARIO_LABELS);
  const scRows = keys.map((k) => {
    const t = sc[k].sim.totals, fr = freeRiding(sc[k].matrix, sc[k].sim);
    return { k, t, fr, ms: ms[k], type: sc[k].matrix.type };
  });
  const scTable = `<div class="table-wrap"><table class="tbl sticky"><thead><tr><th>Scenario</th><th>One-shot game</th><th class="r">Cooperation (seed ${G.seed})</th><th class="r">Cooperation, 20 seeds (mean ± SD)</th><th class="r">Participant utility</th><th class="r">Incentive cost</th><th class="r">Net social welfare</th><th class="r">Net welfare, 20 seeds</th><th>Free-riding</th></tr></thead><tbody>
    ${scRows.map(({ k, t, fr, ms: m, type }) => `<tr><td><b>${esc(SCENARIO_LABELS[k])}</b></td><td>${badge(type, type.startsWith("Harmony") ? "green" : type.startsWith("Prisoner") || type.startsWith("Deadlock") ? "red" : "amber")}</td>
      <td class="r">${pct(t.cooperationRate)}</td><td class="r">${pct(m.meanCoop)} ± ${(m.sdCoop * 100).toFixed(1)} pts</td>
      <td class="r">${num(t.participantUtility)}</td><td class="r">${num(t.incentiveCost)}</td><td class="r"><b>${num(t.netSocialWelfare)}</b></td>
      <td class="r">${num(m.meanNetWelfare)} ± ${num(m.sdNetWelfare)}</td>
      <td>${fr.simulated ? badge("withholding earns most", "red") : fr.oneShot ? badge("one-shot vulnerable", "amber") : badge("not profitable", "green")}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="muted small mt">Participant utility includes incentives received. Incentive cost is what a programme sponsor pays (s per contribution). Net social welfare = participant utility − incentive cost, so an incentive only raises welfare if it changes behaviour. “Withholding earns most” means always-withhold plants had the highest average utility in the simulation; “one-shot vulnerable” means withholding beats contributing when the other plant contributes.</p>`;
  return panel("Repeated game: four mechanism scenarios", `
    <div class="grid g3">
      <div class="stack">
        <b class="small">Strategy mix (${strategies.length} plants)</b>
        ${Object.keys(STRATEGIES).map((k) => `<label class="field">${esc(STRATEGIES[k])}<input type="number" min="0" max="10" data-mix="${k}" value="${G.mix[k]}"/></label>`).join("")}
      </div>
      <div class="stack">
        <b class="small">Simulation settings</b>
        ${slider("g", "rounds", G.rounds, ["Rounds", 5, 100, 1])}
        ${slider("g", "delta", G.delta, ["Discount factor δ", 0.5, 1, 0.01])}
        ${slider("g", "noise", G.noise, ["Decision noise ε", 0, 0.2, 0.01])}
        ${slider("g", "theta", G.theta, ["Conditional cooperator threshold θ", 0, 1, 0.05])}
        <label class="field">Random seed<input type="number" data-g="seed" value="${G.seed}"/></label>
      </div>
      <div class="stack">
        <b class="small">Mechanism levers</b>
        ${slider("g", "incentive", G.incentive, ["Contribution incentive s", 0, 10, 0.5])}
        ${slider("g", "privacyReduction", G.privacyReduction, ["Assumed risk reduction from fingerprint filter", 0, 1, 0.05])}
        ${slider("g", "gating", G.gating, ["Value reserved for contributors (non-critical analytics)", 0, 0.9, 0.05])}
        ${callout("neutral", "Baseline: s = 0, g = 0, full risk r. Privacy only: risk × (1 − reduction). Incentives only: incentive s and reserved share g. Combined: both. The incentive and reserved share in the one-round panel above are ignored here. Safety knowledge is never reserved. All levers are scenario assumptions.", "info")}
      </div>
    </div>
    <div class="mt2">${scTable}</div>
    <div class="grid g4 mt2">
      ${kpi("Cooperation rate", `${pct(b.totals.cooperationRate)} → ${pct(s.totals.cooperationRate)}`, "baseline → combined", s.totals.cooperationRate > b.totals.cooperationRate ? "green" : "")}
      ${kpi("Discounted net welfare", `${num(b.totals.discountedNetWelfare)} → ${num(s.totals.discountedNetWelfare)}`, "incentive cost subtracted")}
      ${kpi("Free-riding rate", `${pct(b.totals.freeRideRate)} → ${pct(s.totals.freeRideRate)}`, "withholding while others share")}
      ${kpi("Utility spread (SD)", `${num(b.totals.utilitySpread.sd)} → ${num(s.totals.utilitySpread.sd)}`, `contribution Gini ${b.totals.contributionGini.toFixed(2)} → ${s.totals.contributionGini.toFixed(2)}`)}
    </div>
    <p class="muted small">Utilities can be negative, so inequality in utility is reported as standard deviation and range (combined: ${num(s.totals.utilitySpread.min)} to ${num(s.totals.utilitySpread.max)}), not as a Gini coefficient. Gini is used only for contribution counts, which are never negative.</p>
    <div class="grid g2 mt2">
      <div><b class="small">Cooperation rate over time</b>${line(keys.map((k) => ({ name: SCENARIO_LABELS[k], values: sc[k].sim.series.coop, color: SC_COLORS[k], dashed: k === "baseline" })), { yMax: 1, yFormat: (v) => Math.round(v * 100) + "%", xLabel: "round" })}</div>
      <div><b class="small">Knowledge stock (contributions with 5% decay per round)</b>${line(keys.map((k) => ({ name: SCENARIO_LABELS[k], values: sc[k].sim.series.stock, color: SC_COLORS[k], dashed: k === "baseline" })), { xLabel: "round" })}</div>
      <div><b class="small">Average cumulative utility by strategy (combined)</b>
        ${best[0] === "always_d" ? callout("amber", "Free-riding still pays most under these settings: withholders keep enjoying everyone else's knowledge. Raise the value reserved for contributors or the incentive to see when contributing becomes the better strategy.", "alert") : callout("green", `Best-performing strategy under the combined mechanism: <b>${esc(STRATEGIES[best[0]])}</b>. Free-riders still receive safety knowledge, but not the reserved analytics.`, "check")}${hbar(stratNames.map((k, i) => ({ label: STRATEGIES[k], value: Math.max(0, s.byStrategy[k]), note: `${num(s.byStrategy[k])} · baseline ${num(b.byStrategy[k])}`, color: `var(--c${(i % 6) + 1})` })), { labelW: 170 })}</div>
      <div><b class="small">Privacy-risk sensitivity (combined mechanism)</b>${line([{ name: "Cooperation rate", values: sweep, color: "var(--c5)" }], { yMax: 1, yFormat: (v) => Math.round(v * 100) + "%", xLabel: "assumed risk reduction 0% → 100%" })}</div>
    </div>`, { cls: "mt2", sub: "Seeded and reproducible. Every number is recomputed from the settings above." });
}

function assumptions() {
  return panel("Model assumptions and limitations", `<ul class="small">
    <li>Payoffs are stylised utility units for exploration, not money. Parameters are assumptions you can change, not estimates from data.</li>
    <li>In the multi-plant game each plant's benefit grows with the share of other plants contributing. Tit-for-tat contributes when at least half of the others contributed last round (with two plants it mirrors the other plant exactly); conditional cooperators use threshold θ; incentive-responsive plants contribute when contributing paid at least as much as withholding last round.</li>
    <li>Net social welfare subtracts the incentive paid, because an incentive is a transfer: it moves value from the sponsor to contributors and creates value only by changing behaviour. Who funds it is outside the model.</li>
    <li>The reduction in confidentiality risk from deterministic fingerprints is a scenario assumption. ShiftSense reduces what is shared, but cannot quantify how plants perceive the remaining risk.</li>
    <li>Contribution scores rely on site tokens, which are self-asserted under anonymous demo sign-in. A production network needs verified organisation membership to prevent one company posing as several sites.</li>
    <li>No tokens, cryptocurrency or tradable credits are involved. Rewards only unlock non-critical analytics, and safety knowledge is always available to everyone.</li></ul>`, { cls: "mt2" });
}

const fmt = (x) => (Math.round(x * 10) / 10).toString();
