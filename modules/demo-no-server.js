// Function Module: the published demo (GitHub Pages) has no server behind it. A feature that asks the server for
// something (search a judge's opinions, check citations against a court database, a phone link) used to show
// "HTTP 404". Here every request to /api/ is answered in the page with one plain sentence, which those features
// already show as the reason. Installed by demo-workspace.js, only in the published demo.

window.DEMO_NO_SERVER = "This part needs SuperSuit running on your own computer. The demo runs only in this browser tab.";

/** True when it was installed (the published demo, once) */
window.installDemoNoServer = function installDemoNoServer() {
  if (!window.STATIC_DEMO || window.fetch.demoNoServer) return false;
  const real = window.fetch;
  const demoFetch = function fetch(input, init) {
    let path = "";
    try {
      const url = new URL(typeof input === "string" ? input : (input && input.url) || "", location.href);
      if (url.origin === location.origin) path = url.pathname;
    } catch { /* not a URL: let the browser say so */ }
    if (!/^\/api\//.test(path)) return real.call(window, input, init);
    return Promise.resolve(new Response(JSON.stringify({ error: DEMO_NO_SERVER, demo: true }), { status: 503, headers: { "Content-Type": "application/json" } }));
  };
  demoFetch.demoNoServer = true;
  window.fetch = demoFetch;
  return true;
};
