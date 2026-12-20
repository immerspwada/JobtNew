/** A screen arriving: a short slide from the side it lives on (dir 1 = from the right, -1 = from the left). */
export function slideIn(el, dir = 1) {
  if (!el?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(
    [{ opacity: 0.2, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: "none" }],
    { duration: 200, easing: "cubic-bezier(.2,0,0,1)" }
  );
}
