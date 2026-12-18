import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const { withJobMeta } = createRequire(import.meta.url)("../api/jobs.js");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("a shared job link previews the job's title, salary and place", () => {
  const job = { title: "แคชเชียร์", salary: "12,000 บาท", company: "ร้านลัคกี้", location: "สุไหงโก-ลก, นราธิวาส" };
  const out = withJobMeta(html, job, "https://x.test/job/a1");
  assert.match(out, /<meta property="og:title" content="แคชเชียร์ · 12,000 บาท"/);
  assert.match(out, /<meta property="og:description" content="ร้านลัคกี้ · สุไหงโก-ลก, นราธิวาส — /);
  assert.match(out, /<meta property="og:url" content="https:\/\/x.test\/job\/a1"/);
  assert.match(out, /<title>แคชเชียร์ \| JobThai Go<\/title>/);
  assert.match(out, /og:image" content="https:\/\/jobt-new.vercel.app\/og-image.png"/); // image unchanged
});

test("text from the job can't break out of the tags", () => {
  const out = withJobMeta(html, { title: '"><script>x</script>', company: "a&b", location: "c" }, "u");
  assert.ok(!out.includes("<script>x</script>"));
  assert.match(out, /og:title" content="&quot;&gt;&lt;script&gt;/);
  assert.match(out, /a&amp;b/);
});
