import { test } from "node:test";
import assert from "node:assert/strict";
import { reloadWhenSafe } from "../src/lib/update.js";

test("a new version never reloads in front of the user or over something open", () => {
  const doc = { visibilityState: "visible", open: false, querySelector() { return this.open || null; }, addEventListener(_, fn) { this.fire = fn; } };
  let n = 0;
  reloadWhenSafe(() => n++, doc);
  assert.equal(n, 0);
  doc.visibilityState = "hidden"; doc.open = true; doc.fire();
  assert.equal(n, 0);
  doc.open = false; doc.fire(); doc.fire();
  assert.equal(n, 1);
});
