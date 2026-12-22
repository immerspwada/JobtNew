/**
 * Read a shop's chat message into the admin's job form. Plain rules, nothing leaves the browser.
 * Only what the message says is filled in; anything unsure comes back in `notes`, anything absent in `missing`.
 */
import { PROVINCES, ZIP_AREAS, districtShort } from "./geo.js";

const WORK_DAYS = 26; // per month, to turn a daily wage into the monthly number used for sorting

// [what shops write, job title, category] — more specific first
const ROLES = [
  [/ผู้ช่วย(?:กุ๊ก|พ่อครัว|แม่ครัว|เชฟ|ในครัว)|ลูกมือ(?:ในครัว|ครัว)/, "ผู้ช่วยครัว", "ขาย/บริการ"],
  [/แม่ครัว|พ่อครัว|กุ๊ก|เชฟ|คนทำอาหาร/, "พ่อครัว/แม่ครัว", "ขาย/บริการ"],
  [/เสิ?ร์ฟ|เสริฟ/, "พนักงานเสิร์ฟ", "ขาย/บริการ"],
  [/ล้างจาน/, "พนักงานล้างจาน", "ขาย/บริการ"],
  [/บาริสต้า|ชงกาแฟ|ชงน้ำ|ชงชา/, "พนักงานชงเครื่องดื่ม", "ขาย/บริการ"],
  [/แคชเชียร์|แคชเชีย|เก็บเงิน/, "แคชเชียร์", "ขาย/บริการ"],
  [/พนักงานต้อนรับ|รีเซฟชั่น/, "พนักงานต้อนรับ", "ขาย/บริการ"],
  [/แม่บ้าน|ทำความสะอาด/, "แม่บ้าน/พนักงานทำความสะอาด", "ขาย/บริการ"],
  [/คนขับรถ|พนักงานขับรถ|ขับรถส่งของ|คนขับ/, "พนักงานขับรถ", "ขาย/บริการ"],
  [/ไรเดอร์|พนักงานส่ง|คนส่ง|เด็กส่ง/, "พนักงานส่งของ", "ขาย/บริการ"],
  [/รปภ\.?|รักษาความปลอดภัย|คนเฝ้า|ยาม(?=\s|$)/, "พนักงานรักษาความปลอดภัย", "อื่น ๆ"],
  [/ช่างตัดผม|ช่างผม|ช่างเสริมสวย|ช่างทำผม/, "ช่างทำผม", "ขาย/บริการ"],
  [/ช่างแอร์/, "ช่างแอร์", "ช่าง/โรงงาน"],
  [/ช่างไฟ(?:ฟ้า)?/, "ช่างไฟฟ้า", "ช่าง/โรงงาน"],
  [/ช่างเชื่อม/, "ช่างเชื่อม", "ช่าง/โรงงาน"],
  [/ช่างซ่อมรถ|ช่างยนต์|ช่างมอเตอร์ไซค์/, "ช่างซ่อมรถ", "ช่าง/โรงงาน"],
  [/ช่างเย็บ|เย็บผ้า/, "ช่างเย็บผ้า", "ช่าง/โรงงาน"],
  [/ช่างก่อสร้าง|ช่างปูน|กรรมกร|คนงานก่อสร้าง/, "คนงานก่อสร้าง", "ช่าง/โรงงาน"],
  [/พนักงานแพ็ค|แพ็คของ|แพ็คสินค้า|แพคของ/, "พนักงานแพ็กสินค้า", "ช่าง/โรงงาน"],
  [/คนยกของ|เด็กยกของ|พนักงานยกของ|สต็อก|สต๊อก|สโตร์/, "พนักงานคลังสินค้า", "ช่าง/โรงงาน"],
  [/พนักงานผลิต|ฝ่ายผลิต|คนงานโรงงาน/, "พนักงานฝ่ายผลิต", "ช่าง/โรงงาน"],
  [/พนักงานบัญชี|ทำบัญชี|เสมียน|ธุรการ/, null, "การเงิน"],
  [/กราฟ[ฟิ]+ก/, "กราฟิกดีไซเนอร์", "ออกแบบ"],
  [/แอดมินเพจ|แอดมินตอบ|ตอบแชต|ตอบแชท|แอดมิน/, "แอดมินเพจ", "การตลาด"],
  [/ไลฟ์สด/, "พนักงานไลฟ์สด", "การตลาด"],
  [/พี่เลี้ยงเด็ก|เลี้ยงเด็ก/, "พี่เลี้ยงเด็ก", "อื่น ๆ"],
  [/ดูแลผู้สูงอายุ|ดูแลคนแก่|ดูแลผู้ป่วย/, "ผู้ดูแลผู้สูงอายุ", "อื่น ๆ"],
  [/ครูสอน|ติวเตอร์/, "ครูสอนพิเศษ", "อื่น ๆ"],
  [/พนักงานหน้าร้าน|พนักงานขาย|ขายของ|คนขาย|เด็กขาย|เฝ้าร้าน|เซลส์?|ประจำร้าน/, "พนักงานขาย", "ขาย/บริการ"],
];

