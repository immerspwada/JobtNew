/**
 * Pull down at the top of the page to refresh, like an app.
 * The page needs `overscroll-behavior-y: contain` so the browser's own reload gesture stays out of the way.
 */
const CSS = `
  .ptr{position:fixed;z-index:30;left:50%;top:env(safe-area-inset-top);width:36px;height:36px;margin-left:-18px;border-radius:50%;background:#fff;border:1px solid var(--line,#e5e7eb);box-shadow:0 4px 12px rgba(0,0,0,.1);display:grid;place-items:center;pointer-events:none;opacity:0;transform:translateY(-40px)}
  .ptr i{width:18px;height:18px;border-radius:50%;border:2px solid var(--brand,#00bfff);border-top-color:transparent}
  .ptr.spin i{animation:ptr-spin .7s linear infinite}
  @keyframes ptr-spin{to{transform:rotate(360deg)}}`;

const NEEDED = 64; // how far the circle has to come down (half the finger's travel)

export function initPullToRefresh({ canPull, onRefresh }) {
  const style = document.createElement("style");
  style.textContent = CSS;
  const dot = document.createElement("div");
  dot.className = "ptr";
  dot.setAttribute("aria-hidden", "true");
  dot.innerHTML = "<i></i>";
  document.head.appendChild(style);
  document.body.appendChild(dot);

  let startX = 0, startY = 0, dist = 0, state = "off", busy = false; // off → maybe → pull
  const place = (y) => {
    dot.style.opacity = y ? Math.min(1, y / NEEDED) : "";
    dot.style.transform = y ? `translateY(${y - 30}px) rotate(${y * 3}deg)` : "";
  };

  document.addEventListener("touchstart", (e) => {
    const inside = e.target.closest?.(".sheet, .backdrop, dialog, .ps-back, input, textarea, select");
    state = !busy && !inside && e.touches.length === 1 && window.scrollY <= 0 && canPull() ? "maybe" : "off";
    if (state === "off") return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    dist = 0;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (state === "off") return;
    const dx = Math.abs(e.touches[0].clientX - startX), dy = e.touches[0].clientY - startY;
    if (state === "maybe") {
      if (dy < -6 || dx > Math.max(8, Math.abs(dy))) { state = "off"; return; }
      if (dy < 12) return;
      state = "pull";
    }
    dist = Math.max(0, dy / 2);
    place(Math.min(dist, NEEDED + 20));
  }, { passive: true });

  const end = async (cancelled) => {
    if (state !== "pull") { state = "off"; return; }
    state = "off";
    if (cancelled || dist < NEEDED) return place(0);
    busy = true;
    place(NEEDED);
    dot.style.transform = `translateY(${NEEDED - 30}px)`;
    dot.classList.add("spin");
    try {
      // Never just a blink: the spinner stays long enough to be seen.
      await Promise.all([onRefresh(), new Promise((r) => setTimeout(r, 500))]);
    } finally {
      busy = false;
      dot.classList.remove("spin");
      place(0);
    }
  };
  document.addEventListener("touchend", () => end(false));
  document.addEventListener("touchcancel", () => end(true));
}
