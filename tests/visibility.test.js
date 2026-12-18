import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
const { jobVisibility } = createRequire(import.meta.url)("../api/_visibility.js");

const now = Date.parse("2026-12-18T00:00:00Z");
const pub = { status: "published", expires_at: "2027-01-01T00:00:00Z" };

test("published, unexpired, approved shop → visible (live and local)", () => {
  assert.equal(jobVisibility(pub, { shopStatus: "approved", live: true, now }).visible, true);
  assert.equal(jobVisibility(pub, { shopStatus: null, live: true, now }).visible, true); // admin-created
  assert.equal(jobVisibility({ status: "published", expires_at: null }, { now }).visible, true);
});

test("every hidden case has a reason the employer can read", () => {
  const cases = [
    [{ ...pub, status: "pending" }, {}, "pending"],
    [{ ...pub, status: "draft" }, {}, "draft"],
    [{ ...pub, status: "closed" }, {}, "closed"],
    [{ ...pub, expires_at: "2026-12-17T00:00:00Z" }, {}, "expired"],
    [pub, { shopStatus: "suspended" }, "shop"],
    [pub, { shopStatus: "pending" }, "shop"],
    [pub, { devOwner: true, live: true }, "test_account"],
  ];
  for (const [job, ctx, reason] of cases) {
    const v = jobVisibility(job, { now, ...ctx });
    assert.equal(v.visible, false, reason);
    assert.equal(v.reason, reason);
    assert.ok(v.note && v.note.length > 5, reason);
  }
});

test("test-account jobs are visible on the local machine", () => {
  assert.equal(jobVisibility(pub, { devOwner: true, live: false, now }).visible, true);
});

test("public list, employer page and admin page all use the one rule", () => {
  for (const f of ["api/jobs.js", "api/employer.js", "api/admin.js"]) {
    assert.match(fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /withVisibility/, f);
  }
});

test("a 'not found' job answer is never cached; the list cache is short", () => {
  const src = fs.readFileSync(new URL("../api/jobs.js", import.meta.url), "utf8");
  assert.match(src, /setCache\(res, "no-store"\);[^\n]*\n\s*return sendJson\(res, 404/);
  const maxage = Number(/s-maxage=(\d+)/.exec(src)[1]);
  assert.ok(maxage <= 60, `s-maxage ${maxage}`);
});

test("service worker fetches the job list from the network first", () => {
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /path === "\/api\/jobs"\) \{\s*event\.respondWith\(networkFirstData/);
});

test("public query selects every column the rule needs", () => {
  const src = fs.readFileSync(new URL("../api/jobs.js", import.meta.url), "utf8");
  const sel = /select\(`\$\{PUBLIC_COLUMNS\}, ([^`]+)`\)/.exec(src)[1];
  const cols = (/PUBLIC_COLUMNS =\s*"([^"]+)"/.exec(src)[1] + "," + sel).split(",").map((c) => c.trim());
  for (const c of ["status", "expires_at", "owner_id", "employer_id"]) assert.ok(cols.includes(c), c);
});