// Other spellings and well-known places → district
const PLACE_ALIASES = [
  [/(?:สุไหง\s?)?โก[\s-]?ลก/, "สุไหงโก-ลก"],
  [/ตันหยงมัส/, "ระแงะ"],
  [/(?:สุไหง|สุไหล)ปาดี/, "สุไหงปาดี"],
];
const DISTRICTS = Object.values(ZIP_AREAS).flatMap(([province, ds]) => ds.map((name) => ({ name, province })))
  .filter((d, i, all) => all.findIndex((x) => x.name === d.name) === i)
  .sort((a, b) => b.name.length - a.name.length);

const num = (s) => Number(String(s).replace(/,/g, ""));
const baht = (n) => n.toLocaleString("en-US");

function clean(raw) {
  return String(raw ?? "")
    .replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d))
    .replace(/[\u200b-\u200f\ufeff]/g, "").replace(/\r\n?/g, "\n").replace(/[ \t\u00a0]+/g, " ")
    .replace(/[–—−~]/g, "-")
    .replace(/ํา/g, "ำ") // decomposed sara am
    .split("\n").map((l) => l.replace(/^\s*(?:[-•*✅📌👉▪️]+|\d{1,2}[.)](?=\s|[^\d\s]))\s*/u, "").trim()).filter(Boolean).join("\n");
}

const PHONE = /(?<!\d)(?:\+?66[ .-]?|0)\d(?:[ .-]?\d){7,8}(?!\d)/g;
function findPhones(text) {
  return [...text.matchAll(PHONE)].map((m) => m[0].replace(/\D/g, "").replace(/^66/, "0"))
    .filter((p) => /^(?:0[689]\d{8}|0[2-57]\d{7})$/.test(p));
}

const TIME = /(?<!\d)(?:\d{1,2}[.:]\d{2}\s*(?:น\.?)?\s*(?:-|ถึง)\s*\d{1,2}[.:]\d{2}(?:\s*น\.?)?|(?:ตี\s?)?\d{1,2}\s*(?:โมงเช้า|โมงเย็น|โมง|ทุ่ม)(?:ครึ่ง)?\s*(?:-|ถึง)\s*(?:เที่ยงคืน|เที่ยง|(?:ตี|บ่าย)\s?\d{1,2}(?:\s*โมง)?|\d{1,2}\s*(?:โมงเย็น|โมงเช้า|โมง|ทุ่ม)(?:ครึ่ง)?))/;

