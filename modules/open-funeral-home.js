// Function Module: Funeral home charges (#937). The arrangements, the charges, Funeral Rule flags and drafts. Logic in funeral-home.js.
window.fnhEsc = function fnhEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request to the funeral home ("request"), or a complaint summary for the state board ("board") or the FTC ("ftc") */
window.draftFuneralHomeDoc = function draftFuneralHomeDoc(which = "request") {
  const F = FuneralHome, t = F.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "request" ? [`Request for itemized statement and refund: ${t.home || "funeral home"}`, F.requestHtml(caseData, { name })]
    : which === "board" ? [`Funeral board complaint: ${t.home || "funeral home"}`, F.complaintHtml(caseData, { name, to: "board" })]
    : which === "ftc" ? [`FTC report: ${t.home || "funeral home"}`, F.complaintHtml(caseData, { name, to: "ftc" })] : [];
  if (!title) return { error: "Document is request, board or ftc." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderFuneralHome = function renderFuneralHome(wrap) {
  const F = FuneralHome, e = fnhEsc, t = F.read(caseData), T = F.totals(caseData), R = F.refundItems(caseData);
  const opt = (map, v) => `<option value=""${v ? "" : " selected"}>Not sure</option>` + Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const amt = c => (c ? (c / 100).toFixed(2) : "");
  wrap.innerHTML = `
    <div class="fnh-grid">
      <label>Funeral home <input class="field-input" data-fnh="home" value="${e(t.home)}"></label>
      <label>State (two letters) <input class="field-input" maxlength="2" data-fnh="state" value="${e(t.state)}"></label>
      <label>Arrangements for <input class="field-input" data-fnh="deceased" value="${e(t.deceased)}"></label>
      <label>Arranged on <input type="date" class="field-input" data-fnh="arrangedOn" value="${e(t.arrangedOn)}"></label>
      <label>General Price List <select class="field-input" data-fnh="gpl">${opt(F.GPL, t.gpl)}</select></label>
      <label>Written itemized statement <select class="field-input" data-fnh="statement">${opt(F.STATEMENT, t.statement)}</select></label>
    </div>
    <h4>What happened</h4>
    <ul class="fnh-flags">${Object.entries(F.FLAGS).map(([k, f]) => `<li><label><input type="checkbox" data-fnh-flag="${k}"${t.flags[k] ? " checked" : ""}> ${e(f.label)}</label></li>`).join("")}</ul>
    <h4>Charges</h4>
    ${t.items.length ? `<table class="fnh-table"><thead><tr><th>Item or service</th><th>Price list or quote ($)</th><th>Charged ($)</th><th>We chose it</th><th>Cash advance</th><th></th></tr></thead><tbody>${t.items.map(x => `<tr${(!x.wanted && x.charged) || (x.quoted && x.charged > x.quoted) ? ' class="fnh-bad"' : ""}>
      <td data-label="Item or service"><input class="field-input" data-fnh-item="${e(x.id)}" data-field="label" value="${e(x.label)}" aria-label="Item"></td>
      <td data-label="Price list or quote ($)"><input class="field-input" inputmode="decimal" data-fnh-item="${e(x.id)}" data-field="quoted" value="${amt(x.quoted)}" aria-label="${e(x.label)} quoted"></td>
      <td data-label="Charged ($)"><input class="field-input" inputmode="decimal" data-fnh-item="${e(x.id)}" data-field="charged" value="${amt(x.charged)}" aria-label="${e(x.label)} charged"></td>
      <td data-label="We chose it"><input type="checkbox" data-fnh-item="${e(x.id)}" data-field="wanted"${x.wanted ? " checked" : ""} aria-label="${e(x.label)}: we chose it"></td>
      <td data-label="Cash advance"><input type="checkbox" data-fnh-item="${e(x.id)}" data-field="cashAdvance"${x.cashAdvance ? " checked" : ""} aria-label="${e(x.label)}: cash advance"></td>
      <td><button type="button" class="btn btn-sm" data-fnh-remove="${e(x.id)}" aria-label="Remove ${e(x.label)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
    <div class="fnh-add"><input class="field-input" data-new-item="label" placeholder="Embalming, casket, viewing..." aria-label="New item"><input class="field-input" inputmode="decimal" data-new-item="quoted" placeholder="Quoted ($)" aria-label="New item quoted"><input class="field-input" inputmode="decimal" data-new-item="charged" placeholder="Charged ($)" aria-label="New item charged"><label class="fnh-inline"><input type="checkbox" data-new-item="unwanted"> We didn't choose it</label><button type="button" class="btn" data-fnh-add>Add charge</button></div>
    <div class="fnh-grid">
      <label>Fee for a casket bought elsewhere ($) <input class="field-input" inputmode="decimal" data-fnh="handlingFee" value="${amt(t.handlingFee)}"></label>
      <label>Asked them in writing on <input type="date" class="field-input" data-fnh="demandOn" value="${e(t.demandOn)}"></label>
      <label>Refunded on <input type="date" class="field-input" data-fnh="refundedOn" value="${e(t.refundedOn)}"></label>
    </div>
    <h4>Prepaid (preneed) contract</h4>
    <div class="fnh-grid">
      <label>Paid to <input class="field-input" data-fnh-pre="paidTo" value="${e(t.preneed.paidTo)}"></label>
      <label>Amount ($) <input class="field-input" inputmode="decimal" data-fnh-pre="amount" value="${amt(t.preneed.amount)}"></label>
      <label>Paid on <input type="date" class="field-input" data-fnh-pre="paidOn" value="${e(t.preneed.paidOn)}"></label>
      <label>Held in trust or insurance <select class="field-input" data-fnh-pre="trust"><option value="">Not sure</option><option value="yes"${t.preneed.trust === "yes" ? " selected" : ""}>Yes</option><option value="no"${t.preneed.trust === "no" ? " selected" : ""}>No</option></select></label>
    </div>
    <div class="fnh-info"><p>Charged <strong>${e(F.money(T.charged))}</strong> · To ask back <strong>${e(F.money(R.reduce((s, r) => s + r.amount, 0)))}</strong>${R.length ? ` (${e(R.map(r => r.label).join(", "))})` : ""}</p></div>
    <div class="fnh-actions"><button type="button" class="btn btn-primary" data-fnh-doc="request">Draft: request and refund</button><button type="button" class="btn" data-fnh-doc="board">Draft: funeral board complaint</button><button type="button" class="btn" data-fnh-doc="ftc">Draft: FTC report</button></div>
    <div class="fnh-links"><button type="button" class="btn-link" data-fnh-open="board">Licensing board complaint</button><button type="button" class="btn-link" data-fnh-open="small">Small claims</button><button type="button" class="btn-link" data-fnh-open="estate">Small estate</button></div>
    <div class="fnh-warn">${F.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openFuneralHome = async function openFuneralHome() {
  const F = FuneralHome, wrap = document.createElement("div");
  wrap.className = "funeral-home";
  const draw = () => renderFuneralHome(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderFuneralHome(fresh);
    ["fnh-info", "fnh-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.type === "date" || x.type === "checkbox" || x.tagName === "SELECT") return;
    if (x.dataset.fnh && x.dataset.fnh !== "state" && x.dataset.fnh !== "handlingFee") F.set(caseData, { [x.dataset.fnh]: x.value });
    else if (x.dataset.fnhPre === "paidTo") F.set(caseData, { preneed: { paidTo: x.value } });
    else if (x.dataset.fnhItem && x.dataset.field === "label" && x.value.trim()) F.updateItem(caseData, x.dataset.fnhItem, { label: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target, v = x.type === "checkbox" ? x.checked : x.value;
    if (x.dataset.fnh) done(F.set(caseData, { [x.dataset.fnh]: v }), false);
    else if (x.dataset.fnhFlag) done(F.set(caseData, { flags: { [x.dataset.fnhFlag]: v } }), false);
    else if (x.dataset.fnhPre) done(F.set(caseData, { preneed: { [x.dataset.fnhPre]: v } }), false);
    // amounts and checkboxes change which rows are flagged, so redraw for those
    else if (x.dataset.fnhItem) done(F.updateItem(caseData, x.dataset.fnhItem, { [x.dataset.field]: v }), x.dataset.field !== "label");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("fnhAdd" in b.dataset) {
      const f = {}; wrap.querySelectorAll("[data-new-item]").forEach(i => { f[i.dataset.newItem] = i.type === "checkbox" ? i.checked : i.value; });
      done(F.addItem(caseData, { label: f.label, quoted: f.quoted, charged: f.charged, wanted: !f.unwanted }));
    } else if (b.dataset.fnhRemove) done(F.removeItem(caseData, b.dataset.fnhRemove));
    else if (b.dataset.fnhDoc) { const r = draftFuneralHomeDoc(b.dataset.fnhDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.fnhOpen) { wrap.closest("dialog")?.close(); ({ board: () => openBoardComplaint?.(), small: () => openSmallClaims?.(), estate: () => openSmallEstate?.() })[b.dataset.fnhOpen]?.(); }
  });
  await openDialog({ title: "Funeral home charges", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
