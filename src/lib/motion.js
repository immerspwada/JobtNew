/** A screen arriving: a short slide from the side it lives on (dir 1 = from the right, -1 = from the left). */
export function slideIn(el, dir = 1) {
  if (!el?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(
    [{ opacity: 0.2, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: "none" }],
    { duration: 200, easing: "cubic-bezier(.2,0,0,1)" }
  );
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** New results in the same place: cards step in one after another (only the few that are on screen). */
export function stepIn(items) {
  if (still()) return;
  [...items].slice(0, 6).forEach((el, i) => el.animate?.(
    [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
    { duration: 260, delay: i * 45, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }
  ));
}

/** A small jump that confirms a tap took effect (saving a job). */
export function pop(el) {
  if (still()) return;
  el?.animate?.([{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 320, easing: "cubic-bezier(.3,1.4,.5,1)" });
}
