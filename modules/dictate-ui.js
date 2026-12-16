// Dictation, Tell your story, and read-aloud (issue #352). Click into any text box and a microphone button
// appears beside it: speech is transcribed by the Whisper service next to OpenCase, so the audio stays on this
// server; if that isn't set up, the browser's own speech recognition is offered, after asking, because it sends
// the audio to the browser's maker. Case → Tell your story turns a spoken account into dated facts to accept.
// Read-aloud uses the voices installed on the device.

window.dictationState = { active: null, field: null, serverOk: null };

window.dictationServerAvailable = async function dictationServerAvailable() {
  if (IS_DEMO) return false;
  if (dictationState.serverOk != null) return dictationState.serverOk;
  try { dictationState.serverOk = !!(await (await fetch("/api/transcribe/status")).json()).available; } catch { dictationState.serverOk = false; }
  return dictationState.serverOk;
};

const BrowserSpeech = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
const SPEECH_OK_KEY = "opencase-browser-speech";

/** Puts spoken words into a field at its cursor, as if typed */
window.insertDictation = function insertDictation(field, spoken) {
  const r = Dictation.insert(field.value, field.selectionStart, field.selectionEnd, spoken);
  field.value = r.value;
  try { field.setSelectionRange(r.caret, r.caret); } catch {}
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
};

