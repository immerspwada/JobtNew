// Service area: the three southern border provinces.
export const PROVINCES = ["นราธิวาส", "ยะลา", "ปัตตานี"];

// Approximate city centres, used to pick the nearest province from GPS.
export const PROVINCE_CENTRES = {
  นราธิวาส: [6.4255, 101.8253],
  ยะลา: [6.541, 101.2804],
  ปัตตานี: [6.8693, 101.2505],
};

export const MAX_GPS_DISTANCE_KM = 100;

export function distanceKm([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Nearest of the three provinces, or null when the position is too far from all of them. */
export function nearestProvince(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best = null;
  for (const [name, centre] of Object.entries(PROVINCE_CENTRES)) {
    const d = distanceKm([lat, lon], centre);
    if (!best || d < best.d) best = { name, d };
  }
  return best && best.d <= MAX_GPS_DISTANCE_KM ? best.name : null;
}

/**
 * Detailed current address from GPS ("123 ถนนวงเวียน 1 · อ.เมืองยะลา จ.ยะลา") via OpenStreetMap's
 * reverse geocoder. House numbers exist only where OSM contributors mapped them, so the result falls back
 * to road, neighbourhood or sub-district. The coordinates leave the device only for this one request,
 * are never stored, and are not tied to the account. Returns null on any failure or outside the service area.
 */
export async function placeLabel(lat, lon, { timeoutMs = 6000 } = {}) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const q = new URLSearchParams({
    format: "jsonv2",
    lat: lat.toFixed(5),
    lon: lon.toFixed(5),
    zoom: "18",
    addressdetails: "1",
    "accept-language": "th",
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${q}`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const a = (await res.json()).address || {};
    const province = (a.province || a.state || "").replace(/^จังหวัด/, "");
    if (!PROVINCES.includes(province)) return null; // outside the service area: show nothing
    const district = (a.county || a.city_district || a.district || "").replace(/^อำเภอ/, "");
    const subdistrict = (a.suburb || "").replace(/^(ตำบล|ต\.)/, "");
    const street = [a.house_number, a.road].filter(Boolean).join(" ");
    const area = a.neighbourhood || a.village || a.hamlet || (subdistrict ? `ต.${subdistrict}` : "");
    const head = [street, area].filter(Boolean).join(" ");
    const tail = [district ? `อ.${district}` : "", `จ.${province}`].filter(Boolean).join(" ");
    return head ? `${head} · ${tail}` : tail;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Postal code → province / district (all 3 provinces: นราธิวาส, ยะลา, ปัตตานี) ───────────────
// Source: public Thai administrative dataset (kongvut/thai-province-data). A few codes cover 2+ districts.
export const ZIP_AREAS = {"94000":["ปัตตานี",["เมืองปัตตานี"]],"94110":["ปัตตานี",["สายบุรี"]],"94120":["ปัตตานี",["โคกโพธิ์"]],"94130":["ปัตตานี",["ปะนาเระ"]],"94140":["ปัตตานี",["ทุ่งยางแดง","มายอ"]],"94150":["ปัตตานี",["ยะหริ่ง"]],"94160":["ปัตตานี",["ยะรัง"]],"94170":["ปัตตานี",["หนองจิก"]],"94180":["ปัตตานี",["แม่ลาน","โคกโพธิ์"]],"94190":["ปัตตานี",["ปะนาเระ","มายอ","ยะหริ่ง","สายบุรี"]],"94220":["ปัตตานี",["ไม้แก่น"]],"94230":["ปัตตานี",["กะพ้อ"]],"95000":["ยะลา",["กรงปินัง","เมืองยะลา"]],"95110":["ยะลา",["เบตง"]],"95120":["ยะลา",["กาบัง","ยะหา"]],"95130":["ยะลา",["บันนังสตา"]],"95140":["ยะลา",["รามัน"]],"95150":["ยะลา",["ธารโต"]],"95160":["ยะลา",["เมืองยะลา"]],"95170":["ยะลา",["ธารโต"]],"96000":["นราธิวาส",["เมืองนราธิวาส"]],"96110":["นราธิวาส",["ตากใบ"]],"96120":["นราธิวาส",["สุไหงโก-ลก"]],"96130":["นราธิวาส",["ระแงะ","เจาะไอร้อง"]],"96140":["นราธิวาส",["สุไหงปาดี"]],"96150":["นราธิวาส",["รือเสาะ"]],"96160":["นราธิวาส",["แว้ง"]],"96170":["นราธิวาส",["บาเจาะ"]],"96180":["นราธิวาส",["ยี่งอ"]],"96190":["นราธิวาส",["สุคิริน"]],"96210":["นราธิวาส",["ศรีสาคร"]],"96220":["นราธิวาส",["จะแนะ","ระแงะ"]]};

/** Jobs store the town centre as just "เมือง" (e.g. "เมือง, ยะลา"), so "เมืองยะลา" is shortened the same way. */
export const districtShort = (d) => (String(d).startsWith("เมือง") ? "เมือง" : String(d));

/**
 * Resolve a postal code. Returns null when it is not a 5-digit code in the service area, otherwise
 * { province, districts, needsDistrict, district, location } — `location` ("อำเภอ, จังหวัด", same
 * format as job locations) is set once exactly one district is known (or `chosen` picks one).
 */
export function areaFromZip(zip, chosen = "") {
  const code = String(zip ?? "").trim();
  if (!/^\d{5}$/.test(code)) return null;
  const hit = ZIP_AREAS[code];
  if (!hit) return null;
  const [province, districts] = hit;
  const district = districts.length === 1 ? districts[0] : districts.includes(chosen) ? chosen : "";
  return {
    province,
    districts,
    needsDistrict: districts.length > 1 && !district,
    district,
    location: district ? `${districtShort(district)}, ${province}` : "",
  };
}
