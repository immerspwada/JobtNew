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

// Debug logging
console.log('[config.js] Runtime config loaded:', {
  env: config.env,
  hasSupabaseUrl: !!config.supabaseUrl,
  hasPublishableKey: !!config.supabasePublishableKey,
  isSupabaseEnabled: Boolean(config.supabaseUrl && config.supabasePublishableKey),
  hasLiffId: !!config.liffId,
});

export function isSupabaseEnabled() {
  return Boolean(config.supabaseUrl && config.supabasePublishableKey);
}

export function isLiffEnabled() {
  return Boolean(config.liffId);
}
