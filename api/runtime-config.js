/**
 * Serves runtime config as a JS file injected into the page.
 * Exposes Supabase credentials (publishable key only) to the browser.
 */
module.exports = function handler(req, res) {
  const config = {
    env: process.env.SUPABASE_URL ? "supabase" : "local",
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || "",
    analyticsEnabled: Boolean(process.env.ANALYTICS_ENABLED),
    errorTrackingEnabled: Boolean(process.env.ERROR_TRACKING_ENABLED),
  };

  res.setHeader("Content-Type", "text/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(`window.__JOBTHAI_CONFIG__ = ${JSON.stringify(config)};`);
};
