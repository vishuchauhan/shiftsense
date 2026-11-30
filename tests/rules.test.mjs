// Node-only: the published Firestore rules must enforce exactly the shared vocabulary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const V = JSON.parse(readFileSync(new URL("../shared/vocabulary.json", import.meta.url), "utf8"));
const R = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");

for (const key of ["equipment_type", "process", "trigger", "cause_category", "status", "downtime_bucket", "resolution_category"]) {
  test(`Rules › ${key} values match the vocabulary`, () => {
    const line = R.split("\n").find((l) => l.includes(`x.${key} in [`));
    assert.ok(line, `no value check for ${key}`);
    const listed = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual([...listed].sort(), [...V[key]].sort());
  });
}
test("Rules › symptoms restricted to the vocabulary", () => {
  const line = R.split("\n").find((l) => l.includes("x.symptoms.hasOnly(["));
  assert.deepEqual([...line.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(), [...V.symptoms].sort());
});
test("Rules › schema version matches", () => assert.ok(R.includes(`x.schema_version == '${V.schema_version}'`)));
test("Rules › card reviews are bound to reviewer and version", () => {
  assert.ok(R.includes("reviewed_by == request.auth.uid"));
  assert.ok(R.includes("reviewed_version == resource.data.version"));
  assert.ok(R.includes("review_status == 'generated'"));
});
