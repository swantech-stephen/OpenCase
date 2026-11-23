// Coalesces bursts of full re-renders (issue #70). One user action often reaches renderAll() two or three
// times (an edit handler, then refreshView, then a save callback), and on a large case each full render of
// every panel is hundreds of milliseconds. The first call in a burst renders immediately, so code that reads
// the DOM right after renderAll() keeps working; any further calls before the current task's microtasks have
// drained are folded into ONE trailing render. Pure logic with no DOM code: the browser (window.RenderScheduler)
// and the tests use the same rules.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RenderScheduler = factory();
})(typeof self !== "undefined" ? self : this, function () {
  /**
   * @param {() => void} render the real, expensive render
   * @param {(fn: () => void) => void} [defer] runs fn after the current synchronous burst (default: microtask)
   * @returns {{ request: () => void, now: () => void, pending: () => boolean }}
   */
  function createCoalescer(render, defer) {
    const later = defer || ((fn) => Promise.resolve().then(fn));
    let cooling = false;   // a render already ran in this burst
    let pending = false;   // a further render was requested during the burst

    function run() {
      pending = false;
      cooling = true;
      later(settle);
      render();
    }
    function settle() {
      cooling = false;
      if (pending) run();
    }
    return {
      /** Ask for a render: immediate if none ran in this burst, otherwise queued once for the end of it */
      request() {
        if (cooling) pending = true;
        else run();
      },
      /** Render right now and drop any queued trailing render (for callers that must see fresh DOM) */
      now() {
        pending = false;
        if (!cooling) { cooling = true; later(settle); }
        render();
      },
      pending: () => pending
    };
  }
  return { createCoalescer };
});
