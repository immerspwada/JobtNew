import test from "node:test";
import assert from "node:assert/strict";
import { parseArray } from "../src/lib/safe-storage.js";

test("parseArray returns fallback on invalid JSON", () => {
  assert.deepEqual(parseArray("invalid-json", ["x"]), ["x"]);
});

test("parseArray returns parsed array on valid JSON array", () => {
  assert.deepEqual(parseArray('["a","b"]', []), ["a", "b"]);
});

test("parseArray returns fallback when parsed value is not array", () => {
  assert.deepEqual(parseArray('{"a":1}', ["fallback"]), ["fallback"]);
});