/** Sends a recorded clip to the server's Whisper service; returns the text */
window.transcribeDictation = async function transcribeDictation(blob) {
  const lang = window.currentLanguage ? currentLanguage() : "en";
  const res = await fetch(`/api/dictate?language=${encodeURIComponent(lang)}`, { method: "POST", headers: { "Content-Type": blob.type || "audio/webm" }, body: blob });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Transcription failed (${res.status}).`);
  return json.text || "";
};

const setMicState = (state, text) => {
  const b = document.getElementById("dictateBtn");
  if (!b) return;
  b.dataset.state = state;
  b.setAttribute("aria-pressed", state === "listening" ? "true" : "false");
  b.title = text;
  b.setAttribute("aria-label", text);
  b.querySelector(".dictate-label").textContent = state === "listening" ? tr("Stop") : state === "working" ? "…" : "";
};

window.stopDictation = function stopDictation() {
  const a = dictationState.active;
  if (!a) return;
  try { a.stop(); } catch {}
};

/** Starts listening for `field` (toggle: a second press stops). Returns how it listens: "server", "browser" or "". */
window.startDictation = async function startDictation(field) {
  if (dictationState.active) { stopDictation(); return ""; }
  if (!field) return "";
  dictationState.field = field;
  if (await dictationServerAvailable() && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { notify(tr("OpenCase can't use the microphone. Allow it in the browser's site settings."), "error"); return ""; }
    const rec = new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = ev => { if (ev.data.size) chunks.push(ev.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      dictationState.active = null;
      setMicState("working", tr("Transcribing…"));
      try { insertDictation(field, await transcribeDictation(new Blob(chunks, { type: rec.mimeType || "audio/webm" }))); }
      catch (err) { notify(err.message, "error"); }
      setMicState("idle", tr("Dictate (speak instead of typing)"));
      field.focus();
    };
    dictationState.active = { stop: () => rec.stop() };
    rec.start();
    setMicState("listening", tr("Listening. Press again to stop."));
    return "server";
  }
  const Speech = BrowserSpeech();
  if (!Speech) { notify(tr("Dictation needs the transcription service (see docs/DEVELOPMENT.md) or a browser with speech recognition."), "info"); return ""; }
  if (localStorage.getItem(SPEECH_OK_KEY) !== "yes") {
    const ok = await openDialog({ title: tr("Use the browser's speech recognition?"), message: tr("The transcription service isn't set up on this OpenCase, so the browser would do the listening. Most browsers send the audio to their maker (Google for Chrome and Edge, Apple for Safari) to turn it into text. Use it anyway?"), actions: [{ label: tr("Cancel"), value: "no" }, { label: tr("Use it"), value: "yes", variant: "primary" }] });
    if (ok !== "yes") return "";
    localStorage.setItem(SPEECH_OK_KEY, "yes");
  }
  const rec = new Speech();
  rec.lang = (window.currentLanguage && currentLanguage() === "es") ? "es-US" : "en-US";
  rec.continuous = true;
  rec.interimResults = false;
  rec.onresult = ev => { for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) insertDictation(field, ev.results[i][0].transcript); };
  rec.onerror = ev => { if (ev.error !== "aborted" && ev.error !== "no-speech") notify(tr("Speech recognition stopped: ") + ev.error, "error"); };
  rec.onend = () => { dictationState.active = null; setMicState("idle", tr("Dictate (speak instead of typing)")); };
  dictationState.active = { stop: () => rec.stop() };
  rec.start();
  setMicState("listening", tr("Listening. Press again to stop."));
  return "browser";
};

/** The one floating microphone button, shown beside whichever text box has the focus */
const dictatable = el => el && !el.readOnly && !el.disabled && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.dataset.dictate != null));
window.setupDictationButton = function setupDictationButton() {
  if (document.getElementById("dictateBtn")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.id = "dictateBtn";
  b.className = "dictate-btn";
  b.hidden = true;
  b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/></svg><span class="dictate-label"></span>`;
  document.body.append(b);
  setMicState("idle", tr("Dictate (speak instead of typing)"));
  b.addEventListener("mousedown", ev => ev.preventDefault());   // keep the text box focused
  b.addEventListener("click", () => startDictation(dictationState.field || document.activeElement));
  const place = () => {
    const f = dictationState.field;
    if (!f || !f.isConnected || b.hidden) return;
    const r = f.getBoundingClientRect();
    if (!r.width) { b.hidden = true; return; }
    b.style.top = `${Math.max(0, r.bottom - 30)}px`;
    b.style.left = `${Math.max(0, r.right - 34)}px`;
  };
  document.addEventListener("focusin", ev => {
    if (!dictatable(ev.target)) return;
    if (dictationState.active && dictationState.field !== ev.target) stopDictation();
    dictationState.field = ev.target;
    // Over a dialog's backdrop, the button has to live in the open dialog
    const host = ev.target.closest("dialog[open]") || document.body;
    if (b.parentElement !== host) host.append(b);
    b.hidden = false;
    place();
  });
  document.addEventListener("focusout", ev => {
    if (ev.target !== dictationState.field) return;
    setTimeout(() => { if (!dictationState.active && document.activeElement !== dictationState.field) b.hidden = true; }, 150);
  });
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  // A redraw can remove the focused text box without a focusout: hide the button with it
  new MutationObserver(() => {
    const f = dictationState.field;
    if (f && !f.isConnected && !b.hidden && !dictationState.active) b.hidden = true;
  }).observe(document.body, { childList: true, subtree: true });
};

// --- Tell your story -------------------------------------------------------------------------------------------

/** A spoken (or typed) story → suggested facts [{ date, event, quote }] (the same function the agent tool calls) */
window.splitStoryIntoFacts = async function splitStoryIntoFacts(story, { outside = false } = {}) {
  if (!String(story || "").trim()) throw new Error(tr("Tell or type the story first."));
  // The story as the person told it goes on My statements before it is split (#451)
  if (window.Testimony && Testimony.record(caseData, story, { source: "story", force: true })) saveCaseState();
  const label = tr("Splitting your story into facts");
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0.2, messages: Dictation.storyMessages(story, caseData),
    response_format: { type: "json_schema", json_schema: { name: "story_facts", strict: true, schema: Dictation.STORY_SCHEMA } }
  }, label);
  const reply = await (window.agentPool ? agentPool.run(() => run(), { label, group: "story", outside }) : run());
  return Dictation.facts(reply, story);
};

