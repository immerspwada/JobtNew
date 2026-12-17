/**
 * theme.js — one place that owns the brand colour for every page (app, employer, admin, legal pages).
 *
 * The admin picks ONE colour (stored in app_config.theme_color, served by /api/theme). This script turns it
 * into the full set of CSS variables used by the stylesheets, so contrast stays readable for any colour:
 *   --brand        the colour itself (buttons, bars, fills)
 *   --on-brand     text on top of --brand (white or near-black, whichever reads better)
 *   --brand-text   the colour darkened until it is readable as text on white
 *   --brand-deep   hover/pressed shade of the fill
 *   --brand-soft / --brand-softer / --brand-line   tinted backgrounds and borders
 *   --brand-rgb    "r, g, b" for shadows
 * It applies the last known colour instantly (localStorage) and refreshes it from the server in the background.
 */
(function () {
  var DEFAULT = "#00BFFF";
  var KEY = "jobthai-theme";

  function parse(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function toHex(rgb) {
    return "#" + rgb.map(function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"); }).join("");
  }
  function lum(rgb) {
    var c = rgb.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function mix(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }

  function derive(hex) {
    var base = parse(hex) || parse(DEFAULT);
    var white = [255, 255, 255], black = [0, 0, 0];
    // text colour on white: darken (mix toward black) until contrast >= 4.5
    var text = base, t = 0;
    while (contrast(text, white) < 4.5 && t < 1) { t += 0.04; text = mix(base, black, t); }
    var deep = mix(text, black, 0.12);
    var onBrand = contrast(base, white) >= 4.5 ? white : mix(base, black, 0.9);
    return {
      "--brand": toHex(base),
      "--on-brand": toHex(onBrand),
      "--brand-text": toHex(text),
      "--brand-deep": toHex(contrast(base, white) >= 4.5 ? mix(base, black, 0.15) : mix(base, black, 0.1)),
      "--brand-soft": toHex(mix(base, white, 0.88)),
      "--brand-softer": toHex(mix(base, white, 0.94)),
      "--brand-line": toHex(mix(base, white, 0.6)),
      "--brand-tint": toHex(mix(base, [228, 232, 236], 0.9)),
      "--brand-rgb": base.map(Math.round).join(", "),
    };
  }

  function apply(hex) {
    var vars = derive(hex), root = document.documentElement;
    for (var k in vars) root.style.setProperty(k, vars[k]);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", vars["--brand"]);
  }

  var api = { DEFAULT: DEFAULT, derive: derive, apply: apply, isValid: function (h) { return !!parse(h) && /^#[0-9a-f]{6}$/i.test(h); } };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  window.JobThaiTheme = api;

  var cached = null;
  try { cached = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  apply(cached || DEFAULT);

  if (typeof fetch === "function" && location.protocol.indexOf("http") === 0) {
    fetch("/api/theme", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !api.isValid(d.color)) return;
        try { localStorage.setItem(KEY, d.color); } catch (e) { /* ignore */ }
        apply(d.color);
      })
      .catch(function () { /* keep cached/default */ });
  }
})();
