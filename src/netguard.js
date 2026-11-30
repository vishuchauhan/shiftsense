// Outbound request guard. Imported first by app.js so it wraps fetch and XMLHttpRequest before any
// Firebase module loads. Every request body leaving this page is scanned for:
//   1. verbatim private note text (40-character windows of each note kept on this device), and
//   2. canary tokens planted by the Privacy Center self-test.
// A match blocks the request (fail closed) and is counted. Matched text is never stored.
// Limits: it cannot see paraphrases, short identifiers (e.g. a machine tag on its own), or streamed bodies
// (counted as "unscanned"). On-device inference (Prompt API) makes no network request.
import BENCH from "../data/bench-notes.json";

export const CANARY_PREFIX = "SSCANARY";
const WIN = 40, STEP = 10, MIN_WHOLE = 20;
const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const benchNorm = (BENCH.notes || []).map((n) => norm(n.note)).join(" | ");

/** Fragments of private notes to look for. Fragments that also occur in the fictional benchmark notes are skipped. */
export function buildSentinels(notes) {
  const out = new Set();
  for (const raw of notes) {
    const t = norm(raw);
    if (!t) continue;
    if (t.length < WIN) { if (t.length >= MIN_WHOLE && !benchNorm.includes(t)) out.add(t); continue; }
    for (let i = 0; i + WIN <= t.length; i += STEP) { const f = t.slice(i, i + WIN); if (!benchNorm.includes(f)) out.add(f); }
    const last = t.slice(-WIN); if (!benchNorm.includes(last)) out.add(last);
  }
  return [...out];
}

/** Pure scan used by the guard and the tests. Returns which kinds of protected content the body contains. */
export function scanText(body, sentinels) {
  if (!body) return [];
  let text = String(body);
  try { text += " " + decodeURIComponent(text.replace(/\+/g, " ")); } catch { /* not URL-encoded */ }
  const hits = [];
  if (text.includes(CANARY_PREFIX)) hits.push("canary");
  const n = norm(text.replace(/\\n|\\t|\\"/g, " "));
  if (sentinels.some((s) => n.includes(s))) hits.push("private_note");
  return hits;
}

// ---------- runtime ----------
const STATS_KEY = "ss_netguard";
const stats = (() => { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || null; } catch { return null; } })() || { scanned: 0, bytes: 0, blocked: 0, unscanned: 0, events: [], since: Date.now() };
let saveTimer = 0;
const persist = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* storage full */ } }, 500); };
export const guardStats = () => ({ ...stats, installed: !!globalThis.__ssGuard });
export function resetGuardStats() { Object.assign(stats, { scanned: 0, bytes: 0, blocked: 0, unscanned: 0, events: [], since: Date.now() }); persist(); }

let cacheKey = "", cache = [];
function currentSentinels() {
  let raw = "";
  try { raw = (localStorage.getItem("ss_private_incidents") || "") + "\u0000" + (localStorage.getItem("ss_draft") || ""); } catch { /* no storage */ }
  if (raw === cacheKey) return cache;
  cacheKey = raw;
  const notes = [];
  try { for (const r of JSON.parse(localStorage.getItem("ss_private_incidents")) || []) if (r.note) notes.push(r.note); } catch { /* ignore */ }
  try { const d = JSON.parse(localStorage.getItem("ss_draft")); if (d?.note) notes.push(d.note); } catch { /* ignore */ }
  cache = buildSentinels(notes);
  return cache;
}

async function bodyText(body) {
  if (body == null) return "";
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof Blob) return body.size < 4e6 ? body.text() : null;
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body);
  if (typeof FormData !== "undefined" && body instanceof FormData) return [...body.values()].filter((v) => typeof v === "string").join(" ");
  return null; // ReadableStream or unknown: cannot scan
}
function syncBodyText(body) {
  if (body == null) return "";
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body);
  return null;
}
function check(url, text) {
  if (text === null) { stats.unscanned++; persist(); return; }
  stats.scanned++; stats.bytes += text.length;
  const hits = scanText(text, currentSentinels());
  if (hits.length) {
    stats.blocked++;
    let host = ""; try { host = new URL(url, location.href).host; } catch { /* ignore */ }
    stats.events = [...stats.events, { at: Date.now(), host, kinds: hits }].slice(-30);
    persist();
    const err = new Error(`ShiftSense outbound guard blocked a request to ${host || "unknown host"}: body contained ${hits.join(", ").replace(/_/g, " ")}`);
    err.name = "OutboundGuardError";
    throw err;
  }
  persist();
}

export function installGuard() {
  if (typeof window === "undefined" || globalThis.__ssGuard) return;
  globalThis.__ssGuard = true;
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url || String(input);
    let text = "";
    if (init.body != null) text = await bodyText(init.body);
    else if (input instanceof Request && input.body) { try { text = await input.clone().text(); } catch { text = null; } }
    check(url, text);
    return origFetch(input, init);
  };
  const XHR = window.XMLHttpRequest?.prototype;
  if (XHR) {
    const open = XHR.open, send = XHR.send;
    XHR.open = function (method, url, ...rest) { this.__ssUrl = url; return open.call(this, method, url, ...rest); };
    XHR.send = function (body) { check(this.__ssUrl || "", syncBodyText(body)); return send.call(this, body); };
  }
  if (navigator.sendBeacon) {
    const beacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => { check(url, syncBodyText(data)); return beacon(url, data); };
  }
}

/** Self-test: send a canary in a same-origin request and confirm the guard blocks it before it leaves. */
export async function guardSelfTest() {
  const token = `${CANARY_PREFIX}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    await window.fetch("/__shiftsense_guard_selftest", { method: "POST", body: JSON.stringify({ note: `test ${token}` }) });
    return { pass: false, detail: "canary request was not blocked" };
  } catch (e) {
    return e.name === "OutboundGuardError" ? { pass: true, detail: "canary blocked before sending" } : { pass: false, detail: e.message };
  }
}

installGuard();
