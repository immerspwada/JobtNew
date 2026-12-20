import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

/** Run sw.js against a fake browser and send it one navigation. */
async function navigate(network) {
  const handlers = {}, store = new Map();
  const cache = { add: async (u) => store.set(u, new Response(readFileSync("offline.html", "utf8"))), match: async (u) => store.get(u)?.clone(), put: async () => {} };
  const self = { addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: "https://x" } };
  vm.runInNewContext(readFileSync("sw.js", "utf8"), { self, caches: { open: async () => cache, keys: async () => [] }, fetch: network, Response, URL });
  let installed, answer;
  handlers.install({ waitUntil: (p) => { installed = p; } });
  await installed;
  handlers.fetch({ request: { method: "GET", url: "https://x/profile", mode: "navigate" }, respondWith: (p) => { answer = p; } });
  return answer;
}

test("with no network a page load gets our offline page, otherwise the real page", async () => {
  const offline = await navigate(async () => { throw new TypeError("offline"); });
  assert.equal(offline.status, 200);
  assert.match(await offline.text(), /ไม่มีอินเทอร์เน็ต/);
  const online = await navigate(async () => new Response("real page"));
  assert.equal(await online.text(), "real page");
});
