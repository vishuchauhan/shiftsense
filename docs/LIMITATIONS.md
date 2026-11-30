# Known limitations

- **Prototype, not validated enterprise software.** Demonstration quality; no independent security or reliability audit.
- **Identity:** anonymous Firebase Auth for the demo. Site tokens are self-asserted. Production needs organisation membership, verified sites and reviewer roles.
- **Pseudonymized, not anonymous:** fingerprints carry a stable site token.
- **Server-side validation:** rules check every fingerprint value against the vocabulary. Card text and statistics are written by clients and only structurally checked; production should generate cards server-side.
- **Contribution scores:** computed on each client from immutable records, not by a server-authoritative ledger (that would require Cloud Functions on a paid plan).
- **Card review:** rules bind a review to the reviewer's uid and card version, but under anonymous sign-in any signed-in user can review. Stale cards (family changed since generation) are shown as out of date and their approval is not displayed as current.
- **On-device performance:** on CPU-only hardware, extraction takes roughly 10–20 s per note. Speed is not the claimed benefit.
- **Verifier is conservative:** some correctly confirmed causes are reset to "unknown" when the note lacks an explicit confirmation phrase.
- **Economics and game theory:** scenario tools built on stated assumptions, not forecasts or measured savings.
- **Android:** not included in this submission.
- **Raw-note audit and outbound guard:** both observe the current browser tab only. The guard matches verbatim text (40+ characters) and canary tokens, not paraphrases.
- **Local storage:** private notes are stored unencrypted in localStorage; any same-origin script or extension can read them.
- **Similarity:** on the harder evaluation set, feature similarity has high recall but about 0.5 match precision. It cannot separate mechanisms that share a machine and trigger. Matches are labelled as feature similarity, not proof of cause.
- **Benchmarks:** results are measurements from one browser session on small, single-annotator datasets.
