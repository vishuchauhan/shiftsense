# Privacy threat model

## Assets
Raw shift notes (names, machine IDs, production volumes, exact downtime), plant identity, cost assumptions.

## Trust boundaries
1. **Device ↔ cloud.** Only fingerprints, reuse events and knowledge cards cross.
2. **Model ↔ code.** Model output is untrusted until code verifies it.
3. **Network ↔ UI.** Shared records and generated text are untrusted. Values are validated against the vocabulary (`isValidShared`) and HTML-escaped.

## Threats and controls

| Threat | Control | Evidence |
|---|---|---|
| Raw note sent to the cloud | Private tasks are `ONLY_ON_DEVICE` with no fallback; the policy table is the single source | Suite: routing test; audit counts violations from real calls |
| Note text leaks through any request (bug, SDK, telemetry) | Outbound guard (`src/netguard.js`) wraps fetch, XHR and sendBeacon before Firebase loads; a body containing 40+ consecutive characters of a stored private note, or a canary token, is blocked | Suite: guard tests; Privacy Center counters and canary self-test |
| Model copies names or IDs into fields | Fingerprints contain only allowlisted enum values; validator rejects unknown fields and values | Suite: 7 planted secrets, 0 in fingerprint; benchmark leakage metric |
| Prompt injection in a note | Note treated as data in prompts; output constrained to enums; routing is static code | Suite: injection test |
| Invented root cause or fix | Verifier resets unconfirmed causes and fixes | Suite + benchmark "unsupported causes" raw vs checked |
| Fabricated citations in cards | L1 citation check against the pattern's IDs | Suite; Knowledge Library L1 badges |
| Unsupported claims in card text | L2 checks causes and fixes named in the summary against data | Suite; L2 badges |
| AI advice for safety incidents | Safety mode: no evidence ranking, no AI | Suite |
| Record tampering | Fingerprints and reuse events are create-only and owner-bound; every fingerprint value is checked against the vocabulary in the rules | `firestore.rules` (generated), `tests/rules.test.mjs` |
| Forged or stale card approval | Review updates may change only review fields, bound to the reviewer's uid and the card version; regeneration resets review. The app hides approval when the family changed since generation. | `firestore.rules`, `src/freshness.js`, suite |
| Duplicate credit | Reuse ID is `card__site` and create-only; content-key duplicate window | Suite |
| Cost data leakage | Economics settings stay in localStorage only | Code review |
| Abuse of AI Logic quota | App Check (Fraud Defense); debug tokens only on localhost, never committed | `.gitignore`, `.env.example` |

## Residual risks
- Pseudonymity, not anonymity: the site token links a site's incidents; rare equipment could be recognisable.
- Anonymous auth: site tokens are self-asserted, so one actor could pose as several sites.
- Under anonymous auth any signed-in user can act as a reviewer, and card text is written by clients. Production needs a reviewer role (custom claim) and server-side card generation.
- localStorage is unencrypted and readable by any script on the same origin and by browser extensions. Private notes, drafts, settings and logs live there. Mitigations for production: managed browser profiles, a strict Content-Security-Policy, no third-party scripts, and encrypted storage.
- The outbound guard detects verbatim note text in this tab only. It cannot see paraphrases, short identifiers on their own, streamed bodies (counted as unscanned), or other clients.
- App Check: the app can show that a token was obtained. Whether enforcement is on can only be confirmed in the Firebase console.