const N = "(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*(k(?![a-z])|พัน|หมื่น)?";
const RANGE = `${N}(?:\\s*(?:บาท|บ\\.)?\\s*(?:-|ถึง)\\s*${N})?`;
const UNIT = { วัน: "day", เดือน: "month", ชั่วโมง: "hour", "ชม.": "hour", "ชม": "hour" };
const SALARY = [
  // วันละ 300 / รายวัน 300-350
  [new RegExp(`(?:ราย)?(วัน|เดือน|ชั่วโมง|ชม\\.?)(?:ละ)?\\s*(?:ละ|:)?\\s*${RANGE}(?!\\s*(?:วัน|คน|ชั่วโมง|ชม|โมง|ปี|[.:]\\d))`, "gi"), (m) => [UNIT[m[1]], m.slice(2)]],
  // 300 บาท/วัน, 9,000 ต่อเดือน, 300/วัน
  [new RegExp(`${RANGE}\\s*(?:บาท|บ\\.)?\\s*(?:/|ต่อ|ต่อ\\s)\\s*(วัน|เดือน|ชั่วโมง|ชม\\.?)`, "gi"), (m) => [UNIT[m[5]], m.slice(1, 5)]],
  // ค่าแรง 350, รายได้ 9000-12000, 350 บาท — the unit has to be worked out
  [new RegExp(`(?:ค่าแรง|ค่าจ้าง|รายได้|เงินเดือน|เริ่มต้น|ให้)\\s*(?:เริ่มต้น|ประมาณ|ที่|:)*\\s*${RANGE}(?!\\s*(?:วัน|คน|ชั่วโมง|ชม|โมง|ปี|[.:]\\d))`, "gi"), (m) => ["", m.slice(1)]],
  [new RegExp(`${RANGE}\\s*(?:บาท|บ\\.)`, "gi"), (m) => ["", m.slice(1)]],
];
const scale = { k: 1000, K: 1000, พัน: 1000, หมื่น: 10000 };

function findSalary(text) {
  for (const [re, pick] of SALARY) {
    for (const m of text.matchAll(re)) {
      let [unit, [a, aUnit, b, bUnit]] = pick(m);
      let min = num(a) * (scale[aUnit] || (b && scale[bUnit] && num(a) < 100 ? scale[bUnit] : 1));
      let max = b ? num(b) * (scale[bUnit] || 1) : min;
      if (max < min) [min, max] = [max, min];
      const guessed = !unit;
      if (guessed) unit = min >= 3000 ? "month" : min >= 150 && max < 3000 ? "day" : "";
      const sane = { day: [100, 5000], month: [1000, 300000], hour: [20, 1000] }[unit];
      if (!sane || min < sane[0] || max > sane[1]) continue;
      return { unit, min: Math.round(min), max: Math.round(max), guessed };
    }
  }
  return null;
}

function findPlace(text) {
  const zip = text.match(/(?<!\d)9[456]\d{3}(?!\d)/)?.[0];
  const said = PROVINCES.filter((p) => text.includes(p));
  let province = said.length === 1 ? said[0] : "";
  const fits = (d) => !said.length || said.includes(d.province);
  const named = (name) => DISTRICTS.find((d) => d.name === name);
  for (const [re, name] of PLACE_ALIASES) if (re.test(text) && fits(named(name))) return named(name);
  // "มายอ" and "ยะหา" are also inside ordinary words, so those need อ./อำเภอ or a space in front
  const hit = DISTRICTS.find((d) => fits(d) && !d.name.startsWith("เมือง")
    && new RegExp(`${d.name.length <= 4 ? "(?:^|[\\s.,(]|อำเภอ|ตลาด|ใน|ที่|ตัว)" : ""}${d.name}`, "m").test(text));
  if (hit) return hit;
  const town = text.match(/(?:อ\.|อำเภอ|ตัว|ใน)?\s?เมือง\s?(ปัตตานี|ยะลา|นราธิวาส)?/);
  const of = town?.[1] || (town && /(?:อ\.|อำเภอ|ตัว|ใน)\s?เมือง/.test(town[0]) ? province : "");
  if (of) return { name: `เมือง${of}`, province: of };
  if (zip && ZIP_AREAS[zip] && fits({ province: ZIP_AREAS[zip][0] })) {
    const [p, ds] = ZIP_AREAS[zip];
    return ds.length === 1 ? { name: ds[0], province: p } : { name: "", province: p };
  }
  return province ? { name: "", province } : null;
}

