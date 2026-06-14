window.__JOBTHAI_CONFIG__ = window.__JOBTHAI_CONFIG__ || {};

const runtimeConfig = window.__JOBTHAI_CONFIG__;

export const config = {
  env: runtimeConfig.env || "local",
  supabaseUrl: runtimeConfig.supabaseUrl || "",
  supabasePublishableKey: runtimeConfig.supabasePublishableKey || runtimeConfig.supabaseAnonKey || "",
  liffId: runtimeConfig.liffId || "",
  analyticsEnabled: Boolean(runtimeConfig.analyticsEnabled),
  errorTrackingEnabled: Boolean(runtimeConfig.errorTrackingEnabled),
};

export function isSupabaseEnabled() {
  return Boolean(config.supabaseUrl && config.supabasePublishableKey);
}

export function isLiffEnabled() {
  return Boolean(config.liffId);
}
