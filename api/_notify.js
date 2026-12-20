/**
 * LINE notifications as Flex Messages, with admin-editable templates.
 *
 * Every message the system sends is one EVENT below. An event has a fixed shape (who gets it, the
 * facts shown, where the button goes) and an editable part the admin controls from /admin:
 *   enabled · title · body · button  — text may use {variables} listed per event.
 * Overrides live in app_config key "line_templates" (JSON); anything missing falls back to the default.
 *
 * Flex layout (flat, one accent colour = the site's theme colour):
 *   JobThai Go · title · [status chip] · fact rows · body text · one button
 */
const { getSupabase } = require("./_db");
const { SITE_URL, pushLine, liffIdOf, inLine } = require("./_line");

const CONFIG_KEY = "line_templates";
const DEFAULT_BRAND = "#00BFFF";
const TONE = { ok: "#16a34a", warn: "#ea580c", bad: "#dc2626", info: null }; // null = theme colour

/** The catalogue. `vars` documents what {…} the admin may use; `sample` feeds the preview and the test send. */
const EVENTS = {
  welcome: {
    label: "ต้อนรับคนมาใหม่",
    who: "ผู้ใช้ที่เข้าสู่ระบบด้วย LINE ครั้งแรก",
    tone: "info",
    vars: { name: "ชื่อ LINE" },
    sample: { name: "สมชาย" },
    def: { enabled: true, title: "ยินดีต้อนรับ คุณ{name}", body: "ขอบคุณที่ใช้ JobThai Go\nดูงานใกล้บ้านและสมัครได้ในไม่กี่แตะ เราจะแจ้งผลการสมัครให้ทางนี้", button: "ดูงานทั้งหมด" },
    link: () => `${SITE_URL}/`,
  },
  app_status: {
    label: "ผลใบสมัคร",
    who: "ผู้สมัคร เมื่อนายจ้างเปลี่ยนสถานะใบสมัคร",
    tone: (v) => ({ accepted: "ok", reviewed: "ok", interview: "info", rejected: "bad" }[v.statusKey] || "info"),
    vars: { job: "ตำแหน่ง", company: "ร้าน/บริษัท", status: "สถานะ", note: "ข้อความตามสถานะ" },
    sample: { job: "พนักงานขาย", company: "ร้านลัคกี้", status: "นัดสัมภาษณ์", statusKey: "interview", note: "นายจ้างต้องการนัดสัมภาษณ์ จะติดต่อกลับทางเบอร์โทรที่คุณให้ไว้" },
    def: { enabled: true, title: "อัปเดตใบสมัครงาน", body: "{note}", button: "ดูใบสมัครของฉัน" },
    chip: (v) => v.status,
    rows: (v) => [["ตำแหน่ง", v.job], ["ร้าน", v.company]],
    link: () => `${SITE_URL}/applications`,
  },
  new_applicants: {
    label: "มีผู้สมัครใหม่ (ถึงนายจ้าง)",
    who: "นายจ้าง สรุปวันละครั้ง",
    tone: "info",
    vars: { count: "จำนวนผู้สมัคร", list: "รายการงานและจำนวน" },
    sample: { count: "3", list: "• พนักงานขาย — 2 คน\n• แคชเชียร์ — 1 คน" },
    def: { enabled: true, title: "มีผู้สมัครใหม่ {count} คน", body: "{list}\n\nติดต่อผู้สมัครเร็ว โอกาสได้คนสูงขึ้น", button: "ดูผู้สมัคร" },
    link: () => `${SITE_URL}/employer`,
  },
  admin_applicants: {
    label: "ใบสมัครที่ไม่มีร้านรับแจ้ง (ถึงแอดมิน)",
    who: "แอดมินที่ผูก LINE สรุปวันละครั้ง",
    tone: "warn",
    vars: { count: "จำนวนใบสมัคร", list: "รายการงานและจำนวน" },
    sample: { count: "2", list: "• พนักงานเสิร์ฟ — 2 คน" },
    def: { enabled: true, title: "ใบสมัครรอคุณส่งต่อ {count} ใบ", body: "{list}\n\nงานเหล่านี้ยังไม่มีร้านที่รับแจ้งทาง LINE กรุณาติดต่อร้านให้", button: "ดูใบสมัคร" },
    link: () => `${SITE_URL}/admin#applications`,
  },
  shop_approved: {
    label: "อนุมัติร้านแล้ว",
    who: "นายจ้าง เมื่อแอดมินอนุมัติร้าน",
    tone: "ok",
    vars: { shop: "ชื่อร้าน", next: "สิ่งที่เกิดต่อ (งานที่ขึ้นเว็บแล้ว หรือชวนลงประกาศ)" },
    sample: { shop: "ร้านลัคกี้", next: "งาน “พนักงานเสิร์ฟ” ขึ้นหน้าเว็บแล้ว รอรับผู้สมัครได้เลย" },
    def: { enabled: true, title: "ร้านได้รับอนุมัติแล้ว", body: "ร้าน “{shop}” ได้รับอนุมัติ\n{next}", button: "ดูร้านของฉัน" },
    chip: () => "อนุมัติแล้ว",
    link: () => `${SITE_URL}/employer`,
  },
  shop_suspended: {
    label: "ระงับร้าน",
    who: "นายจ้าง เมื่อแอดมินระงับร้าน",
    tone: "bad",
    vars: { shop: "ชื่อร้าน" },
    sample: { shop: "ร้านลัคกี้" },
    def: { enabled: true, title: "บัญชีนายจ้างถูกระงับ", body: "ร้าน “{shop}” ถูกระงับ งานที่เปิดอยู่ถูกปิดแล้ว\nหากมีข้อสงสัย ติดต่อแอดมินได้", button: "ติดต่อแอดมิน" },
    chip: () => "ถูกระงับ",
    link: () => `${SITE_URL}/support`,
  },
  job_approved: {
    label: "งานขึ้นเว็บแล้ว",
    who: "นายจ้าง เมื่อแอดมินเผยแพร่งาน",
    tone: "ok",
    vars: { job: "ตำแหน่ง" },
    sample: { job: "พนักงานขาย" },
    def: { enabled: true, title: "งานขึ้นเว็บแล้ว", body: "งาน “{job}” เผยแพร่แล้ว อยู่บนเว็บ 30 วัน\nทำโปสเตอร์แชร์ลง Facebook เพื่อให้คนเห็นมากขึ้น", button: "จัดการงาน" },
    chip: () => "เผยแพร่แล้ว",
    link: () => `${SITE_URL}/employer`,
  },
  job_rejected: {
    label: "งานต้องแก้ไข",
    who: "นายจ้าง เมื่อแอดมินส่งงานกลับ",
    tone: "warn",
    vars: { job: "ตำแหน่ง", reason: "เหตุผลจากแอดมิน" },
    sample: { job: "พนักงานขาย", reason: "กรุณาระบุเงินเดือนให้ชัดเจน" },
    def: { enabled: true, title: "งานยังไม่ผ่านการตรวจสอบ", body: "งาน “{job}”\nเหตุผล: {reason}\nแก้ไขแล้วส่งใหม่ได้เลย", button: "แก้ไขงาน" },
    chip: () => "ต้องแก้ไข",
    link: () => `${SITE_URL}/employer`,
  },
  verify_approved: {
    label: "ยืนยันตัวตนผ่าน",
    who: "ผู้สมัคร เมื่อแอดมินอนุมัติบัตร",
    tone: "ok",
    vars: {},
    sample: {},
    def: { enabled: true, title: "ยืนยันตัวตนสำเร็จ", body: "ใบสมัครของคุณจะมีป้ายยืนยันตัวตน และขึ้นก่อนในรายชื่อผู้สมัครของนายจ้าง", button: "ดูงาน" },
    chip: () => "ยืนยันแล้ว",
    link: () => `${SITE_URL}/`,
  },
  verify_rejected: {
    label: "ยืนยันตัวตนไม่ผ่าน",
    who: "ผู้สมัคร เมื่อแอดมินไม่อนุมัติบัตร",
    tone: "warn",
    vars: { reason: "เหตุผลจากแอดมิน" },
    sample: { reason: "รูปบัตรไม่ชัด" },
    def: { enabled: true, title: "ยืนยันตัวตนไม่ผ่าน", body: "เหตุผล: {reason}\nส่งรูปใหม่ได้ที่หน้าโปรไฟล์", button: "ส่งรูปใหม่" },
    chip: () => "ไม่ผ่าน",
    link: () => `${SITE_URL}/profile`,
  },
  ticket_reply: {
    label: "แอดมินตอบเรื่องแจ้งปัญหา",
    who: "ผู้แจ้งปัญหา เมื่อแอดมินตอบ",
    tone: "info",
    vars: { subject: "หัวข้อ", no: "เลขที่เรื่อง", message: "ข้อความตอบ (ย่อ)" },
    sample: { subject: "สมัครงานไม่ได้", no: "12", message: "ลองออกจากระบบแล้วเข้าใหม่อีกครั้งครับ" },
    def: { enabled: true, title: "แอดมินตอบเรื่องของคุณ", body: "“{subject}” (#{no})\n{message}", button: "ดูและตอบกลับ" },
    link: (v) => `${SITE_URL}/support${v.ticketId ? `?t=${encodeURIComponent(v.ticketId)}` : ""}`,
  },
};

