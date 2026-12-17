// Function Module: Count interrogatories with their subparts (#648). A line on the interrogatories list with both
// sides' totals against the limit, and a window to see each one's subparts, set a count by hand or have the model
// judge it, set the court's limit, and copy our objection to theirs past the limit. Logic: interrogatory-count.js.

window.rogLaw = function rogLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || "US"; };

/** The short line on the interrogatories list */
window.interrogatoryCountLine = function interrogatoryCountLine() {
  const c = InterrogatoryCount.count(caseData, { law: rogLaw() });
  if (!c.ours.items.length && !c.theirs.items.length) return "";
  const part = (label, s) => s.items.length ? `${label} ${s.total} of ${c.limit}${s.over ? " (over)" : ""}` : "";
  const text = [part("Ours", c.ours), part("theirs", c.theirs)].filter(Boolean).join(", ");
  const bad = c.ours.over || c.theirs.over;
  return `<p class="rog-count-line${bad ? " is-over" : ""}" role="status">${icon("info")} Counting subparts: ${esc(text)}. <button type="button" class="btn-link" onclick="openInterrogatoryCount()">Count</button></p>`;
};

/** Has the model judge one interrogatory's subparts and keeps its count on the item */
window.judgeInterrogatory = async function judgeInterrogatory(item, { outside = false } = {}) {
  if (!window.aiAvailable) return { error: "AI isn't set up." };
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0, messages: InterrogatoryCount.buildMessages(item.text),
    response_format: { type: "json_schema", json_schema: { name: "subparts", strict: true, schema: InterrogatoryCount.SCHEMA } }
  }, "Counting subparts");
  try {
    const reply = await (window.agentPool ? agentPool.run(run, { label: "Count subparts", group: "rog-count", outside }) : run());
    const n = Math.max(1, Math.round(Number(reply && reply.count)));
    if (!Number.isFinite(n)) return { error: "The model's answer had no count." };
    InterrogatoryCount.setCount(item, n, { by: "model", reason: String(reply.reason || "") });
    saveCaseState();
    return { count: n, reason: reply.reason || "" };
  } catch (err) {
    return { error: err.message || String(err) };
  }
};

window.openInterrogatoryCount = function openInterrogatoryCount() {
  const box = document.createElement("div");
  box.className = "rogc-box";
  box.id = "interrogatoryCountBox";
  const readOnly = !!window.isSharedReadOnly;
  let note = "";
  const byText = r => r.by === "rule" ? "" : r.by === "model" ? " (the model's count)" : " (your count)";
  const side = (label, s, c, key) => s.items.length ? `
    <section class="rogc-side">
      <h3>${label}: ${s.total} of ${c.limit}${s.over ? ` <span class="rogc-over">over the limit from No. ${s.overFrom}</span>` : ` <span class="field-hint">· ${s.left} left</span>`}</h3>
      <div class="rogc-bar" aria-hidden="true"><span style="width:${Math.min(100, Math.round(s.total / c.limit * 100))}%"></span></div>
      ${key === "theirs" && s.over ? `<div class="rogc-objection"><p class="field-hint">For our answers to theirs past the limit:</p><pre>${esc(InterrogatoryCount.objection(c))}</pre><button type="button" class="btn-action" data-rogc-copy>Copy objection</button></div>` : ""}
      <ol class="rogc-list">${s.items.map(r => `
        <li class="rogc-item${c.limit && r.running > c.limit ? " is-over" : ""}" data-rogc="${r.index}">
          <div class="rogc-head"><strong>No. ${r.number}</strong> <span class="rogc-n">counts as ${r.count}${esc(byText(r))}</span>
            ${readOnly ? "" : `<label class="rogc-set">Set <input type="number" min="0" step="1" value="${r.by === "rule" ? "" : r.count}" placeholder="${r.count}" data-rogc-set aria-label="Count for No. ${r.number}"></label>
            ${r.by === "rule" ? "" : `<button type="button" class="btn-link" data-rogc-do="rule">Use the rule</button>`}
            ${window.aiAvailable ? `<button type="button" class="btn-link" data-rogc-do="judge">Ask the AI</button>` : ""}`}</div>
          <div class="rogc-text">${esc(r.text)}</div>
          ${r.reason ? `<div class="field-hint">${esc(r.reason)}</div>` : ""}
          ${r.parts && r.parts.length > 1 ? `<ul class="rogc-parts">${r.parts.map(p => `<li><span class="rogc-tag${p.discrete ? " is-discrete" : ""}">${p.discrete ? "counts" : "detail"}</span> ${esc(p.text)} <span class="field-hint">— ${esc(p.why)}</span></li>`).join("")}</ul>` : ""}
        </li>`).join("")}</ol>
    </section>` : "";
  const draw = () => {
    const c = InterrogatoryCount.count(caseData, { law: rogLaw() });
    box.innerHTML = `
      <p class="field-hint">Courts count a subpart as its own interrogatory when it asks about a separate topic; details of the same topic (who, when, where, the documents about it) don't. These counts are a first guess: change any of them.</p>
      <div class="rogc-limit"><label>Limit <input type="number" min="1" step="1" id="rogcLimit" value="${c.own ? c.limit : ""}" placeholder="${InterrogatoryCount.limitFor(rogLaw()).limit}"${readOnly ? " disabled" : ""}></label><span class="field-hint">${esc(c.rule)}. Set your own if an order or local rule changed it.</span></div>
      <p class="field-hint" role="status" id="rogcStatus">${esc(note)}</p>
      ${side("Ours", c.ours, c, "ours")}
      ${side("Theirs", c.theirs, c, "theirs")}`;
  };
  const changed = () => { saveCaseState(); renderAll?.(); draw(); };
  box.addEventListener("change", e => {
    if (e.target.id === "rogcLimit") {
      const v = Number(e.target.value);
      if (v > 0) caseData.interrogatoryLimit = Math.round(v); else delete caseData.interrogatoryLimit;
      return changed();
    }
    if (e.target.matches("[data-rogc-set]")) {
      const item = caseData.interrogatories[Number(e.target.closest("[data-rogc]").dataset.rogc)];
      holdCaseHistory?.("Set an interrogatory's count");
      InterrogatoryCount.setCount(item, e.target.value === "" ? null : e.target.value, { by: "you" });
      changed();
    }
  });
  box.addEventListener("click", async e => {
    if (e.target.closest("[data-rogc-copy]")) {
      const c = InterrogatoryCount.count(caseData, { law: rogLaw() });
      try { await navigator.clipboard.writeText(InterrogatoryCount.objection(c)); note = "Objection copied."; } catch { note = "Couldn't copy; select the text instead."; }
      return draw();
    }
    const btn = e.target.closest("[data-rogc-do]");
    if (!btn) return;
    const item = caseData.interrogatories[Number(btn.closest("[data-rogc]").dataset.rogc)];
    if (btn.dataset.rogcDo === "rule") { InterrogatoryCount.setCount(item, null); return changed(); }
    btn.disabled = true; btn.textContent = "Asking…";
    const out = await judgeInterrogatory(item);
    note = out.error || "";
    changed();
  });
  draw();
  return openDialog({ title: "Count interrogatories", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
