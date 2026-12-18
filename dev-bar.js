/*
 * Developer bar — LOCAL ONLY.
 * Lets a developer enter every part of the site (job seeker, employer, admin) without LINE login.
 * It does nothing unless the page is opened on localhost, and /api/dev-login exists only in the
 * local dev server (server.js, loopback requests only) — the production site has no such endpoint.
 */
(function () {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return;
  var ROLES = [
    ["user", "ผู้สมัคร"],
    ["employer", "นายจ้างทดสอบ"],
    ["admin", "แอดมิน"],
  ];
  var LINKS = [["/", "หน้าหลัก"], ["/employer", "นายจ้าง"], ["/support", "แจ้งปัญหา"], ["/admin", "แอดมิน"]];
  function who() {
    try { var s = JSON.parse(localStorage.getItem("jobthai-auth") || "null"); return (s && s.user && (s.user.user_metadata || {}).full_name) || (s && s.user && s.user.email) || ""; } catch (e) { return ""; }
  }
  async function login(role) {
    var res = await fetch("/api/dev-login?role=" + role);
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) { alert(data.error || "dev login ไม่สำเร็จ"); return; }
    localStorage.setItem("jobthai-auth", JSON.stringify(data.session));
    if (role === "admin") localStorage.setItem("jobthai-admin-auth", JSON.stringify(data.session));
    else localStorage.removeItem("jobthai-admin-auth");
    sessionStorage.removeItem("employer-login"); sessionStorage.removeItem("support-login");
    location.reload();
  }
  function out() {
    ["jobthai-auth", "jobthai-admin-auth", "jobthai-profile"].forEach(function (k) { localStorage.removeItem(k); });
    location.reload();
  }
  function mount() {
    if (document.getElementById("dev-bar")) return;
    var box = document.createElement("div");
    box.id = "dev-bar";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "แถบผู้พัฒนา (เฉพาะเครื่องนี้)");
    box.style.cssText = "position:fixed;right:8px;top:8px;z-index:99999;font:12px/1.4 system-ui,sans-serif;background:#111827;color:#fff;border-radius:12px;padding:6px 8px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;max-width:calc(100vw - 16px);opacity:.94;box-shadow:0 4px 14px rgba(0,0,0,.2)";
    var btn = "font:inherit;padding:4px 8px;border-radius:8px;border:0;cursor:pointer;background:#374151;color:#fff";
    var current = who();
    box.innerHTML = '<b style="color:#fbbf24">DEV</b>' +
      ROLES.map(function (r) { return '<button data-r="' + r[0] + '" style="' + btn + '">' + r[1] + "</button>"; }).join("") +
      '<button data-r="out" style="' + btn + '">ออก</button>' +
      '<span style="opacity:.5">|</span>' +
      LINKS.map(function (l) { return '<a href="' + l[0] + '" style="color:#93c5fd;text-decoration:none;padding:0 2px">' + l[1] + "</a>"; }).join("") +
      (current ? '<span style="opacity:.7;margin-left:4px">· ' + current.replace(/[<>&"]/g, "") + "</span>" : "") +
      '<button data-r="hide" aria-label="ย่อแถบ" style="' + btn + ';background:none;padding:2px 6px">×</button>';
    var pill = document.createElement("button");
    pill.type = "button";
    pill.textContent = "DEV" + (current ? " · " + current : "");
    pill.setAttribute("aria-label", "เปิดแถบผู้พัฒนา");
    pill.style.cssText = "position:fixed;right:8px;top:8px;z-index:99999;font:12px system-ui,sans-serif;background:#111827;color:#fbbf24;border:0;border-radius:999px;padding:5px 10px;cursor:pointer;opacity:.85;max-width:60vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
    var open = sessionStorage.getItem("dev-bar-open") === "1";
    var sync = function () { box.style.display = open ? "flex" : "none"; pill.style.display = open ? "none" : "block"; };
    pill.onclick = function () { open = true; sessionStorage.setItem("dev-bar-open", "1"); sync(); };
    box.addEventListener("click", function (e) {
      var r = e.target && e.target.dataset && e.target.dataset.r;
      if (!r) return;
      if (r === "hide") { open = false; sessionStorage.removeItem("dev-bar-open"); sync(); return; }
      if (r === "out") return out();
      login(r);
    });
    document.body.appendChild(box);
    document.body.appendChild(pill);
    sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
