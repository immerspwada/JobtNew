import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldClose } from "../src/components/BottomSheet.js";

test("a sheet closes on a long drag or a quick flick, not on a nudge", () => {
  assert.ok(shouldClose(150, 0));
  assert.ok(shouldClose(40, 0.9));
  assert.ok(!shouldClose(60, 0.1));
  assert.ok(!shouldClose(10, 2));
});
