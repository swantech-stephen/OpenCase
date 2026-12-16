// Opening statement and closing argument (#543): the window to build each from the record, edit it, set a target
// length, reword it with AI (optional), and practice it aloud with a timer. Logic in speeches.js.
const spEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.setSpeech = function setSpeech(kind, fields) {
  const r = Speeches.set(caseData, kind, fields || {});
  if (!r.error) saveCaseState();
  return r;
};

/** Build a speech from the record and save it (replacing what was there) */
window.buildSpeech = function buildSpeech(kind, { target } = {}) {
  const saved = Speeches.state(caseData)[kind];
  if (!saved) return { error: `The speech is "opening" or "closing".` };
  const t = target !== undefined ? Number(target) || 0 : saved.target;
  const built = Speeches.build(caseData, kind, { target: t });
  setSpeech(kind, { text: built.text, target: t });
  return built;
};

/** Optional AI wording; keeps the draft if the rewording adds exhibits or drops the [slots] */
window.rewordSpeech = async function rewordSpeech(kind) {
  const saved = Speeches.state(caseData)[kind];
  if (!saved || !saved.text.trim()) return { error: "Build or write the speech first." };
  const reply = await streamFetchJSON({ model: MODEL_NAME, temperature: 0.3, messages: Speeches.messages(kind, saved.text, { target: saved.target }), response_format: Speeches.SCHEMA }, kind === "opening" ? "Opening statement" : "Closing argument");
  const r = Speeches.checkRewording(saved.text, reply && reply.speech);
  if (r.error) return r;
  setSpeech(kind, { text: r.speech });
  return { speech: r.speech, readingTime: Speeches.readingTime(r.speech) };
};

let speechPractice = null;

window.openSpeeches = function openSpeeches(kind = "opening") {
  const S = Speeches;
  let current = S.KINDS.includes(kind) ? kind : "opening";
  const wrap = document.createElement("div");
  wrap.className = "sp";
  const stopPractice = () => {
    if (speechPractice) { clearInterval(speechPractice.timer); speechPractice = null; }
    if (window.speechSynthesis) speechSynthesis.cancel();
  };

  const meter = () => {
    const s = S.state(caseData)[current];
    const m = S.minutes(s.text);
    const over = s.target > 0 && m > s.target;
    const el = wrap.querySelector(".sp-meter");
    if (el) {
      el.textContent = `${S.words(s.text)} words · about ${S.readingTime(s.text)} at ${S.WPM} words a minute${s.target > 0 ? ` · target ${s.target} min` : ""}`;
      el.classList.toggle("sp-over", over);
    }
  };

  const draw = (info = null) => {
    const s = S.state(caseData)[current];
    const built = info || null;
    wrap.innerHTML = `<p class="field-hint">${spEsc(S.CHECK)} The draft uses only what's in the case; anything missing is a [bracketed] slot for you to fill or cut.</p>
      <div class="sp-tabs" role="tablist">
        ${S.KINDS.map(k => `<button type="button" role="tab" class="btn ${k === current ? "btn-primary" : ""}" aria-selected="${k === current}" data-kind="${k}">${k === "opening" ? "Opening statement" : "Closing argument"}</button>`).join("")}
      </div>
      <div class="sp-bar">
        <label>Target length <input type="number" class="field-input sp-target" min="0" max="120" step="1" value="${s.target || ""}" placeholder="none"> minutes</label>
        <button type="button" class="btn sp-build">${s.text.trim() ? "Rebuild from the record" : "Build from the record"}</button>
        <button type="button" class="btn sp-reword" title="Optional: the AI rewords your draft for speaking, without adding facts">Reword with AI</button>
      </div>
      ${built && built.skipped && built.skipped.length ? `<div class="sp-skipped"><strong>Left out, not in evidence:</strong> ${built.skipped.map(x => `${spEsc(x.label)} (${spEsc(x.status)})`).join(", ")}</div>` : ""}
      ${built && built.trimmed ? `<p class="field-hint">${built.trimmed} item${built.trimmed === 1 ? "" : "s"} left out to fit the target length.</p>` : ""}
      ${current === "closing" && !built ? `<p class="field-hint">Once the trial log has exhibits (Live trial), the closing argues only the ones admitted.</p>` : ""}
      <textarea class="field-input sp-text" rows="16" aria-label="${current === "opening" ? "Opening statement" : "Closing argument"}">${spEsc(s.text)}</textarea>
      <div class="sp-meter" aria-live="polite"></div>
      <div class="sp-practice">
        <button type="button" class="btn sp-time">${speechPractice ? "Stop" : "Practice: start the timer"}</button>
        <button type="button" class="btn sp-read">Read it to me</button>
        <span class="sp-clock" aria-live="off"></span>
      </div>`;
    meter();
    wrap.querySelectorAll("[data-kind]").forEach(b => b.addEventListener("click", () => { stopPractice(); current = b.dataset.kind; draw(); }));
    const text = wrap.querySelector(".sp-text");
    text.addEventListener("input", () => { setSpeech(current, { text: text.value }); meter(); });
    wrap.querySelector(".sp-target").addEventListener("change", e => { setSpeech(current, { target: e.target.value }); meter(); });
    wrap.querySelector(".sp-target").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.target.dispatchEvent(new Event("change")); } });
    wrap.querySelector(".sp-build").addEventListener("click", async () => {
      if (S.state(caseData)[current].text.trim()) {
        const ok = await openDialog({ title: "Replace your draft?", content: "Building from the record replaces what's in the box now.", actions: [{ label: "Cancel", value: "cancel" }, { label: "Replace", value: "ok", variant: "primary" }] });
        if (ok !== "ok") return;
      }
      draw(buildSpeech(current));
    });
    wrap.querySelector(".sp-reword").addEventListener("click", async e => {
      const b = e.currentTarget;
      b.disabled = true; b.textContent = "Rewording…";
      try {
        const r = await rewordSpeech(current);
        if (r.error) notify(r.error, "error"); else { notify("Reworded. Read it through: every fact should still be yours.", "success"); draw(); }
      } catch (err) { notify(`Couldn't reword: ${err.message || err}`, "error"); }
      finally { if (b.isConnected) { b.disabled = false; b.textContent = "Reword with AI"; } }
    });
    wrap.querySelector(".sp-time").addEventListener("click", e => {
      if (speechPractice) { stopPractice(); e.currentTarget.textContent = "Practice: start the timer"; return; }
      const start = Date.now(), clock = wrap.querySelector(".sp-clock");
      const goal = S.state(caseData)[current].target * 60 || S.minutes(text.value) * 60;
      speechPractice = { timer: setInterval(() => {
        if (!clock.isConnected) return stopPractice();
        const sec = Math.round((Date.now() - start) / 1000);
        clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}${goal ? ` of ${Math.floor(goal / 60)}:${String(Math.round(goal % 60)).padStart(2, "0")}` : ""}`;
        clock.classList.toggle("sp-over", goal > 0 && sec > goal);
      }, 500) };
      e.currentTarget.textContent = "Stop";
    });
    wrap.querySelector(".sp-read").addEventListener("click", () => {
      if (!window.speechSynthesis) return notify("This browser can't read aloud.", "error");
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.value.replace(/\[[^\]]+\]/g, ""));
      u.rate = 0.95;
      speechSynthesis.speak(u);
    });
  };

  openDialog({ title: "Opening and closing", content: wrap, actions: [{ label: "Close", value: "cancel" }] }).then(stopPractice);
  draw();
};
