/**
 * Bottom sheet behaviour, like a native one: drag it down from anywhere (once its content is at the top)
 * or flick it, and it slides away instead of vanishing.
 *
 * Requirements: 1.5
 * @module components/BottomSheet
 */

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Far enough, or flicked. `speed` is px/ms at the moment the finger lifts. */
export const shouldClose = (delta, speed) => delta > 110 || (delta > 24 && speed > 0.5);

/**
 * @param {HTMLElement} sheet
 * @param {Function}    onClose - called once the sheet is dragged away
 */
export function initSwipeToClose(sheet, onClose) {
  let startX = 0, startY = 0, lastY = 0, lastT = 0, speed = 0;
  let state = "off"; // off → maybe (finger down) → drag

  const end = (cancelled) => {
    if (state !== "drag") { state = "off"; return; }
    state = "off";
    const delta = lastY - startY;
    sheet.style.transition = "transform 220ms cubic-bezier(.2,.8,.2,1)";
    if (!cancelled && shouldClose(delta, speed)) onClose(); // the closing animation starts from here
    else sheet.style.transform = "";
    setTimeout(() => { sheet.style.transition = ""; sheet.style.transform = ""; }, 230);
  };

  sheet.addEventListener("touchstart", (e) => {
    const grip = e.target.closest(".handle, .sheet-title");
    // A sheet being filled in only closes from its top: a stray drag must not throw away what was typed.
    const typing = sheet.querySelector('textarea, input:not([type="checkbox"]):not([type="radio"])');
    state = e.touches.length === 1 && (grip || (!typing && sheet.scrollTop <= 0)) ? "maybe" : "off";
    if (state === "off") return;
    startX = e.touches[0].clientX;
    startY = lastY = e.touches[0].clientY;
    lastT = e.timeStamp;
    speed = 0;
  }, { passive: true });

  sheet.addEventListener("touchmove", (e) => {
    if (state === "off") return;
    const { clientX: x, clientY: y } = e.touches[0];
    if (state === "maybe") {
      const dx = Math.abs(x - startX), dy = y - startY;
      if (dy < -6 || dx > Math.max(8, Math.abs(dy))) { state = "off"; return; } // scrolling, not dismissing
      if (dy < 8) return;
      state = "drag";
    }
    if (e.cancelable) e.preventDefault(); // the sheet moves, nothing scrolls
    speed = (y - lastY) / Math.max(1, e.timeStamp - lastT);
    lastY = y;
    lastT = e.timeStamp;
    sheet.style.transition = "none";
    sheet.style.transform = `translateY(${Math.max(0, y - startY)}px)`;
  }, { passive: false });

  sheet.addEventListener("touchend", () => end(false));
  sheet.addEventListener("touchcancel", () => end(true));
}

/**
 * Call just before hiding or removing a sheet or backdrop: a throwaway copy plays the way out,
 * so the real element can change at once (and even reopen) without waiting.
 */
export function animateOut(el) {
  if (!el || el.classList.contains("hidden") || still() || !el.animate) return;
  const ghost = el.cloneNode(true);
  ghost.removeAttribute("id");
  ghost.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ghost.classList.add("closing");
  const sheet = el.classList.contains("sheet");
  document.body.appendChild(ghost);
  if (sheet) ghost.scrollTop = el.scrollTop;
  const frames = sheet
    ? [{ transform: el.style.transform || "translateY(0)" }, { transform: "translateY(100%)" }]
    : [{ opacity: 1 }, { opacity: 0 }];
  const done = () => ghost.remove();
  ghost.animate(frames, { duration: 220, easing: "cubic-bezier(.4,0,.8,.6)", fill: "forwards" }).onfinish = done;
  setTimeout(done, 400); // a background tab may never finish the animation
}
