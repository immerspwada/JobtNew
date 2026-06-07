/**
 * inject-config — serves index.html with __JOBTHAI_CONFIG__ injected inline.
 * Called via rewrite: / → /api/inject-config (only for HTML navigation requests).
 * This eliminates the separate /runtime-config.js round-trip entirely.
 */
const fs = require("fs");
const path = require("path");

let _html = null;

function getHtml() {
  if (!_html) {
    // Read from project root (Vercel sets cwd to outputDirectory)
    const htmlPath = path.join(process.cwd(), "index.html");
    _html = fs.readFileSync(htmlPath, "utf8");
  }
  return _html;
}

module.exports = function handler(req, res) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
  const supabasePublishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();

  const config = {
    env: supabaseUrl && supabasePublishableKey ? "supabase" : "local",
    supabaseUrl,
    supabasePublishableKey,
    analyticsEnabled: Boolean(process.env.ANALYTICS_ENABLED),
    errorTrackingEnabled: Boolean(process.env.ERROR_TRACKING_ENABLED),
  };

  const configScript = `window.__JOBTHAI_CONFIG__ = ${JSON.stringify(config)};`;

  // Replace the fallback inline config in index.html with real values
  const html = getHtml().replace(
    /window\.__JOBTHAI_CONFIG__\s*=\s*window\.__JOBTHAI_CONFIG__[^;]+;/,
    configScript
  );

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(html);
};
