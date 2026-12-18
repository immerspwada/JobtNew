/**
 * Support tickets — shared logic used by /api/profile (the user's side) and /api/admin (staff side).
 * Every function takes a service-role Supabase client; callers have already authenticated the user / admin.
 */
const { SITE_URL } = require("./_line");
const { decodeJpeg } = require("./_identity");

const BUCKET = "support";
const MAX_IMAGES = 3;

/** Validate attached screenshots (data URLs from the browser). Returns { buffers } or { error }. */
function decodeImages(images) {
  if (images == null || images === "") return { buffers: [] };
  if (!Array.isArray(images)) return { error: "รูปแนบไม่ถูกต้อง" };
  if (images.length > MAX_IMAGES) return { error: `แนบรูปได้ไม่เกิน ${MAX_IMAGES} รูป` };
  const buffers = [];
  for (const d of images) {
    const r = decodeJpeg(d);
    if (r.error) return { error: r.error };
    buffers.push(r.buffer);
  }
  return { buffers };
}

async function uploadImages(supabase, uid, ticketId, buffers) {
  const paths = [];
  try {
    for (let i = 0; i < buffers.length; i++) {
      const path = `${uid}/${ticketId}/${Date.now()}-${i}.jpg`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, buffers[i], { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      paths.push(path);
    }
  } catch (e) {
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
    throw e;
  }
  return paths;
}

/** Replace each message's stored paths with short-lived signed URLs. */
async function withImageUrls(supabase, messages) {
  const all = [...new Set(messages.flatMap((m) => m.images || []))];
  let map = {};
  if (all.length) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(all, 3600);
    map = Object.fromEntries((data || []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
  }
  return messages.map((m) => ({ ...m, images: (m.images || []).map((p) => map[p]).filter(Boolean) }));
}

const CATEGORIES = {
  account: "บัญชี / เข้าสู่ระบบ",
  verification: "ยืนยันตัวตน",
  job: "ประกาศงาน / ผู้สมัคร",
  employer: "ร้าน / นายจ้าง",
  bug: "เว็บมีปัญหา",
  other: "อื่น ๆ",
};
const MAX_OPEN_PER_USER = 5;
const MIN_SECONDS_BETWEEN_POSTS = 5;
const MAX_MESSAGES_PER_TICKET = 60;

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const fail = (status, error, message) => ({ status, body: { error, message } });
const ok = (body) => ({ status: 200, body });

async function lastPostAgeSeconds(supabase, ticketId) {
  const { data } = await supabase.from("ticket_messages").select("created_at").eq("ticket_id", ticketId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data ? (Date.now() - new Date(data.created_at).getTime()) / 1000 : Infinity;
}

// ─── User side ───────────────────────────────────────────────────────────────

async function userCreate(supabase, uid, body) {
  const category = str(body.category, 20);
  const subject = str(body.subject, 120);
  const message = str(body.message, 2000);
  if (!CATEGORIES[category]) return fail(400, "invalid_input", "กรุณาเลือกหมวดปัญหา");
  if (subject.length < 3) return fail(400, "invalid_input", "กรุณาใส่หัวข้ออย่างน้อย 3 ตัวอักษร");
  if (message.length < 5) return fail(400, "invalid_input", "กรุณาอธิบายปัญหาอย่างน้อย 5 ตัวอักษร");
  const imgs = decodeImages(body.images);
  if (imgs.error) return fail(400, "invalid_input", imgs.error);

  const { count } = await supabase.from("tickets").select("*", { count: "exact", head: true })
    .eq("user_id", uid).neq("status", "closed");
  if ((count || 0) >= MAX_OPEN_PER_USER)
    return fail(429, "too_many_open", `มีเรื่องที่ยังไม่ปิดครบ ${MAX_OPEN_PER_USER} เรื่องแล้ว กรุณารอแอดมินตอบหรือปิดเรื่องเดิมก่อน`);

  const { data: recent } = await supabase.from("tickets").select("created_at").eq("user_id", uid)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (recent && Date.now() - new Date(recent.created_at).getTime() < 30000)
    return fail(429, "slow_down", "ส่งเรื่องถี่เกินไป กรุณารอสักครู่");

  const { data: ticket, error } = await supabase.from("tickets").insert({ user_id: uid, category, subject }).select().single();
  if (error) throw error;
  let paths = [];
  try {
    paths = await uploadImages(supabase, uid, ticket.id, imgs.buffers);
    const { error: e2 } = await supabase.from("ticket_messages").insert({ ticket_id: ticket.id, author_id: uid, is_staff: false, body: message, images: paths });
    if (e2) throw e2;
  } catch (e) {
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
    await supabase.from("tickets").delete().eq("id", ticket.id);
    throw e;
  }
  return ok({ ticket });
}

async function userList(supabase, uid) {
  const { data, error } = await supabase.from("tickets")
    .select("id, no, category, subject, status, user_unread, created_at, last_message_at")
    .eq("user_id", uid).order("last_message_at", { ascending: false }).limit(50);
  if (error) throw error;
  return ok({ tickets: data, categories: CATEGORIES });
}

async function ownTicket(supabase, uid, id) {
  const { data } = await supabase.from("tickets").select("*").eq("id", str(id, 60)).eq("user_id", uid).maybeSingle();
  return data;
}

async function userGet(supabase, uid, id) {
  const ticket = await ownTicket(supabase, uid, id);
  if (!ticket) return fail(404, "not_found", "ไม่พบเรื่องนี้");
  const { data: messages } = await supabase.from("ticket_messages").select("id, is_staff, body, images, created_at")
    .eq("ticket_id", ticket.id).order("created_at");
  if (ticket.user_unread) await supabase.from("tickets").update({ user_unread: false }).eq("id", ticket.id);
  return ok({ ticket: { ...ticket, user_unread: false }, messages: await withImageUrls(supabase, messages || []), categories: CATEGORIES });
}

async function userReply(supabase, uid, body) {
  const ticket = await ownTicket(supabase, uid, body.id);
  if (!ticket) return fail(404, "not_found", "ไม่พบเรื่องนี้");
  const imgs = decodeImages(body.images);
  if (imgs.error) return fail(400, "invalid_input", imgs.error);
  const message = str(body.message, 2000) || (imgs.buffers.length ? "(แนบรูป)" : "");
  if (!message) return fail(400, "invalid_input", "กรุณาพิมพ์ข้อความหรือแนบรูป");
  if ((await lastPostAgeSeconds(supabase, ticket.id)) < MIN_SECONDS_BETWEEN_POSTS) return fail(429, "slow_down", "ส่งถี่เกินไป กรุณารอสักครู่");
  const { count } = await supabase.from("ticket_messages").select("*", { count: "exact", head: true }).eq("ticket_id", ticket.id);
  if ((count || 0) >= MAX_MESSAGES_PER_TICKET) return fail(429, "too_long", "เรื่องนี้ยาวเกินแล้ว กรุณาเปิดเรื่องใหม่");
  const paths = await uploadImages(supabase, uid, ticket.id, imgs.buffers);
  const { error } = await supabase.from("ticket_messages").insert({ ticket_id: ticket.id, author_id: uid, is_staff: false, body: message, images: paths });
  if (error) { if (paths.length) await supabase.storage.from(BUCKET).remove(paths); throw error; }
  await supabase.from("tickets").update({ status: "open", admin_unread: true, last_message_at: new Date().toISOString() }).eq("id", ticket.id);
  return ok({ ok: true });
}

async function userClose(supabase, uid, body) {
  const ticket = await ownTicket(supabase, uid, body.id);
  if (!ticket) return fail(404, "not_found", "ไม่พบเรื่องนี้");
  await supabase.from("tickets").update({ status: "closed" }).eq("id", ticket.id);
  return ok({ ok: true });
}

// ─── Staff side ──────────────────────────────────────────────────────────────

async function whoIs(supabase, ids) {
  if (!ids.length) return {};
  const { data } = await supabase.from("profiles").select("id, full_name, line_display_name, phone, role").in("id", ids);
  return Object.fromEntries((data || []).map((p) => [p.id, { name: p.full_name || p.line_display_name || "-", phone: p.phone || "", role: p.role }]));
}

async function adminList(supabase, body) {
  let q = supabase.from("tickets").select("id, no, user_id, category, subject, status, admin_unread, created_at, last_message_at")
    .order("last_message_at", { ascending: false }).limit(200);
  const status = str(body.status, 12);
  if (["open", "answered", "closed"].includes(status)) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw error;
  const who = await whoIs(supabase, [...new Set(data.map((t) => t.user_id))]);
  return ok({ tickets: data.map((t) => ({ ...t, user: who[t.user_id] || null })), categories: CATEGORIES });
}

async function adminGet(supabase, body) {
  const { data: ticket } = await supabase.from("tickets").select("*").eq("id", str(body.id, 60)).maybeSingle();
  if (!ticket) return fail(404, "not_found", "ไม่พบเรื่องนี้");
  const [{ data: messages }, who, { data: emp }] = await Promise.all([
    supabase.from("ticket_messages").select("id, is_staff, body, images, created_at").eq("ticket_id", ticket.id).order("created_at"),
    whoIs(supabase, [ticket.user_id]),
    supabase.from("employers").select("company_name, status").eq("owner_id", ticket.user_id).maybeSingle(),
  ]);
  if (ticket.admin_unread) await supabase.from("tickets").update({ admin_unread: false }).eq("id", ticket.id);
  return ok({ ticket: { ...ticket, admin_unread: false }, messages: await withImageUrls(supabase, messages || []), user: who[ticket.user_id] || null, employer: emp || null, categories: CATEGORIES });
}

async function adminReply(supabase, adminId, body) {
  const { data: ticket } = await supabase.from("tickets").select("*").eq("id", str(body.id, 60)).maybeSingle();
  if (!ticket) return fail(404, "not_found", "ไม่พบเรื่องนี้");
  const message = str(body.message, 2000);
  if (!message) return fail(400, "invalid_input", "กรุณาพิมพ์ข้อความตอบกลับ");
  const { error } = await supabase.from("ticket_messages").insert({ ticket_id: ticket.id, author_id: adminId, is_staff: true, body: message });
  if (error) throw error;
  await supabase.from("tickets").update({
    status: body.close === true ? "closed" : "answered", user_unread: true, admin_unread: false, last_message_at: new Date().toISOString(),
  }).eq("id", ticket.id);
  // One short LINE message per staff reply (free quota is 300/month).
  const notify = await require("./_notify").sendEventToUser(supabase, "ticket_reply", ticket.user_id, {
    subject: ticket.subject, no: ticket.no, message: message.length > 160 ? message.slice(0, 159) + "…" : message, ticketId: ticket.id,
  });
  return ok({ ok: true, notify });
}

async function adminSetStatus(supabase, body) {
  const status = str(body.status, 12);
  if (!["open", "answered", "closed"].includes(status)) return fail(400, "invalid_input", "สถานะไม่ถูกต้อง");
  const { data } = await supabase.from("tickets").update({ status }).eq("id", str(body.id, 60)).select("id").maybeSingle();
  return data ? ok({ ok: true }) : fail(404, "not_found", "ไม่พบเรื่องนี้");
}

module.exports = { CATEGORIES, userCreate, userList, userGet, userReply, userClose, adminList, adminGet, adminReply, adminSetStatus };
