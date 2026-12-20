/**
 * The phone's back button / back swipe, like an app: it closes what is open on top before it leaves the screen.
 * Each open layer (sheet, wizard step, …) has one history entry, marked { layer: depth }; the URL never changes.
 *
 * history.go() finishes later, so anything that touches history right after closing waits in a queue (`after`).
 */
export function createBack(win = window) {
  const { history } = win;
  let stack = []; // [{ key, onBack }], bottom to top
  let popping = false, timer = 0, queue = [], screenHandler = () => {};
  const depthOf = (s) => (s && s.layer) || 0;
  const clean = () => { const s = { ...history.state }; delete s.layer; return s; };

  function settle() {
    popping = false;
    clearTimeout(timer);
    while (queue.length && !popping) queue.shift()();
  }
  function rewind(n) {
    popping = true;
    // Entries we expected are missing (e.g. a duplicated tab): carry on rather than wait forever.
    timer = setTimeout(() => { if (depthOf(history.state) > stack.length) history.replaceState(clean(), ""); settle(); }, 600);
    history.go(-n);
  }
  /** Run now, or once a close in progress has finished. */
  function after(fn) { if (popping) queue.push(fn); else fn(); }

  win.addEventListener("popstate", (e) => {
    if (popping) return settle(); // our own rewind, the layer is already closed
    const depth = depthOf(e.state);
    if (depth > stack.length) return rewind(depth - stack.length); // "forward" onto a layer that is gone
    while (stack.length > depth) stack.pop().onBack();
    if (!depth) screenHandler(e.state);
  });

  // Reloaded while a layer was open: the layer is gone, so drop its entry.
  if (depthOf(history.state)) rewind(depthOf(history.state));

  return {
    after,
    /** A layer opened. Opening one that is already open only replaces what "back" does. */
    open(key, onBack) {
      const same = stack.find((l) => l.key === key);
      if (same) { same.onBack = onBack; return; }
      const layer = { key, onBack };
      stack.push(layer);
      after(() => { if (stack.includes(layer)) history.pushState({ ...clean(), layer: stack.indexOf(layer) + 1 }, ""); });
    },
    has: (key) => stack.some((l) => l.key === key),
    /** Everything was closed by the page itself (button, backdrop, swipe). Does not call onBack. */
    closeAll() {
      if (!stack.length) return;
      stack = [];
      after(() => { const extra = depthOf(history.state) - stack.length; if (extra > 0) rewind(extra); });
    },
    /** A new screen (tab). `current` first refreshes what is remembered about the screen being left. */
    push(state, url, current) {
      after(() => {
        if (current) history.replaceState(current, "");
        history.pushState(state, "", url);
      });
    },
    /** Back/forward landed on a screen entry. */
    onScreen(fn) { screenHandler = fn; },
  };
}
