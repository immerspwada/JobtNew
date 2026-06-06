import { config } from "../config.js";

export function track(eventName, payload = {}) {
  if (!config.analyticsEnabled) return;
  console.info("[analytics]", eventName, payload);
}

export function trackError(error, context = {}) {
  if (!config.errorTrackingEnabled) return;
  console.error("[error-tracking]", error, context);
}
