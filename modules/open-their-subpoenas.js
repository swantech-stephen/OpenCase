// Function Module: Their subpoenas (#656). Discovery → Their subpoenas: subpoenas the other side served on our bank,
// employer, doctor or phone company, the flags, the time to object, the papers and what was produced.
window.tsEsc = function tsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.tsLaw = function tsLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };
window.tsTag = function tsTag(s) { return `Their subpoena ${s.id}`; };

/** Drafts the objection letter, or the motion to quash/modify with its proposed order; returns { titles } or { error } */
window.draftTheirSubpoena = function draftTheirSubpoena(id, which = "motion") {
  const s = TheirSubpoenas.find(caseData, id);
  if (!s) return { error: `No subpoena ${id}.` };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff", other = ctx.opposingRole || "Defendant";
  const law = tsLaw();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const titles = [];
  if (which === "objection") {
    const name = `Objection to subpoena (${s.recipient})`;
    createDraft("subpoena-objection", name, wrap(TheirSubpoenas.objectionHtml(caseData, s, { law, sender: ctx.activeParty || "", caseName: `${ctx.plaintiff || ""} v. ${ctx.defendant || ""}` })));
    titles.push(name);
  } else {
    const modify = which === "modify";
    const title = `MOTION TO ${modify ? "MODIFY" : "QUASH"} SUBPOENA TO ${String(s.recipient).toUpperCase()}`;
    createDraft("motion-quash-subpoena", `Motion to ${modify ? "modify" : "quash"} (${s.recipient})`, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${TheirSubpoenas.motionHtml(caseData, s, { law, role, other, modify })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}`));
    titles.push(`Motion to ${modify ? "modify" : "quash"} (${s.recipient})`);
    const ot = "[PROPOSED] ORDER";
    createDraft("proposed-order", `Proposed order (${s.recipient} subpoena)`, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, ot)}${chrome.titleBlock(ot)}${TheirSubpoenas.proposedOrderHtml(caseData, s, { role, modify })}`));
    titles.push(`Proposed order (${s.recipient} subpoena)`);
  }
  saveCaseState();
  return { titles };
};

/** Marks exhibits as produced under their subpoena, tagged with it */
window.markTheirSubpoenaProduced = function markTheirSubpoenaProduced(id, exhibitIds) {
  const s = TheirSubpoenas.find(caseData, id);
  if (!s) return 0;
  let n = 0;
  for (const exId of exhibitIds || []) {
    const ex = CaseDocs.exhibits(caseData).find(e => e.id === exId);
    if (!ex) continue;
    CaseDocs.addTag(caseData, ex, tsTag(s));
    s.produced = [...new Set([...(s.produced || []), journalExhibitUid(ex)])];
    n++;
  }
  saveCaseState();
  return n;
};

