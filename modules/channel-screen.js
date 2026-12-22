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
  let sound = localStorage.getItem("channel-sound") === "on";
  let night = localStorage.getItem("channel-night") !== "off";
  let seen = null; // record keys already on the channel: a new one breaks in as Just in

  function clock() { $("chClock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  setInterval(clock, 15000); clock();

  /** A short station chime between segments, made in the browser (no sound files); higher and quicker for Just in */
  let audio = null;
  function chime(kind) {
    if (!sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const notes = kind === "justin" ? [880, 1175, 880, 1175] : kind === "guide" ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 783.99, 987.77];
      const step = kind === "justin" ? 0.11 : 0.16, t0 = audio.currentTime + 0.02;
      notes.forEach((f, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * step);
        g.gain.exponentialRampToValueAtTime(0.18, t0 + i * step + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * step + 0.6);
        o.connect(g).connect(audio.destination);
        o.start(t0 + i * step); o.stop(t0 + i * step + 0.65);
      });
      window.channelChimes = (window.channelChimes || 0) + 1;
    } catch { /* no sound on this screen */ }
  }
  /** Late at night (10 pm to 6 am) the channel dims and slows, for a TV left on */
  function nightCheck() {
    const h = new Date().getHours();
    document.body.classList.toggle("is-night", night && (h >= 22 || h < 6));
  }
  setInterval(nightCheck, 60000); nightCheck();
  // a slow drift of a few pixels, so a screen left on for days doesn't keep one picture burned in
  let drift = 0;
  setInterval(() => { drift = (drift + 1) % 8; const a = (drift * Math.PI) / 4; document.body.style.setProperty("--ch-dx", `${Math.round(Math.cos(a) * 4)}px`); document.body.style.setProperty("--ch-dy", `${Math.round(Math.sin(a) * 3)}px`); }, 90000);

  /** The screen's own words in the program's language (#1261); the person's records stay as written */
  const t = w => (prog && prog.ui && prog.ui[w]) || w;
  function speak(text) {
    if (!voice || !window.speechSynthesis || !text) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1;
    if (prog && prog.lang === "es") u.lang = "es-ES";
    speechSynthesis.speak(u);
  }

  const timeAt = sec => new Date(Date.now() + sec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  let tickTimer = 0, revealTimer = 0;
  /** Know your case (#1280): the answer shows after the question has had its seconds, and is read aloud */
  function reveal() {
    const item = list[at];
    const stage = $("chStage");
    const a = stage && stage.querySelector(".ch-answer");
    if (!item || !item.card || !item.card.quiz || !a || !a.hidden) return;
    a.hidden = false;
    const th = stage.querySelector(".ch-think"); if (th) th.hidden = true;
    speak(`${t("Answer")}: ${item.card.quiz.answer}.`);
  }
  window.channelReveal = reveal;
  /** The live countdown on a countdown card, every second */
  function countdownTick() {
    const box = document.querySelector(".ch-count");
    if (!box) return;
    const p = CaseChannel.countdownParts(box.dataset.to, new Date());
    if (!p) return;
    const parts = box.dataset.timed === "1" || p.days < 2 ? [["days", p.days], ["hours", p.hours], ["minutes", p.minutes], ["seconds", p.seconds]] : [["days", p.days], ["hours", p.hours]];
    box.innerHTML = p.past ? `<p class="ch-count-past">${box.dataset.timed === "1" || p.days >= 1 ? t("Passed") : t("Today")}</p>`
      : parts.map(([label, n]) => `<div><b>${String(n).padStart(label === "days" ? 1 : 2, "0")}</b><span>${t(n === 1 ? label.replace(/s$/, "") : label)}</span></div>`).join("");
  }
  /** Big numbers count up from zero; "$1,234.50" keeps its dollar sign and cents */
  function countUp(root) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.querySelectorAll(".ch-big dd").forEach(dd => {
      const m = /^(\D*)([\d,]+)(\.\d+)?(.*)$/.exec(dd.textContent);
      if (!m) return;
      const end = Number(m[2].replace(/,/g, "") + (m[3] || ""));
      if (!Number.isFinite(end) || end <= 0) return;
      const dec = m[3] ? m[3].length - 1 : 0, t0 = performance.now(), dur = 1400;
      const step = now => {
        if (!dd.isConnected) return;
        const k = Math.min(1, (now - t0) / dur), v = end * (1 - Math.pow(1 - k, 3));
        dd.textContent = `${m[1]}${v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}${m[4]}`;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  function nextTitle() {
    for (let i = 1; i <= list.length; i++) { const x = list[(at + i) % list.length]; if (x && x.seg !== list[at].seg && x.seg.id !== "guide") return x.seg.title; }
    return "";
  }

  function show() {
    const item = list[at];
    if (!item) return;
    const stage = $("chStage");
    stage.classList.remove("is-in"); void stage.offsetWidth; stage.classList.add("is-in");
    document.body.dataset.seg = item.seg.id;
    document.body.classList.toggle("is-justin", !!item.justIn);
    if (item.justIn) chime("justin"); else if (item.guide) chime("guide"); else if (!item.card) chime("segment");
    clearInterval(tickTimer); clearTimeout(revealTimer);
    if (item.guide) {
      const rows = CaseChannel.guide(prog);
      stage.innerHTML = `<section class="ch-guide${rows.length > 6 ? " is-long" : ""}"><p class="ch-kicker">${t("On the channel")}${prog.block ? ` · <span class="ch-block">${esc(prog.block.title)}, ${esc(prog.block.hours)}</span>` : ""}</p><h1>${esc(prog.title || "This case")}</h1>
        <ol>${rows.map((r, i) => `<li data-seg="${esc(r.id)}"${i === 0 ? ' class="is-next"' : ""}><time>${esc(timeAt(r.starts))}</time><span>${esc(r.title)}</span><em>${Math.max(1, Math.round(r.seconds / 60))} min</em></li>`).join("")}</ol></section>`;
    } else if (!item.card) {
      stage.innerHTML = `<section class="ch-title-card" data-seg="${esc(item.seg.id)}"><p class="ch-kicker">${t("Now")}</p><h1>${esc(item.seg.title)}</h1><p class="ch-lead">${esc(item.seg.lead)}</p></section>`;
    } else {
      const c = item.card;
      const media = c.image ? `<img class="ch-img" alt="${esc(c.heading)}" src="${esc(c.image)}">` : c.text ? `<pre class="ch-page">${esc(c.text)}</pre>` : "";
      const media2 = c.countdown ? `<div class="ch-count" data-to="${esc(c.countdown.to)}" data-timed="${c.countdown.timed ? 1 : 0}" aria-hidden="true"></div>` : "";
      const track = item.seg.track && Number.isInteger(c.trackAt) ? `<ol class="ch-track" aria-hidden="true">${item.seg.track.map((t, k) => `<li class="${k < c.trackAt ? "is-past" : k === c.trackAt ? "is-at" : ""}"><span>${esc(t.label)}</span></li>`).join("")}</ol>` : "";
      const fc = c.forecast ? `<ol class="ch-forecast">${c.forecast.map(f => `<li class="${f.count ? "has-dates" : ""}${f.day === c.forecast[0].day ? " is-today" : ""}"><b>${esc(f.label)}</b><span class="ch-fc-day">${esc(f.day.slice(5).replace("-", "/"))}</span><strong>${f.count || "–"}</strong>${f.titles.map(t => `<small>${esc(t)}</small>`).join("")}</li>`).join("")}</ol>` : "";
      const meter = c.meter ? `<ul class="ch-meter">${c.meter.map(m => `<li class="is-${esc(m.status)}"><span class="ch-mark">${esc(m.mark || m.status)}</span><b>${esc(m.text)}</b>${m.by ? `<small>${esc(m.by)}</small>` : ""}</li>`).join("")}</ul>` : "";
      const quiz = c.quiz ? `<div class="ch-quiz"><p class="ch-think">${t("Think of the answer…")}</p><p class="ch-answer" hidden><span>${t("Answer")}</span> ${esc(c.quiz.answer)}</p></div>` : "";
      // a public channel's cards (#1306): the price board, the week's hours, open or closed
      const prices = c.prices ? `<table class="ch-prices"><tbody>${c.prices.map(r => `<tr class="${r.soldOut ? "is-out" : ""}"><th scope="row">${esc(r.item)}${r.note ? `<small>${esc(r.note)}</small>` : ""}</th><td>${esc(r.price)}</td></tr>`).join("")}</tbody></table>` : "";
      const hours = c.hours ? `<table class="ch-hours"><tbody>${c.hours.map(h => `<tr class="${h.day === c.today ? "is-today" : ""}"><th scope="row">${esc(h.day)}</th><td>${esc(h.time)}</td></tr>`).join("")}</tbody></table>` : "";
      // a Scan card (#1323): the code is drawn here from its squares, dark on white whatever the look
      const qrM = /^(\d{2,3}):([01]+)$/.exec(c.qr || ""), qrN = qrM ? Number(qrM[1]) : 0;
      let qrPath = "";
      if (qrM && qrM[2].length === qrN * qrN) for (let i = 0; i < qrM[2].length; i++) if (qrM[2][i] === "1") qrPath += `M${i % qrN} ${Math.floor(i / qrN)}h1v1h-1z`;
      const qr = qrPath ? `<div class="ch-qr"><svg viewBox="-2 -2 ${qrN + 4} ${qrN + 4}" role="img" aria-label="QR code: ${esc((c.lines || [])[0] || c.heading)}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${qrN + 4}" height="${qrN + 4}" fill="#fff"/><path d="${qrPath}" fill="#000"/></svg></div>` : "";
      const clockEl = c.clock ? `<p class="ch-clockbig" id="chClockBig">${esc(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</p>` : "";
      const status = c.status ? `<p class="ch-status is-${esc(c.status)}">${c.status === "open" ? "Open" : "Closed"}</p>` : "";
      const big = c.big ? `<dl class="ch-big">${c.big.map(b => `<div><dt>${esc(b.label)}</dt><dd>${esc(b.value)}</dd></div>`).join("")}</dl>` : "";
      // the corner countdown (#1292): the next date within 2 weeks, on every card but the countdown's own
      const left = prog.corner && item.seg.id !== "countdown" ? CaseChannel.cornerText(prog.corner, new Date(), prog.lang) : "";
      const corner = left ? `<p class="ch-corner" title="${esc(prog.corner.date)}"><span>${esc(prog.corner.title)}</span><b>${esc(left)}</b></p>` : "";
      // a public channel's background photos (#1309) sit dimmed behind cards that have no picture of their own
      const drops = prog.backdrops || [];
      const drop = drops.length && !c.image ? drops[at % drops.length] : "";
      document.body.classList.toggle("has-backdrop", !!drop);
      $("chStage").style.setProperty("--ch-backdrop", drop ? `url("${drop}")` : "none");
      stage.innerHTML = `${corner}${item.justIn ? `<p class="ch-justin" role="status">${t("Just in")}</p>` : ""}<section class="ch-card${media ? " has-media" : ""}${c.forecast || c.meter || c.prices || c.hours ? " is-wide" : ""}" data-seg="${esc(item.seg.id)}">
        ${media ? `<div class="ch-media">${media}</div>` : ""}
        <div class="ch-words">${clockEl}<h2>${esc(c.heading)}</h2>${status}${media2}${(c.lines || []).map(l => `<p>${esc(l)}</p>`).join("")}${big}${fc}${meter}${quiz}${prices}${hours}${qr}
          ${`<div class="ch-acts">${c.send ? (c.send.done ? `<p class="ch-in">${t("In the case")} ✓</p>` : `<button type="button" class="ch-add" id="chAdd">${t("Add to the case (A)")}</button>`) : ""}${c.open && !tvToken ? `<button type="button" class="ch-add ch-open" id="chOpen">${t("Open in the case (O)")}</button><button type="button" class="ch-add ch-open" id="chAsk">${t("Ask (Q)")}</button>` : ""}${c.unmark && !tvToken ? `<button type="button" class="ch-add" id="chDone">${t("Done (D)")}</button>` : ""}${prog.all || prog.public ? "" : c.marked ? `<p class="ch-in ch-marked">${t("Marked ✓")}</p>` : `<button type="button" class="ch-add ch-open" id="chMark">${t("Mark (M)")}</button>`}</div>`}</div>
      </section>${track}`;
      if (c.image) { const img = stage.querySelector(".ch-img"); if (img) img.style.animationDuration = `${item.seconds + 2}s`; }
      if (c.countdown) { countdownTick(); tickTimer = setInterval(countdownTick, 1000); }
      if (c.big) countUp(stage);
      if (c.quiz) revealTimer = setTimeout(reveal, c.quiz.after * 1000);
    }
    const n = item.seg.cards.length;
    const last = item.card && item.cardIndex === n - 1;
    const up = nextTitle();
    $("chLower").innerHTML = item.guide ? `<strong>${t("On the channel")}</strong> <span>${prog.lang === "es" ? `${list.length - 1} tarjetas, unos ${Math.max(1, Math.round(list.reduce((s, x) => s + x.seconds, 0) / 60))} minutos por vuelta` : `${list.length - 1} cards, about ${Math.max(1, Math.round(list.reduce((s, x) => s + x.seconds, 0) / 60))} minutes a loop`}</span>`
      : item.justIn ? `<strong>${t("Just in")}</strong> <span>${esc(item.seg.title)}</span>${item.card.source ? ` <span class="ch-src">${t("Source")}: ${esc(item.card.source)}</span>` : ""}`
      : `<strong>${esc(item.seg.title)}</strong>${item.card ? ` <span>${item.cardIndex + 1} ${prog.lang === "es" ? "de" : "of"} ${n}</span>` : ""}${item.card && item.card.source ? ` <span class="ch-src">${t("Source")}: ${esc(item.card.source)}</span>` : ""}${last && up ? ` <span class="ch-upnext">${t("Up next")}: ${esc(up)}</span>` : ""}`;
    $("chNext").title = up ? `${t("Up next")}: ${up}` : "";
    $("chUp").textContent = up ? `${t("Next")}: ${up}` : "";
    const add = $("chAdd");
    if (add) add.onclick = () => addCard();
    if ($("chOpen")) $("chOpen").onclick = () => openCard();
    if ($("chAsk")) $("chAsk").onclick = () => askCard();
    if ($("chMark")) $("chMark").onclick = () => markCard();
    if ($("chDone")) $("chDone").onclick = () => doneCard();
    speak(item.say);
    tellRemote();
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
    if (list[at] && (list[at].justIn || list[at].kept)) { list.splice(at, 1); if (step > 0) step -= 1; if (!list.length) return; }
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
    const keepSeg = list[at] ? (list[at].seg.key || list[at].seg.id) : null, keepCard = list[at] ? list[at].cardIndex : -1;
    const onScreen = list[at] && list[at].card ? list[at] : null;
    // what's new since the last program breaks in right after the card on screen (not on the first program)
    const fresh = seen ? CaseChannel.justIn(p, seen) : [];
    seen = new Set([...(seen || []), ...p.segments.flatMap(s => s.cards.map(c => c.key)).filter(Boolean)]);
    prog = p; list = CaseChannel.playlist(p);
    $("chCase").textContent = p.title || "This case";
    document.body.classList.toggle("is-public", !!p.public);
    // a public channel's look (#1313): its colours as CSS variables, the owner's accent and logo
    const look = p.public && p.look ? p.look : null;
    const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : "");
    if (look && look.id !== "newsroom") document.body.dataset.look = look.id; else delete document.body.dataset.look;
    for (const k of ["bg", "text", "muted", "panel", "line"]) { if (look && hex(look[k])) document.body.style.setProperty(`--pl-${k}`, look[k]); else document.body.style.removeProperty(`--pl-${k}`); }
    if (look && hex(look.accent)) document.body.style.setProperty("--ch-accent", look.accent); else document.body.style.removeProperty("--ch-accent");
    let logo = $("chLogo");
    if (look && /^data:image\/(jpeg|png|webp);base64,/.test(look.logo || "")) {
      if (!logo) { logo = document.createElement("img"); logo.id = "chLogo"; logo.className = "ch-logo"; logo.alt = ""; $("chCase").before(logo); }
      logo.src = look.logo;
    } else if (logo) logo.remove();
    if (!(p.backdrops || []).length) { document.body.classList.remove("has-backdrop"); $("chStage").style.setProperty("--ch-backdrop", "none"); }
    document.documentElement.lang = p.lang || "en";
    relabel();
    setTicker(p.ticker || []);
    if (!list.length) { $("chStage").innerHTML = `<div class="ch-wait"><h1>${t("Nothing to play yet")}</h1><p>${p.public ? "Add posts, prices or hours on the Channel board and they play here." : t("Add facts, exhibits or dates to the case and the channel fills itself.")}</p></div>`; return; }
    // a new program while playing: stay on the same card if it's still there, else the start of its segment
    let same = keepSeg ? list.findIndex(x => (x.seg.key || x.seg.id) === keepSeg && x.cardIndex === keepCard) : -1;
    if (same < 0 && keepSeg) same = list.findIndex(x => (x.seg.key || x.seg.id) === keepSeg && !x.card);
    at = same >= 0 ? same : 0;
    // the card on screen left the new program (a phone item just added to the case leaves the inbox): it finishes
    // playing where it is, then goes, rather than jumping away mid-card
    if (onScreen && onScreen.card.key && !list.some(x => x.card && x.card.key === onScreen.card.key)) {
      list.splice(at, 0, { ...onScreen, kept: true });
      return;
    }
    if (fresh.length && list.length) {
      // a Just in card is a copy of the card, played now; the card also stays in its own segment
      list.splice(at + 1, 0, ...fresh.slice(0, 4).map(({ seg, card }) => ({ seg, card, segIndex: -1, cardIndex: seg.cards.indexOf(card), justIn: true, say: `Just in. ${card.say}`, seconds: card.seconds })));
      at += 1;
    }
    show();
  }
  /** The crawl along the bottom; it scrolls at a steady speed however long it is, and stands still for reduced motion */
  function setTicker(lines) {
    const box = $("chTicker");
    const text = lines.map(esc).join(' <i aria-hidden="true">◆</i> ');
    if (box.dataset.text === text) return;
    box.dataset.text = text;
    box.hidden = !lines.length;
    box.innerHTML = lines.length ? `<div class="ch-crawl"><span>${text}</span><span aria-hidden="true">${text}</span></div>` : "";
    const crawl = box.firstElementChild;
    if (crawl) crawl.style.animationDuration = `${Math.max(20, Math.round(crawl.firstElementChild.textContent.length / 5))}s`;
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
    if ($("chAdd")) { $("chAdd").disabled = true; $("chAdd").textContent = t("Adding…"); }
    setPaused(true);
    bus.postMessage({ type: "add", key, send: item.card.send });
  }
  /** Open in the case (#1272): the workspace brings up the card's record; the channel pauses so the card stays */
  function openCard() {
    const item = list[at];
    if (tvToken || !item || !item.card || !item.card.open) return;
    setPaused(true);
    try { if (window.opener && !window.opener.closed) window.opener.focus(); } catch { /* another origin */ }
    bus.postMessage({ type: "open", open: item.card.open });
  }
  /** Ask about this card (#1274): the workspace's chat box gets a question naming the record; nothing is sent */
  function askCard() {
    const item = list[at];
    if (tvToken || !item || !item.card || !item.card.open) return;
    setPaused(true);
    try { if (window.opener && !window.opener.closed) window.opener.focus(); } catch { /* another origin */ }
    bus.postMessage({ type: "ask", question: CaseChannel.askQuestion(item.card, item.seg.id) });
  }
  /** Mark this card (#1287): kept with the case to come back to. In the window the workspace keeps it; on a TV the
   *  server checks the card is on the channel and holds it until the workspace takes it in. */
  async function markCard() {
    const item = list[at];
    if (prog.all || prog.public || !item || !item.card || item.card.marked) return;
    const b = $("chMark");
    if (b) b.disabled = true;
    const done = (msg, bad) => {
      toast(msg, bad);
      if (!bad) { item.card.marked = true; const x = $("chMark"); if (x) x.outerHTML = `<p class="ch-in ch-marked">${t("Marked ✓")}</p>`; tellRemote(); }
      else { const x = $("chMark"); if (x) x.disabled = false; }
    };
    if (!tvToken) { pendingMark = done; bus.postMessage({ type: "mark", mark: CaseChannel.markOf(item.card, item.seg) }); return; }
    try {
      const res = await fetch(`/api/tv/${tvToken}/mark`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seg: item.seg.id, heading: item.card.heading, source: item.card.source || "", line: (item.card.lines || [])[0] || item.card.text || "" }) });
      const out = await res.json().catch(() => ({}));
      done(res.ok ? t("Marked. It's in the Marked list of the Case channel window.") : out.error || t("Couldn't mark it."), !res.ok);
    } catch { done(t("Couldn't mark it."), true); }
  }
  /** Done (#1300): on a card in the Marked segment, clears its mark in the workspace */
  function doneCard() {
    const item = list[at];
    if (tvToken || !item || !item.card || !item.card.unmark || item.card.cleared) return;
    const b = $("chDone");
    if (b) b.disabled = true;
    bus.postMessage({ type: "unmark", id: item.card.unmark });
  }
  let pendingMark = null;
  bus.onmessage = e => {
    const m = e.data || {};
    if (m.type === "marked") { if (pendingMark) { const f = pendingMark; pendingMark = null; f(m.error ? m.error : t(m.message || "Marked."), !!m.error); } return; }
    if (m.type === "unmarked") {
      toast(m.error ? t("Couldn't clear the mark.") : t("Done. The mark is cleared."), !!m.error);
      const item = list[at];
      if (!m.error && item && item.card && item.card.unmark === m.id) { item.card.cleared = true; const b = $("chDone"); if (b) b.outerHTML = `<p class="ch-in">${t("Done ✓")}</p>`; }
      else if ($("chDone")) $("chDone").disabled = false;
      return;
    }
    if (m.type === "opened") { toast(m.error || m.message || t("Opened in the case."), !!m.error); return; }
    if (m.type === "added") {
      toast(m.error || m.message || t("Added."), !!m.error);
      const item = list[at];
      if (!m.error && item && item.card && item.card.send) { item.card.send.done = true; const b = $("chAdd"); if (b) b.outerHTML = `<p class="ch-in">${t("In the case")} ✓</p>`; }
      else if ($("chAdd")) { $("chAdd").disabled = false; $("chAdd").textContent = t("Add to the case (A)"); }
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
    setInterval(fetchTv, 60 * 1000);
  }
  window.channelTv = () => tvToken;

  // The phone remote (#1263): the TV picks up Pause, Previous and Next sent from /tv/<token>/remote, and says what's on
  // screen so the remote can show it
  let remoteSeq = -1;
  function tellRemote() {
    if (!tvToken) return;
    const item = list[at];
    if (!item) return;
    const body = { seg: item.justIn ? `${t("Just in")} · ${item.seg.title}` : item.seg.title, heading: item.card ? item.card.heading : item.guide ? t("On the channel") : item.seg.title, source: item.card ? item.card.source || "" : "", paused,
      markable: !!(item.card && prog && !prog.all && !prog.public), marked: !!(item.card && item.card.marked) };
    fetch(`/api/tv/${tvToken}/now`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  }
  async function pollRemote() {
    if (!tvToken) return;
    try {
      const res = await fetch(`/api/tv/${tvToken}/remote?after=${remoteSeq}`, { cache: "no-store" });
      if (!res.ok) return;
      const r = await res.json();
      remoteSeq = r.seq;
      for (const cmd of r.cmds || []) {
        if (cmd === "next") go(1);
        else if (cmd === "prev") go(-1);
        else if (cmd === "toggle") { setPaused(!paused); tellRemote(); }
        else if (cmd === "mark") markCard();
      }
    } catch { /* the computer is away: the TV keeps playing */ }
  }
  if (tvToken) setInterval(pollRemote, 1500), pollRemote();

  /** The buttons in the program's language */
  function relabel() {
    $("chPlay").textContent = paused ? t("Play") : t("Pause");
    $("chSound").textContent = sound ? t("Sound on") : t("Sound off");
    $("chNight").textContent = night ? t("Dim at night") : t("Bright all night");
    $("chVoice").textContent = voice ? t("Voice on") : t("Voice off");
    $("chFull").textContent = t("Full screen (F)");
    $("chRec").textContent = t("Record");
  }
  function setPaused(v) {
    if (v && !paused) { left = Math.max(0, left - (performance.now() - started)); clearTimeout(timer); if (window.speechSynthesis) speechSynthesis.pause(); }
    paused = v;
    if (!v) { if (window.speechSynthesis) speechSynthesis.resume(); run(); }
    $("chPlay").textContent = paused ? t("Play") : t("Pause");
    $("chPlay").setAttribute("aria-label", paused ? "Play (space)" : "Pause (space)");
    document.body.classList.toggle("is-paused", paused);
  }
  function setSound(v, quiet) {
    sound = v; localStorage.setItem("channel-sound", v ? "on" : "off");
    $("chSound").textContent = v ? t("Sound on") : t("Sound off"); $("chSound").setAttribute("aria-pressed", String(v));
    if (v && !quiet) chime("segment");
  }
  function setNight(v) {
    night = v; localStorage.setItem("channel-night", v ? "on" : "off");
    $("chNight").textContent = v ? t("Dim at night") : t("Bright all night"); $("chNight").setAttribute("aria-pressed", String(v));
    nightCheck();
  }
  // a browser holds sound back until the first press on the page; it plays from then on
  ["keydown", "pointerdown"].forEach(t => document.addEventListener(t, () => { if (audio && audio.state === "suspended") audio.resume().catch(() => {}); }));
  $("chSound").textContent = sound ? "Sound on" : "Sound off"; $("chSound").setAttribute("aria-pressed", String(sound));
  $("chSound").onclick = () => setSound(!sound);
  $("chNight").onclick = () => setNight(!night);
  setNight(night);
  function setVoice(v) {
    voice = v; localStorage.setItem("channel-voice", v ? "on" : "off");
    $("chVoice").textContent = v ? t("Voice on") : t("Voice off"); $("chVoice").setAttribute("aria-pressed", String(v));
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
    else if (ev.key === "o" || ev.key === "O") openCard();
    else if (ev.key === "q" || ev.key === "Q") askCard();
    else if (ev.key === "m" || ev.key === "M") markCard();
    else if (ev.key === "d" || ev.key === "D") doneCard();
    else if (ev.key === "s" || ev.key === "S") setSound(!sound);
    else if ((ev.key === "r" || ev.key === "R") && !$("chRecDlg")?.open) openRecord();
  });
  // Record a loop (#1265): one pass of the channel as a video to show someone. Private room is on by default; in the
  // window the workspace builds the program for it, on a TV it records what the TV link shows (already its own choices).
  let recording = null, recUrl = "", recBlob = null, recName = "";
  const fmt = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  function recDialog() {
    let d = $("chRecDlg");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "chRecDlg"; d.className = "ch-rec"; d.setAttribute("aria-labelledby", "chRecTitle");
    d.innerHTML = `<h2 id="chRecTitle">${t("Record a loop")}</h2>
      <p class="ch-rec-hint">${t("Plays one pass of the channel into a video you can show someone. It records in real time, so the window has to stay open.")}</p>
      ${tvToken ? `<p class="ch-rec-hint">${t("Uses the TV link's choices.")}</p>` : `<label class="ch-rec-opt"><input type="checkbox" id="chRecPrivate" checked> ${t("Private room: \"Plaintiff\" and \"Defendant\" instead of names, and no pictures or private exhibits")}</label>`}
      <label class="ch-rec-opt">${t("Length")} <select id="chRecLen"><option value="900">${t("The whole loop (up to 15 minutes)")}</option><option value="120">${t("The first 2 minutes")}</option></select></label>
      <div class="ch-rec-view"><canvas id="chRecCanvas" width="1280" height="720" aria-label="${t("Recording preview")}"></canvas></div>
      <p id="chRecStatus" class="ch-rec-status" role="status"></p>
      <div class="ch-rec-btns">
        <button type="button" id="chRecStart" class="is-main">${t("Start recording")}</button>
        <button type="button" id="chRecStop" hidden>${t("Stop")}</button>
        <a id="chRecSave" class="is-main" hidden>${t("Save the video")}</a>
        ${tvToken ? "" : `<button type="button" id="chRecAdd" hidden>${t("Add to the case")}</button>`}
        <button type="button" id="chRecClose">${t("Close")}</button>
      </div>`;
    document.body.appendChild(d);
    $("chRecStart").onclick = startRecording;
    $("chRecStop").onclick = () => recording && recording.stop();
    $("chRecClose").onclick = () => { if (recording) recording.stop(); d.close(); };
    d.addEventListener("close", () => { if (!recording) setPaused(false); });
    if ($("chRecAdd")) $("chRecAdd").onclick = () => {
      if (!recBlob) return;
      $("chRecAdd").disabled = true; $("chRecStatus").textContent = t("Adding…");
      bus.postMessage({ type: "recording", name: recName, blob: recBlob });
    };
    return d;
  }
  function openRecord() {
    if (!prog) return toast(t("Nothing to play yet"), true);
    const d = recDialog();
    setPaused(true);
    if (!d.open) d.showModal();
  }
  /** The program to record: in the window, ask the workspace for one with the chosen private room (5 s, else this one) */
  function recordProgram(privacy) {
    if (tvToken) return Promise.resolve(prog);
    return new Promise(res => {
      const once = e => { if (e.data && e.data.type === "record-program") { bus.removeEventListener("message", once); clearTimeout(h); res(e.data.program || prog); } };
      const h = setTimeout(() => { bus.removeEventListener("message", once); res(prog); }, 5000);
      bus.addEventListener("message", once);
      bus.postMessage({ type: "record-program", privacy });
    });
  }
  async function startRecording() {
    if (recording || !window.ChannelRecord) return;
    const privacy = $("chRecPrivate") ? $("chRecPrivate").checked : true;
    const maxSeconds = +$("chRecLen").value || 900;
    ["chRecStart", "chRecSave", "chRecAdd"].forEach(id => { if ($(id)) $(id).hidden = true; });
    if (recUrl) URL.revokeObjectURL(recUrl), recUrl = "";
    recBlob = null;
    $("chRecStatus").textContent = t("Getting the channel ready…");
    const p = await recordProgram(privacy);
    const r = ChannelRecord.record(p, { maxSeconds, canvas: $("chRecCanvas"), onFrame: (i, n) => { $("chRecStatus").dataset.card = `${i + 1}/${n}`; } });
    recording = r;
    document.body.classList.add("is-recording");
    $("chRecStop").hidden = false;
    const t0 = performance.now();
    const tickRec = setInterval(() => {
      const [i, n] = ($("chRecStatus").dataset.card || "1/1").split("/");
      $("chRecStatus").textContent = `${t("Recording")} ${fmt((performance.now() - t0) / 1000)} / ${fmt(r.seconds || 0)} · ${t("card")} ${i} / ${n}`;
    }, 500);
    try {
      const out = await r.done;
      recBlob = out.blob;
      recName = CaseChannel.recordName(p, { privacy: tvToken ? !!p.privacy : privacy });
      recUrl = URL.createObjectURL(out.blob);
      const save = $("chRecSave");
      save.href = recUrl; save.download = recName; save.hidden = false;
      if ($("chRecAdd")) { $("chRecAdd").hidden = false; $("chRecAdd").disabled = false; }
      $("chRecStatus").textContent = `${t("Done")}: ${fmt(out.seconds)} · ${Math.max(1, Math.round(out.blob.size / 1024))} KB`;
    } catch (err) {
      $("chRecStatus").textContent = err.message || String(err);
    } finally {
      clearInterval(tickRec);
      recording = null;
      document.body.classList.remove("is-recording");
      $("chRecStop").hidden = true; $("chRecStart").hidden = false; $("chRecStart").textContent = t("Record again");
    }
  }
  bus.addEventListener("message", e => {
    const m = e.data || {};
    if (m.type !== "recorded" || !$("chRecStatus")) return;
    $("chRecStatus").textContent = m.error || m.message || t("Added.");
    if ($("chRecAdd")) { $("chRecAdd").disabled = !m.error; if (!m.error) $("chRecAdd").textContent = `${t("In the case")} ✓`; }
  });
  $("chRec").onclick = openRecord;
  window.channelRecording = () => ({ on: !!recording, url: recUrl, name: recName, size: recBlob ? recBlob.size : 0 });

  window.channelState = () => ({ at, paused, voice, sound, night, count: list.length, seg: list[at] && list[at].seg.id, card: list[at] && list[at].cardIndex, source: list[at] && list[at].card ? list[at].card.source || "" : "" });
})();
