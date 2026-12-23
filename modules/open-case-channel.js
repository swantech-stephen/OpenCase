// Function Module: Case channel (#1250), the workspace side. Builds the program from the open case (CaseChannel) and
// sends it to the channel window (/channel) over a BroadcastChannel; rebuilds it when the window finishes a loop or
// the choices change. Optional AI lead-ins go through the shared pool and are kept only if they stick to the facts.
window.caseChannelPrefs = function caseChannelPrefs() {
  const base = { include: CaseChannel.SEGMENTS.filter(s => !s.off).map(s => s.id), privacy: false, leads: false, schedule: false, corner: true, reviewDay: 0, cardSeconds: CaseChannel.CARD_SECONDS };
  try {
    const saved = JSON.parse(localStorage.getItem("case-channel-prefs")) || {};
    const out = { ...base, ...saved };
    // segments added since the choices were saved start on (#1255: Countdown, This week)
    const known = Array.isArray(saved.known) ? saved.known : ["coming", "story", "spotlight", "photos", "numbers", "claims", "open", "notes", "journal", "farm", "records"];
    if (Array.isArray(saved.include)) out.include = [...saved.include, ...base.include.filter(id => !known.includes(id) && !saved.include.includes(id))];
    out.known = CaseChannel.SEGMENTS.map(s => s.id);
    return out;
  } catch { return base; }
};

/**
 * Today in the case (#1271): the case as it was the first time it was opened today, as short keys, kept in this
 * browser per case. The evening's recap is what changed since. Returns the day's keys (made now if there are none).
 */
window.caseChannelMarkDay = function caseChannelMarkDay(now = new Date()) {
  const key = `channel-day:${typeof caseStorageKey === "string" && caseStorageKey ? caseStorageKey : "local"}`;
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && saved.day === day && Array.isArray(saved.keys)) return saved.keys;
    const keys = CaseChannel.dayKeys(caseData, now);
    localStorage.setItem(key, JSON.stringify({ day, keys }));
    return keys;
  } catch { return null; }
};

window.caseChannelProgram = async function caseChannelProgram({ now = new Date(), privacy = null } = {}) {
  const p = caseChannelPrefs();
  const dayStart = caseChannelMarkDay(now);
  const prog = CaseChannel.program(caseData, { now, include: p.include, privacy: privacy === null ? p.privacy : !!privacy, cardSeconds: p.cardSeconds, lang: window.currentLanguage ? currentLanguage() : "en", schedule: !!p.schedule, corner: p.corner !== false, reviewDay: Number.isInteger(p.reviewDay) ? p.reviewDay : 0,
    inbox: window.companionInboxLast || null, fileUrl: id => `/api/companion/inbox/files/${encodeURIComponent(id)}`, dayStart });
  if (Array.isArray(caseData.channelMarks) && caseData.channelMarks.length) prog.segments.forEach(seg => seg.cards.forEach(c => { if (CaseChannel.isMarked(caseData.channelMarks, c, seg)) c.marked = true; }));
  if (p.leads && window.aiAvailable && typeof streamFetchJSON === "function") {
    const schema = { type: "json_schema", json_schema: { name: "lead_in", strict: true, schema: { type: "object", additionalProperties: false, required: ["lead"], properties: { lead: { type: "string" } } } } };
    await Promise.all(prog.segments.map(async seg => {
      const work = () => streamFetchJSON({ model: typeof MODEL_NAME !== "undefined" ? MODEL_NAME : undefined, messages: CaseChannel.leadPrompt(seg), temperature: 0.4, response_format: schema }, `Channel lead-in: ${seg.title}`);
      try {
        const raw = await (window.agentPool ? agentPool.run(work, { label: `Channel · ${seg.title}`, group: "case-channel" }) : work());
        const lead = CaseChannel.checkLead(raw && raw.lead, seg);
        if (lead) { seg.lead = lead; seg.leadBy = "ai"; }
      } catch { /* keep the plain lead-in */ }
    }));
  }
  return prog;
};

/**
 * Adds what a channel card shows to the case, as a Pending chronology fact (#1250): a Testify note or a journal entry
 * through their own "send to the chronology", anything else (farm log, payment) as a fact citing where it came from.
 */
