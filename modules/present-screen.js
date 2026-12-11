// The audience window for presentation mode (issue #220): shows whatever the presenter sends over a
// BroadcastChannel in the same browser. Nothing leaves the computer, so it works offline once loaded.
const root = document.getElementById("presentRoot");
const channel = new BroadcastChannel("opencase-present");
let last = { blank: true };
channel.onmessage = (e) => {
  const msg = e.data || {};
  if (msg.type === "state") { last = msg.state; window.renderPresentPanes(root, last); }
  if (msg.type === "ping") channel.postMessage({ type: "hello" });
};
channel.postMessage({ type: "hello" });
window.renderPresentPanes(root, last);
window.addEventListener("resize", () => window.renderPresentPanes(root, last));
const fs = document.getElementById("presentFullscreen");
fs.addEventListener("click", () => document.documentElement.requestFullscreen?.().catch(() => {}));
document.addEventListener("fullscreenchange", () => { fs.hidden = Boolean(document.fullscreenElement); });
document.addEventListener("keydown", (e) => { if (e.key === "f" || e.key === "F") fs.click(); });
