import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function mockRes() {
  return {
    code: 0, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
  };
}

async function run(lineReplies) {
  const saved = { fetch: globalThis.fetch, error: console.error, warn: console.warn, env: { ...process.env } };
  const logs = { error: [], warn: [] };
  console.error = (...a) => logs.error.push(a.join(" "));
  console.warn = (...a) => logs.warn.push(a.join(" "));
  process.env.LINE_CHANNEL_ID = "123";
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const reply = u.includes("/v2/profile") ? lineReplies.profile
      : init.method === "POST" ? lineReplies.idToken : lineReplies.accessToken;
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  try {
    const handler = require("../api/line-auth.js");
    const res = mockRes();
    await handler({ method: "POST", headers: {}, body: { idToken: "a.b.c", accessToken: "tok" } }, res);
    return { res, logs };
  } finally {
    globalThis.fetch = saved.fetch; console.error = saved.error; console.warn = saved.warn; process.env = saved.env;
  }
}

test("expired idToken + good accessToken: signs in, logged as a warning not an error", async () => {
  const { res, logs } = await run({
    idToken: { status: 400, body: { error: "invalid_request", error_description: "IdToken expired." } },
    accessToken: { status: 200, body: { client_id: "123", expires_in: 3600 } },
    profile: { status: 200, body: { userId: "U1", displayName: "x" } },
  });
  // Verification passed; it then stops at the (unset) database, which is fine for this test.
  assert.notEqual(res.body?.error, "token_invalid");
  assert.equal(logs.error.filter((l) => l.includes("verification failed")).length, 0);
  assert.equal(logs.warn.filter((l) => l.includes("signed in after")).length, 1);
});

test("both tokens rejected: 401 and one error line", async () => {
  const { res, logs } = await run({
    idToken: { status: 400, body: { error_description: "IdToken expired." } },
    accessToken: { status: 400, body: { error_description: "invalid access token" } },
    profile: { status: 401, body: {} },
  });
  assert.equal(res.code, 401);
  assert.equal(res.body.error, "token_invalid");
  assert.equal(logs.error.filter((l) => l.includes("verification failed")).length, 1);
});
