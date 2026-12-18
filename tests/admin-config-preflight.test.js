import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const handler = createRequire(import.meta.url)("../api/admin-config.js");

test("admin-config answers a CORS preflight without crashing", async () => {
  const headers = {};
  let code = 0, ended = false;
  // Same surface as Vercel's response: status/setHeader/end, no Express .set().
  const res = {
    setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
    status(c) { code = c; return this; },
    end() { ended = true; return this; },
  };
  await handler({ method: "OPTIONS", headers: {}, query: {} }, res);
  assert.equal(code, 204);
  assert.equal(ended, true);
  assert.match(headers["access-control-allow-methods"], /OPTIONS/);
});