window.caseChannelAdd = async function caseChannelAdd(send) {
  if (!send || !send.to) return { error: "Nothing to add." };
  if (send.to === "testify") {
    const out = await testifySend(send.id, "fact");
    return out.error ? out : { message: `Note ${send.id} added to the chronology as Pending.` };
  }
  if (send.to === "journal") {
    const out = await testifySend(send.id, "fact");   // the journal is part of Testify; "J3" still finds its note
    return out.error ? out : { message: `Note ${send.id} added to the chronology as Pending.` };
  }
  // something a phone app sent today (#1266): accepted the same way as in Phone apps
  if (send.to === "inbox") {
    if (typeof acceptCompanionItem !== "function") return { error: "Phone apps aren't loaded." };
    const out = await acceptCompanionItem(send.id);
    return out && out.error ? { error: out.error } : { message: "Added to the case from the phone." };
  }
  if (send.to === "fact") {
    caseData.timeline = caseData.timeline || [];
    if (caseData.timeline.some(t => t && t.channelRef === send.key)) return { error: "That's already in the chronology." };
    // private room hides the words on the way to the screen: look the card up again here
    let card = send;
    if (!send.event) {
      const full = CaseChannel.program(caseData, { include: caseChannelPrefs().include });
      card = full.segments.flatMap(x => x.cards).map(c => c.send).find(x => x && x.key === send.key);
      if (!card || !card.event) return { error: "That record isn't in the case any more." };
    }
    caseData.timeline.push({ date: card.date || "", event: card.event, status: "Pending", response: "", channelRef: send.key,
      servedBy: PartySide.normalizeSide("", PartySide.defaultSide("timeline", caseData.partyRole, "manual")) });
    saveCaseState(); renderAll();
    return { message: "Added to the chronology as Pending." };
  }
  return { error: "Nothing to add." };
};

/**
 * Open in the case (#1272): brings up the record a channel card shows, the same place a person would go by hand
 * (the fact in the chronology, the exhibit page, the count, the deadlines, the note's own window).
 */
window.caseChannelOpen = function caseChannelOpen(open) {
  const to = open && open.to;
  const call = (name, ...args) => { if (typeof window[name] !== "function") return { error: "That part of SuperSuit isn't loaded." }; window[name](...args); return { message: "Opened in the case." }; };
  try {
    if (to === "fact") {
      if (!(caseData.timeline || [])[open.index]) return { error: "That fact isn't in the chronology any more." };
      return call("goToTimelineEvent", open.index);
    }
    if (to === "exhibit") return call("goToExhibitRef", Number.isInteger(open.page) ? `${open.ref}, Pg ${open.page + 1}` : open.ref);
    if (to === "claim") {
      if (!(caseData.counts || [])[open.index]) return { error: "That count isn't in the case any more." };
      if ((sideFilters.counts || "all") !== "all") setSideFilter("counts", "all");
      setWorkspaceTab("claims");
      const label = `Count ${getRoman(open.index + 1)}`;
      const el = [...document.querySelectorAll("#countsList .timeline-item")].find(x => new RegExp(`\\b${label}\\b`).test(x.textContent));
      if (el) {
        el.scrollIntoView({ block: "center" });
        el.classList.remove("action-highlight"); void el.offsetWidth; el.classList.add("action-highlight");
        setTimeout(() => el.classList.remove("action-highlight"), 2600);
      }
      return { message: "Opened in the case." };
    }
    if (to === "overview") { setWorkspaceTab("overview"); return { message: "Opened in the case." }; }
    if (to === "board") { if (typeof openCaseBoard !== "function") return { error: "The case board isn't loaded." }; openCaseBoard("chart"); return { message: "Opened the proof chart." }; }
    const openers = { deadlines: "openDeadlines", questions: "openUserQuestions", nightshift: "openNightShift", inbox: "openPhoneApps", testify: "openTestify",
      journal: "openTestify", farm: "openFarmLogs", payments: "openPayments", renewals: "openRenewals" };
    if (openers[to]) return call(openers[to]);
  } catch (err) {
    return { error: `Couldn't open it: ${err.message || err}` };
  }
  return { error: "This card has no record to open." };
};

