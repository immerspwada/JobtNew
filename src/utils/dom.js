/**
 * DOM utility functions for JobThai Go
 * Provides safe DOM manipulation and event handling
 */

/**
 * Escape HTML to prevent XSS attacks
 * @param {string} value - The value to escape
 * @returns {string} - Escaped HTML string
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

/**
 * Create SVG icon for save button
 * @returns {string} - SVG markup for save icon
 */
export function createSaveIcon() {
  return '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
}

/**
 * Create SVG icon for search
 * @returns {string} - SVG markup for search icon
 */
export function createSearchIcon() {
  return '<svg viewBox="0 0 24 24"><path d="m21 21-4.5-4.5M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14"/></svg>';
}

/**
 * Create SVG icon for filter
 * @returns {string} - SVG markup for filter icon
 */
export function createFilterIcon() {
  return '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';
}

/**
 * Show toast notification
 * @param {string} message - Message to display
 * @param {HTMLElement} toastElement - Toast element to show
 */
export function showToast(message, toastElement) {
  toastElement.textContent = message;
  toastElement.classList.add('show');
  
  // Clear existing timer
  if (showToast.timer) {
    clearTimeout(showToast.timer);
  }
  
  // Auto-hide after 2.3 seconds
  showToast.timer = setTimeout(() => {
    toastElement.classList.remove('show');
  }, 2300);
}

/**
 * Open a layer (modal/bottom sheet)
 * @param {HTMLElement} backdrop - Backdrop element
 * @param {HTMLElement} layer - Layer element to show
 */
export function openLayer(backdrop, layer) {
  backdrop.classList.remove('hidden');
  layer.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

/**
 * Close all layers
 * @param {HTMLElement} backdrop - Backdrop element
 * @param {...HTMLElement} layers - Layer elements to hide
 */
export function closeLayers(backdrop, ...layers) {
  backdrop.classList.add('hidden');
  layers.forEach(layer => layer.classList.add('hidden'));
  document.body.style.overflow = '';
}