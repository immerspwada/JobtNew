/**
 * Job poster for sharing on Facebook / LINE groups.
 * Draws a 1080×1350 (4:5, Facebook's tallest feed size) flat 2D image of one job on a canvas,
 * in the site's theme colours, plus a ready-to-paste caption. Runs fully in the browser: no upload,
 * no server function, nothing stored.
 */

export const POSTER_W = 1080;
export const POSTER_H = 1350;
const FONT = '"Noto Sans Thai", "Sukhumvit Set", Tahoma, system-ui, sans-serif';
const PROVINCES = ["ปัตตานี", "ยะลา", "นราธิวาส", "สงขลา", "สตูล"];

/** Theme colours from the page's CSS variables (set by theme.js), with safe defaults. */
function themeColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    brand: v("--brand", "#00bfff"),
    onBrand: v("--on-brand", "#00131a"),
    brandText: v("--brand-text", "#007aa3"),
    brandSoft: v("--brand-soft", "#e0f7ff"),
    ink: v("--ink", "#17202a"),
    muted: v("--muted", "#5f7280"),
    line: v("--line", "#e6eaee"),
    bg: v("--bg", "#f7f8fa"),
  };
}

/** Split text into breakable pieces: Thai has no spaces, so break on words (Intl.Segmenter) where available. */
function pieces(text) {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    return [...new Intl.Segmenter("th", { granularity: "word" }).segment(text)].map((s) => s.segment);
  }
  return [...text];
}

/** Wrap text to lines no wider than maxWidth; the last allowed line ends with "…" if text is cut. */
export function wrapText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = "";
  for (const p of pieces(String(text || "").replace(/\s+/g, " ").trim())) {
    const next = line + p;
    if (ctx.measureText(next).width <= maxWidth || !line) { line = next; continue; }
    lines.push(line.trim());
    line = p.trimStart();
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line.trim());
  else if (line && lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(last + "…").width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last + "…";
  }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous"; // without CORS the image fails to load instead of tainting the canvas
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), 6000);
  });
}

