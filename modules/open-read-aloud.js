// Function Module: Read aloud (issue #577). readAloud(text, button) reads text with a voice installed on this
// device (never a network voice), one sentence at a time, with a bar at the bottom of the screen: the sentence
// being read, where it is ("Sentence 3 of 20"), back and next, pause, speed and stop. Pressing the same button
// again stops. Alt+Shift+R reads the selected text, or the open draft or dialog, and stops when reading. Used by
// chat messages, page viewers, drafts and Explain this. The sentence splitting is read-aloud.js.
var readAloudState = { list: [], index: 0, rate: 1, paused: false, button: null, token: 0 };

function readAloudVoice() {
  const lang = window.currentLanguage && currentLanguage() === "es" ? "es" : "en";
  const voices = speechSynthesis.getVoices().filter(v => v.localService && v.lang.toLowerCase().startsWith(lang));
  return { lang, voice: voices.find(v => v.default) || voices[0] || null };
}

function readAloudBar() {
  let bar = document.getElementById("readAloudBar");
  if (bar) return bar;
  bar = document.createElement("div");
  bar.id = "readAloudBar";
  bar.className = "read-aloud-bar";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", tr("Read aloud"));
  bar.innerHTML = `
    <div class="ra-text"><span class="ra-pos"></span><p class="ra-now"></p></div>
    <div class="ra-controls">
      <button type="button" class="btn btn-sm" data-ra="back" aria-label="${esc(tr("Previous sentence"))}" title="${esc(tr("Previous sentence"))}">⏮</button>
      <button type="button" class="btn btn-sm btn-primary" data-ra="pause"></button>
      <button type="button" class="btn btn-sm" data-ra="next" aria-label="${esc(tr("Next sentence"))}" title="${esc(tr("Next sentence"))}">⏭</button>
      <button type="button" class="btn btn-sm" data-ra="speed" title="${esc(tr("Reading speed"))}"></button>
      <button type="button" class="btn btn-sm" data-ra="stop">${esc(tr("Stop"))}</button>
    </div>`;
  bar.addEventListener("click", e => {
    const b = e.target.closest("[data-ra]");
    if (!b) return;
    const s = readAloudState;
    if (b.dataset.ra === "stop") stopReadAloud();
    else if (b.dataset.ra === "back") readAloudAt(Math.max(0, s.index - 1));
    else if (b.dataset.ra === "next") { if (s.index + 1 < s.list.length) readAloudAt(s.index + 1); else stopReadAloud(); }
    else if (b.dataset.ra === "pause") { if (s.paused) readAloudAt(s.index); else pauseReadAloud(); }
    else if (b.dataset.ra === "speed") { s.rate = ReadAloud.nextRate(s.rate); try { localStorage.setItem("opencase-read-rate", String(s.rate)); } catch {} if (!s.paused) readAloudAt(s.index); else renderReadAloudBar(); }
  });
  // In an open dialog the bar has to be inside it, or the dialog's backdrop makes it unclickable
  ([...document.querySelectorAll("dialog[open]")].pop() || document.body).appendChild(bar);
  return bar;
}

window.renderReadAloudBar = function renderReadAloudBar() {
  const s = readAloudState;
  const bar = document.getElementById("readAloudBar");
  if (!bar) return;
  bar.querySelector(".ra-pos").textContent = tr("Sentence {n} of {total}").replace("{n}", s.index + 1).replace("{total}", s.list.length);
  bar.querySelector(".ra-now").textContent = s.list[s.index] || "";
  const pause = bar.querySelector('[data-ra="pause"]');
  pause.textContent = tr(s.paused ? "Resume" : "Pause");
  bar.querySelector('[data-ra="speed"]').textContent = `${s.rate}×`;
};

/** Speak sentence `i` and carry on to the end */
window.readAloudAt = function readAloudAt(i) {
  const s = readAloudState;
  if (!s.list.length) return;
  const my = ++s.token;
  s.index = Math.max(0, Math.min(i, s.list.length - 1));
  s.paused = false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(s.list[s.index]);
  const { lang, voice } = readAloudVoice();
  if (voice) u.voice = voice;
  u.lang = lang === "es" ? "es-US" : "en-US";
  u.rate = s.rate;
  u.onend = () => {
    if (my !== s.token) return;
    if (s.index + 1 < s.list.length) readAloudAt(s.index + 1);
    else stopReadAloud();
  };
  u.onerror = e => { if (my === s.token && e && e.error !== "interrupted" && e.error !== "canceled") stopReadAloud(); };
  speechSynthesis.speak(u);
  renderReadAloudBar();
};

window.pauseReadAloud = function pauseReadAloud() {
  const s = readAloudState;
  s.token += 1;
  s.paused = true;
  speechSynthesis.cancel();
  renderReadAloudBar();
};

window.stopReadAloud = function stopReadAloud() {
  const s = readAloudState;
  s.token += 1;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (s.button) s.button.classList.remove("is-reading", "was-reading");
  s.list = []; s.index = 0; s.paused = false; s.button = null;
  document.getElementById("readAloudBar")?.remove();
};

window.isReadingAloud = function isReadingAloud() {
  return readAloudState.list.length > 0;
};

/** Read `text` aloud; pressing the same button again stops. Returns whether it started. */
window.readAloud = function readAloud(text, button) {
  if (!("speechSynthesis" in window)) { notify(tr("This browser can't read aloud."), "info"); return false; }
  const s = readAloudState;
  const same = button && s.button === button;
  if (isReadingAloud()) stopReadAloud();
  if (same) return false;
  const list = ReadAloud.sentences(text).map(t => Dictation.speakable(t)).filter(Boolean);
  if (!list.length) return false;
  try { const saved = Number(localStorage.getItem("opencase-read-rate")); if (ReadAloud.RATES.includes(saved)) s.rate = saved; } catch {}
  s.list = list;
  s.button = button || null;
  if (button) button.classList.add("is-reading", "was-reading");
  readAloudBar();
  readAloudAt(0);
  return true;
};

/** Alt+Shift+R: the selected text, or the open draft, or the open dialog; stops when reading */
window.readAloudShortcut = function readAloudShortcut() {
  if (isReadingAloud()) { stopReadAloud(); return; }
  const picked = String(window.getSelection ? window.getSelection() : "").trim();
  if (picked) return readAloud(picked);
  const draft = document.getElementById("pleadingModal");
  if (draft && draft.open) return readAloud(document.getElementById("pleadingPaper").innerText);
  const dlg = document.querySelector("dialog[open] .app-dialog-content");
  if (dlg) return readAloud(dlg.innerText);
  notify(tr("Select some text first, or open a document."), "info");
};

window.readActiveDraft = function readActiveDraft(button) {
  return readAloud(document.getElementById("pleadingPaper")?.innerText || "", button);
};

document.addEventListener("keydown", e => {
  if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === "R" || e.key === "r" || e.code === "KeyR")) {
    e.preventDefault();
    readAloudShortcut();
  }
});
// Closing the draft or a dialog stops reading what was in it
document.addEventListener("close", e => { if (isReadingAloud() && e.target && e.target.contains && e.target.contains(document.getElementById("readAloudBar"))) stopReadAloud(); }, true);
