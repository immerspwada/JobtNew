/**
 * fetch with a hard timeout, so a slow or dead network shows a clear message and a retry button
 * instead of an endless spinner.
 */
export async function fetchTimeout(url, options = {}, ms = 15000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: options.signal || ctl.signal });
  } catch (err) {
    if (err?.name === "AbortError") throw new Error("เครือข่ายช้าหรือไม่เสถียร กรุณาลองใหม่อีกครั้ง");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
