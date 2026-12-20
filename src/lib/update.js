/**
 * A new version is ready: reload only when nobody would notice, i.e. the app is in the background
 * and nothing is open or being typed (picking a photo also sends the app to the background).
 */
export function reloadWhenSafe(reload, doc = document) {
  let done = false;
  const tryNow = () => {
    if (done || doc.visibilityState !== "hidden") return;
    if (doc.querySelector(".sheet:not(.hidden), dialog[open], .ps-back, input:focus, textarea:focus")) return;
    done = true;
    reload();
  };
  doc.addEventListener("visibilitychange", tryNow);
  tryNow();
}
