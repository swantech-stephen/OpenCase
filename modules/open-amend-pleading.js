// Amend a pleading (#456): edit the filed complaint's paragraphs in place, see the redline and what filing
// it would change in the case, then file it. Also records an amended pleading the other side served.
window.openAmendPleading = async function openAmendPleading() {
  const esc = window.escapeHtml || ((s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const wrap = document.createElement("div");
  wrap.className = "amend-dialog";
  let tab = "edit";
  let lastFiled = null;
  const today = new Date().toISOString().slice(0, 10);
  const save = () => saveCaseState();

  const startDraft = () => {
    const doc = CaseDocs.complaint(caseData);
    if (!doc) { notify("Add the filed complaint first: upload it and set its category to Complaint.", "info"); return; }
    const paras = AmendPleading.fromDocument(doc);
    if (!paras) { notify("The complaint's paragraphs aren't numbered in its text, so they can't be edited here yet.", "info"); return; }
    caseData.amendmentDraft = AmendPleading.start(paras, { docId: doc.id || "", label: "Complaint", today });
    save(); draw();
  };

  const amendmentsHtml = () => {
    const list = Array.isArray(caseData.amendments) ? caseData.amendments : [];
    if (!list.length) return "";
    return `<h3>Amended pleadings on record</h3><ul class="amend-list">${list.map((a, i) => `
      <li><strong>${esc(a.label)}</strong> ${a.by === "them" ? "(theirs)" : "(ours)"}${a.filedOn ? `, filed ${esc(a.filedOn)}` : ""}${a.servedOn ? `, served ${esc(a.servedOn)}` : ""}.
        ${a.summary ? `<span class="muted">${esc(a.summary)}.</span>` : ""}
        <label class="amend-check"><input type="checkbox" data-response-done="${i}"${a.responseDone ? " checked" : ""}> Response filed</label>
        ${(a.flags || []).length ? `<ul class="amend-flags">${a.flags.map((f, j) => `<li class="${f.reviewed ? "is-reviewed" : ""}"><label><input type="checkbox" data-flag="${i}:${j}"${f.reviewed ? " checked" : ""}> ${esc(f.label)}: ${esc(f.why)}</label></li>`).join("")}</ul>` : ""}
      </li>`).join("")}</ul>`;
  };

  const theirsForm = () => `
    <details class="amend-theirs"><summary>They served an amended pleading</summary>
      <div class="amend-row">
        <label>What <input type="text" class="field-input" data-their-label value="Amended Answer"></label>
        <label>Served on <input type="date" class="field-input" data-their-served></label>
        <button type="button" class="btn btn-sm" data-their-add>Add it</button>
      </div>
      <p class="field-hint">Adds the deadline to respond, counted from the date it was served.</p>
    </details>`;

  const draw = () => {
    const d = caseData.amendmentDraft;
    if (!d) {
      wrap.innerHTML = `
        <p>Start from the filed complaint's numbered paragraphs, edit them here, and get a clean copy and a redline against the filed version. Filing it moves the case's facts and counts to the new numbers and flags anything that cites an old one.</p>
        <button type="button" class="btn btn-primary" data-start>Start from the filed complaint</button>
        ${lastFiled ? `<div class="amend-filed"><p><strong>Filed.</strong> ${esc(lastFiled.summary)}.</p>${lastFiled.flags.length ? `<p>${lastFiled.flags.length} item${lastFiled.flags.length === 1 ? "" : "s"} cite paragraphs that moved; they're listed below to review. Nothing was renumbered in their text.</p>` : ""}</div>` : ""}
        ${amendmentsHtml()}${theirsForm()}`;
      return;
    }
    const im = AmendPleading.impact(caseData, d);
    const rows = AmendPleading.numbered(d);
    let heading = null;
    const edit = rows.map((p, i) => {
      const h = p.heading && p.heading !== heading ? `<div class="amend-heading">${esc(p.heading)}</div>` : "";
      heading = p.heading || heading;
      const moved = p.from == null ? `<span class="amend-tag is-new">New</span>` : p.from !== p.number ? `<span class="amend-tag">was ¶ ${p.from}</span>` : "";
      return `${h}<div class="amend-para" data-i="${i}">
        <div class="amend-num">${p.number}. ${moved}</div>
        <textarea class="field-input" rows="3" data-edit="${i}" aria-label="Paragraph ${p.number}">${esc(p.text)}</textarea>
        <div class="amend-para-actions">
          <button type="button" class="btn btn-sm btn-ghost" data-insert="${i}" title="Add a paragraph after this one">Add after</button>
          <button type="button" class="btn btn-sm btn-ghost" data-remove="${i}" title="Remove this paragraph">Remove</button>
        </div></div>`;
    }).join("");
    const impactHtml = `
      <p><strong>${esc(im.summary)}.</strong></p>
      ${im.facts.length ? `<h4>Facts tied to paragraphs</h4><ul>${im.facts.map(f => `<li>Chronology ${f.index + 1}: ${f.action === "dropped" ? `¶ ${f.from} is dropped; the fact stays, marked` : f.action === "reword" ? `¶ ${f.from} reworded${f.to !== f.from ? `, now ¶ ${f.to}` : ""}${f.ownWording ? "; the fact keeps its own wording" : "; the fact takes the new wording"}` : `¶ ${f.from} becomes ¶ ${f.to}`}</li>`).join("")}</ul>` : ""}
      ${im.counts.length ? `<h4>Counts</h4><ul>${im.counts.map(c => `<li>${esc(c.title)}: ${c.action === "add" ? "added" : c.action === "dropped" ? "dropped (kept, marked dropped)" : `paragraphs ${c.from.join("–")} become ${c.range.join("–")}`}</li>`).join("")}</ul>` : ""}
      ${im.flags.length ? `<h4>To review (not renumbered)</h4><ul>${im.flags.map(f => `<li>${esc(f.label)}: ${esc(f.why)}</li>`).join("")}</ul>` : ""}`;
    wrap.innerHTML = `
      <div class="amend-tabs" role="tablist">
        ${[["edit", "Edit"], ["redline", "Redline"], ["impact", "What filing changes"]].map(([id, label]) => `<button type="button" role="tab" class="btn btn-sm${tab === id ? " is-active" : ""}" aria-selected="${tab === id}" data-tab="${id}">${label}</button>`).join("")}
        <span class="muted amend-summary">${esc(im.summary)}</span>
      </div>
      <div class="amend-body">${tab === "edit" ? edit : tab === "redline" ? `<div class="amend-redline">${AmendPleading.redlineHtml(d, { esc })}</div>` : impactHtml}</div>
      <div class="amend-row">
        <button type="button" class="btn btn-sm" data-copy>Copy the clean text</button>
        <button type="button" class="btn btn-sm" data-save-clean>Save the clean copy as a draft</button>
        <button type="button" class="btn btn-sm" data-save-redline>Save the redline as a draft</button>
        <button type="button" class="btn btn-sm btn-ghost" data-discard>Discard the draft</button>
      </div>
      <div class="amend-row amend-file">
        <label>Filed on <input type="date" class="field-input" data-filed value="${today}"></label>
        <label>Served on <input type="date" class="field-input" data-served value="${today}"></label>
        <button type="button" class="btn btn-primary" data-file>It's filed: update the case</button>
      </div>
      <p class="field-hint">Most amendments need the court's leave or the other side's written consent after the early window; check the rules before filing. This is information, not legal advice.</p>
      ${amendmentsHtml()}`;
  };

  wrap.addEventListener("input", (ev) => {
    const t = ev.target.closest("[data-edit]");
    if (t) { AmendPleading.edit(caseData.amendmentDraft, Number(t.dataset.edit), t.value); }
  });
  wrap.addEventListener("change", (ev) => {
    if (ev.target.closest("[data-edit]")) { save(); const s = wrap.querySelector(".amend-summary"); if (s) s.textContent = AmendPleading.impact(caseData, caseData.amendmentDraft).summary; return; }
    const done = ev.target.closest("[data-response-done]");
    if (done) { caseData.amendments[Number(done.dataset.responseDone)].responseDone = done.checked; save(); renderAll?.(); return; }
    const flag = ev.target.closest("[data-flag]");
    if (flag) { const [i, j] = flag.dataset.flag.split(":").map(Number); caseData.amendments[i].flags[j].reviewed = flag.checked; save(); flag.closest("li").classList.toggle("is-reviewed", flag.checked); }
  });
  wrap.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const d = caseData.amendmentDraft;
    if (b.matches("[data-start]")) return startDraft();
    if (b.matches("[data-tab]")) { tab = b.dataset.tab; return draw(); }
    if (b.matches("[data-insert]")) { AmendPleading.insert(d, Number(b.dataset.insert), ""); save(); draw(); wrap.querySelector(`[data-edit="${Number(b.dataset.insert) + 1}"]`)?.focus(); return; }
    if (b.matches("[data-remove]")) { AmendPleading.remove(d, Number(b.dataset.remove)); save(); return draw(); }
    if (b.matches("[data-copy]")) { await navigator.clipboard?.writeText(AmendPleading.cleanText(d)).catch(() => {}); return notify("Copied the amended complaint.", "success"); }
    if (b.matches("[data-save-clean]")) {
      const html = AmendPleading.numbered(d).map(p => `<p>${p.number}. ${esc(p.text)}</p>`).join("\n");
      createDraft("amended-pleading", `Amended ${d.label}`, html); save(); return notify("Saved the clean copy in Drafts.", "success");
    }
    if (b.matches("[data-save-redline]")) {
      createDraft("amended-pleading-redline", `Amended ${d.label} (redline)`, `<div class="redline">${AmendPleading.redlineHtml(d, { esc })}</div>`); save();
      return notify("Saved the redline in Drafts.", "success");
    }
    if (b.matches("[data-discard]")) {
      if (typeof confirmDialog === "function" && !(await confirmDialog({ title: "Discard the draft?", message: "The amended draft is thrown away. The case isn't changed.", confirmLabel: "Discard", danger: true }))) return;
      caseData.amendmentDraft = null; save(); return draw();
    }
    if (b.matches("[data-file]")) {
      const filedOn = wrap.querySelector("[data-filed]").value, servedOn = wrap.querySelector("[data-served]").value;
      lastFiled = AmendPleading.file(caseData, d, { filedOn, servedOn, by: "us", newCountId: typeof newCountId === "function" ? newCountId : undefined, plaintiffSide: caseData.partyRole || "PLAINTIFF" });
      save(); renderAll?.(); tab = "edit"; draw();
      return notify(`Filed: ${lastFiled.summary}.`, "success");
    }
    if (b.matches("[data-their-add]")) {
      const label = wrap.querySelector("[data-their-label]").value.trim() || "Amended Pleading";
      const servedOn = wrap.querySelector("[data-their-served]").value;
      if (!servedOn) return notify("Add the date it was served.", "info");
      if (!Array.isArray(caseData.amendments)) caseData.amendments = [];
      caseData.amendments.push({ id: `amd-${Date.now().toString(36)}`, label, kind: "other", by: "them", filedOn: "", servedOn, summary: "", flags: [], responseDone: false });
      save(); renderAll?.(); draw();
      return notify("Added. The response deadline is in Deadlines.", "success");
    }
  });
  draw();
  await openDialog({ title: "Amend a pleading", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
