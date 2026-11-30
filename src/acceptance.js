// Hybrid acceptance tests. Automated checks call the real models through Firebase AI Logic and read the
// inference source the SDK reports. Manual checks (offline, restart, reconnect) are ticked by the tester;
// they are stored and shown as "confirmed by tester", never as measured.
import { extractIncident, extractSyntheticInCloud, summarizeFamily, loadTelemetry } from "./ai.js";
import { POLICY } from "./routing.js";
import { cloudPayload } from "./payload.js";

const KEY = "ss_acceptance";
export const loadAcceptance = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { auto: {}, manual: {} }; } catch { return { auto: {}, manual: {} }; } };
const save = (a) => localStorage.setItem(KEY, JSON.stringify(a));
export function clearAcceptance() { localStorage.removeItem(KEY); }

const SAMPLE = "Conveyor 2 jammed at startup, belt looked loose. Cleared jam, 12 minutes lost. Not resolved.";
const lastSource = (task) => loadTelemetry().filter((e) => e.task === task).pop()?.source || null;

export const AUTO_TESTS = {
  only_on_device: {
    title: "ONLY_ON_DEVICE: private extraction runs locally",
    mode: POLICY.extract_incident.mode,
    async run({ modelReady }) {
      if (!modelReady) return { status: "skipped", detail: "Prepare Gemini Nano first (Operator Studio)." };
      await extractIncident(SAMPLE);
      const src = lastSource("extract_incident");
      return { status: src === "ON_DEVICE" ? "pass" : "fail", detail: `SDK reported ${src}` };
    },
  },
  only_in_cloud: {
    title: "ONLY_IN_CLOUD: benchmark extraction of a fictional note runs in the cloud",
    mode: POLICY.benchmark_cloud_extract.mode,
    async run({ online }) {
      if (!online) return { status: "skipped", detail: "Needs a connection." };
      await extractSyntheticInCloud(SAMPLE);
      const src = lastSource("benchmark_cloud_extract");
      return { status: src === "IN_CLOUD" ? "pass" : "fail", detail: `SDK reported ${src}` };
    },
  },
  prefer_on_device: {
    title: "PREFER_ON_DEVICE: family summary from fingerprints",
    mode: POLICY.shareable_summary.mode,
    async run({ modelReady, online, cluster }) {
      if (!cluster) return { status: "skipped", detail: "Load the demo network so a failure family exists." };
      if (!modelReady && !online) return { status: "skipped", detail: "Needs the on-device model or a connection." };
      await summarizeFamily(cloudPayload(cluster));
      const src = lastSource("shareable_summary");
      const expected = modelReady ? "ON_DEVICE" : "IN_CLOUD";
      return { status: src === "IN_CLOUD" || src === "ON_DEVICE" ? "pass" : "fail", detail: `SDK reported ${src}; ${modelReady ? "model ready, so on-device expected" : "model not ready, so cloud fallback expected (allowed: fingerprints only)"}${src !== expected ? " · ran elsewhere than expected, which PREFER_ON_DEVICE permits" : ""}` };
    },
  },
  fail_closed: {
    title: "Private task fails closed without the on-device model",
    mode: POLICY.extract_incident.mode,
    async run({ modelReady }) {
      if (modelReady) return { status: "skipped", detail: "Model is available here. Run this in a Chrome profile or device without Gemini Nano." };
      const before = loadTelemetry().filter((e) => e.task === "extract_incident" && e.source === "IN_CLOUD").length;
      let threw = false;
      try { await extractIncident(SAMPLE); } catch { threw = true; }
      const after = loadTelemetry().filter((e) => e.task === "extract_incident" && e.source === "IN_CLOUD").length;
      return { status: threw && after === before ? "pass" : "fail", detail: threw ? `call refused; cloud calls for private notes: ${after - before}` : "call unexpectedly succeeded" };
    },
  },
};

export async function runAuto(id, ctx) {
  const a = loadAcceptance();
  let res;
  try { res = await AUTO_TESTS[id].run(ctx); } catch (e) { res = { status: "fail", detail: String(e.message || e).slice(0, 160) }; }
  a.auto[id] = { ...res, at: Date.now(), ua: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] || "" };
  save(a);
  return a.auto[id];
}

export const MANUAL_TESTS = [
  ["offline_open", "Turn the network off, refresh: the app opens, shared data and knowledge cards come from the offline cache"],
  ["offline_infer", "Offline: structure a note on-device (the Inference history shows the call with Network = offline)"],
  ["offline_queue", "Offline: approve and share a fingerprint; it shows as queued"],
  ["restart", "Close Chrome completely and reopen while offline: private notes, draft and queued fingerprint are still there"],
  ["reconnect", "Reconnect: the queued fingerprint syncs once (one document in Firestore, no duplicate)"],
  ["idempotent", "Press share again for the same incident, or reload during sync: still one document (client-generated ID; rules forbid updates)"],
  ["dup_credit", "Contribution ledger: the same content from the same site within 10 minutes is flagged as a duplicate and earns nothing (separate from sync idempotency)"],
  ["prod_build", "npm run build && npm run preview: the compiled app loads, service worker registers, works offline after first load"],
  ["rules_published", "firestore.rules published; a write with an unknown enum value is rejected"],
];
export function setManual(id, done) {
  const a = loadAcceptance();
  if (done) a.manual[id] = { at: Date.now() }; else delete a.manual[id];
  save(a);
}
