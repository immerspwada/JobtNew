/**
 * config.js — Runtime configuration reader
 *
 * window.__JOBTHAI_CONFIG__ is injected by /api/runtime-config.js
 * which runs BEFORE this ES module executes (regular script vs module).
 *
 * We read lazily via getters so each call sees the latest window value,
 * avoiding the race where module-level code captures an empty config
 * before runtime-config.js has executed.
 */

function getRuntimeConfig() {
  return window.__JOBTHAI_CONFIG__ || {};
}

export const config = {
  get env()                  { return getRuntimeConfig().env || "local"; },
  get supabaseUrl()          { return getRuntimeConfig().supabaseUrl || ""; },
  get supabasePublishableKey() {
    const c = getRuntimeConfig();
    return c.supabasePublishableKey || c.supabaseAnonKey || "";
  },
  get liffId()               { return getRuntimeConfig().liffId || ""; },
  get analyticsEnabled()     { return Boolean(getRuntimeConfig().analyticsEnabled); },
  get errorTrackingEnabled() { return Boolean(getRuntimeConfig().errorTrackingEnabled); },
};

export function isSupabaseEnabled() {
  return Boolean(config.supabaseUrl && config.supabasePublishableKey);
}

export function isLiffEnabled() {
  return Boolean(config.liffId);
}