const LIMITS = { title: 80, body: 600, button: 20 };

// ── Templates (admin overrides) ──────────────────────────────────────────────
let cache = { at: 0, value: null };
async function loadOverrides(supabase = getSupabase(), fresh = false) {
  if (!fresh && cache.value && Date.now() - cache.at < 60000) return cache.value;
  let value = {};
  try {
    const { data } = await supabase.from("app_config").select("value").eq("key", CONFIG_KEY).maybeSingle();
    value = data?.value ? JSON.parse(data.value) : {};
  } catch { value = {}; }
  cache = { at: Date.now(), value };
  return value;
}

/** Effective template of one event (default + admin override). */
function templateOf(key, overrides) {
  const ev = EVENTS[key];
  const o = (overrides || {})[key] || {};
  const pick = (f) => (typeof o[f] === "string" && o[f].trim() ? o[f] : ev.def[f]);
  return { enabled: typeof o.enabled === "boolean" ? o.enabled : ev.def.enabled, title: pick("title"), body: pick("body"), button: pick("button") };
}

/** Clean an admin edit. Returns { value } or { error }. */
function cleanTemplate(key, input = {}) {
  if (!EVENTS[key]) return { error: "ไม่รู้จักข้อความนี้" };
  const out = { enabled: input.enabled !== false };
  for (const f of ["title", "body", "button"]) {
    const s = String(input[f] ?? "").replace(/\r/g, "").trim();
    if (!s) return { error: `กรุณากรอก${{ title: "หัวข้อ", body: "ข้อความ", button: "ข้อความบนปุ่ม" }[f]}` };
    if (s.length > LIMITS[f]) return { error: `${{ title: "หัวข้อ", body: "ข้อความ", button: "ข้อความบนปุ่ม" }[f]}ยาวเกิน ${LIMITS[f]} ตัวอักษร` };
    out[f] = s;
  }
  return { value: out };
}