window.addStoryFacts = function addStoryFacts(facts) {
  for (const f of facts) caseData.timeline.push({ date: f.date, event: f.event, status: "Pending" });
  saveCaseState();
  renderAll();
};

window.openTellStory = function openTellStory() {
  const box = document.createElement("div");
  box.className = "tell-story";
  let facts = [], busy = false;
  const draw = () => {
    box.querySelector(".tell-story-facts").innerHTML = facts.length
      ? `<p class="muted">${esc(tr("Tick the facts to add. You can edit them in the chronology afterwards."))}</p><ul>${facts.map((f, i) => `<li><label><input type="checkbox" data-fact="${i}" checked> <strong>${esc(f.date || tr("No date"))}</strong> ${esc(f.event)}</label></li>`).join("")}</ul>`
      : "";
  };
  box.innerHTML = `
    <p class="muted">${esc(tr("Tell what happened in your own words, in order if you can. Click into the box and press the microphone to speak, or type. Then split it into facts for the chronology; nothing is added until you tick it."))}</p>
    <textarea class="field-input tell-story-text" rows="9" aria-label="${esc(tr("Your story"))}"></textarea>
    <p><button type="button" class="btn btn-action" data-split>${esc(tr("Split into facts"))}</button> <span class="tell-story-status muted" aria-live="polite"></span></p>
    <div class="tell-story-facts"></div>`;
  box.querySelector("[data-split]").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    const status = box.querySelector(".tell-story-status");
    status.textContent = tr("Reading your story…");
    try { facts = await splitStoryIntoFacts(box.querySelector(".tell-story-text").value); status.textContent = facts.length ? "" : tr("No separate facts were found. Add more detail, with dates if you know them."); }
    catch (err) { status.textContent = err.message; }
    busy = false;
    draw();
  });
  setTimeout(() => box.querySelector(".tell-story-text").focus(), 0);
  openDialog({ title: tr("Tell your story"), content: box, actions: [{ label: tr("Close"), value: "close" }, { label: tr("Add ticked facts"), value: "add", variant: "primary" }] }).then(choice => {
    if (choice !== "add") return;
    const picked = [...box.querySelectorAll("[data-fact]:checked")].map(el => facts[Number(el.dataset.fact)]);
    if (!picked.length) return;
    addStoryFacts(picked);
    notify(`${picked.length} ${tr(picked.length === 1 ? "fact added to the chronology." : "facts added to the chronology.")}`, "success");
  });
};

// --- Read aloud --------------------------------------------------------------------------------------------------

/** Reads text aloud with a voice installed on this device (not a network voice); a second press stops */
window.readAloud = function readAloud(text, button) {
  if (!("speechSynthesis" in window)) { notify(tr("This browser can't read aloud."), "info"); return false; }
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); document.querySelectorAll(".is-reading").forEach(b => b.classList.remove("is-reading")); if (button?.classList.contains("was-reading")) { button.classList.remove("was-reading"); return false; } }
  const said = Dictation.speakable(text);
  if (!said) return false;
  const u = new SpeechSynthesisUtterance(said);
  const lang = window.currentLanguage && currentLanguage() === "es" ? "es" : "en";
  const voices = speechSynthesis.getVoices().filter(v => v.localService && v.lang.toLowerCase().startsWith(lang));
  if (voices.length) u.voice = voices.find(v => v.default) || voices[0];
  u.lang = lang === "es" ? "es-US" : "en-US";
  if (button) { button.classList.add("is-reading", "was-reading"); u.onend = u.onerror = () => button.classList.remove("is-reading", "was-reading"); }
  speechSynthesis.speak(u);
  return true;
};

window.readChatMessage = function readChatMessage(button) {
  const content = button.closest(".chat-msg-bubble")?.querySelector(".chat-msg-content");
  return readAloud(content ? content.textContent : "", button);
};
