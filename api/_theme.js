/** GET /api/theme (served through api/health.js to stay within the 12-function limit) — the site-wide brand colour (public). Admin changes it via /api/admin theme.save. */
const { getConfigValue, sendJson } = require("./_db");

const DEFAULT_COLOR = "#00BFFF";
const HEX = /^#[0-9a-fA-F]{6}$/;

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { error: "method_not_allowed" });
  const stored = await getConfigValue("theme_color");
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
  return sendJson(res, 200, { color: HEX.test(stored || "") ? stored : DEFAULT_COLOR, default: DEFAULT_COLOR });
};
