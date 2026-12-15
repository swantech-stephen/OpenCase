// Expert witnesses (issue #318): the window with each expert's record, the disclosure dates, what's missing, linking
// opinions to claim elements on the case board, and prep cards. The logic is in experts.js.
const xpEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** "Count 1 element 2: The breach caused the injury" for a board element id */
window.expertElementLabel = function expertElementLabel(id) {
  const item = CaseBoard.catalog(caseData).find(c => c.type === "element" && c.key === id);
  return item ? `${item.label}: ${item.title}` : "(removed element)";
};

/** Saves an expert record, from the window or the agent */
window.saveExpert = function saveExpert(fields) {
  const out = Experts.save(caseData, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Links an expert's opinions to the claim elements they address on the case board */
window.linkExpertOpinions = function linkExpertOpinions(id) {
  const out = Experts.linkOpinions(caseData, id);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.printExpertPrep = function printExpertPrep(id) {
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the prep card.", "error");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Expert prep: ${xpEsc(Experts.nameOf(caseData, Experts.find(caseData, id) || {}))}</title><style>
    body { font-family: system-ui, sans-serif; line-height: 1.5; margin: 0.8in; color: #111; } h1 { margin-bottom: 0; } .xp-sub { color: #555; margin-top: 4px; }
    h2 { font-size: 1.05rem; border-bottom: 1px solid #ccc; padding-bottom: 2px; margin-top: 18px; } @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${Experts.prepCardHtml(caseData, id, { labelOf: journalExhibitLabel, elementLabel: expertElementLabel })}</body></html>`);
  w.document.close();
};

window.openExperts = async function openExperts() {
  const wrap = document.createElement("div");
  wrap.className = "xp";
  let editing = null;
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const exOptions = val => `<option value="">(none)</option>${CaseDocs.exhibits(caseData).map(x => `<option value="${xpEsc(journalExhibitUid(x))}"${x.uid === val ? " selected" : ""}>${xpEsc(x.id)}${x.userDescription ? `: ${xpEsc(String(x.userDescription).slice(0, 40))}` : ""}</option>`).join("")}`;
  const elements = () => CaseBoard.catalog(caseData).filter(c => c.type === "element");
  const form = x => {
    const els = elements();
    const ops = x?.opinions?.length ? x.opinions : [{ text: "", elements: [] }];
    return `<div class="xp-form" role="group" aria-label="${x ? `Edit ${xpEsc(Experts.nameOf(caseData, x))}` : "Add an expert"}">
      <div class="xp-row">
        ${x ? "" : `<label>Name <input class="field-input" name="name" list="xpPeople"></label>`}
        <label>Side <select class="field-input" name="side"><option value="ours">Ours</option><option value="theirs"${x?.side === "theirs" ? " selected" : ""}>Theirs</option></select></label>
        <label>Field <input class="field-input" name="field" value="${xpEsc(x?.field || "")}" placeholder="Accident reconstruction, medicine…"></label>
      </div>
      <div class="xp-row">
        <label>CV <select class="field-input" name="cv">${exOptions(x?.cv)}</select></label>
        <label>Report <select class="field-input" name="report">${exOptions(x?.report)}</select></label>
        <label>Report dated <input class="field-input" type="date" name="reportOn" value="${xpEsc(x?.reportOn || "")}"></label>
        <label>Disclosed on <input class="field-input" type="date" name="disclosedOn" value="${xpEsc(x?.disclosedOn || "")}"></label>
      </div>
      <fieldset class="xp-opinions"><legend>Opinions</legend>
        ${ops.map(o => `<div class="xp-op"><textarea class="field-input xp-op-text" rows="2" placeholder="One opinion">${xpEsc(o.text)}</textarea>
          ${els.length ? `<select class="field-input xp-op-els" multiple size="${Math.min(4, els.length)}" aria-label="Claim elements it goes to">${els.map(e => `<option value="${xpEsc(e.key)}"${o.elements.includes(e.key) ? " selected" : ""}>${xpEsc(`${e.label}: ${e.title}`)}</option>`).join("")}</select>` : ""}</div>`).join("")}
        <button type="button" class="btn btn-sm xp-add-op">Add an opinion</button>
        ${els.length ? "" : `<p class="field-hint">Add claim elements on the case board to link opinions to them.</p>`}
      </fieldset>
      <label>What they relied on, one per line <textarea class="field-input" name="reliedOn" rows="3">${xpEsc((x?.reliedOn || []).join("\n"))}</textarea></label>
      <div class="xp-row">
        <label>Fees <input class="field-input" name="feeRate" value="${xpEsc(x?.feeRate || "")}" placeholder="$450/hour"></label>
        <label>Fee notes <input class="field-input" name="feeNotes" value="${xpEsc(x?.feeNotes || "")}"></label>
      </div>
      <div class="xp-actions"><button type="button" class="btn btn-primary xp-save">${x ? "Save changes" : "Add expert"}</button>${x ? `<button type="button" class="btn xp-cancel">Cancel</button>` : ""}</div>
    </div>`;
  };
  const draw = () => {
    const d = Experts.deadlines(caseData);
    const all = Experts.list(caseData);
    const gaps = Experts.gaps(caseData, today());
    const row = x => editing === x.id ? `<li class="xp-entry">${form(x)}</li>` : `<li class="xp-entry" data-id="${xpEsc(x.id)}">
        <div class="xp-head"><strong>${xpEsc(Experts.nameOf(caseData, x))}</strong>${x.field ? ` · ${xpEsc(x.field)}` : ""}</div>
        <p class="xp-meta">${x.opinions.length} opinion${x.opinions.length === 1 ? "" : "s"}${x.report ? ` · report ${xpEsc(journalExhibitLabel(x.report))}` : ""}${x.disclosedOn ? ` · disclosed ${xpEsc(x.disclosedOn)}` : ""}${x.feeRate ? ` · ${xpEsc(x.feeRate)}` : ""}</p>
        <div class="xp-actions"><button type="button" class="btn btn-sm xp-edit">Edit</button><button type="button" class="btn btn-sm xp-link">Link opinions on the case board</button><button type="button" class="btn btn-sm xp-prep">Prep card</button><button type="button" class="btn btn-sm xp-delete">Delete</button></div>
      </li>`;
    wrap.innerHTML = `<p class="field-hint">Each expert's field, CV, report, opinions, what they relied on and fees. Their experts get a prep card with their earlier testimony from the case file.</p>
      <datalist id="xpPeople">${People.kept(caseData).map(p => `<option value="${xpEsc(p.name)}">`).join("")}</datalist>
      <div class="xp-deadlines" role="group" aria-label="Disclosure dates">
        <strong>Disclosure dates</strong> <span class="field-hint">from the scheduling order; they show in Deadlines</span>
        <div class="xp-row">
          <label>Ours due <input class="field-input" type="date" name="ours" value="${xpEsc(d.ours || "")}"></label>
          <label>Theirs due <input class="field-input" type="date" name="theirs" value="${xpEsc(d.theirs || "")}"></label>
          <label>Rebuttal due <input class="field-input" type="date" name="rebuttal" value="${xpEsc(d.rebuttal || "")}"></label>
          <label>Where it's set <input class="field-input" name="source" value="${xpEsc(d.source || "")}" placeholder="Scheduling order, para. 4"></label>
        </div>
      </div>
      ${gaps.length ? `<div class="xp-gaps" role="status"><strong>Missing</strong><ul>${gaps.map(g => `<li>${xpEsc(g.text)}</li>`).join("")}</ul></div>` : ""}
      ${editing ? "" : `<details class="xp-new"${all.length ? "" : " open"}><summary class="btn">Add an expert</summary>${form(null)}</details>`}
      <h3 class="xp-h">Our experts</h3><ol class="xp-list">${all.filter(x => x.side !== "theirs").map(row).join("") || `<li class="xp-empty">None yet.</li>`}</ol>
      <h3 class="xp-h">Their experts</h3><ol class="xp-list">${all.filter(x => x.side === "theirs").map(row).join("") || `<li class="xp-empty">None yet.</li>`}</ol>`;
  };
  const readForm = box => {
    const fields = Object.fromEntries([...box.querySelectorAll(":scope > .xp-row [name], :scope > label > [name]")].map(el => [el.name, el.value]));
    fields.opinions = [...box.querySelectorAll(".xp-op")].map(op => ({ text: op.querySelector(".xp-op-text").value, elements: [...(op.querySelector(".xp-op-els")?.selectedOptions || [])].map(o => o.value) }));
    return fields;
  };
  wrap.addEventListener("change", ev => {
    const box = ev.target.closest(".xp-deadlines");
    if (!box) return;
    Experts.setDeadlines(caseData, Object.fromEntries([...box.querySelectorAll("[name]")].map(el => [el.name, el.value])));
    saveCaseState();
    renderAll();
  });
  wrap.addEventListener("click", ev => {
    const id = ev.target.closest(".xp-entry")?.dataset.id;
    if (ev.target.closest(".xp-add-op")) {
      const set = ev.target.closest(".xp-opinions");
      const first = set.querySelector(".xp-op");
      const copy = first.cloneNode(true);
      copy.querySelector(".xp-op-text").value = "";
      copy.querySelectorAll("option").forEach(o => { o.selected = false; });
      ev.target.before(copy);
      return;
    }
    if (ev.target.closest(".xp-save")) {
      const fields = readForm(ev.target.closest(".xp-form"));
      const out = saveExpert(editing ? { ...fields, id: editing } : fields);
      if (out.error) return notify(out.error, "error");
      editing = null;
      return draw();
    }
    if (ev.target.closest(".xp-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".xp-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".xp-prep")) return printExpertPrep(id);
    if (ev.target.closest(".xp-link")) {
      const out = linkExpertOpinions(id);
      return notify(out.error || (out.linked ? `Linked ${out.linked} opinion${out.linked === 1 ? "" : "s"} to claim elements on the case board.` : "Choose the claim elements each opinion goes to first (Edit)."), out.error ? "error" : "info");
    }
    if (ev.target.closest(".xp-delete")) { Experts.remove(caseData, id); saveCaseState(); return draw(); }
  });
  draw();
  await openDialog({ title: "Experts", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
