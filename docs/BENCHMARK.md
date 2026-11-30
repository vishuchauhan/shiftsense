# Benchmark methodology

## Deterministic suite (`npm test`, Evaluation Lab)
57 tests over the code around the models, plus 10 Node-only tests that check `firestore.rules` against the vocabulary. They cover:
- schema validation, leakage, routing policy, hallucination correction, safety states and prompt injection;
- similarity precision/recall on the demo network (990 pairs), cluster recovery, the harder similarity set, citation integrity and claim consistency;
- card freshness and approval invalidation, the outbound guard, duplicates and statistics;
- economics (exact knapsack against brute force, safety obligations, seeded Monte Carlo) and game theory (minimum incentive, welfare accounting, signed-safe inequality, scenarios, multi-seed).

The same suite runs in Node and in the browser.

## Live model benchmark (Evaluation Lab)
- The same notes, schema and code checks are used for both runs. Only the model location differs: Gemini Nano (`ONLY_ON_DEVICE`) vs cloud Gemini (`ONLY_IN_CLOUD`, fictional notes only, logged as `synthetic_note`).
- Per note it records: field accuracy (exact match per enum field, Jaccard for symptoms, ±10% for downtime) before and after code checks; unsupported causes and fixes; safety-status correctness; planted secrets found in the fingerprint; latency.
- Aggregates: median and P95 latency (warm-up excluded and reported separately), completion rate, and offline completion when run with the network off.
- Results are stored locally with a timestamp and sample size. Nothing is shown until measured.
- **Export JSON / CSV** downloads a dated report (per-note scores, no note text).
- **Saved report.** Saving the JSON as `public/benchmark-report.json` and committing it makes it appear in the Evaluation Lab as committed evidence, separately from session measurements. No such file is included until real runs have been made.

## Harder similarity evaluation (`data/similarity-eval.json`)
31 fictional incidents in 8 mechanism families. 12 are hard cases:
- families that share machine and trigger but differ in mechanism;
- under-reported symptoms;
- missing or differently worded triggers.

The set was written after the weights and thresholds were fixed, and is not used to tune them. It reports pairwise match precision/recall/F1 at the 0.60 match threshold, and clustering purity, adjusted Rand index and pair F1 at 0.65.

Current result: match precision 0.49, recall 0.98; clustering ARI 0.66, purity 87%. Feature similarity finds candidates but cannot separate such mechanisms, which is why matches are never presented as causes.

## Verifier conservatism
The Evaluation Lab also feeds the *labelled* answers through the code checks. In the held-out set, two correct causes are reset to "unknown" because the note lacks a confirmation phrase. This is a deliberate trade-off (under-claim rather than invent). The rules were not tuned to these held-out cases.

## Limitations
- Small sample (12 held-out notes); differences of one or two notes are noise.
- Single annotator; synthetic notes are cleaner than real shift logs.
- Latency depends on hardware. On a CPU-only laptop, on-device inference is slower than the cloud.
- Cloud fallback on an unsupported device is tested only through the acceptance checks in a Chrome profile without Gemini Nano (see ACCEPTANCE_TESTS.md). Android is out of scope.

## Reproduce
```bash
npm test
npm run dev   # then Evaluation Lab → Run on-device benchmark / Run cloud benchmark
```
