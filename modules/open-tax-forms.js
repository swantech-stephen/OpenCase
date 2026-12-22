// Function Module: Tax forms received (#1200). Read a W-2, 1099 or 1098 from an exhibit (the AI model if set up, else
// the text), check each box against the page's words, confirm, and see the year's forms with totals; the tax-time
// packet lists them. ID numbers are kept as their last 4 digits. Logic in tax-forms.js.

const taxFormPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** The exhibits that look like tax forms, and the ones already read: [{ ex, idx, form }] */
window.taxFormCandidates = function taxFormCandidates() {
  const all = CaseDocs.exhibits(caseData) || [], forms = TaxForms.list(caseData);
  return all.map((ex, idx) => ({ ex, idx, form: forms.find(f => f.exhibitUid && f.exhibitUid === journalExhibitUid(ex)) || null }))
    .filter(x => x.form || TaxForms.detect(taxFormPages(x.ex).slice(0, 3).map(p => p.text).join("\n")));
};

/** Reads one exhibit's form; returns { form, readBy, duplicateOf } or { error }. A confirmed form is kept as it is */
window.readTaxForm = async function readTaxForm(exhibit, { useModel = !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = taxFormPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first, or add the form and type its boxes.` };
  let got = TaxForms.readText(pages), readBy = "text";
  const fromText = got;
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: TaxForms.messages(pages), temperature: 0, response_format: TaxForms.SCHEMA }, `Reading the tax form ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Tax form · ${exhibit.id}`, group: "tax-forms", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = TaxForms.fromModel(parsed, pages);
      if (m.form && m.boxes.length) {
        got = { ...m, year: m.year || got.year, payerId4: got.payerId4, recipientId4: got.recipientId4, payer: m.payer || got.payer, recipient: m.recipient || got.recipient, quotes: { ...got.quotes, ...m.quotes } };
        readBy = "model";
      }
    } catch { /* the text reader's reading stands */ }
  }
  const r = TaxForms.add(caseData, got, { exhibitUid: journalExhibitUid(exhibit), cite: exhibit.id, readBy });
  if (r.error) return r;
  if (!r.kept && window.ToCheck) ToCheck.setAlt(r.form, readBy === "model" ? ToCheck.disagree("taxform", fromText, got) : null);
  if (!r.kept && window.askAgainDisagreements) await askAgainDisagreements({ kind: "taxform", recordId: r.form.id, outside });
  CaseDocs.addTag(caseData, exhibit, "tax");
  saveCaseState();
  return r.kept ? { form: r.form, kept: true } : { form: r.form, readBy, ...(r.duplicateOf ? { duplicateOf: r.duplicateOf } : {}) };
};

window.renderTaxForms = function renderTaxForms(wrap, view) {
  const e = esc, M = TaxForms.money, forms = TaxForms.list(caseData), dups = TaxForms.duplicates(caseData);
  const cands = taxFormCandidates().filter(x => !x.form);
  const ys = [...new Set([...TaxForms.years(caseData), view.year].filter(Boolean))].sort().reverse();
  if (!view.year || !ys.includes(view.year)) view.year = ys[0] || "";
  const shown = forms.filter(f => !view.year || f.year === view.year || !f.year);
  const sum = view.year ? TaxForms.forYear(caseData, view.year) : null;
  const allExhibits = CaseDocs.exhibits(caseData) || [];
  const exLink = f => { const i = allExhibits.findIndex(x => journalExhibitUid(x) === f.exhibitUid); return i >= 0 ? `<button type="button" class="btn-link" data-tf-view="${i}">${e(f.cite || allExhibits[i].id)}</button>` : ""; };
  const card = f => {
    const open = view.open === f.id, ro = f.confirmed ? " disabled" : "";
    const head = `<button type="button" class="tf-head" data-tf-open="${e(f.id)}" aria-expanded="${open}"><strong>${e(f.form)}</strong> ${e(f.year || "year?")} · ${e(f.payer || "who sent it?")}
      <span class="tf-total">${f.boxes.slice(0, 2).map(b => `box ${e(b.box)} ${e(M(b.amount))}`).join(" · ")}</span>${f.confirmed ? '<span class="tf-ok">Confirmed</span>' : '<span class="tf-check">To check</span>'}</button>`;
    if (!open) return `<li class="tf-item">${head}${dups[f.id] ? `<p class="tf-dup">Looks like the same form as ${e(dups[f.id].join(", "))}: same form, year and sender.</p>` : ""}</li>`;
    const q = x => (x && x.quote ? `<span class="tf-quote">“${e(x.quote)}”${x.cite ? ` ${e(x.cite)}` : ""}</span>` : "");
    return `<li class="tf-item is-open">${head}
      ${dups[f.id] ? `<p class="tf-dup">Looks like the same form as ${e(dups[f.id].join(", "))}: same form, year and sender.</p>` : ""}
      <div class="tf-grid">
        <label>Form <select class="field-input" data-tf-field="form"${ro}>${TaxForms.FORM_NAMES.map(n => `<option${n === f.form ? " selected" : ""}>${e(n)}</option>`).join("")}</select></label>
        <label>Tax year <input class="field-input" data-tf-field="year" inputmode="numeric" value="${e(f.year)}"${ro}></label>
        <label>From (${e((TaxForms.FORMS[f.form] || {}).from || "payer")}) <input class="field-input" data-tf-field="payer" value="${e(f.payer)}"${ro}>${q(f.quotes && f.quotes.payer)}</label>
        <label>Their ID, last 4 <input class="field-input" data-tf-field="payerId4" inputmode="numeric" maxlength="4" value="${e(f.payerId4)}"${ro}></label>
        <label>To <input class="field-input" data-tf-field="recipient" value="${e(f.recipient)}"${ro}>${q(f.quotes && f.quotes.recipient)}</label>
        <label>Your ID, last 4 <input class="field-input" data-tf-field="recipientId4" inputmode="numeric" maxlength="4" value="${e(f.recipientId4)}"${ro}></label>
      </div>
      <table class="tf-boxes"><thead><tr><th scope="col">Box</th><th scope="col">Name</th><th scope="col">Amount</th><th scope="col">On the page</th><th scope="col"><span class="visually-hidden">Remove</span></th></tr></thead><tbody>
      ${f.boxes.map((b, i) => `<tr><td>${e(b.box)}</td><td>${e(b.label)}</td><td><input class="field-input" inputmode="decimal" data-tf-box="${i}" value="${e((b.amount / 100).toFixed(2))}" aria-label="Box ${e(b.box)} amount"${ro}></td>
        <td class="tf-quote">${b.quote ? `“${e(b.quote)}”` : '<span class="field-hint">Typed</span>'}</td><td>${f.confirmed ? "" : `<button type="button" class="btn btn-small" data-tf-box-del="${i}" aria-label="Remove box ${e(b.box)}">Remove</button>`}</td></tr>`).join("")}
      </tbody></table>
      ${f.confirmed ? "" : `<div class="tf-add"><input class="field-input" id="tfNewBox" placeholder="Box" aria-label="New box number"><input class="field-input" id="tfNewAmt" inputmode="decimal" placeholder="Amount" aria-label="New box amount"><button type="button" class="btn btn-small" data-tf-box-add>Add box</button></div>`}
      <div class="tf-foot">${exLink(f)} <span class="field-hint">Read by ${f.readBy === "model" ? "the AI model" : f.readBy === "text" ? "the text reader" : "hand"}${f.readOn ? ` on ${e(f.readOn)}` : ""}.</span>
        ${f.confirmed ? `<button type="button" class="btn btn-small" data-tf-unconfirm>Undo confirm</button>` : `<button type="button" class="btn btn-primary btn-small" data-tf-confirm>Confirm</button>`}
        <button type="button" class="btn btn-small btn-danger" data-tf-remove>Remove</button></div></li>`;
  };
  wrap.innerHTML = `
    <p class="field-hint">${e(TaxForms.NOTE)} ID numbers are kept as their last 4 digits only.</p>
    <div class="tf-read"><label>Exhibit <select class="field-input" id="tfPick">${cands.length ? cands.map(x => `<option value="${x.idx}">${e(x.ex.id)}${x.ex.userDescription ? ` · ${e(x.ex.userDescription.slice(0, 40))}` : ""}</option>`).join("") : ""}${allExhibits.map((x, i) => cands.some(c => c.idx === i) ? "" : `<option value="${i}">${e(x.id)}${x.userDescription ? ` · ${e(x.userDescription.slice(0, 40))}` : ""}</option>`).join("")}</select></label>
      <button type="button" class="btn btn-primary" data-tf-read${allExhibits.length ? "" : " disabled"}>Read it</button>
      ${cands.length > 1 ? `<button type="button" class="btn" data-tf-read-all>Read all ${cands.length} that look like tax forms</button>` : ""}
      <span class="field-hint">${window.aiAvailable ? "Read by the AI model; each box is kept only if its words are on the page." : "AI isn't set up, so the text is read by pattern; check each box."}</span></div>
    ${ys.length ? `<label class="tf-year">Year <select class="field-input" id="tfYear">${ys.map(y => `<option${y === view.year ? " selected" : ""}>${e(y)}</option>`).join("")}</select></label>` : ""}
    ${sum && sum.byForm.length ? `<div class="tf-sum"><strong>Confirmed for ${e(view.year)}</strong>${sum.byForm.map(o => `<p>${e(o.form)} × ${o.count}: ${o.boxes.map(b => `box ${e(b.box)} ${e(M(b.total))}`).join(" · ")}</p>`).join("")}</div>` : ""}
    ${shown.length ? `<ul class="tf-list">${shown.map(card).join("")}</ul>` : `<p class="field-hint">No tax forms yet. Upload them as exhibits, then pick one and press Read it.</p>`}`;
};

window.openTaxForms = async function openTaxForms() {
  const wrap = document.createElement("div");
  wrap.className = "tax-forms";
  const view = { year: "", open: "" };
  const draw = () => renderTaxForms(wrap, view);
  draw();
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.id === "tfYear") { view.year = el.value; draw(); return; }
    if (el.dataset.tfField) return done(TaxForms.setField(caseData, view.open, el.dataset.tfField, el.value));
    if (el.dataset.tfBox != null) return done(TaxForms.setBox(caseData, view.open, Number(el.dataset.tfBox), { amount: el.value }));
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const all = CaseDocs.exhibits(caseData) || [];
    if (b.hasAttribute("data-tf-read") || b.hasAttribute("data-tf-read-all")) {
      const idxs = b.hasAttribute("data-tf-read-all") ? taxFormCandidates().filter(x => !x.form).map(x => x.idx) : [Number(wrap.querySelector("#tfPick").value)];
      b.disabled = true;
      const rs = await Promise.all(idxs.map(i => readTaxForm(all[i])));
      const ok = rs.filter(r => !r.error), bad = rs.find(r => r.error);
      if (ok.length) { view.open = ok[ok.length - 1].form.id; view.year = ok[ok.length - 1].form.year || view.year; }
      if (bad && !ok.length) notify(bad.error, "error");
      else notify(`Read ${ok.length} form${ok.length === 1 ? "" : "s"}. Check each box against the page, then confirm.${ok.some(r => r.duplicateOf) ? " One looks like a form already on file." : ""}`, ok.some(r => r.duplicateOf) ? "warning" : "success");
      draw(); return;
    }
    if (b.dataset.tfOpen) { view.open = view.open === b.dataset.tfOpen ? "" : b.dataset.tfOpen; draw(); return; }
    if (b.dataset.tfView != null) { openPageViewer("exhibit", Number(b.dataset.tfView), 0, b); return; }
    if (b.hasAttribute("data-tf-confirm")) { if (done(TaxForms.confirm(caseData, view.open))) notify("Confirmed. It's listed in the tax-time packet.", "success"); return; }
    if (b.hasAttribute("data-tf-unconfirm")) return done(TaxForms.unconfirm(caseData, view.open));
    if (b.hasAttribute("data-tf-remove")) { const r = TaxForms.remove(caseData, view.open); view.open = ""; return done(r); }
    if (b.dataset.tfBoxDel != null) return done(TaxForms.setBox(caseData, view.open, Number(b.dataset.tfBoxDel), { remove: true }));
    if (b.hasAttribute("data-tf-box-add")) return done(TaxForms.setBox(caseData, view.open, -1, { box: wrap.querySelector("#tfNewBox").value, amount: wrap.querySelector("#tfNewAmt").value }));
  });
  await openDialog({ title: "Tax forms received", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
