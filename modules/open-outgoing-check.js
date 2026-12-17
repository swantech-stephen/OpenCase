// Function Module: Before you send (#619). Paste or write a letter or email to the other side and check it for
// sentences that can hurt you later (admissions, threats, an unmarked settlement figure, their insurance, private
// advice, heated words). The rules work without AI; with a model, it also compares the letter with the case's
// facts. Each flag offers a rewrite or to leave the sentence out; nothing is sent. Logic: outgoing-check.js.

/** Checks a letter: { flags, summary, usedAI, aiError } */
window.checkOutgoingLetter = async function checkOutgoingLetter(text, { ai = true, outside = false } = {}) {
  const letter = String(text || "");
  const rules = OutgoingCheck.check(letter);
  if (!ai || !window.aiAvailable || letter.trim().length < 20) return { flags: rules, summary: OutgoingCheck.summary(rules), usedAI: false };
  try {
    const run = () => streamFetchJSON({
      model: MODEL_NAME, temperature: 0, messages: OutgoingCheck.buildMessages(letter, caseData),
      response_format: { type: "json_schema", json_schema: { name: "letter_check", strict: true, schema: OutgoingCheck.SCHEMA } }
    }, "Checking the letter before sending");
    const reply = window.agentPool ? await agentPool.run(() => run(), { label: "Before you send", group: "outgoing-check", outside }) : await run();
    const flags = OutgoingCheck.normalize(reply, letter, rules);
    return { flags, summary: OutgoingCheck.summary(flags), usedAI: true };
  } catch (err) {
    return { flags: rules, summary: OutgoingCheck.summary(rules), usedAI: false, aiError: err && err.message ? err.message : String(err) };
  }
};

/** The Before you send window, optionally with a letter already in it */
window.openOutgoingCheck = function openOutgoingCheck(text = "") {
  const box = document.createElement("div");
  box.className = "oc-box";
  box.id = "outgoingCheckBox";
  box.innerHTML = `
    <p class="field-hint">Paste a letter or email to the other side (or write it here). The check points out sentences that could hurt you if the court reads it later. It's a reading aid, not legal advice, and nothing is sent.</p>
    <label class="oc-label" for="outgoingText">Your letter</label>
    <textarea id="outgoingText" class="field-input oc-text" rows="10" placeholder="Dear Ms. Lee, …"></textarea>
    <div class="oc-row">
      <button type="button" class="btn btn-primary" data-oc-check>Check before sending</button>
      <label class="oc-ai"><input type="checkbox" data-oc-ai ${window.aiAvailable ? "checked" : "disabled"}> Also compare it with the case's facts (AI)</label>
      <button type="button" class="btn" data-oc-copy>Copy letter</button>
    </div>
    <div class="oc-result" aria-live="polite"></div>`;
  const area = box.querySelector("#outgoingText");
  area.value = String(text || "");
  const out = box.querySelector(".oc-result");
  let flags = [];

  const draw = (r) => {
    flags = r.flags;
    out.innerHTML = `<p class="oc-summary">${esc(r.summary)}${r.aiError ? ` <span class="field-hint">(AI check didn't run: ${esc(r.aiError)}; these are the built-in checks.)</span>` : ""}</p>
      ${flags.length ? `<ol class="oc-flags">${flags.map((f, i) => `
        <li class="oc-flag oc-${esc(f.kind)}" data-flag="${i}">
          <span class="oc-kind">${esc(f.label)}</span>${f.source === "ai" ? ` <span class="oc-src">AI</span>` : ""}
          <blockquote class="oc-quote">${esc(f.sentence)}</blockquote>
          <p class="oc-why">${esc(f.why)}</p>
          ${f.rewrite ? `<p class="oc-rewrite"><span class="field-hint">Instead:</span> ${esc(f.rewrite)}</p>` : ""}
          <div class="oc-flag-actions">
            ${f.rewrite ? `<button type="button" class="btn-action" data-oc-use="${i}">Use this wording</button>` : ""}
            <button type="button" class="btn-action" data-oc-drop="${i}">Leave it out</button>
          </div>
        </li>`).join("")}</ol>` : ""}`;
  };

  const runCheck = async () => {
    const btn = box.querySelector("[data-oc-check]");
    btn.disabled = true;
    out.innerHTML = `<p class="field-hint">Checking…</p>`;
    try { draw(await checkOutgoingLetter(area.value, { ai: box.querySelector("[data-oc-ai]").checked })); }
    finally { btn.disabled = false; }
  };
  const replace = (i, wording) => {
    const f = flags[i];
    if (!f) return;
    area.value = OutgoingCheck.applyRewrite(area.value, f.sentence, wording);
    const li = out.querySelector(`[data-flag="${i}"]`);
    if (li) { li.classList.add("is-done"); li.querySelectorAll("button").forEach(b => { b.disabled = true; }); }
  };
  box.addEventListener("click", async (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.matches("[data-oc-check]")) return runCheck();
    if (t.matches("[data-oc-use]")) return replace(Number(t.dataset.ocUse), flags[Number(t.dataset.ocUse)].rewrite);
    if (t.matches("[data-oc-drop]")) return replace(Number(t.dataset.ocDrop), "");
    if (t.matches("[data-oc-copy]")) {
      try { await navigator.clipboard.writeText(area.value); notify("Letter copied."); } catch { area.select(); }
    }
  });
  const done = openDialog({ title: "Before you send", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
  if (area.value.trim()) runCheck();
  return done;
};