/** Ask about this card (#1274): the case chat opens with the question in its box, in Chat mode; the person presses Send */
window.caseChannelAsk = function caseChannelAsk(question) {
  const text = String(question || "").trim();
  if (!text) return { error: "Nothing to ask about on this card." };
  if (!window.aiAvailable || typeof openChatWidget !== "function") return { error: "Turn on AI in AI settings to ask about a card." };
  openChatWidget();
  if (typeof setChatMode === "function") setChatMode("chat");
  const box = document.getElementById("chatInput");
  if (!box) return { error: "The chat isn't open." };
  box.value = text;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.focus();
  return { message: "The question is in the chat. Press Send to ask." };
};

/** A recorded loop (#1265) goes into the case as a video file, like any recording added by hand */
window.caseChannelSaveRecording = async function caseChannelSaveRecording(blob, name) {
  if (!blob || !blob.size) return { error: "The recording is empty." };
  const file = new File([blob], /\.webm$/i.test(String(name || "")) ? name : "Case channel.webm", { type: "video/webm" });
  try {
    await handleFiles([file], "exhibits");
    return { message: `${file.name} added to the case.` };
  } catch (err) {
    return { error: `Couldn't add the video: ${err.message || err}` };
  }
};

window.caseChannelSend = async function caseChannelSend() {
  if (!window.caseChannelBus) return;
  // a public channel (#1306) is built from the channel board alone
  const program = window.caseChannelGenre ? PublicChannels.program(window.caseChannelGenre, caseData) : await caseChannelProgram();
  window.caseChannelLast = program;
  caseChannelBus.postMessage({ type: "program", program });
};

window.openCaseChannelWindow = function openCaseChannelWindow() {
  const w = window.open("/channel", "supersuit-channel", "popup,width=1280,height=760");
  if (!w) notify("The browser blocked the channel window. Allow pop-ups for SuperSuit and try again.", "error");
  return w;
};

/** Starts what the channel window talks to: the bus it asks for programs on, and the timer that keeps it fresh */
window.caseChannelStart = function caseChannelStart() {
  if (!window.caseChannelBus) {
    window.caseChannelBus = new BroadcastChannel("supersuit-channel");
    caseChannelBus.onmessage = e => {
      const t = e.data && e.data.type;
      if (t === "add") {
        caseChannelAdd(e.data.send).then(out => { caseChannelBus.postMessage({ type: "added", key: e.data.key, ...out }); if (!out.error) caseChannelSend(); });
        return;
      }
      // Record a loop (#1265): the program for the video, private room as the window asks (on by default)
      if (t === "ask") {
        const out = caseChannelAsk(e.data.question);
        if (!out.error) window.focus();
        caseChannelBus.postMessage({ type: "opened", ...out });
        return;
      }
      if (t === "unmark") {
        const out = caseChannelUnmark(e.data.id);
        caseChannelBus.postMessage({ type: "unmarked", id: e.data.id, ...out });
        return;
      }
      if (t === "mark") {
        const out = caseChannelMark(e.data.mark);
        caseChannelBus.postMessage({ type: "marked", ...out });
        return;
      }
      if (t === "open") {
        const out = caseChannelOpen(e.data.open);
        if (!out.error) window.focus();
        caseChannelBus.postMessage({ type: "opened", ...out });
        return;
      }
      if (t === "record-program") {
        caseChannelProgram({ privacy: e.data.privacy !== false }).then(program => caseChannelBus.postMessage({ type: "record-program", program }));
        return;
      }
      if (t === "recording") {
        caseChannelSaveRecording(e.data.blob, e.data.name).then(out => caseChannelBus.postMessage({ type: "recorded", ...out }));
        return;
      }
      if (t === "hello" || t === "again") {
        const s = document.querySelector(".cc-status");
        if (s) { s.textContent = "Channel window connected"; s.classList.add("is-on"); }
        caseChannelSend();
      }
    };
  }
  // keeps rolling with what's new: a fresh program as soon as a note, journal entry, farm log line or payment comes in
  // (checked every few seconds, so it breaks in on the channel as Just in), and every five minutes anyway
  if (!window.caseChannelTimer) {
    const keys = () => CaseChannel.recordKeys(caseData, window.companionInboxLast).join("|");
    let sig = keys(), last = Date.now(), asked = 0, marksAt = Date.now();
    window.caseChannelTimer = setInterval(() => {
      // while a phone app is set up, look for what it sent every 20 seconds, so it reaches the channel soon
      if (caseData.companionOn && !window.IS_DEMO && typeof fetchCompanionInbox === "function" && Date.now() - asked > 20000) { asked = Date.now(); fetchCompanionInbox().catch(() => {}); }
      // marks made on a TV come into the case within a minute while SuperSuit is open (#1287)
      if (Date.now() - marksAt > 60000) { marksAt = Date.now(); caseChannelTakeTvMarks(); caseChannelTakeTvNotes(); }
      const now = keys();
      if (now !== sig || Date.now() - last > 5 * 60 * 1000) { sig = now; last = Date.now(); caseChannelSend(); }
    }, 5000);
  }
};

