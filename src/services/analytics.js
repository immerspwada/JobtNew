import { config } from "../config.js";

/**
 * Usage events → Supabase table `events` (insert-only for the public; nobody can read them back
 * except the server/admin). No personal data: a random id per browser, the event name, a job id.
 * Events are batched and sent every few seconds, and when the page is hidden (keepalive).
 */
const ID_KEY = "jobthai-visitor";
const isDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let queue = [];
let timer = null;
let waits = 0;

function visitorId() {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() || String(Math.random()).slice(2)).slice(0, 36);
      localStorage.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return null; // private mode: still count the event, just not per visitor
  }
}

function flush() {
  clearTimeout(timer);
  timer = null;
  if (!queue.length) return;
  // Events can come before /api/runtime-config has loaded (e.g. "visit"): wait for it, a few tries.
  if (!config.supabaseUrl || !config.supabasePublishableKey) {
    if (++waits <= 10) timer = setTimeout(flush, 2000);
    return;
  }
  if (config.analyticsEnabled === false) { queue = []; return; }
  const rows = queue.splice(0, 50);
  fetch(`${config.supabaseUrl}/rest/v1/events`, {
    method: "POST",
    keepalive: true,
    headers: {
      apikey: config.supabasePublishableKey,
      Authorization: `Bearer ${config.supabasePublishableKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(rows),
  }).catch(() => {}); // analytics must never break the page
  if (queue.length) timer = setTimeout(flush, 3000);
}

addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });

export function track(eventName, payload = {}) {
  const { jobId, ...props } = payload || {};
  queue.push({
    name: eventName,
    visitor: visitorId(),
    job_id: jobId ? String(jobId).slice(0, 80) : null,
    props,
    dev: isDev,
  });
  if (!timer) timer = setTimeout(flush, 3000);
}

export function trackError(error, context = {}) {
  if (!config.errorTrackingEnabled) return;
  console.error("[error-tracking]", error, context);
}
