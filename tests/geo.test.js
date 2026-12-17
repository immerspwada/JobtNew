import { test } from "node:test";
import assert from "node:assert/strict";
import { nearestProvince } from "../src/lib/geo.js";

test("Yala city -> ยะลา", () => assert.equal(nearestProvince(6.54, 101.28), "ยะลา"));
test("Pattani city -> ปัตตานี", () => assert.equal(nearestProvince(6.87, 101.25), "ปัตตานี"));
test("Narathiwat city -> นราธิวาส", () => assert.equal(nearestProvince(6.43, 101.82), "นราธิวาส"));
test("Sungai Kolok (border) -> นราธิวาส", () => assert.equal(nearestProvince(6.03, 101.97), "นราธิวาส"));
test("Hat Yai (Songkhla) is still near enough -> ปัตตานี", () => assert.equal(nearestProvince(7.0, 100.47), "ปัตตานี"));
test("Bangkok is outside the area -> null", () => assert.equal(nearestProvince(13.75, 100.5), null));
test("invalid coordinates -> null", () => {
  assert.equal(nearestProvince(NaN, 101), null);
  assert.equal(nearestProvince(undefined, undefined), null);
});