const SHOP = "ร้าน|บริษัท|บจก\\.?|หจก\\.?|โรงแรม|รีสอร์ท|โรงงาน|อู่|คลินิก|โรงเรียน|ปั๊ม|คาเฟ่|ฟาร์ม|มินิมาร์ท";
const STOP = /(?:กำลัง)?(?:เปิดรับ|รับสมัคร|รับพนักงาน|รับเด็ก|รับคน|รับแม่|รับช่าง|ต้องการ|กำลังหา|หาคน|หาพนักงาน|หาเด็ก|หาแม่|หาช่าง|อยู่|ตั้งอยู่|ตรงข้าม|ใกล้|หน้าตลาด|ครับ|ค่ะ|คะ(?=\s|$)|นะ(?=\s|$)|โทร|ติดต่อ)/;
const GENERIC = /^(?:ร้าน(?:อาหาร|กาแฟ|ชานม|ชา|ก๋วยเตี๋ยว|ค้า|ขายของชำ|ของชำ|เสื้อผ้า|ทำผม|ซ่อมรถ|เบเกอรี่|หมูกระทะ|ข้าว)?|บริษัท|บจก\.?|หจก\.?|โรงแรม|รีสอร์ท|โรงงาน|อู่(?:ซ่อมรถ)?|คลินิก|โรงเรียน|ปั๊ม(?:น้ำมัน)?|คาเฟ่|ฟาร์ม|มินิมาร์ท)$/;

