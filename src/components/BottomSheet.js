/**
 * BottomSheet Component
 * Provides swipe-to-close gesture behaviour for bottom sheet elements.
 * Dragging the .handle downward more than 100px triggers the onClose callback.
 *
 * Requirements: 1.5
 * @module components/BottomSheet
 */

/**
 * Initialises swipe-to-close on a sheet element.
 * Only activates when the touch starts on the .handle element.
 *
 * @param {HTMLElement} sheet   - the bottom sheet DOM element
 * @param {Function}    onClose - callback invoked when swipe threshold is met
 */
export function initSwipeToClose(sheet, onClose) {
  let startY = 0;
  let isDragging = false;

  sheet.addEventListener("touchstart", (e) => {
    if (!e.target.closest(".handle")) return;
    startY = e.touches[0].clientY;
    isDragging = true;
  }, { passive: true });

  sheet.addEventListener("touchmove", (e) => {
    if (!isDragging) return;
    const delta = e.touches[0].clientY - startY;
    if (delta > 0) {
      sheet.style.transform = `translateY(${delta}px)`;
      sheet.style.transition = "none";
    }
  }, { passive: true });

  sheet.addEventListener("touchend", (e) => {
    if (!isDragging) return;
    isDragging = false;
    const delta = e.changedTouches[0].clientY - startY;
    sheet.style.transform = "";
    sheet.style.transition = "";
    if (delta > 100) onClose();
  });
}
