// The case channel's window (#1250), channel.html at /channel: plays the program the workspace sends over a
// BroadcastChannel in the same browser, card by card, with optional narration in the browser's own voice. Nothing
// leaves the computer. At /tv/<token> (#1253) it plays the program the server builds from the saved case instead.
// Its own page script: not imported in modules/index.js.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[<&>"]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" }[c]));
  const bus = new BroadcastChannel("supersuit-channel");
  let prog = null, list = [], at = 0, timer = 0, started = 0, left = 0, paused = false;
  let voice = localStorage.getItem("channel-voice") === "on";

  function clock() { $("chClock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  setInterval(clock, 15000); clock();

  function speak(text) {
    if (!voice || !window.speechSynthesis || !text) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1;
    speechSynthesis.speak(u);
  }

  function show() {
    const item = list[at];
    if (!item) return;
    const stage = $("chStage");
    stage.classList.remove("is-in"); void stage.offsetWidth; stage.classList.add("is-in");
    if (!item.card) {
      stage.innerHTML = `<section class="ch-title-card" data-seg="${esc(item.seg.id)}"><p class="ch-kicker">Now</p><h1>${esc(item.seg.title)}</h1><p class="ch-lead">${esc(item.seg.lead)}</p></section>`;
    } else {
      const c = item.card;
      const media = c.image ? `<img class="ch-img" alt="${esc(c.heading)}" src="${esc(c.image)}">` : c.text ? `<pre class="ch-page">${esc(c.text)}</pre>` : "";
      const big = c.big ? `<dl class="ch-big">${c.big.map(b => `<div><dt>${esc(b.label)}</dt><dd>${esc(b.value)}</dd></div>`).join("")}</dl>` : "";
      stage.innerHTML = `<section class="ch-card${media ? " has-media" : ""}" data-seg="${esc(item.seg.id)}">
        ${media ? `<div class="ch-media">${media}</div>` : ""}
        <div class="ch-words"><h2>${esc(c.heading)}</h2>${(c.lines || []).map(l => `<p>${esc(l)}</p>`).join("")}${big}
          ${c.send ? (c.send.done ? `<p class="ch-in">In the case ✓</p>` : `<button type="button" class="ch-add" id="chAdd">Add to the case (A)</button>`) : ""}</div>
      </section>`;
    }
    const n = item.seg.cards.length;
    $("chLower").innerHTML = `<strong>${esc(item.seg.title)}</strong>${item.card ? ` <span>${item.cardIndex + 1} of ${n}</span>` : ""}${item.card && item.card.source ? ` <span class="ch-src">Source: ${esc(item.card.source)}</span>` : ""}`;
    const add = $("chAdd");
    if (add) add.onclick = () => addCard();
    speak(item.say);
    left = item.seconds * 1000; run();
  }
  function run() {
    clearTimeout(timer);
    if (paused || !list.length) return;
    started = performance.now();
    timer = setTimeout(() => go(1), left);
  }
  function go(step) {
    if (!list.length) return;
    at = (at + step + list.length) % list.length;
    // a full loop: ask for a fresh program (new deadlines, new facts), keep playing this one until it comes
    if (at === 0 && step > 0) { if (tvToken) fetchTv(); else bus.postMessage({ type: "again" }); }
    show();
  }
  function tick() {
    const item = list[at];
    const done = item ? (paused ? 1 - left / (item.seconds * 1000) : 1 - Math.max(0, left - (performance.now() - started)) / (item.seconds * 1000)) : 0;
    $("chProgress").style.width = `${Math.max(0, Math.min(1, done)) * 100}%`;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  function load(p) {
    const keepSeg = list[at] ? list[at].seg.id : null, keepCard = list[at] ? list[at].cardIndex : -1;
    prog = p; list = CaseChannel.playlist(p);
    $("chCase").textContent = p.title || "This case";
    if (!list.length) { $("chStage").innerHTML = `<div class="ch-wait"><h1>Nothing to play yet</h1><p>Add facts, exhibits or dates to the case and the channel fills in.</p></div>`; return; }
    // a new program while playing: stay on the same card if it's still there, else the start of its segment
    let same = keepSeg ? list.findIndex(x => x.seg.id === keepSeg && x.cardIndex === keepCard) : -1;
    if (same < 0 && keepSeg) same = list.findIndex(x => x.seg.id === keepSeg && !x.card);
    at = same >= 0 ? same : 0;
    show();
  }
  function toast(text, bad) {
    let t = document.querySelector(".ch-toast");
    if (!t) { t = document.createElement("div"); t.className = "ch-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = text; t.classList.toggle("is-bad", !!bad); t.classList.add("is-on");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("is-on"), 4000);
  }
  /** Asks the workspace to add the card's record to the case; holds the card while it does */
  function addCard() {
    const item = list[at];
    if (!item || !item.card || !item.card.send || item.card.send.done) return;
    const key = `${item.seg.id}:${item.cardIndex}`;
    if ($("chAdd")) { $("chAdd").disabled = true; $("chAdd").textContent = "Adding…"; }
    setPaused(true);
    bus.postMessage({ type: "add", key, send: item.card.send });
  }
  bus.onmessage = e => {
    const m = e.data || {};
    if (m.type === "added") {
      toast(m.error || m.message || "Added.", !!m.error);
      const item = list[at];
      if (!m.error && item && item.card && item.card.send) { item.card.send.done = true; const b = $("chAdd"); if (b) b.outerHTML = `<p class="ch-in">In the case ✓</p>`; }
      else if ($("chAdd")) { $("chAdd").disabled = false; $("chAdd").textContent = "Add to the case (A)"; }
      setPaused(false);
      return;
    }
    if (m.type === "program" && m.program) load(m.program);
    if (m.type === "ping") bus.postMessage({ type: "hello" });
  };
  bus.postMessage({ type: "hello" });

  // On a TV (#1253): /tv/<token> fetches the program the server builds from the saved case, at the start, at the end
  // of each loop and every 5 minutes, so it keeps rolling with new records. Nothing on a TV adds to the case.
  const tvToken = (/^\/tv\/([0-9a-f]{40})\/?$/.exec(location.pathname) || [])[1] || "";
  async function fetchTv() {
    try {
      const res = await fetch(`/api/tv/${tvToken}`, { cache: "no-store" });
      if (res.status === 404) { $("chStage").innerHTML = `<div class="ch-wait"><h1>This TV link was turned off</h1><p>Make a new one in SuperSuit: Case channel, then Play on a TV.</p></div>`; prog = null; list = []; return; }
      if (res.ok) load(await res.json());
    } catch { /* the computer is asleep or off the network: keep playing what's here, try again later */ }
  }
  if (tvToken) {
    document.body.classList.add("is-tv");
    $("chStage").innerHTML = `<div class="ch-wait"><h1>SuperSuit channel</h1><p>Loading…</p></div>`;
    fetchTv();
    setInterval(fetchTv, 5 * 60 * 1000);
  }
  window.channelTv = () => tvToken;

  function setPaused(v) {
    if (v && !paused) { left = Math.max(0, left - (performance.now() - started)); clearTimeout(timer); if (window.speechSynthesis) speechSynthesis.pause(); }
    paused = v;
    if (!v) { if (window.speechSynthesis) speechSynthesis.resume(); run(); }
    $("chPlay").textContent = paused ? "Play" : "Pause";
    $("chPlay").setAttribute("aria-label", paused ? "Play (space)" : "Pause (space)");
    document.body.classList.toggle("is-paused", paused);
  }
  function setVoice(v) {
    voice = v; localStorage.setItem("channel-voice", v ? "on" : "off");
    $("chVoice").textContent = v ? "Voice on" : "Voice off"; $("chVoice").setAttribute("aria-pressed", String(v));
    if (!v && window.speechSynthesis) speechSynthesis.cancel();
  }
  setVoice(voice);
  $("chPlay").onclick = () => setPaused(!paused);
  $("chNext").onclick = () => go(1);
  $("chPrev").onclick = () => go(-1);
  $("chVoice").onclick = () => setVoice(!voice);
  $("chFull").onclick = () => document.documentElement.requestFullscreen?.().catch(() => {});
  document.addEventListener("fullscreenchange", () => document.body.classList.toggle("is-full", Boolean(document.fullscreenElement)));
  document.addEventListener("keydown", ev => {
    if (ev.key === " ") { ev.preventDefault(); setPaused(!paused); }
    else if (ev.key === "ArrowRight") go(1);
    else if (ev.key === "ArrowLeft") go(-1);
    else if (ev.key === "f" || ev.key === "F") $("chFull").click();
    else if (ev.key === "v" || ev.key === "V") setVoice(!voice);
    else if (ev.key === "a" || ev.key === "A") addCard();
  });
  window.channelState = () => ({ at, paused, voice, count: list.length, seg: list[at] && list[at].seg.id, card: list[at] && list[at].cardIndex });
})();