async function saveTemplate(supabase, key, value) {
  const all = { ...(await loadOverrides(supabase, true)) };
  if (value === null) delete all[key]; else all[key] = value;
  const { error } = await supabase.from("app_config").upsert({ key: CONFIG_KEY, value: JSON.stringify(all) }, { onConflict: "key" });
  if (error) throw error;
  cache = { at: Date.now(), value: all };
  return templateOf(key, all);
}

// ── Flex builder ─────────────────────────────────────────────────────────────
// Known variables are filled (empty when unknown for this person); anything else in braces is left as typed.
const fill = (text, vars, known = vars) => String(text || "").replace(/\{(\w+)\}/g, (m, k) => (k in known || k in vars ? String(vars[k] ?? "") : m)).replace(/[ \t]+\n/g, "\n").trim();
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Readable text colour on top of a background colour. */
function onColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.4 ? "#111827" : "#ffffff";
}

/**
 * Flex bubble from plain parts. Pure: no I/O (tested in tests/notify.test.js).
 * @returns {{type:"flex", altText:string, contents:object}}
 */
function buildFlex({ title, chip, chipColor, rows = [], body, button, uri, brand = DEFAULT_BRAND }) {
  const accent = chipColor || brand;
  const contents = [
    { type: "text", text: "JobThai Go", size: "xs", color: "#6b7280", weight: "bold" },
    { type: "text", text: cut(title, 80), size: "lg", weight: "bold", color: "#111827", wrap: true, margin: "sm" },
  ];
  if (chip) {
    contents.push({
      type: "box", layout: "horizontal", margin: "md",
      contents: [{
        type: "box", layout: "vertical", flex: 0, cornerRadius: "8px", paddingAll: "4px", paddingStart: "10px", paddingEnd: "10px",
        backgroundColor: accent + "1F",
        contents: [{ type: "text", text: cut(chip, 30), size: "sm", weight: "bold", color: accent }],
      }],
    });
  }
  const facts = rows.filter(([, v]) => v);
  if (facts.length) {
    contents.push({ type: "separator", margin: "lg", color: "#e5e7eb" });
    contents.push({
      type: "box", layout: "vertical", margin: "lg", spacing: "sm",
      contents: facts.map(([k, v]) => ({
        type: "box", layout: "baseline", spacing: "md",
        contents: [
          { type: "text", text: k, size: "sm", color: "#6b7280", flex: 2 },
          { type: "text", text: cut(String(v), 80), size: "sm", color: "#111827", flex: 5, wrap: true },
        ],
      })),
    });
  }
  if (body && body.trim()) contents.push({ type: "text", text: cut(body.trim(), 1000), size: "sm", color: "#374151", wrap: true, margin: "lg" });

  const bubble = { type: "bubble", size: "mega", body: { type: "box", layout: "vertical", paddingAll: "20px", contents } };
  if (button && uri) {
    bubble.footer = {
      type: "box", layout: "vertical", paddingAll: "16px", paddingTop: "0px",
      contents: [{
        type: "box", layout: "vertical", cornerRadius: "12px", backgroundColor: brand, paddingAll: "12px",
        action: { type: "uri", label: cut(button, 20), uri },
        contents: [{ type: "text", text: cut(button, 20), align: "center", weight: "bold", size: "md", color: onColor(brand) }],
      }],
    };
  }
  const alt = cut([title, chip].filter(Boolean).join(" · "), 390);
  return { type: "flex", altText: alt || "JobThai Go", contents: bubble };
}

