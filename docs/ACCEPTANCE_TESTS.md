# Acceptance tests (Chrome desktop)

The Evaluation Lab records these results with the time and Chrome version. Automated checks call the real models and read the inference source that Firebase AI Logic reports. Manual checks are ticked by the tester and are shown as "confirmed by tester", never as measured.

## Automated hybrid checks (Evaluation Lab → Hybrid acceptance tests)

| Check | Mode | Pass condition |
|---|---|---|
| Private extraction | ONLY_ON_DEVICE | SDK reports `ON_DEVICE` |
| Benchmark extraction of a fictional note | ONLY_IN_CLOUD | SDK reports `IN_CLOUD` |
| Family summary from fingerprints | PREFER_ON_DEVICE | Runs on-device when the model is ready, otherwise in the cloud (allowed, because the input is fingerprints only). The reported source is recorded. |
| Private task without the model | ONLY_ON_DEVICE | The call is refused and no `IN_CLOUD` call is logged for a private note |

To exercise fail-closed and PREFER_ON_DEVICE fallback, use a Chrome profile or machine **without** Gemini Nano. For example, a fresh profile where the model has not been downloaded, with the network on. Expected results:
- the model chip shows "Not supported" or "Available to download";
- the private-task check passes as refused;
- the family summary runs `IN_CLOUD`.

## Offline and sync (manual)

Use Chrome DevTools → Network → Offline, or switch Wi-Fi off.

1. **Open offline.** Load the app online once. Go offline and refresh. The app opens; shared data and knowledge cards are read from the offline cache (the sync chip shows "Cached copy").
2. **Infer offline.** Structure a note on-device. Privacy Center → Inference history shows the call with Network = offline.
3. **Queue offline.** Approve and share. The status shows "Queued offline".
4. **Restart.** Quit Chrome completely and reopen while still offline. The private note, draft and queued fingerprint are still there.
5. **Reconnect.** Go online. The queued fingerprint syncs. Firestore console shows exactly one document for it.
6. **Sync idempotency.** Reload while a write is syncing, or trigger the share again. There is still one document: IDs are generated on the client before writing, and rules forbid updates.
7. **Duplicate credit (separate mechanism).** Share the same content from the same site twice within 10 minutes. Cooperative Intelligence flags the second one as a duplicate with zero score. This is contribution scoring, not sync: both documents may exist, but only one earns credit.

## Privacy checks (manual and automated)

- **Privacy Center → Run canary self-test.** A request containing a planted canary token must be blocked before it is sent.
- After using the app normally (structure notes, share, write cards), "Private-note matches blocked" should stay at 0. A non-zero count means something tried to send note text and was stopped. Investigate it.
- Outbound payload inspector: each knowledge-card request contains only allowlisted fingerprint fields.
- Optional, with DevTools → Network: filter `firestore.googleapis.com` and `firebasevertexai.googleapis.com` (or `generativelanguage`). Search request payloads for a distinctive word from your private note. Expected: no results.

## Production build (manual)

```bash
npm run build
npm run preview      # http://localhost:4173
```

Check:
- the compiled app loads without console errors;
- the service worker registers (DevTools → Application → Service workers);
- after one online load, the app opens offline;
- the manifest is detected (DevTools → Application → Manifest).

The App Check debug token is only used on localhost. On `vite preview` (localhost) it still applies. On a deployed domain, reCAPTCHA Enterprise is used and the domain must be on the key's allowlist.

## Rules (manual, after publishing)

```bash
npm run rules        # regenerates firestore.rules from shared/vocabulary.json
```

Publish in the Firebase console, or with `firebase deploy --only firestore:rules`. Both change production settings, so do it yourself. Then confirm in the Rules Playground:
- a fingerprint create with `equipment_type: "spaceship"` is denied;
- a card update that changes `title` together with `review_status` is denied;
- a review update with `reviewed_version` different from the stored version is denied.