function tidyShop(s) {
  const at = s.search(STOP);
  return (at > 0 ? s.slice(0, at) : at === 0 ? "" : s).replace(/[\s,.:;|/-]+$/, "").trim();
}
function findShop(text) {
  const label = text.match(/(?:^|\n)\s*(?:ชื่อ\s?(?:ร้าน|บริษัท|กิจการ)|ร้าน|บริษัท)\s*[:=]\s*([^\n]+)/);
  if (label) return tidyShop(label[1].split(/[,(]|\s{2,}|\s(?=อ\.|ต\.|จ\.|อำเภอ|ตำบล|หน้า|ตลาด|ถนน|ถ\.)/)[0]).slice(0, 120);
  const re = new RegExp(`(^|[\\s"“(:]|ชื่อ|จาก)((?:${SHOP})[^\\n,()"”:]*)`, "gm");
  for (const m of text.matchAll(re)) {
    if (/^ร้าน(?:เรา|ผม|ฉัน|นี้|มี|เปิด|ปิด|ต้องการ|หา|รับ|อยู่|หยุด|ครับ|ค่ะ|\s*$)/.test(m[2])) continue;
    const words = tidyShop(m[2]).split(" ").filter(Boolean);
    if (!words.length) continue;
    let name = words[0];
    // "ร้านกาแฟ บ้านสวน", "บริษัท เอ บี จำกัด": the first word alone is not a name yet
    if (GENERIC.test(name) && words[1] && !/^(?:ใน|ที่|ต\.|อ\.|จ\.|ตลาด|ถนน|ย่าน|แถว|หน้า)/.test(words[1]) && !DISTRICTS.some((d) => words[1].includes(d.name)) && !PROVINCES.includes(words[1])) {
      name += ` ${words[1]}`;
      const end = words.indexOf("จำกัด");
      if (end > 1) name = words.slice(0, end + 1).join(" ");
    }
    if (GENERIC.test(name) && name.length <= 8) continue;
    return name.slice(0, 120);
  }
  return "";
}

function findRoles(text) {
  const found = [];
  let rest = text;
  for (const [re, title, category] of ROLES) {
    const m = rest.match(re);
    if (!m) continue;
    const name = title || (/ธุรการ|เสมียน/.test(m[0]) ? "พนักงานธุรการ" : "พนักงานบัญชี");
    if (!found.some((f) => f.title === name)) found.push({ title: name, category, at: m.index });
    rest = rest.replace(new RegExp(re.source, "g"), (x) => " ".repeat(x.length)); // same text is not a second role
  }
  return found.sort((a, b) => a.at - b.at);
}
/** A job not in the list: the words right after "ตำแหน่ง:" or "รับสมัคร". */
function titlePhrase(text) {
  const m = text.match(/ตำแหน่ง(?:งาน|ที่รับ)?\s*[:=]\s*([^\n]+)/) || text.match(/(?:รับสมัคร|ต้องการ|กำลังหา|ตำแหน่ง)\s*([^\n]+)/) || text.match(/(?:หา|รับ)((?:คน|พนักงาน|เด็ก)[^\n]+)/);
  const t = m?.[1].split(/\s*(?:\d|จำนวน|ด่วน|หลายตำแหน่ง|เงินเดือน|ค่าแรง|วันละ|เดือนละ|ชั่วโมงละ|รายวัน|รายเดือน|พาร์ท|ประจำร้าน|ประจำ|ที่|อายุ|เพศ|ครับ|ค่ะ|[,.(/])/)[0].trim() || "";
  return /^(?:คน|พนักงาน|เด็ก|ลูกจ้าง|คนงาน|คนช่วยงาน)?$/.test(t) || t.length > 60 ? "" : t;
}

function findContact(text) {
  const CALL = "คุณ|พี่|ป้า|ลุง|น้า|เจ๊|เฮีย|บัง|กะ|แบ|ครู|นาย|นางสาว|นาง|น้อง";
  const m = text.match(new RegExp(`(?:ผู้ติดต่อ|คนติดต่อ|ติดต่อ|สอบถาม|โทร\\.?)\\s*(?:ที่|ได้ที่|คือ|:)*\\s*((?:${CALL})\\s?(?!สมบัติ)[ก-๙A-Za-z]{1,30})`))
    || text.match(new RegExp(`(?:^|\\s)((?:${CALL})\\s?(?!สมบัติ)[ก-๙A-Za-z]{1,30})\\s*(?:โทร\\.?|เบอร์)?\\s*:?\\s*0\\d`, "m"))
    || text.match(new RegExp(`(?:\\d{4}|\\()\\s*((?:${CALL})\\s?(?!สมบัติ)[ก-๙A-Za-z]{1,30})`))
    || text.match(/(?:ชื่อผู้ติดต่อ|ชื่อคนติดต่อ|ผู้ติดต่อ|คนติดต่อ)\s*[:=]\s*([ก-๙A-Za-z ]{2,40})/)
    || text.match(/(?:^|\s)(คุณ\s?(?!สมบัติ|ภาพ|ต้อง|จะ|เป็น)[ก-๙]{2,20})(?=\s|$)/m);
  return (m?.[1] || "").replace(/(?:โทร|เบอร์|ครับ|ค่ะ|ไลน์).*$/, "").trim();
}

const PERKS = [[/ที่พัก|ห้องพัก/, "มีที่พัก"], [/อาหารฟรี|ข้าวฟรี|เลี้ยงข้าว|มีข้าว|มีอาหาร|อาหารกลางวัน/, "มีอาหารให้"], [/ประกันสังคม/, "ประกันสังคม"], [/ทิป/, "มีทิป"], [/โอที|(?<![a-z])ot(?![a-z])/i, "มีโอที"], [/โบนัส/, "โบนัส"], [/ค่าคอม|คอมมิชชั่น/, "ค่าคอมมิชชัน"]];
const says = (text, re) => {
  const m = text.match(re);
  return Boolean(m) && !/ไม่(?:มี|รวม|ได้)?\s*$/.test(text.slice(Math.max(0, m.index - 6), m.index));
};
const REQUIRE = /^(?:รับ)?(?:เฉพาะ)?\s*(?:เพศ|อายุ|ผู้หญิง|ผู้ชาย|หญิง|ชาย|วุฒิ|จบ|มีประสบการณ์|ไม่จำเป็นต้องมีประสบการณ์|ไม่มีประสบการณ์|ประสบการณ์|มีใบขับขี่|ใบขับขี่|ขับรถ|มีรถ|พูดภาษา|พูดมลายู|พูดได้|อ่านออก|ขยัน|อดทน|ซื่อสัตย์|สุภาพ|ตรงต่อเวลา)/;

/** @returns {{job: object, missing: string[], notes: string[]}} job holds only the form fields that were found */
export function parseChatJob(raw) {
  const text = clean(raw);
  const job = {}, notes = [];
  if (!text) return { job, missing: [], notes };

  const phones = [...new Set(findPhones(text.replace(TIME, "\n")))];
  if (phones[0]) job.contact_phone = phones[0];
  if (phones.length > 1) notes.push(`พบ ${phones.length} เบอร์ ใช้เบอร์แรก (อีกเบอร์ ${phones.slice(1).join(", ")})`);
  const contact = findContact(text);
  if (contact) job.contact_name = contact;

  // Numbers that are not money go first, so they can't be read as a wage
  const time = text.match(TIME)?.[0].trim() || "";
  const body = text.replace(TIME, " \n").replace(PHONE, " ");

  const shop = findShop(body);
  if (shop) {
    job.company = shop;
    job.logo = shop.replace(new RegExp(`^(?:${SHOP})\\s*`), "").replace(/^[เแโใไ]/, "").replace(/[^ก-ฮA-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || shop.slice(0, 2);
  }
  const work = shop ? body.split(shop).join(" ") : body;

  const roles = findRoles(work);
  const label = /ตำแหน่ง(?:งาน|ที่รับ)?\s*[:=]/.test(work) ? titlePhrase(work) : "";
  const title = label || roles[0]?.title || titlePhrase(work);
  if (title) {
    job.title = title.slice(0, 120);
    const category = (findRoles(title)[0] || roles[0])?.category;
    if (category) job.category = category;
    else notes.push("เลือกหมวดหมู่เอง ระบบยังไม่รู้จักตำแหน่งนี้");
  }
  if (roles.length > 1) notes.push(`พบหลายตำแหน่ง: ${roles.map((r) => r.title).join(", ")} กรอกให้ตำแหน่งเดียว ที่เหลือต้องลงแยก`);

  const pay = findSalary(body);
  const agreed = /ตามตกลง|ตกลงกัน|ตามประสบการณ์|ตามความสามารถ/.test(body);
  if (pay) {
    const unit = { day: "วัน", month: "เดือน", hour: "ชั่วโมง" }[pay.unit];
    job.salary = `${baht(pay.min)}${pay.max > pay.min ? ` - ${baht(pay.max)}` : ""} บาท/${unit}`;
    if (pay.unit === "hour") notes.push("ค่าแรงเป็นรายชั่วโมง กรอกเงินต่อเดือนโดยประมาณเอง");
    else {
      const times = pay.unit === "day" ? WORK_DAYS : 1;
      job.salary_min = pay.min * times;
      job.salary_max = pay.max * times;
      if (pay.unit === "day") notes.push(`เงินเดือนต่ำสุด/สูงสุดคิดจากค่าแรง x ${WORK_DAYS} วัน`);
    }
    if (pay.guessed) notes.push(`ไม่ได้บอกหน่วยค่าแรง ระบบเดาว่าต่อ${unit}`);
  } else if (agreed) {
    job.salary = "ตามตกลง";
    notes.push("ค่าแรงตามตกลง ต้องใส่ช่วงเงินเดือนต่ำสุด/สูงสุดด้วย");
  }

  const place = findPlace(body);
  if (place) {
    job.location = place.name ? `${districtShort(place.name)}, ${place.province}` : place.province;
    if (!place.name) notes.push("รู้แค่จังหวัด เพิ่มอำเภอด้วย");
  }

  const people = Number(work.match(/(?<![\d.,])(\d{1,2})\s*(?:คน|อัตรา|ตำแหน่ง)/)?.[1]) || 0;
  const tags = [];
  if (/พาร์ท\s?ไทม์|พาร์ทไทม|part[\s-]?time/i.test(body)) tags.push("พาร์ทไทม์");
  else if (/งานประจำ|เต็มเวลา|full[\s-]?time/i.test(body)) tags.push("ประจำ");
  const perks = PERKS.filter(([re]) => says(body, re)).map(([, t]) => t);
  if (tags.length || perks.length) job.tags = [...tags, ...perks].join("\n");

  const bits = body.split(/\n|,|\s{2,}|\s(?=เพศ|อายุ|วุฒิ|มีประสบการณ์|ไม่จำเป็น|มีใบขับขี่|ใบขับขี่|ประกันสังคม|มีที่พัก|มีอาหาร|นราธิวาส|ยะลา|ปัตตานี)/).map((s) => s.trim()).filter(Boolean);
  const wants = [...new Set(bits.filter((b) => REQUIRE.test(b) && b.length <= 120).map((b) => b.split(/\s*(?:โทร|ติดต่อ|สอบถาม|เบอร์|ไลน์|ครับ|ค่ะ)/)[0]))];
  if (wants.length) job.requirements = wants.join("\n");

  const off = body.match(/หยุด(?:ทุก)?(?:วัน)?\s*(?:อาทิตย์ละ\s*\d\s*วัน|สัปดาห์ละ\s*\d\s*วัน|เดือนละ\s*\d\s*วัน|(?:วัน)?(?:จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์|เสาร์|อาทิตย์)(?:\s*-\s*(?:เสาร์|อาทิตย์))?)/)?.[0];
  const duty = body.match(/(?:หน้าที่|ลักษณะงาน|รายละเอียดงาน)\s*[:=]?\s*([^\n]+)/)?.[1]?.split(/โทร|ติดต่อ|สอบถาม|เบอร์|ไลน์|line/i)[0].trim();
  if (title) {
    job.description = [
      `รับ${job.title}${people ? ` ${people} คน` : ""}`,
      duty && `หน้าที่: ${duty}`,
      time && `เวลาทำงาน: ${time}`,
      off && `วันหยุด: ${off.replace(/^หยุด\s*/, "")}`,
      perks.length && `สวัสดิการ: ${perks.join(", ")}`,
    ].filter(Boolean).join("\n");
  }

  const NEED = { company: "ชื่อร้าน", title: "ตำแหน่ง", salary: "ค่าแรง", location: "สถานที่", contact_phone: "เบอร์ร้าน" };
  const missing = Object.keys(NEED).filter((k) => !job[k]).map((k) => NEED[k]);
  if (!time) missing.push("เวลาทำงาน");
  return { job, missing, notes };
}

/**
 * A message that lists several positions becomes one job per position.
 * Lines that name a position (or clauses of one line, split at "," "/" "และ") carry that job's own title, pay
 * and head count; every other line (shop, place, phone, hours, perks) is shared by all of them.
 * One position, or none, gives the same single result as parseChatJob.
 */
export function parseChatJobs(raw) {
  const text = clean(raw);
  const lines = text.split("\n");
  const shared = [], picks = []; // picks: { text }
  for (const line of lines) {
    if (findRoles(line).length < 1) { shared.push(line); continue; }
    const clauses = findRoles(line).length > 1 ? line.split(/\s*(?:,|\/|และ|กับ)\s*/).filter(Boolean) : [line];
    const pay = clauses.find((c) => findSalary(c.replace(TIME, " ").replace(PHONE, " ")));
    for (const c of clauses) {
      if (!findRoles(c).length) continue;
      picks.push({ text: pay && !findSalary(c.replace(TIME, " ").replace(PHONE, " ")) ? `${c} ${pay}` : c });
    }
  }
  const titles = new Set(picks.map((p) => findRoles(p.text)[0].title));
  if (picks.length < 2 || titles.size < 2) return [parseChatJob(raw)];
  const seen = new Set();
  return picks
    .filter((p) => { const t = findRoles(p.text)[0].title; return !seen.has(t) && seen.add(t); })
    .map((p) => parseChatJob(`${p.text}\n${shared.join("\n")}`));
}

const EMPLOYMENT = ["ประจำ", "พาร์ทไทม์", "สัญญาจ้าง"];
/** The same reading, cut to the fields of the shop's own posting form. */
export function shopFields(job) {
  const out = {};
  for (const k of ["title", "category", "salary_min", "salary_max", "requirements"]) if (job[k] !== undefined) out[k] = job[k];
  if (job.location) {
    const parts = job.location.split(", ");
    out.province = parts.pop();
    if (parts[0]) out.district = parts[0];
  }
  const tags = (job.tags || "").split("\n").filter(Boolean);
  const employment = tags.find((t) => EMPLOYMENT.includes(t));
  if (employment) out.employment = employment;
  const perks = tags.filter((t) => t !== employment);
  if (perks.length) out.tags = perks.join("\n");
  if (job.description) {
    // A shop's posting always shows monthly pay, so a daily or hourly wage is also said in words.
    const [first, ...rest] = job.description.split("\n");
    out.description = [first, /(?:วัน|ชั่วโมง)$/.test(job.salary || "") && `ค่าแรง: ${job.salary}`, ...rest].filter(Boolean).join("\n");
  }
  return out;
}
