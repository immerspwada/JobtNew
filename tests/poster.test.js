import { test } from "node:test";
import assert from "node:assert/strict";
import { posterCaption, posterFileName } from "../src/lib/poster.js";

const job = { id: "a b", title: "แคชเชียร์", company: "ร้านลัคกี้", location: "สุไหงโก-ลก, นราธิวาส", salary: "12,000 บาท", tags: ["ประจำ"], requirements: '["ขยัน","ซื่อสัตย์"]' };

test("caption has title, shop, salary, requirements, link and province hashtags", () => {
  const c = posterCaption(job, "https://x.test/?job=a%20b");
  for (const part of ["รับสมัคร แคชเชียร์ (ประจำ)", "ร้านลัคกี้", "12,000 บาท", "✅ ขยัน", "https://x.test/?job=a%20b", "#หางานนราธิวาส"]) assert.ok(c.includes(part), part);
});

test("caption without province or requirements stays clean", () => {
  const c = posterCaption({ ...job, location: "กรุงเทพ", requirements: [] }, "L");
  assert.ok(c.includes("#หางาน #รับสมัครงาน"));
  assert.ok(!c.includes("คุณสมบัติ"));
});

test("file name is safe", () => {
  assert.equal(posterFileName({ title: "a/b: c?" }), "jobthaigo-a-b-c-.jpg");
});
