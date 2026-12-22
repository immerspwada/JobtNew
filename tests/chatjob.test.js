import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChatJob, parseChatJobs, shopFields } from "../src/lib/chatjob.js";

const read = (t) => parseChatJob(t).job;
const has = (text, want) => { const job = read(text); for (const [k, v] of Object.entries(want)) assert.equal(job[k], v, `${k} in: ${text}`); };

test("a one-line message fills the form", () => {
  has("ร้านข้าวมันไก่ป้าดา หน้าตลาดสุไหงโก-ลก รับเด็กเสิร์ฟ 2 คน วันละ 300 โทร 081-234-5678", {
    company: "ร้านข้าวมันไก่ป้าดา", title: "พนักงานเสิร์ฟ", category: "ขาย/บริการ", salary: "300 บาท/วัน",
    salary_min: 7800, salary_max: 7800, location: "สุไหงโก-ลก, นราธิวาส", contact_phone: "0812345678",
  });
});

test("the numbered list from our poster", () => {
  has("1. ร้านลัคกี้ ตลาดโกลก\n2. พนักงานขาย 2 คน\n3. 9,000-12,000 บาท\n4. 08.00-17.00 น. หยุดวันอาทิตย์\n5. พี่ดา 0812345678", {
    company: "ร้านลัคกี้", title: "พนักงานขาย", salary_min: 9000, salary_max: 12000, contact_name: "พี่ดา", contact_phone: "0812345678",
    description: "รับพนักงานขาย 2 คน\nเวลาทำงาน: 08.00-17.00 น.\nวันหยุด: วันอาทิตย์",
  });
});

test("wages in the ways shops write them", () => {
  for (const [t, salary] of [
    ["ค่าแรง 350", "350 บาท/วัน"], ["เงินเดือน 9 พัน ถึง 1.2 หมื่น", "9,000 - 12,000 บาท/เดือน"], ["๑๕,๐๐๐ บาท/เดือน", "15,000 บาท/เดือน"],
    ["เดือนละ 9k", "9,000 บาท/เดือน"], ["400 ต่อวัน", "400 บาท/วัน"], ["ชั่วโมงละ 45", "45 บาท/ชั่วโมง"], ["รายวัน 300-350 บาท", "300 - 350 บาท/วัน"],
    ["ทำงานวันละ 8 ชั่วโมง เดือนละ 10000", "10,000 บาท/เดือน"], ["ค่าแรงตามตกลง", "ตามตกลง"],
  ]) assert.equal(read(t).salary, salary, t);
});

test("ages, hours, days off, zip codes and phones are not wages", () => {
  for (const t of ["อายุ 20-45 ปี", "เวลา 08.00-17.00 20 คน", "หยุดเดือนละ 4 วัน", "ที่อยู่ 96120", "โทร 0812345678"]) assert.equal(read(t).salary, undefined, t);
  assert.equal(read("เวลา 08.00-17.00 20 คน").contact_phone, undefined);
});

test("places: other spellings, and never a guess", () => {
  for (const [t, loc] of [
    ["โกลก", "สุไหงโก-ลก, นราธิวาส"], ["อ.เมือง จ.ยะลา", "เมือง, ยะลา"], ["ในเมืองปัตตานี", "เมือง, ปัตตานี"], ["ยะลา", "ยะลา"], ["96110", "ตากใบ, นราธิวาส"],
    ["ข้าวมันไก่เบตง อยู่ปัตตานี", "ปัตตานี"], ["เงินดีมายอดเยี่ยม", undefined], ["หาดใหญ่", undefined],
  ]) assert.equal(read(t).location, loc, t);
});

test("several jobs or phones are pointed out, not silently dropped", () => {
  const { job, notes } = parseChatJob("ร้านอาหารบ้านริมน้ำ ตากใบ ต้องการแม่ครัวกับคนล้างจาน ค่าแรง 350 ติดต่อกะนะ 0987654321 หรือ 073123456");
  assert.equal(job.company, "ร้านอาหารบ้านริมน้ำ");
  assert.equal(job.contact_name, "กะนะ");
  assert.match(notes.join(), /พนักงานล้างจาน/);
  assert.match(notes.join(), /073123456/);
});

