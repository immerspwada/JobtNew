import { test } from "node:test";
import assert from "node:assert/strict";
import { renderJobDetailSheet, isDemoJob } from "../src/components/JobDetailSheet.js";

const base = { title: "t", company: "c", logo: "T", salary: "1", location: "ปัตตานี", mode: "onsite", description: "d", tags: [] };

test("sample jobs cannot be applied to", () => {
  assert.equal(isDemoJob({ id: "demo-3" }), true);
  assert.equal(isDemoJob({ id: "job-abc" }), false);
  const demo = renderJobDetailSheet({ ...base, id: "demo-3" }, false, false);
  assert.ok(!demo.includes("data-apply="));
  assert.ok(demo.includes("demo-note"));
  const real = renderJobDetailSheet({ ...base, id: "job-abc" }, false, false);
  assert.ok(real.includes('data-apply="job-abc"'));
  assert.ok(!real.includes("demo-note"));
});
