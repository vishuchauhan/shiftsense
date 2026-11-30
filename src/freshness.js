// Knowledge-card freshness. A card is a snapshot of a failure family at generation time.
// When the family changes (incidents added or removed, verified fixes or safety flags change),
// the card is stale and any earlier human approval no longer applies to the current evidence.
// Pure functions: no Firebase imports, so they run in Node tests too.

export function cardIdFor(signature) {
  return `KC-${signature.equipment_type}-${signature.trigger}`.replace(/_/g, "-");
}

const SUBSTANTIVE_STATS = ["verified_fixes", "confirmed_causes", "safety_flags"];
const canon = (v) => JSON.stringify(v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort()) : v ?? null);

/**
 * Compare a stored card with the family the code finds in the current data.
 * status: "current" | "stale" (family changed) | "orphaned" (family no longer detected)
 */
export function cardFreshness(card, clusterList) {
  const cur = clusterList.find((c) => cardIdFor(c.signature) === card.id);
  const snapshotIds = card.all_evidence_ids || [];
  if (!cur) return { status: "orphaned", added: [], removed: [], changedStats: [], snapshotCount: snapshotIds.length, currentCount: 0 };
  const snap = new Set(snapshotIds), now = new Set(cur.evidence_ids);
  const added = [...now].filter((x) => !snap.has(x));
  const removed = [...snap].filter((x) => !now.has(x));
  const changedStats = SUBSTANTIVE_STATS.filter((k) => canon(card.stats?.[k]) !== canon(cur.stats?.[k]));
  const stale = added.length > 0 || removed.length > 0 || changedStats.length > 0;
  return { status: stale ? "stale" : "current", added, removed, changedStats, snapshotCount: snapshotIds.length, currentCount: cur.evidence_ids.length, current: cur };
}

/**
 * What review label may be shown. An approval counts only if it was given for this card version
 * and the card still matches the current evidence. Otherwise it is reported as outdated and the
 * card must not be presented as approved.
 */
export function effectiveReview(card, fresh) {
  const status = card.review_status || "generated";
  if (status === "generated") return { status: "generated", approved: false, label: "not reviewed" };
  const versionMismatch = card.reviewed_version != null && card.reviewed_version !== (card.version || 1);
  if (versionMismatch) return { status: "outdated", approved: false, label: `${status} for v${card.reviewed_version}, not v${card.version || 1}` };
  if (fresh && fresh.status !== "current") return { status: "outdated", approved: false, label: `${status} before the evidence changed` };
  return { status, approved: status === "approved", label: status };
}
