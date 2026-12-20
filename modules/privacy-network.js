// Privacy & network (issue #316): the offline switch, the header badge, and the Network panel that lists every outside
// host SuperSuit talked to this session. The server logs and blocks its own requests (server.js wraps fetch); this file
// does the same for requests the page makes straight from the browser (LM Studio, page libraries).
(function () {
  networkState.log = NetworkLog.createLog({ max: 500 });
  const sameOrigin = url => { try { return new URL(url, location.href).origin === location.origin; } catch { return true; } };
  const realFetch = window.fetch.bind(window);
  window.fetch = async function fetch(input, init = {}) {
    const url = typeof input === "string" ? input : input?.url || String(input);
    if (sameOrigin(url) || /^(data|blob):/.test(url)) return realFetch(input, init);
    const host = NetworkLog.hostOf(url);
    const method = init.method || input?.method || "GET";
    const sent = typeof init.body === "string" ? init.body.length : init.body?.size || init.body?.byteLength || 0;
    if (networkState.offline && !NetworkLog.isLocalHost(host)) {
      networkState.log.record({ url, method, sent, blocked: true, source: "browser" });
      throw new Error(NetworkLog.blockedMessage(host));
    }
    let res;
    try { res = await realFetch(input, init); }
    catch (err) { networkState.log.record({ url, method, sent, failed: true, source: "browser" }); throw err; }
    networkState.log.record({ url, method, sent, received: Number(res.headers.get("content-length")) || 0, status: res.status, source: "browser" });
    return res;
  };
  // Scripts and other files the page loaded from outside (the page libraries), which don't go through fetch
  const seen = new Set();
  const notePage = entries => {
    for (const e of entries) {
      if (sameOrigin(e.name) || seen.has(e.name) || !/^https?:/.test(e.name)) continue;
      seen.add(e.name);
      networkState.log.record({ url: e.name, method: "GET", received: e.transferSize || e.encodedBodySize || 0, source: "page", at: new Date(performance.timeOrigin + e.startTime).toISOString() });
    }
  };
  try {
    notePage(performance.getEntriesByType("resource").filter(e => e.initiatorType !== "fetch"));
    new PerformanceObserver(list => notePage(list.getEntries().filter(e => e.initiatorType !== "fetch"))).observe({ type: "resource", buffered: false });
  } catch { /* no PerformanceObserver: the panel lists fetches only */ }
})();

/** Shows the header badge and switches off features that need the internet */
window.showNetworkState = function showNetworkState() {
  const el = document.getElementById("networkStatus");
  if (el) {
    el.textContent = networkState.offline ? "Offline" : "Online";
    el.classList.toggle("is-warn", networkState.offline);
    el.classList.toggle("is-ok", !networkState.offline);
    el.title = networkState.offline ? "Offline mode: only this computer and your network are reachable. Click for Privacy & network." : "Privacy & network: what SuperSuit connects to, and the offline switch";
  }
  document.body.classList.toggle("is-offline", networkState.offline);
  for (const b of document.querySelectorAll("[data-needs-internet]")) {
    b.disabled = networkState.offline;
    if (networkState.offline) b.setAttribute("aria-description", "Needs the internet; offline mode is on");
    else b.removeAttribute("aria-description");
  }
};

window.loadNetworkState = async function loadNetworkState() {
  if (window.STATIC_DEMO) return null;  // no server behind the GitHub Pages demo
  try {
    const res = await fetch("/api/network", { credentials: "same-origin" });
    if (!res.ok) return null;
    const data = await res.json();
    networkState.offline = !!data.offline;
    showNetworkState();
    return data;
  } catch { return null; }
};

window.setOfflineMode = async function setOfflineMode(on) {
  const res = await fetch("/api/network", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offline: !!on }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { notify(data.error || "Couldn't change offline mode.", "error"); return false; }
  networkState.offline = !!data.offline;
  showNetworkState();
  if (typeof checkAiAvailability === "function") checkAiAvailability();
  return true;
};

window.openPrivacyNetwork = async function openPrivacyNetwork() {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wrap = document.createElement("div");
  wrap.className = "pn";
  const draw = async () => {
    const data = (await loadNetworkState()) || { entries: [], onlineFeatures: NetworkLog.ONLINE_FEATURES };
    const all = [...(data.entries || []), ...networkState.log.list()];
    const hosts = NetworkLog.summary(all);
    const outside = hosts.filter(h => !h.local);
    wrap.innerHTML = `<label class="pn-switch"><input type="checkbox" class="pn-offline"${networkState.offline ? " checked" : ""}><span><strong>Offline mode:</strong> connect only to this computer and your local network</span></label>
      <p class="field-hint">Your case is saved on this computer. A local AI model (LM Studio, Ollama) keeps working offline, including LM Studio on another PC on your network.</p>
      <details class="pn-features"><summary>What needs the internet</summary><ul>${(data.onlineFeatures || NetworkLog.ONLINE_FEATURES).map(f => `<li>${esc(f)}</li>`).join("")}</ul></details>
      <h3 class="pn-h">Connections this session</h3>
      <p class="pn-count">${outside.length ? `${outside.length} outside host${outside.length === 1 ? "" : "s"}` : "No outside hosts"}${hosts.length > outside.length ? `, plus ${hosts.length - outside.length} on this computer or your network` : ""}.</p>
      <table class="pn-table"><thead><tr><th>Host</th><th>Why</th><th>Requests</th><th>Sent</th><th>Received</th></tr></thead><tbody>
      ${hosts.map(h => `<tr class="${h.local ? "pn-local" : ""}${h.blocked ? " pn-blocked" : ""}"><td>${esc(h.host)}</td><td>${esc(h.purpose)}</td><td>${h.count}${h.blocked ? ` (${h.blocked} blocked)` : ""}${h.failed ? ` (${h.failed} failed)` : ""}</td><td>${NetworkLog.bytes(h.sent)}</td><td>${NetworkLog.bytes(h.received)}</td></tr>`).join("") || `<tr><td colspan="5" class="pn-empty">Nothing yet.</td></tr>`}
      </tbody></table>
      <div class="pn-actions"><button type="button" class="btn btn-sm pn-refresh">Refresh</button><button type="button" class="btn btn-sm pn-clear">Clear the list</button></div>`;
  };
  wrap.addEventListener("change", async ev => { if (ev.target.matches(".pn-offline")) { await setOfflineMode(ev.target.checked); draw(); } });
  wrap.addEventListener("click", async ev => {
    if (ev.target.closest(".pn-refresh")) return draw();
    if (ev.target.closest(".pn-clear")) { networkState.log.clear(); await fetch("/api/network", { method: "DELETE", credentials: "same-origin" }); return draw(); }
  });
  await draw();
  await openDialog({ title: "Privacy & network", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