window.openCaseChannel = async function openCaseChannel() {
  caseChannelStart();
  // the window plays the case again if it was on a public channel (#1306)
  if (window.caseChannelGenre) { window.caseChannelGenre = ""; caseChannelSend(); }
  const p = caseChannelPrefs();
  const esc = s => String(s ?? "").replace(/[<&>"]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" }[c]));
  const box = document.createElement("div");
  box.className = "case-channel";
  box.innerHTML = `
    <p class="cc-intro">A channel made from this case, for a spare monitor or a TV: what's coming up, the story in order, an exhibit in the spotlight, the numbers and what's still open. It keeps rolling with your notes, journal, farm log, payments and what the phone apps send as they come in, and a card from them can be added to the case from the channel. It only shows what's already in your records. The order changes each day.</p>
    <div class="cc-row"><button type="button" class="btn btn-primary" data-act="open">Open the channel window</button> <span class="cc-status" role="status">Window not open</span></div>
    <fieldset class="cc-segs"><legend>What to play</legend>
      ${CaseChannel.SEGMENTS.filter(s => (window.screenDialect !== "records" || !["claims", "proof", "quiz"].includes(s.id)) && s.id !== "journal").map(s => `<label><input type="checkbox" data-seg="${s.id}"${p.include.includes(s.id) ? " checked" : ""}> ${esc(s.label)}</label>`).join("")}
    </fieldset>
    <label class="cc-opt"><input type="checkbox" data-opt="privacy"${p.privacy ? " checked" : ""}> Private room: show "Plaintiff" and "Defendant" instead of names, and no pictures or private exhibits (for a screen others can see)</label>
    <label class="cc-opt"><input type="checkbox" data-opt="leads"${p.leads ? " checked" : ""}> AI lead-ins: the AI model writes a sentence to open each segment, kept only if it uses the segment's own facts</label>
    <label class="cc-opt">Week in review on <select data-opt="reviewDay">${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, k) => `<option value="${k}"${(Number.isInteger(p.reviewDay) ? p.reviewDay : 0) === k ? " selected" : ""}>${d}</option>`).join("")}</select></label>
    <label class="cc-opt"><input type="checkbox" data-opt="corner"${p.corner !== false ? " checked" : ""}> Keep a countdown in the corner when a date is ${CaseChannel.CORNER_DAYS} days away or less</label>
    <label class="cc-opt"><input type="checkbox" data-opt="schedule"${p.schedule ? " checked" : ""}> Change with the time of day: ${CaseChannel.BLOCKS.map(b => `${esc(b.title.toLowerCase())} ${b.from % 12 || 12} ${b.from < 12 ? "am" : "pm"} to ${b.to % 12 || 12} ${b.to < 12 ? "am" : "pm"}${b.include ? "" : " (your choices above)"}`).join(", ")}</label>
    <label class="cc-opt">Seconds per card <input type="number" min="5" max="30" data-opt="cardSeconds" value="${Number(p.cardSeconds) || CaseChannel.CARD_SECONDS}"></label>
    <p class="cc-hint">In the channel window: space pauses, arrows skip, A adds the card on screen to the case, M marks it to come back to (marked cards play again in Marked; D clears one), O opens it in the case, Q asks about it, V turns the voice on or off, F is full screen.</p>
    <div class="cc-preview" aria-label="What's playing"></div>
    <section class="cc-marks" aria-label="Marked cards"><h3>Marked</h3><div class="cc-marks-body"></div></section>
    <section class="cc-tv" aria-label="Play on a TV"><h3>On a TV</h3><div class="cc-tv-body"></div></section>
    <section class="cc-matters" aria-label="All my matters on one TV"><h3>All my matters on one TV</h3><div class="cc-matters-body"></div></section>`;
  const tv = mountChannelTv(box.querySelector(".cc-tv-body"));
  mountChannelMatters(box.querySelector(".cc-matters-body"));
  const marks = box.querySelector(".cc-marks-body");
  const drawMarks = () => { marks.innerHTML = caseChannelMarksHtml(); };
  drawMarks();
  caseChannelTakeTvMarks();
  caseChannelTakeTvNotes();
  window.caseChannelMarksChanged = drawMarks;
  marks.addEventListener("click", ev => {
    const b = ev.target.closest("[data-mark-open], [data-mark-drop]");
    if (!b) return;
    const m = (caseData.channelMarks || []).find(x => x && x.id === (b.dataset.markOpen || b.dataset.markDrop));
    if (!m) return;
    if (b.dataset.markOpen) { const out = caseChannelOpen(m.open); if (out.error) notify(out.error, "error"); else document.querySelector("dialog[open]")?.close(); return; }
    caseData.channelMarks = caseData.channelMarks.filter(x => x !== m); saveCaseState(); drawMarks();
  });
  const save = () => {
    const next = {
      include: [...box.querySelectorAll("[data-seg]:checked")].map(x => x.dataset.seg),
      privacy: box.querySelector("[data-opt=privacy]").checked,
      leads: box.querySelector("[data-opt=leads]").checked,
      schedule: box.querySelector("[data-opt=schedule]").checked,
      corner: box.querySelector("[data-opt=corner]").checked,
      reviewDay: Number(box.querySelector("[data-opt=reviewDay]").value),
      cardSeconds: Math.max(5, Math.min(30, Number(box.querySelector("[data-opt=cardSeconds]").value) || CaseChannel.CARD_SECONDS)),
      known: CaseChannel.SEGMENTS.map(s => s.id)
    };
    localStorage.setItem("case-channel-prefs", JSON.stringify(next));
    preview(); caseChannelSend(); tv.update();
  };
  const preview = () => {
    const prog = CaseChannel.program(caseData, { include: caseChannelPrefs().include, privacy: caseChannelPrefs().privacy });
    box.querySelector(".cc-preview").innerHTML = prog.segments.length
      ? `<p><strong>Today's lineup</strong></p><ol>${prog.segments.map(s => `<li>${esc(s.title)} <span>(${s.cards.length} card${s.cards.length === 1 ? "" : "s"})</span></li>`).join("")}</ol>`
      : `<p>Nothing to play yet: add facts, exhibits or dates to the case.</p>`;
  };
  box.addEventListener("change", ev => { if (!ev.target.closest(".cc-tv, .cc-matters, .cc-marks")) save(); });
  box.addEventListener("click", ev => { if (ev.target.closest("[data-act=open]")) { openCaseChannelWindow(); caseChannelBus.postMessage({ type: "ping" }); } });
  preview();
  caseChannelBus.postMessage({ type: "ping" });
  await openDialog({ title: "Case channel", content: box, actions: [{ label: "Close", value: "close" }] });
};

