// Answers, a companion app (issue #1234), served at /companion/companion-answers.js for companion.html. The
// questions the AI asked instead of guessing (Questions for you), one at a time on the phone: tap a choice or type
// the answer, or skip it for now. The questions come from SuperSuit as this app's settings and are kept on the
// phone, so answering works with no signal. Each answer waits on the phone and goes to SuperSuit's inbox; it's
// saved in the case only when accepted there.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let cfg = read("questions", {});
  let draft = "";

  // Answered here (waiting or sent) are gone; skipped ones go to the end
  const answered = () => new Set(read("answered", []));
  const skipped = () => read("skipped", []);
  function left() {
    const done = answered(), sk = skipped();
    const qs = (cfg.questions || []).filter(q => !done.has(q.id));
    return qs.filter(q => !sk.includes(q.id)).concat(sk.map(id => qs.find(q => q.id === id)).filter(Boolean));
  }

  function draw() {
    const qs = cfg.questions || [];
    if (!qs.length) {
      box.innerHTML = `<p class="an-empty">No questions waiting. When the AI needs something only you know, it asks in SuperSuit, and the question shows up here the next time this app has signal.</p>`;
      return;
    }
    const items = left();
    if (!items.length) {
      box.innerHTML = `<p class="an-done">All ${qs.length} answered ✓</p><p class="an-hint">Your answers go to SuperSuit when there's signal. Accept them there in Phone apps.</p>`;
      return;
    }
    const q = items[0];
    box.innerHTML = `
      <p class="an-count">${qs.length - items.length + 1} of ${qs.length}${cfg.caseTitle ? ` · ${esc(cfg.caseTitle)}` : ""}</p>
      <div class="an-q" data-an="${esc(q.id)}">
        <p class="an-text">${esc(q.text)}</p>
        ${q.about ? `<p class="an-about">About: ${esc(q.about)}</p>` : ""}
      </div>
      ${q.choices.length ? `<div class="an-choices">${q.choices.map((c, i) => `<button type="button" class="btn" data-an-choice="${i}">${esc(c)}</button>`).join("")}</div>` : ""}
      <form class="an-form" id="anForm">
        <label for="anText">Your answer, in your own words</label>
        <textarea id="anText" rows="4" autocomplete="off">${esc(draft)}</textarea>
        <div class="an-buttons"><button type="submit" class="btn btn-primary">Send answer</button><button type="button" class="btn" data-an-skip>Skip for now</button></div>
      </form>`;
  }

  async function answer(text) {
    const q = left()[0];
    if (!q || !text) return;
    await Companion.save({ kind: "answer", title: q.text, text, meta: { questionId: q.id, question: q.text, about: q.about } });
    write("answered", [...answered(), q.id]);
    write("skipped", skipped().filter(id => id !== q.id));
    draft = "";
    draw();
  }

  box.addEventListener("input", ev => { if (ev.target.id === "anText") draft = ev.target.value; });
  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.anChoice != null) {
      const ta = document.getElementById("anText");
      if (ta) { ta.value = b.textContent; draft = ta.value; ta.focus(); }
      return;
    }
    if (b.hasAttribute("data-an-skip")) {
      const q = left()[0];
      if (q) write("skipped", [...skipped().filter(id => id !== q.id), q.id]);
      draft = "";
      return draw();
    }
  });
  box.addEventListener("submit", ev => {
    ev.preventDefault();
    const v = String(document.getElementById("anText")?.value || "").trim();
    if (v) answer(v);
  });

  // The questions sent from SuperSuit, kept for when there's no signal. A question no longer sent was answered or
  // skipped on the computer; forget it here too
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config) return;
    const changed = JSON.stringify(out.config) !== JSON.stringify(cfg);
    cfg = out.config;
    write("questions", cfg);
    const ids = new Set((cfg.questions || []).map(q => q.id));
    write("answered", [...answered()].filter(id => ids.has(id)));
    write("skipped", skipped().filter(id => ids.has(id)));
    if (changed) draw();
  }).catch(() => {});
  draw();
})();
