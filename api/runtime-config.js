/**
 * Serves runtime config as a JS file injected into the page.
 * Exposes Supabase credentials (publishable key only) to the browser.
 *
 * Vercel env vars to set:
 *   SUPABASE_URL             = https://kxgnademrwrrdvgawqzu.supabase.co
 *   SUPABASE_PUBLISHABLE_KEY = sb_publishable_v9bdlbm2O_GYR5DmyRJKfQ_FxEexbl7
 *   LIFF_ID                  = <LINE LIFF App ID> เช่น 2007654321-AbCdEfGh
 *   LINE_CHANNEL_ID          = <LINE Login Channel ID> (server-side only — ไม่ expose ที่นี่)
 */
module.exports = function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabasePublishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY || // legacy fallback
    "";

  const config = {
    env: supabaseUrl && supabasePublishableKey ? "supabase" : "local",
    supabaseUrl,
    supabasePublishableKey,
    liffId: process.env.LIFF_ID || "",
    analyticsEnabled: Boolean(process.env.ANALYTICS_ENABLED),
    errorTrackingEnabled: Boolean(process.env.ERROR_TRACKING_ENABLED),
  };

  res.setHeader("Content-Type", "text/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  res.setHeader("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(`window.__JOBTHAI_CONFIG__ = ${JSON.stringify(config)};`);
};
