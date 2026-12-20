import { test } from "node:test";
import assert from "node:assert/strict";
import { createBack } from "../src/lib/back.js";

/** A browser's history: go() lands later and fires popstate, like the real one. */
function fakeWindow(entries = [null]) {
  let i = entries.length - 1; const ls = [];
  const win = {
    addEventListener: (_, fn) => ls.push(fn),
    entries,
    history: {
      get state() { return entries[i]; },
      pushState(s) { entries.splice(i + 1); entries.push(s); i++; },
      replaceState(s) { entries[i] = s; },
      go(n) { setTimeout(() => { if (i + n < 0 || i + n >= entries.length) return; i += n; ls.forEach((f) => f({ state: entries[i] })); }, 1); },
    },
    at: () => i,
  };
  return win;
}
const wait = (ms = 15) => new Promise((r) => setTimeout(r, ms));

test("back closes the top layer, then the one under it, then changes screen", async () => {
  const w = fakeWindow(), b = createBack(w), log = [];
  b.onScreen((s) => log.push(s?.view || "first"));
  b.push({ view: "saved" }, "/saved");
  b.open("detail", () => log.push("detail")); b.open("apply", () => log.push("apply"));
  for (let k = 0; k < 3; k++) { w.history.go(-1); await wait(); }
  assert.deepEqual(log, ["apply", "detail", "saved", "first"]);
});

test("closing from the page leaves no dead entry, and a tab opened right after still lands", async () => {
  const w = fakeWindow(), b = createBack(w);
  b.open("a", () => {}); b.open("b", () => {});
  b.closeAll(); b.push({ view: "applications" }, "/applications");
  await wait();
  assert.deepEqual(w.entries, [null, { view: "applications" }]);
});

test("close and reopen at once keeps back working", async () => {
  const w = fakeWindow(), b = createBack(w); let closed = 0;
  b.open("a", () => {}); b.closeAll(); b.open("c", () => closed++);
  await wait();
  assert.equal(w.entries.length, 2);
  w.history.go(-1); await wait();
  assert.equal(closed, 1);
  assert.equal(w.at(), 0);
});

test("re-rendering an open layer adds nothing", () => {
  const w = fakeWindow(), b = createBack(w);
  b.open("f", () => {}); b.open("f", () => {});
  assert.equal(w.entries.length, 2);
});

test("a reload with a layer open, and forward onto a closed layer, both return to the screen", async () => {
  const w = fakeWindow([null, { layer: 1 }]); createBack(w); await wait();
  assert.equal(w.at(), 0);
  w.history.go(1); await wait();
  assert.equal(w.at(), 0);
});

test("missing entries never block later navigation", async () => {
  const w = fakeWindow([{ layer: 1 }]), b = createBack(w);
  b.push({ view: "saved" }, "/saved");
  await wait(650);
  assert.deepEqual(w.entries, [{}, { view: "saved" }]);
});
