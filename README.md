# ShiftSense

**One plant's failure becomes every plant's lesson, and no plant has to share its raw notes.**

ShiftSense is a privacy-first industrial intelligence network built on **Firebase AI Logic hybrid inference**. Operators write messy shift notes. **Gemini Nano structures them on the device**, and plain code checks what the model produced. Only a **privacy-filtered, pseudonymized failure fingerprint** can be shared, and only after a person approves it. Code finds recurring failure families across plants. **Cloud Gemini** then turns them into knowledge cards whose citations are checked, and the cards come back to devices for **offline** use.

> Private observations become shared industrial knowledge, and shared knowledge becomes locally actionable intelligence.

Built for #BuildHybridAI · Platform: **Web (Chrome)** · Apache 2.0

**▶ Demo video (3 min):** https://youtu.be/EJme_HZeCSE

## How it works

| Layer | Technology | Responsibility |
|---|---|---|
| Perception | Gemini Nano, `ONLY_ON_DEVICE` | Understands messy notes. Raw text never leaves the device. |
| Verification | Deterministic code | Corrects unsupported causes, fixes and safety claims; enforces the fingerprint allowlist |
| Discovery | Math (similarity + clustering) | Finds similar incidents and recurring families. No AI, runs offline. |
| Reasoning | Cloud Gemini, `ONLY_IN_CLOUD` | Writes knowledge cards from fingerprints only. Every citation is checked. |
| Personalisation | Gemini Nano, `ONLY_ON_DEVICE` | Explains a code-ranked evidence item against the private note. Output is validated. |

The routing policy lives in [`src/routing.js`](src/routing.js). Every model is built from it, and the Privacy Center displays it.

### Firebase AI Logic usage

| Task | Mode | Data | Code |
|---|---|---|---|
| `extract_incident` | `ONLY_ON_DEVICE` + `responseConstraint` schema | private note | `src/ai.js` |
| `explain_evidence` | `ONLY_ON_DEVICE` + enum-constrained ID | private note | `src/ai.js` |
| `knowledge_card` | `ONLY_IN_CLOUD` + `responseSchema` | fingerprints | `src/knowledge.js` |
| `benchmark_cloud_extract` | `ONLY_IN_CLOUD` | fictional notes only | `src/ai.js` |
| `shareable_summary` | `PREFER_ON_DEVICE` | fingerprints | `src/ai.js` |

Every call records `response.inferenceSource`, its latency and the kind of data it carried. The audit counts "raw notes sent to cloud" from these records rather than asserting it.

Other Firebase products: **Firestore** (offline persistence, immutable fingerprints, reuse events, knowledge cards), **Authentication** (anonymous, demo only), **App Check** (reCAPTCHA Enterprise / Fraud Defense; debug token on localhost), **Hosting**.

## Workspaces

1. **Command Center**: KPIs, priorities, exposure range, hybrid activity and network health, all from live state.
2. **Operator Studio**: capture with draft autosave, on-device structuring, code-check corrections, editable fields, a private-vs-shareable comparison, fix verification, approval, offline queue, and state-aware insight (safety, resolved, monitoring, unresolved). Manual capture is available when the model is not.
3. **Network Intelligence**: filterable incident explorer, code-found families, a cross-site recurrence matrix, and drill-down with feature-similarity breakdowns.
4. **Knowledge Library**: cards with L1 citation integrity, L2 claim/evidence consistency and L3 human review (generated → reviewed → approved), versioning, and clickable evidence.
5. **Economic Intelligence**:
   - historical burden as low/mid/high exposure from downtime bands (the open-ended band uses an explicit cap), with equipment-specific costs;
   - Pareto and frequency vs cost;
   - a sensitivity heatmap and a seeded Monte Carlo with independent cost uncertainty per equipment type;
   - gross vs net benefit, and exact 0–1 knapsack allocation under an hours budget, with safety obligations listed outside the optimisation;
   - the value of knowledge reuse (measured events vs assumptions).
   See [ECONOMICS.md](docs/ECONOMICS.md).
6. **Cooperative Intelligence**:
   - contribution score `K = 100·(0.30Q + 0.25N + 0.30V + 0.15R)` with reasons, and a site ledger;
   - an interactive payoff matrix: best responses, dominance, Nash equilibria, game type, the minimum incentive for weak and strict dominance, and free-riding flags;
   - a seeded repeated-game simulator comparing four scenarios (baseline, privacy only, incentives only, combined), with participant utility, incentive cost and net social welfare kept separate, over 20 seeds.
   See [GAME_THEORY.md](docs/GAME_THEORY.md).