test("the shop's phone and contact never reach the text applicants see", () => {
  const { job } = parseChatJob("ร้านเอ รับแคชเชียร์ หน้าที่ คิดเงิน โทร 081 234 5678 ติดต่อคุณดา\nมีประสบการณ์ 0812345678");
  assert.doesNotMatch(`${job.description}${job.requirements}${job.tags}`, /\d{4}|ดา/);
});

test("perks count only when offered; small talk fills nothing", () => {
  assert.equal(read("มีที่พัก ไม่มีข้าว ประกันสังคม").tags, "มีที่พัก\nประกันสังคม");
  assert.deepEqual(read("ขอบคุณครับ เดี๋ยวส่งให้นะ"), {});
  assert.deepEqual(read(""), {});
});

test("the shop's own form: split place, perks apart from type of hire, daily wage kept in words", () => {
  const f = shopFields(read("รับเด็กเสิร์ฟ 2 คน วันละ 300 พาร์ทไทม์ มีที่พัก 8.00-17.00 โกลก โทร 0812345678"));
  assert.deepEqual(f, {
    title: "พนักงานเสิร์ฟ", category: "ขาย/บริการ", salary_min: 7800, salary_max: 7800, province: "นราธิวาส", district: "สุไหงโก-ลก",
    employment: "พาร์ทไทม์", tags: "มีที่พัก", description: "รับพนักงานเสิร์ฟ 2 คน\nค่าแรง: 300 บาท/วัน\nเวลาทำงาน: 8.00-17.00\nสวัสดิการ: มีที่พัก",
  });
  assert.deepEqual(shopFields(read("ยะลา เดือนละ 9000")), { salary_min: 9000, salary_max: 9000, province: "ยะลา" });
});

test("several positions in one message become one job each, sharing the shop details", () => {
  const jobs = parseChatJobs("ร้านลัคกี้ ตลาดโกลก รับสมัคร\n- พนักงานขาย 2 คน 9,000-12,000 บาท\n- แคชเชียร์ 1 คน เดือนละ 10,000\nเวลา 08.00-17.00 น. โทร 081-234-5678");
  assert.equal(jobs.length, 2);
  assert.deepEqual(jobs.map((j) => j.job.title), ["พนักงานขาย", "แคชเชียร์"]);
  assert.deepEqual(jobs.map((j) => j.job.salary), ["9,000 - 12,000 บาท/เดือน", "10,000 บาท/เดือน"]);
  for (const { job } of jobs) {
    assert.equal(job.company, "ร้านลัคกี้");
    assert.equal(job.location, "สุไหงโก-ลก, นราธิวาส");
    assert.equal(job.contact_phone, "0812345678");
    assert.match(job.description, /08\.00-17\.00/);
  }
});

test("positions on one line each keep their own pay", () => {
  const jobs = parseChatJobs("ร้านข้าวมันไก่ป้าดา สุไหงโก-ลก รับเด็กเสิร์ฟ วันละ 300, แม่ครัว วันละ 450 โทร 0812345678");
  assert.deepEqual(jobs.map((j) => [j.job.title, j.job.salary]), [["พนักงานเสิร์ฟ", "300 บาท/วัน"], ["พ่อครัว/แม่ครัว", "450 บาท/วัน"]]);
});

test("one position gives exactly the single-job result", () => {
  const one = "ร้านข้าวมันไก่ป้าดา หน้าตลาดสุไหงโก-ลก รับเด็กเสิร์ฟ 2 คน วันละ 300 โทร 0812345678";
  assert.deepEqual(parseChatJobs(one), [parseChatJob(one)]);
  assert.equal(parseChatJobs("").length, 1);
});
