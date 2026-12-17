import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { fetchTimeout } from "../src/lib/http.js";

test("fetchTimeout returns a normal response", async () => {
  const srv = http.createServer((_, res) => res.end("ok")).listen(0);
  const { port } = srv.address();
  const res = await fetchTimeout(`http://127.0.0.1:${port}/`, {}, 2000);
  assert.equal(await res.text(), "ok");
  srv.close();
});

test("fetchTimeout aborts a hung request with a Thai message", async () => {
  const srv = http.createServer(() => { /* never answers */ }).listen(0);
  const { port } = srv.address();
  await assert.rejects(fetchTimeout(`http://127.0.0.1:${port}/`, {}, 150), /เครือข่ายช้า/);
  srv.closeAllConnections?.();
  srv.close();
});
