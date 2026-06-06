/**
 * Toast Component
 * Manages the toast notification element.
 * Requirements: 10.4
 */

const DURATION_MS = 2400;

let _toastEl = null;
let _timer = null;

/**
 * Show a toast notification message.
 * @param {string} message
 * @param {'info'|'success'|'error'|'warning'} type
 */
export function showToast(message, type = 'info') {
  if (!_toastEl) {
    _toastEl = document.getElementById('toast');
  }
  if (!_toastEl) return;

  _toastEl.textContent = message;
  _toastEl.className = `toast show`;
  clearTimeout(_timer);
  _timer = setTimeout(() => {
    if (_toastEl) _toastEl.classList.remove('show');
  }, DURATION_MS);
}

/**
 * Hide the toast immediately.
 */
export function hideToast() {
  if (_toastEl) _toastEl.classList.remove('show');
  clearTimeout(_timer);
}
