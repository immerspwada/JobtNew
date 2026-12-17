/**
 * identity.js — client side of the identity-verification flow (selfie + ID card).
 * Images are shrunk in the browser and sent to /api/profile, which stores them in a private bucket.
 */
import { getSupabaseClient } from "./supabase.js";
import { fetchTimeout } from "../lib/http.js";

export async function profileApi(action, params = {}) {
  const supabase = getSupabaseClient();
  const { data: { session } = {} } = supabase ? await supabase.auth.getSession() : {};
  const res = await fetchTimeout("/api/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
    body: JSON.stringify({ action, ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `HTTP ${res.status}`), { status: res.status, code: data.error });
  return data;
}

/** Resize + re-encode an image File as a JPEG data URL under maxBytes. */
export async function compressImage(file, { maxDim = 1024, maxBytes = 700_000 } = {}) {
  if (!file || !file.type.startsWith("image/")) throw new Error("กรุณาเลือกไฟล์รูปภาพ");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("เปิดรูปนี้ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น");
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  let quality = 0.85;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  // base64 is ~4/3 of the binary size
  while (dataUrl.length * 0.75 > maxBytes && quality > 0.4) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  if (dataUrl.length * 0.75 > maxBytes) throw new Error("รูปใหญ่เกินไป ลองถ่ายใหม่ในที่ที่แสงพอดี");
  return dataUrl;
}
