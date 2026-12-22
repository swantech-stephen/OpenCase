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
    document.querySelectorAll("[data-cmd], #chrSave").forEach(b => { b.disabled = true; });
  }
  async function look() {
    try {
      const res = await fetch(`/api/tv/${token}/now`, { cache: "no-store" });
      if (res.status === 404) return gone();
      const { now } = await res.json();
      if (!now || Date.now() - now.at > 3 * 60 * 1000) { if ($("chrMark")) $("chrMark").disabled = true; $("chrSeg").textContent = "Waiting for the TV… open the channel link on it."; $("chrHeading").textContent = ""; $("chrSource").textContent = ""; return; }
      $("chrSeg").textContent = now.seg || "";
      $("chrHeading").textContent = now.heading || "";
      $("chrSource").textContent = now.source ? `Source: ${now.source}` : "";
      $("chrPlay").textContent = now.paused ? "Play" : "Pause";
      if ($("chrMark")) {
        $("chrMark").disabled = !now.markable || !!now.marked;
        $("chrMark").textContent = now.marked ? "Marked ✓" : "Mark this card";
      }
      document.body.classList.toggle("is-paused", !!now.paused);
    } catch { /* try again on the next look */ }
  }
  document.querySelectorAll("[data-cmd]").forEach(b => { b.onclick = () => send(b.dataset.cmd); });
  // A note about the card on the TV (#1301): kept for SuperSuit, which puts it in Testify
  if ($("chrWrite")) $("chrWrite").onsubmit = async ev => {
    ev.preventDefault();
    const text = $("chrText").value.trim();
    if (!text) { $("chrSaid").textContent = "Write something first."; return; }
    $("chrSave").disabled = true;
    try {
      const res = await fetch(`/api/tv/${token}/note`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (res.status === 404) return gone();
      const out = await res.json().catch(() => ({}));
      if (!res.ok) { $("chrSaid").textContent = out.error || "Couldn't keep the note."; return; }
      $("chrText").value = "";
      $("chrSaid").textContent = out.about ? `Kept, about "${out.about}". It goes to Testify when SuperSuit is open.` : "Kept. It goes to Testify when SuperSuit is open.";
      if (navigator.vibrate) navigator.vibrate(15);
    } catch { $("chrSaid").textContent = "Can't reach SuperSuit. Is the computer on and on this network?"; }
    finally { $("chrSave").disabled = false; }
  };
  look();
  setInterval(() => { if (!document.hidden) look(); }, 3000);
})();
