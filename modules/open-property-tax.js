// Function Module: Property tax appeal (#948). The notice, the appeal period, exemptions, record errors, comparable
// sales and drafts. Logic in property-tax.js.

/** Drafts the appeal letter with the comparables table ("appeal") or the hearing summary ("hearing") */
window.draftPropertyTaxDoc = function draftPropertyTaxDoc(which = "appeal") {
  const P = PropertyTax, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const where = t.parcel ? `parcel ${t.parcel}` : t.address || "property";
  const [title, html] = which === "appeal" ? [`Property tax appeal: ${where}`, P.appealHtml(caseData, { name })]
    : which === "hearing" ? [`Property tax hearing summary: ${where}`, P.hearingSheetHtml(caseData)] : [];
  if (!title) return { error: "Document is appeal or hearing." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

const ptxNoticePages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));
const PTN_LABELS = { parcel: "Parcel", owner: "Owner", address: "Property address", taxYear: "Tax year", noticeOn: "Notice dated", appealBy: "Appeal by (printed)", county: "County" };
const PTN_VALUES = { land: "Land", building: "Building (improvements)", total: "Total market value", assessed: "Assessed (taxable) value" };

/** Reads an assessment notice exhibit (the AI model if set up, filling gaps from the text); returns { reading, readBy } or { error } */
window.readPropertyTaxNotice = async function readPropertyTaxNotice(exhibit, { useModel = !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = ptxNoticePages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let reading = PropertyTaxNotice.readText(pages), readBy = "text";
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: PropertyTaxNotice.messages(pages), temperature: 0, response_format: PropertyTaxNotice.SCHEMA }, `Reading the notice ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Property tax notice · ${exhibit.id}`, group: "property-tax", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = PropertyTaxNotice.fromModel(parsed, pages);
      if (PropertyTaxNotice.found(m)) { reading = PropertyTaxNotice.merge(m, reading); readBy = "model"; }
    } catch { /* the text reader's reading stands */ }
  }
  if (!PropertyTaxNotice.found(reading)) return { error: `Nothing read from ${exhibit.id}. Is it the assessment notice? You can type the values below.` };
  return { reading, readBy, exhibitUid: journalExhibitUid(exhibit), cite: exhibit.id };
};

/** Confirms a reading into Property tax appeal; returns { record, deadline } or { error } */
window.confirmPropertyTaxNotice = function confirmPropertyTaxNotice(read) {
  const r = PropertyTaxNotice.apply(caseData, read.reading, PropertyTax, { exhibitUid: read.exhibitUid, cite: read.cite, readBy: read.readBy });
  if (r.error) return r;
  const ex = (CaseDocs.exhibits(caseData) || []).find(x => journalExhibitUid(x) === read.exhibitUid);
  if (ex) CaseDocs.addTag(caseData, ex, "property tax");
  saveCaseState();
  return r;
};

const ptnValuesTable = (values, e) => {
  const rows = Object.entries(PTN_VALUES).filter(([k]) => values[k]).map(([k, l]) => {
    const v = values[k], ch = PropertyTaxNotice.change(v), M = PropertyTaxNotice.money;
    return `<tr><th scope="row">${e(l)}</th><td>${e(M(v.prior))}</td><td>${e(M(v.current))}</td><td>${ch ? `${ch.dollars >= 0 ? "+" : "−"}${e(M(Math.abs(ch.dollars)))}${ch.percent != null ? ` (${ch.percent > 0 ? "+" : ""}${e(ch.percent)}%)` : ""}` : ""}</td></tr>`;
  }).join("");
  return rows ? `<table class="ptn-values"><thead><tr><th></th><th>Last year</th><th>This year</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>` : "";
};