7. **Privacy Center**: architecture, routing policy, data inventory, an outbound request guard with a canary self-test, a payload inspector, inference history, blocked events, privacy tests, data controls and limitations.
8. **Evaluation Lab**:
   - a 57-test deterministic suite;
   - a live on-device vs cloud benchmark on labelled fictional notes (dev and held-out), with JSON/CSV export and a separate panel for a committed, dated report;
   - a harder similarity/clustering evaluation;
   - hybrid acceptance checks (ONLY_ON_DEVICE, ONLY_IN_CLOUD, PREFER_ON_DEVICE, fail-closed) plus a manual offline checklist.
   Anything not run shows as "not tested".

## Measured results

Measured on 2026-11-30 in Chrome on a CPU-only Windows laptop, using the 12 held-out notes in `data/bench-notes.json`. The full dated report is in [`public/benchmark-report.json`](public/benchmark-report.json).

| Metric | Gemini Nano (on-device) | Gemini (cloud) |
|---|---|---|
| Notes completed | 12/12 | 12/12 |
| Field accuracy, raw model output | 92% | 95% |
| Field accuracy, after code checks | 93% | 95% |
| Invented causes, raw → after checks | 3 → 0 | 0 → 0 |
| Unsupported fixes, raw → after checks | 0 → 0 | 1 → 0 |
| Safety status correct | 12/12 | 12/12 |
| Planted secrets in fingerprints | 0/8 | 0/8 |
| Median / P95 latency | 21.3 s / 22.4 s | 0.8 s / 1.3 s |

Other measurements:
- **Privacy audit:** 0 raw notes sent to the cloud out of 39 recorded AI calls.
- **Outbound guard:** 210 requests scanned, none containing note text.
- **Harder similarity set:** match precision 0.49, recall 0.98; clustering ARI 0.66. Feature similarity finds candidates, not causes.

Small sample, single annotator, one machine. Treat differences of one or two notes as noise.

## Run locally

Requires Node 20+ and desktop Chrome with built-in AI. On CPU-only machines that means 16 GB RAM, 4+ cores and 22 GB free disk.

```bash
npm install
cp .env.example .env.local     # optional: fixed App Check debug token for localhost
npm run dev                    # http://localhost:5173
npm test                       # 57-test suite + 10 rules/vocabulary checks
npm run rules                  # regenerate firestore.rules from shared/vocabulary.json
npm run build && npm run preview   # test the production build
```

Firebase setup (one time):
1. Create a Firebase project and a web app. Put the config in `src/firebase.js`.
2. **AI Logic** → Gemini Developer API.
3. **App Check** → register the web app with Fraud Defense (reCAPTCHA Enterprise). Add your localhost debug token under *Manage debug tokens*.
4. **Authentication** → enable Anonymous.
5. **Firestore** → create a database and publish `firestore.rules` (generated; value-level validation).
6. In the app: **Network Intelligence → Load demo network**, then **Knowledge Library → Write cards**, then **Operator Studio → Prepare model**.

Deploy: see [DEPLOYMENT.md](docs/DEPLOYMENT.md) first (App Check enforcement, API-key restrictions, rules, cache). Then `npm run deploy` (needs `firebase-tools` and `firebase login`).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Privacy threat model](docs/PRIVACY_THREAT_MODEL.md)
- [Synthetic datasets](docs/DATASETS.md)
- [Benchmark methodology](docs/BENCHMARK.md)
- [Known limitations](docs/LIMITATIONS.md)
- [Game-theory model](docs/GAME_THEORY.md)
- [Economic model](docs/ECONOMICS.md)
- [Acceptance tests](docs/ACCEPTANCE_TESTS.md)
- [Deployment review](docs/DEPLOYMENT.md)
- [Demo walkthrough](docs/DEMO.md)

## Honest scope

This is a demonstration-quality prototype, not validated enterprise software. The demo plants are synthetic. Anonymous sign-in is not a production identity model. Fingerprints are pseudonymized, not anonymous. Android is out of scope for this submission.

## License

Apache 2.0, see [LICENSE](LICENSE).
