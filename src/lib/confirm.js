/**
 * Our own "are you sure?" panel, instead of the browser's grey dialog.
 * Resolves true only for the confirm button; back, Escape, the backdrop and cancel all mean no.
 */
const CSS = `
  .cf{border:0;padding:20px 16px calc(16px + env(safe-area-inset-bottom));width:100%;max-width:430px;margin:auto auto 0;border-radius:20px 20px 0 0;background:var(--card,#fff);color:var(--ink,#17202a);font-family:inherit}
  .cf::backdrop{background:rgba(0,0,0,.45)}
  .cf[open]{animation:cf-up 280ms cubic-bezier(.2,.8,.2,1)}
  @keyframes cf-up{from{transform:translateY(100%)}}
  .cf h2{margin:0 0 6px;font-size:18px}
  .cf p{margin:0 0 16px;font-size:14px;line-height:1.6;color:var(--muted,#5f7280)}
  .cf button{display:block;width:100%;min-height:48px;margin-top:8px;border-radius:12px;border:1px solid var(--line,#e5e7eb);background:#fff;color:inherit;font:inherit;font-size:16px;font-weight:600;cursor:pointer}
  .cf button.ok{border-color:transparent;background:var(--brand,#00bfff);color:var(--on-brand,#00131a)}
  .cf button.ok.danger{background:#c62828;color:#fff}`;

export function confirmSheet({ title, message = "", ok = "ยืนยัน", danger = true }, back) {
  if (!document.getElementById("confirm-css")) {
    const st = document.createElement("style");
    st.id = "confirm-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "cf";
    dlg.innerHTML = `<h2></h2><p></p><button type="button" class="ok${danger ? " danger" : ""}"></button><button type="button" class="no">ยกเลิก</button>`;
    dlg.querySelector("h2").textContent = title;
    dlg.querySelector("p").textContent = message;
    dlg.querySelector(".ok").textContent = ok;
    let done = false;
    const finish = (answer, fromBack = false) => {
      if (done) return;
      done = true;
      window.removeEventListener("popstate", onPop);
      dlg.close();
      dlg.remove();
      if (!fromBack) back?.closeAll();
      resolve(answer);
    };
    const onPop = () => finish(false, true);
    if (back) back.open("confirm", () => finish(false, true));
    else window.addEventListener("popstate", onPop);
    dlg.querySelector(".ok").onclick = () => finish(true);
    dlg.querySelector(".no").onclick = () => finish(false);
    dlg.onclick = (e) => { if (e.target === dlg && e.clientY < dlg.getBoundingClientRect().top) finish(false); };
    dlg.oncancel = (e) => { e.preventDefault(); finish(false); };
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.querySelector(".no").focus(); // the safe choice
  });
}
