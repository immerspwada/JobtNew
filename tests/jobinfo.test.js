import { test } from "node:test";
import assert from "node:assert/strict";
import { modeLabel, tagLabel, postedLabel, isNewJob, closingLabel } from "../src/lib/jobInfo.js";

const now = new Date("2026-12-18T10:00:00+07:00").getTime();

test("work mode reads Thai; unknown values pass through", () => {
  assert.equal(modeLabel("On-site"), "ทำที่สถานที่ทำงาน");
  assert.equal(tagLabel("Remote"), "ทำงานที่บ้าน");
  assert.equal(tagLabel("ประจำ"), "ประจำ");
  assert.equal(modeLabel(undefined), "");
});

test("posted label: today, yesterday, days, then a date", () => {
  assert.equal(postedLabel({ published_at: new Date(now - 3600e3).toISOString() }, now), "วันนี้");
  assert.equal(postedLabel({ created_at: new Date(now - 864e5).toISOString() }, now), "เมื่อวาน");
  assert.equal(postedLabel({ created_at: new Date(now - 3 * 864e5).toISOString() }, now), "3 วันก่อน");
  assert.match(postedLabel({ created_at: new Date(now - 20 * 864e5).toISOString() }, now), /\d+ /);
  assert.equal(postedLabel({}, now), "");
});

test("published_at wins over created_at (a job approved today is new)", () => {
  const job = { created_at: new Date(now - 10 * 864e5).toISOString(), published_at: new Date(now - 3600e3).toISOString() };
  assert.equal(isNewJob(job, now), true);
  assert.equal(isNewJob({ created_at: new Date(now - 864e5).toISOString() }, now), true);
  assert.equal(isNewJob({ created_at: new Date(now - 2 * 864e5).toISOString() }, now), false);
});

test("closing label only when there is an end date", () => {
  assert.match(closingLabel({ expires_at: "2027-01-17T00:00:00Z" }), /^รับสมัครถึง /);
  assert.equal(closingLabel({ expires_at: null }), "");
});

test("one wording for the date everywhere", async () => {
  const { postedText } = await import("../src/lib/jobInfo.js");
  const now = new Date("2026-12-20T12:00:00").getTime();
  assert.equal(postedText({ created_at: "2026-12-19T12:00:00" }, now), "ลงประกาศ เมื่อวาน");
  assert.equal(postedText({ status: "pending", created_at: "2026-12-20T08:00:00" }, now), "ส่งมา วันนี้");
  assert.equal(postedText({}, now), "");
});