window.renderPropertyTaxNotice = function renderPropertyTaxNotice(wrap) {
  const e = esc, t = PropertyTax.read(caseData), all = CaseDocs.exhibits(caseData) || [], pending = wrap._ptn;
  const q = x => (x && x.quote ? `<span class="ptn-quote">“${e(x.quote)}”${x.cite ? ` ${e(x.cite)}` : ""}</span>` : "");
  if (pending) {
    const r = pending.reading, F = { ...r.fields, ...(r.county ? { county: r.county } : {}) };
    return `<section class="ptn">
      <h4 class="ptx-first">Read from ${e(pending.cite)}: check it against the notice</h4>
      <dl class="ptn-fields">${Object.entries(PTN_LABELS).filter(([k]) => F[k]).map(([k, l]) => `<dt>${e(l)}</dt><dd><strong>${e(F[k])}</strong> ${q(r.quotes[k])}</dd>`).join("")}</dl>
      ${ptnValuesTable(r.values, e)}
      ${Object.keys(PTN_VALUES).filter(k => r.values[k] && r.values[k].quote).map(k => `<div class="ptn-quote-row">${e(PTN_VALUES[k])}: ${q(r.values[k])}</div>`).join("")}
      ${r.exemptionsListed.length ? `<p>Exemptions listed: ${e(r.exemptionsListed.join("; "))}</p>` : ""}
      <p class="field-hint">${F.appealBy ? "The appeal date printed on the notice goes on the calendar." : "No appeal date was found printed on the notice: enter the days to appeal below, from the notice or the county."}</p>
      <div class="ptx-actions"><button type="button" class="btn btn-primary" data-ptn-confirm>Confirm and fill in</button><button type="button" class="btn" data-ptn-discard>Discard</button></div></section>`;
  }
  const n = t.notice;
  const idx = n ? all.findIndex(x => journalExhibitUid(x) === n.exhibitUid) : -1;
  return `<section class="ptn">
    <h4 class="ptx-first">Read the notice</h4>
    ${n ? `<p class="field-hint">Filled in from ${idx >= 0 ? `<button type="button" class="btn-link" data-ptn-view="${idx}">${e(n.cite)}</button>` : e(n.cite)} on ${e(n.readOn)}.</p>${ptnValuesTable(n.values || {}, e)}` : `<p class="field-hint">Add the assessment notice as an exhibit and read it to fill in the values, dates and exemptions below, each with the notice's words.</p>`}
    ${all.length ? `<div class="ptx-add"><select class="field-input" id="ptnPick" aria-label="Notice to read">${all.map((x, i) => `<option value="${i}"${n && i === idx ? " selected" : ""}>${e(x.id)}${x.name || x.userDescription ? ` · ${e(x.name || x.userDescription)}` : ""}</option>`).join("")}</select><button type="button" class="btn" data-ptn-read>Read it</button></div>` : ""}</section>`;
};

window.renderPropertyTax = function renderPropertyTax(wrap) {
  const P = PropertyTax, e = esc, t = P.read(caseData), A = P.analysis(caseData), due = P.appealDue(t);
  const amt = c => (c ? String(Math.round(c / 100)) : "");
  const num = n => (n ? String(n) : "");
  wrap.innerHTML = `${renderPropertyTaxNotice(wrap)}
    <h4>The notice</h4>
    <div class="ptx-grid">
      <label>County <input class="field-input" data-ptx="county" value="${e(t.county)}"></label>
      <label>State (two letters) <input class="field-input" maxlength="2" data-ptx="state" value="${e(t.state)}"></label>
      <label>Parcel number <input class="field-input" data-ptx="parcel" value="${e(t.parcel)}"></label>
      <label>Property address <input class="field-input" data-ptx="address" value="${e(t.address)}"></label>
      <label>Owner on the notice <input class="field-input" data-ptx="owner" value="${e(t.owner)}"></label>
      <label>Tax year <input class="field-input" inputmode="numeric" maxlength="4" data-ptx="taxYear" value="${e(t.taxYear)}"></label>
      <label>Notice dated <input type="date" class="field-input" data-ptx="noticeOn" value="${e(t.noticeOn)}"></label>
      <label>Days to appeal (on the notice) <input class="field-input" inputmode="numeric" data-ptx="appealDays" value="${num(t.appealDays)}" placeholder="45"></label>
      <label>Appeal by (if the notice prints a date) <input type="date" class="field-input" data-ptx="appealBy" value="${e(t.appealBy)}"></label>
      <label>Market value on the notice ($) <input class="field-input" inputmode="decimal" data-ptx="noticeValue" value="${amt(t.noticeValue)}"></label>
      <label>Last year's value ($) <input class="field-input" inputmode="decimal" data-ptx="lastYear" value="${amt(t.lastYear)}"></label>
      <label>Living area on the record (sq ft) <input class="field-input" inputmode="numeric" data-ptx="sqft" value="${num(t.sqft)}"></label>
      <label>Appeal filed on <input type="date" class="field-input" data-ptx="appealFiledOn" value="${e(t.appealFiledOn)}"></label>
      <label>Hearing on <input type="date" class="field-input" data-ptx="hearingOn" value="${e(t.hearingOn)}"></label>
    </div>
    ${due ? `<p class="ptx-due">${t.appealFiledOn ? `Appeal filed ${e(t.appealFiledOn)}.` : `Appeal due <strong>${e(due)}</strong>.`}</p>` : ""}
    <h4>Exemptions</h4>
    <div class="ptx-grid">${Object.entries(P.EXEMPTIONS).map(([k, l]) => `<label>${e(l)} <select class="field-input" data-ptx-ex="${k}"><option value="">Doesn't apply</option>${Object.entries(P.EXEMPT_STATUS).map(([v, vl]) => `<option value="${v}"${t.exemptions[k] === v ? " selected" : ""}>${e(vl)}</option>`).join("")}</select></label>`).join("")}</div>
    <h4>Errors in the county's record</h4>
    ${t.errors.length ? `<ul class="ptx-list">${t.errors.map(x => `<li><span><strong>${e(P.FIELDS[x.field])}</strong>: record says ${e(x.county) || "(blank)"}, actually ${e(x.actual) || "(blank)"}</span><button type="button" class="btn btn-sm" data-ptx-remove-error="${e(x.id)}" aria-label="Remove error: ${e(P.FIELDS[x.field])}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="ptx-add"><select class="field-input" data-new-err="field" aria-label="What's wrong">${Object.entries(P.FIELDS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select><input class="field-input" data-new-err="county" placeholder="Record says" aria-label="Record says"><input class="field-input" data-new-err="actual" placeholder="Actually" aria-label="Actually"><button type="button" class="btn" data-ptx-add-error>Add error</button></div>
    <h4>Comparable sales</h4>
    ${A.rows.length ? `<table class="ptx-table"><thead><tr><th>Address</th><th>Sold</th><th>Price ($)</th><th>Sq ft</th><th>Beds</th><th>Baths</th><th>Per sq ft</th><th></th></tr></thead><tbody>${A.rows.map(r => {
      const f = k => `data-ptx-comp="${e(r.id)}" data-field="${k}"`;
      return `<tr><td data-label="Address"><input class="field-input" ${f("address")} value="${e(r.address)}" aria-label="Address of ${e(r.id)}"></td>
        <td data-label="Sold"><input type="date" class="field-input" ${f("saleOn")} value="${e(r.saleOn)}" aria-label="${e(r.address)} sold on"></td>
        <td data-label="Price ($)"><input class="field-input" inputmode="decimal" ${f("price")} value="${amt(r.price)}" aria-label="${e(r.address)} price"></td>
        <td data-label="Sq ft"><input class="field-input" inputmode="numeric" ${f("sqft")} value="${num(r.sqft)}" aria-label="${e(r.address)} square feet"></td>
        <td data-label="Beds"><input class="field-input" inputmode="numeric" ${f("beds")} value="${num(r.beds)}" aria-label="${e(r.address)} bedrooms"></td>
        <td data-label="Baths"><input class="field-input" inputmode="decimal" ${f("baths")} value="${num(r.baths)}" aria-label="${e(r.address)} bathrooms"></td>
        <td data-label="Per sq ft" class="ptx-per">${r.perSqft ? e(P.perSqft(r.perSqft)) : "–"}</td>
        <td><button type="button" class="btn btn-sm" data-ptx-remove-comp="${e(r.id)}" aria-label="Remove ${e(r.address)}">Remove</button></td></tr>`;
    }).join("")}</tbody></table>` : ""}
    <div class="ptx-add"><input class="field-input" data-new-comp="address" placeholder="Address of a home that sold" aria-label="Comparable address"><input type="date" class="field-input" data-new-comp="saleOn" aria-label="Comparable sold on"><input class="field-input" inputmode="decimal" data-new-comp="price" placeholder="Price ($)" aria-label="Comparable price"><input class="field-input" inputmode="numeric" data-new-comp="sqft" placeholder="Sq ft" aria-label="Comparable square feet"><button type="button" class="btn" data-ptx-add-comp>Add sale</button></div>
    <div class="ptx-info"><p>${A.indicated ? `Sales point to about <strong>${e(P.money(A.indicated))}</strong> (median ${e(P.perSqft(A.medianPerSqft))} per sq ft × ${e(A.sqft.toLocaleString("en-US"))} sq ft)` : "Add sales with a price and square feet to see what they point to"}${t.noticeValue ? ` · Notice ${e(P.money(t.noticeValue))}${A.subjectPerSqft ? ` (${e(P.perSqft(A.subjectPerSqft))} per sq ft)` : ""}` : ""}${A.change != null ? ` · ${A.change > 0 ? "+" : ""}${e(A.change)}% (${t.noticeValue >= t.lastYear ? "+" : "−"}${e(P.money(Math.abs(t.noticeValue - t.lastYear)))}) from last year` : ""}</p></div>
    <div class="ptx-actions"><button type="button" class="btn btn-primary" data-ptx-doc="appeal">Draft: appeal letter</button><button type="button" class="btn" data-ptx-doc="hearing">Draft: hearing summary</button></div>
    <div class="ptx-links"><button type="button" class="btn-link" data-ptx-open="deadlines">Deadlines</button></div>
    <div class="ptx-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPropertyTax = async function openPropertyTax() {
  const P = PropertyTax, wrap = document.createElement("div");
  wrap.className = "property-tax";
  const draw = () => renderPropertyTax(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.ptx) done(P.set(caseData, { [x.dataset.ptx]: x.value }));
    else if (x.dataset.ptxEx) done(P.set(caseData, { exemptions: { [x.dataset.ptxEx]: x.value } }));
    else if (x.dataset.ptxComp) { if (x.dataset.field === "address" && !x.value.trim()) return; done(P.updateComp(caseData, x.dataset.ptxComp, { [x.dataset.field]: x.value })); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("ptnRead" in b.dataset) {
      b.disabled = true;
      const r = await readPropertyTaxNotice((CaseDocs.exhibits(caseData) || [])[Number(wrap.querySelector("#ptnPick").value)]);
      if (r.error) { notify(r.error, "error"); draw(); return; }
      wrap._ptn = r; draw(); return;
    }
    if ("ptnDiscard" in b.dataset) { wrap._ptn = null; draw(); return; }
    if ("ptnConfirm" in b.dataset) {
      const r = confirmPropertyTaxNotice(wrap._ptn);
      if (r.error) return notify(r.error, "error");
      wrap._ptn = null; draw();
      notify(r.deadline ? "Filled in from the notice. The appeal date is on the calendar." : "Filled in from the notice. Enter the days to appeal.", "success");
      return;
    }
    if (b.dataset.ptnView != null) { openPageViewer("exhibit", Number(b.dataset.ptnView), 0, b); return; }
    const grab = attr => { const f = {}; wrap.querySelectorAll(`[data-${attr}]`).forEach(i => { f[i.dataset[attr.replace(/-(\w)/g, (_, c) => c.toUpperCase())]] = i.value; }); return f; };
    if ("ptxAddError" in b.dataset) done(P.addError(caseData, grab("new-err")));
    else if ("ptxAddComp" in b.dataset) done(P.addComp(caseData, grab("new-comp")));
    else if (b.dataset.ptxRemoveError) done(P.removeError(caseData, b.dataset.ptxRemoveError));
    else if (b.dataset.ptxRemoveComp) done(P.removeComp(caseData, b.dataset.ptxRemoveComp));
    else if (b.dataset.ptxDoc) { const r = draftPropertyTaxDoc(b.dataset.ptxDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ptxOpen === "deadlines") { wrap.closest("dialog")?.close(); openDeadlines?.(); }
  });
  await openDialog({ title: "Property tax appeal", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
