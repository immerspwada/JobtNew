import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { parseContact, claim, info, createLink, hashOf } = createRequire(import.meta.url)("../api/_claims.js");

test("shop contact: optional, but phone and province must be usable", () => {
  assert.deepEqual(parseContact({}, "เมือง, ยะลา"), {});
  assert.deepEqual(parseContact({ contact_phone: "081-234 5678", contact_name: " มะ " }, "เมือง, ยะลา"),
    { contact: { phone: "0812345678", contact_name: "มะ", province: "ยะลา" } });
  assert.ok(parseContact({ contact_phone: "123" }, "ยะลา").error);
  assert.ok(parseContact({ contact_phone: "0812345678" }, "กรุงเทพฯ").error);
  assert.ok(parseContact({ contact_name: "มะ" }, "ยะลา").error);
});

test("a malformed token or phone never reaches the database", async () => {
  const db = { from() { throw new Error("db used"); }, rpc() { throw new Error("db used"); } };
  assert.equal((await info(db, "u", "x")).body.error, "not_found");
  assert.equal((await claim(db, "u", { $ne: 1 }, "1234")).body.error, "not_found");
  assert.equal((await claim(db, "u", "a".repeat(32), "12")).body.error, "invalid_input");
});

test("only the hash of a link's token is stored", async () => {
  let patch;
  const q = { update(p) { patch = p; return q; }, eq: () => q, is: () => q, select: () => q, maybeSingle: async () => ({ data: { job_id: "j", value: "lid" } }) };
  const link = await createLink({ from: () => q }, "j");
  const token = new URL(link.url).searchParams.get("claim");
  assert.equal(patch.token_hash, hashOf(token));
  assert.ok(!JSON.stringify(patch).includes(token));
});