const asList = (v) => {
  if (Array.isArray(v)) return v;
  try { const parsed = JSON.parse(v || "[]"); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
};
const tagsOf = (job) => asList(job.tags).filter(Boolean);
const reqsOf = (job) => asList(job.requirements).map((r) => String(r).trim()).filter(Boolean);
const provinceOf = (job) => PROVINCES.find((p) => String(job.location || "").includes(p)) || "";
const MODE_TH = { "On-site": "ทำที่สถานที่ทำงาน", Hybrid: "ผสม ที่ทำงาน + ที่บ้าน", Remote: "ทำงานที่บ้าน" };

/** Link that opens this job on the site. */
export function jobLink(job, origin = location.origin) {
  return `${origin}/job/${encodeURIComponent(job.id)}`; // /job/… shows the job in Facebook / LINE previews
}

/** Ready-to-paste post text for Facebook / LINE. */
export function posterCaption(job, link = jobLink(job)) {
  const prov = provinceOf(job);
  const reqs = reqsOf(job).slice(0, 3);
  const kind = tagsOf(job).find((t) => ["ประจำ", "พาร์ทไทม์", "สัญญาจ้าง"].includes(t));
  return [
    `📢 รับสมัคร ${job.title}${kind ? ` (${kind})` : ""}`,
    `🏪 ${job.company}`,
    `📍 ${job.location}`,
    job.salary ? `💰 ${job.salary}` : "",
    reqs.length ? `\nคุณสมบัติ\n${reqs.map((r) => `✅ ${r}`).join("\n")}` : "",
    `\n👉 ดูรายละเอียดและสมัครได้ที่\n${link}`,
    `\n${prov ? `#หางาน${prov} #งาน${prov}` : "#หางาน"} #รับสมัครงาน #JobThaiGo`,
  ].filter(Boolean).join("\n");
}

/**
 * Draw the poster. Returns the canvas.
 * @param {object} job  title, company, location, salary, tags, requirements, mode
 * @param {object} opts logo (image URL), link (job URL shown at the bottom)
 */
export async function drawJobPoster(job, { logo = "", link = jobLink(job) } = {}) {
  const c = themeColors();
  const canvas = document.createElement("canvas");
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext("2d");
  try { await document.fonts?.load(`700 40px ${FONT}`); } catch { /* system font is fine */ }
  const logoImg = await loadImage(logo);
  const font = (w, px) => `${w} ${px}px ${FONT}`;
  const M = 64; // outer margin

  // Background
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  // Top band: what this is
  ctx.fillStyle = c.brand;
  ctx.fillRect(0, 0, POSTER_W, 190);
  ctx.fillStyle = c.onBrand;
  ctx.textBaseline = "middle";
  ctx.font = font(700, 72);
  ctx.fillText("รับสมัครงาน", M, 98);
  ctx.font = font(600, 34);
  ctx.textAlign = "right";
  ctx.fillText("JobThai Go", POSTER_W - M, 98);
  ctx.textAlign = "left";

  // Card
  const cx = M, cy = 240, cw = POSTER_W - M * 2, ch = 860;
  ctx.fillStyle = "#fff";
  roundRect(ctx, cx, cy, cw, ch, 40);
  ctx.fill();
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  const px = cx + 56;
  const inner = cw - 112;
  // Content runs twice: invisibly to measure its height, then for real, centred in the card.
  const content = (y) => {

    // Shop: logo + name + location
    const L = 120;
    ctx.save();
    ctx.beginPath();
    ctx.arc(px + L / 2, y + L / 2, L / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = c.brandSoft;
    ctx.fill();
    ctx.clip();
    if (logoImg) {
      const s = Math.min(logoImg.width, logoImg.height);
      ctx.drawImage(logoImg, (logoImg.width - s) / 2, (logoImg.height - s) / 2, s, s, px, y, L, L);
    } else {
      ctx.fillStyle = c.brandText;
      ctx.font = font(700, 56);
      ctx.textAlign = "center";
      ctx.fillText([...String(job.company || "?").trim()][0] || "?", px + L / 2, y + L / 2 + 2);
      ctx.textAlign = "left";
    }
    ctx.restore();
    const tx = px + L + 32, tw = inner - L - 32;
    ctx.fillStyle = c.ink;
    ctx.font = font(700, 42);
    ctx.fillText(wrapText(ctx, job.company, tw, 1)[0] || "", tx, y + 38);
    ctx.fillStyle = c.muted;
    ctx.font = font(400, 34);
    ctx.fillText(wrapText(ctx, job.location || "", tw, 1)[0] || "", tx, y + 88);
    y += L + 56;

    // Job title (biggest)
    ctx.fillStyle = c.ink;
    ctx.font = font(700, 76);
    const titleLines = wrapText(ctx, job.title, inner, 2);
    for (const t of titleLines) { ctx.fillText(t, px, y + 40); y += 96; }
    y += 12;

    // Salary pill
    if (job.salary) {
      ctx.font = font(700, 50);
      const s = wrapText(ctx, job.salary, inner - 64, 1)[0];
      const sw = Math.min(inner, ctx.measureText(s).width + 64);
      ctx.fillStyle = c.brandSoft;
      roundRect(ctx, px, y, sw, 96, 24);
      ctx.fill();
      ctx.fillStyle = c.brandText;
      ctx.fillText(s, px + 32, y + 50);
      y += 96 + 40;
    }

    // Facts line: employment type · work mode
    const facts = [tagsOf(job).find((t) => ["ประจำ", "พาร์ทไทม์", "สัญญาจ้าง"].includes(t)), MODE_TH[job.mode] || job.mode].filter(Boolean);
    if (facts.length) {
      ctx.fillStyle = c.muted;
      ctx.font = font(500, 36);
      ctx.fillText(wrapText(ctx, facts.join("  ·  "), inner, 1)[0], px, y + 20);
      y += 72;
    }

    // Divider + up to 3 requirements
    const reqs = reqsOf(job);
    if (reqs.length) {
      ctx.fillStyle = c.line;
      ctx.fillRect(px, y, inner, 2);
      y += 48;
      ctx.font = font(400, 36);
      for (const r of reqs.slice(0, 3)) {
        ctx.fillStyle = c.brandText;
        ctx.beginPath();
        ctx.arc(px + 10, y + 2, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = c.ink;
        ctx.fillText(wrapText(ctx, r, inner - 40, 1)[0], px + 40, y + 4);
        y += 62;
      }
    }
    return y - 22; // last row's trailing gap
  };
  ctx.globalAlpha = 0;
  const used = content(0);
  ctx.globalAlpha = 1;
  content(cy + Math.max(56, (ch - used) / 2));

  // Bottom call to action
  const by = cy + ch + 56;
  ctx.fillStyle = c.brand;
  roundRect(ctx, M, by, POSTER_W - M * 2, 150, 32);
  ctx.fill();
  ctx.fillStyle = c.onBrand;
  ctx.textAlign = "center";
  ctx.font = font(700, 46);
  ctx.fillText("สมัครได้ที่", POSTER_W / 2, by + 50);
  ctx.font = font(600, 38);
  ctx.fillText(wrapText(ctx, link.replace(/^https?:\/\//, "").replace(/\/(?:\?job=|job\/).*$/, ""), POSTER_W - M * 2 - 64, 1)[0], POSTER_W / 2, by + 106);
  ctx.textAlign = "left";

  return canvas;
}

/** Canvas → JPEG Blob. */
export function posterBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("สร้างรูปไม่สำเร็จ"))), "image/jpeg", 0.92));
}

/** Safe file name for the poster. */
export function posterFileName(job) {
  return `jobthaigo-${String(job.title || "job").replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 40)}.jpg`;
}

/**
 * Open a bottom sheet with the poster preview and the share actions:
 * share/save the image (one primary button), copy the post text, copy the link.
 * Self-contained (injects its own CSS from the theme variables) so any page can use it.
 */
export async function openPosterSheet(job, { logo = "", link = jobLink(job), onEvent = () => {}, onOpen = () => {}, onClose = () => {} } = {}) {
  if (!document.getElementById("poster-css")) {
    const st = document.createElement("style");
    st.id = "poster-css";
    st.textContent = `
      .ps-back{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}
      .ps{background:var(--card,#fff);width:100%;max-width:480px;max-height:94vh;overflow:auto;border-radius:20px 20px 0 0;padding:12px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 8px 24px rgba(0,0,0,.1);font-family:inherit;color:var(--ink,#17202a)}
      .ps-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
      .ps-top h2{font-size:18px;margin:0}
      .ps-x{width:44px;height:44px;border-radius:999px;border:1px solid var(--line,#e6eaee);background:#fff;font-size:20px;cursor:pointer;color:var(--ink,#17202a)}
      .ps-img{display:block;width:100%;aspect-ratio:4/5;border-radius:12px;border:1px solid var(--line,#e6eaee);background:var(--bg,#f7f8fa);object-fit:contain}
      .ps-wait{display:grid;place-items:center;aspect-ratio:4/5;border-radius:12px;background:var(--bg,#f7f8fa);color:var(--muted,#5f7280);font-size:14px}
      .ps-hint{font-size:13px;color:var(--muted,#5f7280);margin:10px 0;line-height:1.5}
      .ps-main{display:block;width:100%;min-height:48px;border-radius:12px;border:0;background:var(--brand,#00bfff);color:var(--on-brand,#00131a);font:inherit;font-size:16px;font-weight:700;cursor:pointer}
      .ps-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
      .ps-row button{min-height:44px;border-radius:12px;border:1px solid var(--line,#e6eaee);background:#fff;color:var(--ink,#17202a);font:inherit;font-size:14px;cursor:pointer}
      .ps-cap{width:100%;box-sizing:border-box;margin-top:10px;min-height:120px;border:1px solid var(--line,#e6eaee);border-radius:12px;padding:10px;font:inherit;font-size:13px;line-height:1.5;color:var(--ink,#17202a);resize:vertical}
      .ps-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9001;background:var(--ink,#17202a);color:#fff;padding:10px 16px;border-radius:12px;font-size:14px}
      @media (min-width:700px){.ps-back{align-items:center}.ps{border-radius:16px}}
    `;
    document.head.appendChild(st);
  }
  const caption = posterCaption(job, link);
  const back = document.createElement("div");
  back.className = "ps-back";
  back.innerHTML = `<div class="ps" role="dialog" aria-modal="true" aria-label="โปสเตอร์ประกาศงาน">
    <div class="ps-top"><h2>โปสเตอร์แชร์งาน</h2><button class="ps-x" type="button" aria-label="ปิด">×</button></div>
    <div class="ps-wait">กำลังสร้างรูป…</div>
    <p class="ps-hint">โพสต์รูปนี้ใน Facebook หรือกลุ่ม LINE แล้ววางข้อความด้านล่าง (มีลิงก์สมัคร) เป็นคำบรรยาย</p>
    <button class="ps-main" type="button" disabled>แชร์รูป</button>
    <div class="ps-row"><button type="button" data-ps="cap">คัดลอกข้อความโพสต์</button><button type="button" data-ps="link">คัดลอกลิงก์งาน</button></div>
    <textarea class="ps-cap" readonly aria-label="ข้อความโพสต์"></textarea>
  </div>`;
  back.querySelector(".ps-cap").value = caption;
  document.body.appendChild(back);
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  let url = "";
  const close = () => { back.remove(); document.body.style.overflow = prevOverflow; if (url) URL.revokeObjectURL(url); document.removeEventListener("keydown", onKey); onClose(); };
  onOpen(close); // lets the page close it with the back button
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  back.addEventListener("click", (e) => { if (e.target === back || e.target.closest(".ps-x")) close(); });
  const say = (msg) => { const t = document.createElement("div"); t.className = "ps-toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); };
  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); say(msg); }
    catch { const ta = back.querySelector(".ps-cap"); ta.value = text; ta.select(); say("กดค้างที่ข้อความแล้วเลือก คัดลอก"); }
  };
  back.querySelector('[data-ps="cap"]').onclick = () => { copy(caption, "คัดลอกข้อความแล้ว"); onEvent("caption"); };
  back.querySelector('[data-ps="link"]').onclick = () => { copy(link, "คัดลอกลิงก์แล้ว"); onEvent("link"); };

  let blob;
  try {
    blob = await posterBlob(await drawJobPoster(job, { logo, link }));
  } catch (err) {
    back.querySelector(".ps-wait").textContent = "สร้างรูปไม่สำเร็จ ยังคัดลอกข้อความโพสต์ได้";
    return;
  }
  if (!back.isConnected) return;
  url = URL.createObjectURL(blob);
  const img = document.createElement("img");
  img.className = "ps-img";
  img.alt = `โปสเตอร์รับสมัคร ${job.title}`;
  img.src = url;
  back.querySelector(".ps-wait").replaceWith(img);

  const file = new File([blob], posterFileName(job), { type: "image/jpeg" });
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const main = back.querySelector(".ps-main");
  main.disabled = false;
  main.textContent = canShare ? "แชร์รูป" : "บันทึกรูป";
  main.onclick = async () => {
    if (canShare) {
      // Copy the caption first: most apps drop the text that comes with a shared image.
      try { await navigator.clipboard.writeText(caption); } catch { /* still share the image */ }
      try { await navigator.share({ files: [file], text: caption }); onEvent("share"); say("คัดลอกข้อความไว้แล้ว วางเป็นคำบรรยายได้เลย"); }
      catch (err) { if (err?.name !== "AbortError") say("แชร์ไม่สำเร็จ ลองกดบันทึกรูปแทน"); }
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onEvent("download");
    say("บันทึกรูปแล้ว");
  };
}
