# Deployment review

Nothing here has been deployed by the assistant. Every step below changes cloud settings or may create billable usage, so it is for the project owner to run.

## Hosting (`firebase.json`)

- Serves `dist/` with a rewrite of every path to `/index.html` (hash router, so deep links work).
- `index.html`, `sw.js`, `manifest.webmanifest` and `benchmark-report.json` are `no-cache`, so a new release is picked up on the next load.
- `/assets/**` (content-hashed by Vite) is cached for one year as immutable.
- Security headers on every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.
- No Content-Security-Policy yet. Firebase Auth, App Check (reCAPTCHA Enterprise) and AI Logic need several Google origins. A CSP should be added and tested on a staging channel (`firebase hosting:channel:deploy staging`) before production.

## Service worker cache invalidation

- `public/sw.js` is network-first for same-origin GETs and falls back to the cache offline.
- `CACHE_VERSION` (currently `v4`) is bumped whenever caching behaviour changes. On activate, old `shiftsense-shell-*` caches are deleted.
- Because the worker is network-first and `index.html` is `no-cache`, online users always get the latest build. Offline users get the last build they loaded.
- Firebase traffic is not cached by the worker. The Firestore SDK keeps its own IndexedDB cache.

## App Check

- `ReCaptchaEnterpriseProvider` with the site key in `src/firebase.js`. The debug token is only set on `localhost` / `127.0.0.1`, from `VITE_APPCHECK_DEBUG_TOKEN` in `.env.local` (git-ignored).
- Before deploying:
  1. Add the hosting domains (`<project>.web.app`, `<project>.firebaseapp.com`, any custom domain) to the reCAPTCHA key.
  2. Watch App Check metrics for verified versus unverified requests.
  3. Only then switch **enforcement** on for AI Logic and Firestore.
- The Privacy Center shows "token obtained", not "enforced". Enforcement can only be confirmed in the console.

## Firestore rules

- `firestore.rules` is generated from `shared/vocabulary.json` by `npm run rules`. A Node test fails if the two drift apart.
- Rules enforce:
  - fingerprints are create-only and owner-bound, with every field value checked against the vocabulary;
  - knowledge-card creates and regenerations reset review to `generated` and bump the version by one;
  - review updates may change only review fields, bound to the reviewer's uid and the reviewed version;
  - reuse events are create-only, one per card and site.
- Not enforced: who may review (any signed-in user under anonymous auth). Card text is also written by clients; production should generate cards in a Cloud Function.

## Environment configuration

- `src/firebase.js` holds the public web config. The web API key is public by design. Restrict it in Google Cloud Console → Credentials to your HTTP referrers and to the APIs used (Firebase, Identity Toolkit, Firestore, Firebase AI Logic / Generative Language, App Check, reCAPTCHA Enterprise).
- `.env.local` holds the local App Check debug token. Never commit it. `.env.example` documents the variable.
- No service-account keys or server secrets are used by the web app.

## Deploy (owner only)

```bash
npm test && npm run build
firebase deploy --only firestore:rules     # changes production rules
firebase deploy --only hosting             # publishes the site
```

The Gemini Developer API free tier has quotas. Check them, and the billing plan, before sharing a public link.
