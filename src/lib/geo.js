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
 * Human-readable current place ("อ.เมืองยะลา") from GPS, via OpenStreetMap's reverse geocoder.
 * Coordinates are rounded to ~100 m before leaving the device and are never stored.
 * Returns null on any failure.
 */
export async function placeLabel(lat, lon, { timeoutMs = 6000 } = {}) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const q = new URLSearchParams({
    format: "jsonv2",
    lat: lat.toFixed(3),
    lon: lon.toFixed(3),
    zoom: "12",
    addressdetails: "1",
    "accept-language": "th",
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${q}`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const a = (await res.json()).address || {};
    const province = (a.state || a.province || "").replace(/^จังหวัด/, "");
    if (!PROVINCES.includes(province)) return null; // outside the service area: show nothing
    const district = (a.county || a.city_district || a.district || "").replace(/^อำเภอ/, "").replace(/^เมือง(?=.)/, "เมือง");
    return district ? `อ.${district}` : province;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
