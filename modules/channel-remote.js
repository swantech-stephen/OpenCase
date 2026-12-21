// The case channel's phone remote (#1263), served at /tv/<token>/f/channel-remote.js for the page at /tv/<token>/remote.
// Sends Pause, Previous and Next to the TV playing the same link, and shows what's on screen there. Nothing it does
// changes the case. Not imported in modules/index.js.
(function () {
  const token = (/^\/tv\/([0-9a-f]{40})\/remote\/?$/.exec(location.pathname) || [])[1] || "";
  const $ = id => document.getElementById(id);
  let busy = false;
  async function send(cmd) {
    if (!token || busy) return;
    busy = true;
    try {
      const res = await fetch(`/api/tv/${token}/remote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cmd }) });
      if (res.status === 404) { gone(); return; }
      if (navigator.vibrate) navigator.vibrate(15);
      setTimeout(look, 700);
    } catch { $("chrSeg").textContent = "Can't reach SuperSuit. Is the computer on and on this network?"; }
    finally { busy = false; }
  }
  function gone() {
    $("chrSeg").textContent = "This TV link was turned off.";
    $("chrHeading").textContent = ""; $("chrSource").textContent = "";
    document.querySelectorAll("[data-cmd]").forEach(b => { b.disabled = true; });
  }
  async function look() {
    try {
      const res = await fetch(`/api/tv/${token}/now`, { cache: "no-store" });
      if (res.status === 404) return gone();
      const { now } = await res.json();
      if (!now || Date.now() - now.at > 3 * 60 * 1000) { $("chrMark").disabled = true; $("chrSeg").textContent = "Waiting for the TV… open the channel link on it."; $("chrHeading").textContent = ""; $("chrSource").textContent = ""; return; }
      $("chrSeg").textContent = now.seg || "";
      $("chrHeading").textContent = now.heading || "";
      $("chrSource").textContent = now.source ? `Source: ${now.source}` : "";
      $("chrPlay").textContent = now.paused ? "Play" : "Pause";
      $("chrMark").disabled = !now.markable || !!now.marked;
      $("chrMark").textContent = now.marked ? "Marked ✓" : "Mark this card";
      document.body.classList.toggle("is-paused", !!now.paused);
    } catch { /* try again on the next look */ }
  }
  document.querySelectorAll("[data-cmd]").forEach(b => { b.onclick = () => send(b.dataset.cmd); });
  look();
  setInterval(() => { if (!document.hidden) look(); }, 3000);
})();