window.renderTheirSubpoenas = function renderTheirSubpoenas(wrap) {
  const law = tsLaw();
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const exhibits = CaseDocs.exhibits(caseData);
  wrap.innerHTML = `
    <p class="field-hint">Subpoenas the other side served on someone else for records about you: your bank, employer, doctor or phone company. The time to object is short. A party can usually challenge one only for its own privilege or privacy in the records.</p>
    <ul class="ts-list">${TheirSubpoenas.list(caseData).map(s => {
      const d = TheirSubpoenas.objectBy(s, law);
      const fl = TheirSubpoenas.flags(caseData, s);
      return `<li class="ts-item" data-id="${tsEsc(s.id)}">
        <h4>${tsEsc(s.id)}: ${tsEsc(s.recipient)}</h4>
        <p class="ts-meta">${s.noticedOn ? `Notice ${tsEsc(fmt(s.noticedOn))}` : "Notice date not entered"} · ${s.complyOn ? `comply by ${tsEsc(fmt(s.complyOn))}` : "no compliance date"}${d.objectBy ? ` · <strong>object by ${tsEsc(fmt(d.objectBy))}</strong>` : ""}${(s.produced || []).length ? ` · ${s.produced.length} produced` : ""}</p>
        <ol class="ts-items">${s.items.map(t => `<li>${tsEsc(t)}</li>`).join("")}</ol>
        ${fl.length ? `<fieldset class="ts-flags"><legend>Possible grounds (untick any that don't apply)</legend>${fl.map(f => `<label><input type="checkbox" data-flag="${tsEsc(f.key)}"${(s.decisions || {})[f.key] === false ? "" : " checked"}> <span><strong>${tsEsc(f.ground)}</strong>${f.item >= 0 ? ` (request ${f.item + 1})` : ""}: ${tsEsc(f.why)}</span></label>`).join("")}</fieldset>` : `<p class="muted">No problems found in the wording.</p>`}
        ${TheirSubpoenas.missing(caseData, s).map(m => `<p class="field-hint">${tsEsc(m)}</p>`).join("")}
        <div class="ts-actions">
          <button type="button" class="btn btn-sm" data-ts-draft="objection">Draft objection letter</button>
          <button type="button" class="btn btn-sm" data-ts-draft="motion">Draft motion to quash</button>
          <button type="button" class="btn btn-sm" data-ts-draft="modify">Draft motion to modify</button>
        </div>
        ${exhibits.length ? `<div class="ts-produced"><select class="field-input" data-ts-exhibit aria-label="Exhibit produced under ${tsEsc(s.id)}">${exhibits.map(ex => `<option value="${tsEsc(ex.id)}">${tsEsc(ex.id)} ${tsEsc(ex.sourceFile || "")}</option>`).join("")}</select><button type="button" class="btn btn-sm" data-ts-produced>Mark as produced</button></div>` : ""}
      </li>`;
    }).join("") || `<li class="muted">None yet.</li>`}</ul>
    <h3 class="ts-heading">Add a subpoena they served</h3>
    <div class="ts-form">
      <input class="field-input" data-ts="recipient" placeholder="Who was subpoenaed (bank, employer…)" aria-label="Who was subpoenaed">
      <textarea class="field-input" data-ts="items" rows="3" placeholder="What it asks for, one item per line" aria-label="What it asks for"></textarea>
      <label>Notice reached you <input class="field-input" type="date" data-ts="noticedOn"></label>
      <label>Compliance date <input class="field-input" type="date" data-ts="complyOn"></label>
      <button type="button" class="btn btn-primary" data-ts-add>Add</button>
    </div>
    <p class="field-hint">${tsEsc(TheirSubpoenas.RULES[law].quash)}; check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openTheirSubpoenas = async function openTheirSubpoenas() {
  const wrap = document.createElement("div");
  wrap.className = "their-subpoenas";
  const draw = () => renderTheirSubpoenas(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const key = ev.target.dataset.flag;
    if (!key) return;
    const id = ev.target.closest(".ts-item").dataset.id;
    TheirSubpoenas.edit(caseData, id, { decisions: { [key]: ev.target.checked } });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const id = btn.closest(".ts-item")?.dataset.id;
    if (btn.hasAttribute("data-ts-add")) {
      const v = k => wrap.querySelector(`[data-ts="${k}"]`).value;
      const out = TheirSubpoenas.add(caseData, { recipient: v("recipient"), items: v("items"), noticedOn: v("noticedOn"), complyOn: v("complyOn") });
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.tsDraft) {
      const out = draftTheirSubpoena(id, btn.dataset.tsDraft);
      if (out.error) notify(out.error, "error"); else notify(`Drafted ${out.titles.join(" and ")}.`, "success");
      return;
    } else if (btn.hasAttribute("data-ts-produced")) {
      const n = markTheirSubpoenaProduced(id, [btn.closest(".ts-item").querySelector("[data-ts-exhibit]").value]);
      if (n) notify(`Marked as produced and tagged ${tsTag({ id })}.`, "success");
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Their subpoenas", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
