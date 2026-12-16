/**
 * config.js — Runtime configuration
 *
 * Supabase credentials are served by /api/runtime-config.js (Vercel) or
 * server.js (local dev). main.js calls loadConfig() at bootstrap time
 * before any service is touched, so all values are guaranteed to be
 * present when the rest of the app runs.
 */

const _cfg = {
  env: "local",
  supabaseUrl: "",
  supabasePublishableKey: "",
  liffId: "",
  analyticsEnabled: false,
  errorTrackingEnabled: false,
};

/**
 * Fetch /api/runtime-config.js and populate _cfg.
 * Must be awaited before calling isSupabaseEnabled() or getSupabaseClient().
 */
export async function loadConfig() {
  // Already loaded (e.g. hot-reload)
  if (_cfg.supabaseUrl) return;

  try {
    const res = await fetch("/api/runtime-config.js", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const text = await res.text();
    // The response is:  window.__JOBTHAI_CONFIG__ = {...};
    // Extract JSON with a safe regex — no eval needed.
    const match = text.match(/window\.__JOBTHAI_CONFIG__\s*=\s*(\{[\s\S]*?\});/);
    if (match) {
      const parsed = JSON.parse(match[1]);
      Object.assign(_cfg, parsed);
      console.log("[config] loaded:", {
        env: _cfg.env,
        hasSupabaseUrl: !!_cfg.supabaseUrl,
        hasKey: !!_cfg.supabasePublishableKey,
      });
    } else {
      throw new Error("Could not parse runtime-config response");
    }
  } catch (err) {
    console.error("[config] Failed to load runtime-config:", err.message);
    // Keep _cfg as-is (empty) — callers will gracefully degrade
  }
}

export const config = _cfg;

export function isSupabaseEnabled() {
  return Boolean(_cfg.supabaseUrl && _cfg.supabasePublishableKey);
}

export function isLiffEnabled() {
  return Boolean(_cfg.liffId);
}
