// Function Module: Property tax appeal (#948). The notice, the appeal period, exemptions, record errors, comparable
// sales and drafts. Logic in property-tax.js.
window.ptxEsc = function ptxEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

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

window.renderPropertyTax = function renderPropertyTax(wrap) {
  const P = PropertyTax, e = ptxEsc, t = P.read(caseData), A = P.analysis(caseData), due = P.appealDue(t);
  const amt = c => (c ? String(Math.round(c / 100)) : "");
  const num = n => (n ? String(n) : "");
  wrap.innerHTML = `
    <h4 class="ptx-first">The notice</h4>
    <div class="ptx-grid">
      <label>County <input class="field-input" data-ptx="county" value="${e(t.county)}"></label>
      <label>State (two letters) <input class="field-input" maxlength="2" data-ptx="state" value="${e(t.state)}"></label>
      <label>Parcel number <input class="field-input" data-ptx="parcel" value="${e(t.parcel)}"></label>
      <label>Property address <input class="field-input" data-ptx="address" value="${e(t.address)}"></label>
      <label>Notice dated <input type="date" class="field-input" data-ptx="noticeOn" value="${e(t.noticeOn)}"></label>
      <label>Days to appeal (on the notice) <input class="field-input" inputmode="numeric" data-ptx="appealDays" value="${num(t.appealDays)}" placeholder="45"></label>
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
    <div class="ptx-info"><p>${A.indicated ? `Sales point to about <strong>${e(P.money(A.indicated))}</strong> (median ${e(P.perSqft(A.medianPerSqft))} per sq ft × ${e(A.sqft.toLocaleString("en-US"))} sq ft)` : "Add sales with a price and square feet to see what they point to"}${t.noticeValue ? ` · Notice ${e(P.money(t.noticeValue))}${A.subjectPerSqft ? ` (${e(P.perSqft(A.subjectPerSqft))} per sq ft)` : ""}` : ""}${A.change != null ? ` · ${A.change > 0 ? "+" : ""}${e(A.change)}% from last year` : ""}</p></div>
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
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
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