/** Plain-text twin of the same message: sent if LINE ever rejects the Flex one. */
function buildText({ title, chip, rows = [], body, button, uri }) {
  return [
    `🔔 ${title}`,
    chip ? `สถานะ: ${chip}` : "",
    ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    body ? `\n${body}` : "",
    uri ? `\n${button || "ดูเพิ่มเติม"}: ${uri}` : "",
  ].filter(Boolean).join("\n");
}

async function brandColor(supabase) {
  try {
    const { data } = await supabase.from("app_config").select("value").eq("key", "theme_color").maybeSingle();
    return /^#[0-9a-fA-F]{6}$/.test(data?.value || "") ? data.value : DEFAULT_BRAND;
  } catch { return DEFAULT_BRAND; }
}

/** Parts of one event's message (template + facts), ready for buildFlex/buildText. */
function partsOf(key, tpl, vars, brand) {
  const ev = EVENTS[key];
  const toneKey = typeof ev.tone === "function" ? ev.tone(vars) : ev.tone;
  return {
    title: fill(tpl.title, vars, ev.vars) || ev.label,
    chip: ev.chip ? ev.chip(vars) : "",
    chipColor: TONE[toneKey] || null,
    rows: ev.rows ? ev.rows(vars) : [],
    body: fill(tpl.body, vars, ev.vars),
    button: fill(tpl.button, vars, ev.vars) || "เปิดดู",
    uri: ev.link(vars),
    brand,
  };
}

