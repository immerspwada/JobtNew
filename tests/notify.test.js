import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const n = createRequire(import.meta.url)("../api/_notify.js");

test("every event has a valid default template and a link", () => {
  for (const [key, ev] of Object.entries(n.EVENTS)) {
    assert.ok(!n.cleanTemplate(key, ev.def).error, key);
    assert.match(ev.link(ev.sample), /^https:\/\//, key);
  }
});

test("variables are filled; unknown braces stay; missing known ones become empty", () => {
  assert.equal(n.fill("คุณ{name} {x}", { name: "เอ" }, { name: 1 }), "คุณเอ {x}");
  assert.equal(n.fill("ยินดีต้อนรับ คุณ{name}", {}, { name: 1 }), "ยินดีต้อนรับ คุณ");
});

test("flex bubble: title, chip, rows, body and a button with readable text", () => {
  const parts = n.partsOf("app_status", n.EVENTS.app_status.def, n.EVENTS.app_status.sample, "#00BFFF");
  const m = n.buildFlex(parts);
  assert.equal(m.type, "flex");
  assert.ok(m.altText.includes("อัปเดตใบสมัครงาน"));
  const json = JSON.stringify(m);
  for (const s of ["นัดสัมภาษณ์", "พนักงานขาย", "ร้านลัคกี้", "ดูใบสมัครของฉัน", "/applications"]) assert.ok(json.includes(s), s);
  assert.equal(m.contents.footer.contents[0].contents[0].color, "#111827"); // dark text on light blue
  assert.equal(n.onColor("#10634B"), "#ffffff");
});

test("admin edits are checked", () => {
  assert.ok(n.cleanTemplate("nope", {}).error);
  assert.ok(n.cleanTemplate("welcome", { title: "", body: "x", button: "y" }).error);
  assert.ok(n.cleanTemplate("welcome", { title: "t", body: "x".repeat(601), button: "y" }).error);
  assert.deepEqual(n.cleanTemplate("welcome", { enabled: false, title: " t ", body: "b", button: "c" }).value, { enabled: false, title: "t", body: "b", button: "c" });
});

test("override falls back to default for blank fields; enabled honoured", () => {
  const t = n.templateOf("welcome", { welcome: { enabled: false, title: "สวัสดี", body: "", button: "" } });
  assert.equal(t.enabled, false);
  assert.equal(t.title, "สวัสดี");
  assert.equal(t.body, n.EVENTS.welcome.def.body);
});

test("text fallback carries the same facts and link", () => {
  const parts = n.partsOf("job_rejected", n.EVENTS.job_rejected.def, n.EVENTS.job_rejected.sample, "#00BFFF");
  const t = n.buildText(parts);
  assert.ok(t.includes("กรุณาระบุเงินเดือนให้ชัดเจน") && t.includes("/employer"));
});

const bc = createRequire(import.meta.url)("../api/_broadcast.js");
test("broadcast message: title required, https links only, site paths expanded", () => {
  assert.ok(bc.cleanMessage({ title: "" }).error);
  assert.ok(bc.cleanMessage({ title: "x", link: "http://a.test" }).error);
  assert.ok(bc.cleanMessage({ title: "x", link: "javascript:alert(1)" }).error);
  assert.match(bc.cleanMessage({ title: "x", link: "/employer" }).value.link, /^https:\/\/.+\/employer$/);
  assert.equal(bc.cleanMessage({ title: "x" }).value.button, "เปิดดู");
});

test("links to our site open inside LINE (LIFF); other links and no-LIFF setups stay as they are", () => {
  const { inLine, SITE_URL } = createRequire(import.meta.url)("../api/_line.js");
  const id = "123-abc";
  assert.equal(inLine(`${SITE_URL}/`, id), `https://liff.line.me/${id}`);
  assert.equal(inLine(SITE_URL, id), `https://liff.line.me/${id}`);
  assert.equal(inLine(`${SITE_URL}/employer`, id), `https://liff.line.me/${id}/employer`);
  assert.equal(inLine(`${SITE_URL}/support?t=9`, id), `https://liff.line.me/${id}/support?t=9`);
  assert.equal(inLine("https://example.com/a", id), "https://example.com/a");
  assert.equal(inLine(`${SITE_URL}.evil.com/a`, id), `${SITE_URL}.evil.com/a`);
  assert.equal(inLine(`${SITE_URL}/x`, ""), `${SITE_URL}/x`);
});
