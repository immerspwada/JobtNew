/** Helpers for the private "identity" storage bucket (selfie + ID card). Service-role only. */
const BUCKET = "identity";
const MAX_BYTES = 1_000_000; // per image, after decoding (the browser compresses to ~300-600 KB)

/** Decode a "data:image/jpeg;base64,..." string. Returns { buffer } or { error }. */
function decodeJpeg(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return { error: "รูปต้องเป็นไฟล์ JPEG" };
  const buffer = Buffer.from(m[1], "base64");
  if (buffer.length < 2000) return { error: "ไฟล์รูปเล็กเกินไป" };
  if (buffer.length > MAX_BYTES) return { error: "ไฟล์รูปใหญ่เกินไป (ไม่เกิน 1 MB)" };
  // JPEG magic bytes: FF D8 FF
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) return { error: "ไฟล์ไม่ใช่รูป JPEG ที่ถูกต้อง" };
  return { buffer };
}

const pathsFor = (uid) => ({ selfie: `${uid}/selfie.jpg`, idCard: `${uid}/id-card.jpg` });

async function upload(supabase, path, buffer) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, { contentType: "image/jpeg", upsert: true });
  if (error) throw error;
}

async function remove(supabase, paths) {
  const list = paths.filter(Boolean);
  if (!list.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(list);
  if (error) console.error("[identity] remove failed:", error.message);
}

/** Short-lived signed URL for one object (null when there is no path). */
async function signedUrl(supabase, path, seconds = 300) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
}

/** Map of path -> signed URL for many objects at once. */
async function signedUrls(supabase, paths, seconds = 3600) {
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(list, seconds);
  if (error) return {};
  return Object.fromEntries((data || []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

module.exports = { BUCKET, decodeJpeg, pathsFor, upload, remove, signedUrl, signedUrls };