/** Build the LINE messages for an event (the admin preview and the tests use this too). */
async function messagesFor(supabase, key, vars, { template } = {}) {
  const tpl = template || templateOf(key, await loadOverrides(supabase));
  const parts = partsOf(key, tpl, vars, await brandColor(supabase));
  parts.uri = inLine(parts.uri, await liffIdOf(supabase)); // the button opens the app inside LINE
  return { tpl, parts, flex: buildFlex(parts), text: buildText(parts) };
}

/**
 * Send one event to a LINE user id. Never throws.
 * Returns { sent } or { sent:false, reason } — reason "disabled" when the admin turned this message off.
 */
async function sendEvent(supabase, key, lineId, vars = {}, opts = {}) {
  try {
    if (!EVENTS[key]) return { sent: false, reason: "unknown_event" };
    if (!lineId) return { sent: false, reason: "no_line" };
    const { tpl, flex, text } = await messagesFor(supabase, key, vars, opts);
    if (!tpl.enabled && !opts.force) return { sent: false, reason: "disabled" };
    const r = await pushLine(supabase, lineId, [flex]);
    if (r.sent || r.reason !== "bad_message") return r;
    return pushLine(supabase, lineId, text); // the Flex was refused: the person still gets the news
  } catch (err) {
    console.error("[notify]", key, err.message);
    return { sent: false, reason: "error" };
  }
}

/** Same, addressed by profile id. */
async function sendEventToUser(supabase, key, userId, vars = {}, opts = {}) {
  const { data } = await supabase.from("profiles").select("line_id").eq("id", userId).maybeSingle();
  if (!data?.line_id) return { sent: false, reason: "no_line" };
  return sendEvent(supabase, key, data.line_id, vars, opts);
}

/** Ask LINE whether a message is valid, without sending it (free, no quota). { ok } or { ok:false, error }. */
async function validateWithLine(supabase, messages) {
  const { lineToken } = require("./_line");
  const token = await lineToken(supabase);
  if (!token) return { ok: true, skipped: true };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch("https://api.line.me/v2/bot/message/validate/push", {
      method: "POST", signal: ctl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages }),
    }).finally(() => clearTimeout(t));
    if (r.ok) return { ok: true };
    const e = await r.json().catch(() => ({}));
    return { ok: false, error: [e.message, ...(e.details || []).map((d) => `${d.property}: ${d.message}`)].filter(Boolean).join(" · ") };
  } catch { return { ok: true, skipped: true }; } // LINE unreachable: don't block saving
}

/** For the admin: every event with its effective template, defaults and variables. */
async function listTemplates(supabase) {
  const overrides = await loadOverrides(supabase, true);
  const brand = await brandColor(supabase);
  return Object.entries(EVENTS).map(([key, ev]) => ({
    key, label: ev.label, who: ev.who, vars: ev.vars, sample: ev.sample,
    template: templateOf(key, overrides), defaults: ev.def, customized: Boolean(overrides[key]),
    // Fixed parts of the message, filled with the sample, for the admin's live preview.
    preview: (({ chip, chipColor, rows, uri }) => ({ chip, chipColor, rows, uri, brand }))(partsOf(key, ev.def, ev.sample, brand)),
  }));
}

module.exports = { validateWithLine, EVENTS, LIMITS, buildFlex, buildText, onColor, fill, templateOf, cleanTemplate, saveTemplate, listTemplates, messagesFor, sendEvent, sendEventToUser, partsOf };