/**
 * Marks (#1287): a card marked on the channel is kept with the case, newest first, to come back to. Returns
 * { message } or { error } for the channel's toast.
 */
window.caseChannelMark = function caseChannelMark(mark) {
  if (!mark || typeof mark !== "object" || !mark.heading) return { error: "Couldn't mark it." };
  const clean = { id: String(mark.id || `m${Date.now().toString(36)}`), at: String(mark.at || new Date().toISOString()), from: mark.from === "tv" ? "tv" : "window",
    seg: String(mark.seg || ""), segTitle: String(mark.segTitle || ""), heading: String(mark.heading), line: String(mark.line || ""), source: String(mark.source || ""),
    open: mark.open && typeof mark.open === "object" && typeof mark.open.to === "string" ? mark.open : null };
  caseData.channelMarks = CaseChannel.addMark(caseData.channelMarks, clean);
  saveCaseState();
  if (typeof window.caseChannelMarksChanged === "function") window.caseChannelMarksChanged();
  return { message: "Marked. It's in the Marked list of the Case channel window." };
};

/** Done (#1300): clears a mark once it's been dealt with; { message } or { error } */
window.caseChannelUnmark = function caseChannelUnmark(id) {
  const list = Array.isArray(caseData.channelMarks) ? caseData.channelMarks : [];
  if (!list.some(m => m && m.id === id)) return { error: "That mark is gone already." };
  caseData.channelMarks = list.filter(m => m && m.id !== id);
  saveCaseState();
  if (typeof window.caseChannelMarksChanged === "function") window.caseChannelMarksChanged();
  return { message: "Done. The mark is cleared." };
};

