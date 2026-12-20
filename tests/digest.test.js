import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// digest.js with the database and LINE replaced, so nothing real is read or sent.
function run({ apps, jobs, owners = [], admins = [], reply = () => ({ sent: true }) }) {
  const sent = [], marked = [];
  const db = { from(table) {
    let op = "select", ids = null, adminQuery = false;
    const q = {
      select: () => q, delete: () => ((op = "delete"), q), update: () => ((op = "update"), q), upsert: async () => ({}),
      lt: async () => ({}), is: () => q, order: () => q, not: () => q,
      eq: (col) => ((adminQuery ||= col === "is_admin"), q),
      in: (col, v) => ((ids = v), op === "update" ? (marked.push(...v), Promise.resolve({})) : q),
      limit: async () => ({ data: apps }), maybeSingle: async () => ({ data: null }),
      then: (ok) => ok({ data: table === "jobs" ? jobs : adminQuery ? admins : owners }),
    };
    return q;
  } };
  const stub = (path, exports) => { const id = require.resolve(path); require.cache[id] = { id, filename: id, loaded: true, exports }; };
  stub("../api/_db.js", { getSupabase: () => db, sendJson: (res, status, body) => Object.assign(res, { status, body }) });
  stub("../api/_line.js", { lineQuota: async () => null });
  stub("../api/_notify.js", { sendEvent: async (_db, key, to, vars) => { sent.push({ key, to, vars }); return reply(key); } });
  delete require.cache[require.resolve("../api/digest.js")];
  const res = { setHeader() {} };
  return require("../api/digest.js")({ headers: {} }, res).then(() => ({ sent, marked, body: res.body }));
}

const apps = [{ id: "a1", job_id: "j1" }, { id: "a2", job_id: "j1" }];
const unclaimed = [{ id: "j1", title: "เสิร์ฟ", owner_id: null }];

test("applications for an unclaimed job reach the admin, then are marked told", async () => {
  const r = await run({ apps, jobs: unclaimed, admins: [{ line_id: "U-admin" }] });
  assert.deepEqual(r.sent.map((s) => [s.key, s.to, s.vars.count]), [["admin_applicants", "U-admin", 2]]);
  assert.match(r.sent[0].vars.list, /เสิร์ฟ — 2 คน/);
  assert.deepEqual(r.marked, ["a1", "a2"]);
});

test("with no admin on LINE they stay waiting instead of being marked told", async () => {
  const r = await run({ apps, jobs: unclaimed });
  assert.equal(r.sent.length, 0);
  assert.deepEqual(r.marked, []);
});

test("an owner who cannot be reached falls back to the admin", async () => {
  const r = await run({
    apps, jobs: [{ id: "j1", title: "เสิร์ฟ", owner_id: "o1" }], owners: [{ id: "o1", line_id: "U-shop" }], admins: [{ line_id: "U-admin" }],
    reply: (key) => (key === "new_applicants" ? { sent: false, reason: "not_friend" } : { sent: true }),
  });
  assert.deepEqual(r.sent.map((s) => s.key), ["new_applicants", "admin_applicants"]);
  assert.deepEqual(r.marked, ["a1", "a2"]);
});
