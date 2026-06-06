/**
 * ErrorHandler - Centralized error handling utilities
 * Requirements: 11.4, 11.5
 */

/**
 * Handle a storage error gracefully.
 * Shows user-friendly message and optionally runs fallback.
 * @param {Error|string} error
 * @param {Function|null} fallbackAction
 * @param {Function} toastFn - showToast function
 */
export function handleStorageError(error, fallbackAction, toastFn) {
  console.error('[storage-error]', error);
  if (toastFn) {
    toastFn('ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง');
  }
  if (typeof fallbackAction === 'function') {
    try { fallbackAction(); } catch { /* swallow */ }
  }
}

/**
 * Handle a network / API error gracefully.
 * @param {Error|string} error
 * @param {Function} toastFn
 */
export function handleNetworkError(error, toastFn) {
  console.error('[network-error]', error);
  if (toastFn) {
    toastFn('ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้ กรุณาตรวจสอบการเชื่อมต่อ');
  }
}

/**
 * Wrap an async function with error handling.
 * Returns { result, error } — never throws.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<{ result: T|null, error: Error|null }>}
 */
export async function tryCatch(fn) {
  try {
    const result = await fn();
    return { result, error: null };
  } catch (error) {
    return { result: null, error: error instanceof Error ? error : new Error(String(error)) };
  }
}