/** Marks made on the TV link wait on the server until the workspace takes them in; returns how many came in */
/**
 * Notes typed on the phone remote (#1301) wait on the server; this puts them in Testify, each saying which card it's
 * about. Returns how many came in.
 */
window.caseChannelTakeTvNotes = async function caseChannelTakeTvNotes() {
  if (window.IS_DEMO) return 0;
  try {
    const res = await fetch("/api/channel/notes/take", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!res.ok) return 0;
    const out = await res.json();
    const list = Array.isArray(out.notes) ? out.notes : [];
    let n = 0;
    list.forEach(x => {
      if (!x || !String(x.text || "").trim()) return;
      const about = x.card && x.card.heading ? `\n\nAbout "${x.card.heading}"${x.card.source ? ` (${x.card.source})` : ""}, on the case channel` : "\n\nWritten while watching the case channel";
      const r = Testify.add(caseData, { text: `${String(x.text).trim()}${about}`, createdAt: x.at }, { source: "phone", ref: x.card ? `channel:${x.card.seg}` : "channel" });
      if (!r.error) n++;
    });
    if (n) { saveCaseState(); if (typeof notify === "function") notify(`${n} note${n === 1 ? "" : "s"} from the channel remote went into Testify.`, "success"); }
    return n;
  } catch { return 0; }
};

window.caseChannelTakeTvMarks = async function caseChannelTakeTvMarks() {
  if (window.IS_DEMO) return 0;
  try {
    const res = await fetch("/api/channel/marks/take", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!res.ok) return 0;
    const out = await res.json();
    const list = Array.isArray(out.marks) ? out.marks : [];
    list.slice().reverse().forEach(m => { caseData.channelMarks = CaseChannel.addMark(caseData.channelMarks, { ...m, from: "tv" }); });
    if (list.length) { saveCaseState(); if (typeof window.caseChannelMarksChanged === "function") window.caseChannelMarksChanged(); }
    return list.length;
  } catch { return 0; }
};

window.caseChannelMarksHtml = function caseChannelMarksHtml() {
  const list = (caseData.channelMarks || []).filter(Boolean);
  if (!list.length) return `<p class="field-hint">Nothing marked yet. Press <kbd>M</kbd> (or Mark) on a card in the channel window or on the TV, and it's kept here to come back to.</p>`;
  const when = at => { const d = new Date(at); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  return `<ul class="cc-mark-list">${list.slice(0, 50).map(m => `<li>
    <div><strong>${esc(m.heading)}</strong>${m.line ? `<span>${esc(m.line)}</span>` : ""}<small>${esc(m.segTitle || m.seg)}${m.source ? ` · ${esc(m.source)}` : ""} · marked ${esc(when(m.at))}${m.from === "tv" ? " on the TV" : ""}</small></div>
    <div class="cc-mark-acts">${m.open ? `<button type="button" class="btn btn-sm" data-mark-open="${esc(m.id)}">Open in the case</button>` : ""}<button type="button" class="btn btn-sm" data-mark-drop="${esc(m.id)}" aria-label="Remove the mark on ${esc(m.heading)}">Remove</button></div>
  </li>`).join("")}</ul>${list.length > 50 ? `<p class="field-hint">And ${list.length - 50} more.</p>` : ""}`;
};
