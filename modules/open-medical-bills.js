// Function Module: Medical bills (#794). Each bill, its itemized lines with flags, the financial assistance window
// and the No Surprises Act dispute, and letters. Logic in medical-bills.js.

const MB_LETTERS = { itemized: ["itemizedRequestHtml", "Itemized bill request"], dispute: ["disputeHtml", "Billing dispute"], assistance: ["assistanceCoverHtml", "Financial assistance application"], surprise: ["surpriseHtml", "Surprise bill letter"], complaint: ["surpriseComplaintHtml", "Surprise bill complaint"] };

/** Drafts a letter for a bill: which is itemized | dispute | assistance. Returns { title } or { error } */
window.draftMedicalBillLetter = function draftMedicalBillLetter(billId, which = "itemized") {
  const bill = MedicalBills.find(caseData, billId);
  if (!bill) return { error: `No bill ${billId}.` };
  const L = MB_LETTERS[which];
  if (!L) return { error: "Letter is itemized, dispute, assistance, surprise or complaint." };
  const ctx = getDocumentContext(), title = `${L[1]}: ${bill.provider}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${MedicalBills[L[0]](bill, { me: ctx.activeParty || "" })}</div>`);
  saveCaseState();
  return { title };
};

window.renderMedicalBills = function renderMedicalBills(wrap, view) {
  const M = MedicalBills, e = esc, list = M.bills(caseData), t = M.totals(caseData);
  if (!view.id || !M.find(caseData, view.id)) view.id = list[0] ? list[0].id : "";
  const b = M.find(caseData, view.id), s = b ? M.status(b) : null;
  const amt = c => (c == null ? "" : (c / 100).toFixed(2));
  const f = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-mb="${k}" value="${e(b[k] == null ? "" : /^(charged|insurancePaid|adjustments|patientBalance|estimate|inNetworkShare)$/.test(k) ? amt(b[k]) : b[k])}" ${attrs}></label>`;
  const box = (k, label) => `<label class="mb-check"><input type="checkbox" data-mb-flag="${k}"${b[k] ? " checked" : ""}> ${e(label)}</label>`;
  const flagged = new Set(s ? s.flags.map(x => x.lineId) : []);
  wrap.innerHTML = `
    <p class="field-hint">Many medical bills have errors, and nonprofit hospitals must offer financial assistance. Ask for the itemized bill, check each line, and keep the dates that matter.</p>
    <p class="mb-total">${t.bills} bill${t.bills === 1 ? "" : "s"} · balance ${e(M.money(t.balance))}${t.flagged ? ` · ${t.flagged} line${t.flagged === 1 ? "" : "s"} to ask about` : ""}</p>
    ${window.MedBillRead ? renderMedicalBillReadings() : ""}
    <div class="mb-tabs" role="tablist">${list.map(x => `<button type="button" role="tab" class="btn btn-small${x.id === view.id ? " is-active" : ""}" aria-selected="${x.id === view.id}" data-mb-pick="${e(x.id)}">${e(x.provider)}</button>`).join("")}</div>
    <div class="mb-grid mb-add">
      <label>New bill from <input class="field-input" data-mb-new="provider" placeholder="Mercy General Hospital"></label>
      <label>Date of service <input type="date" class="field-input" data-mb-new="serviceOn"></label>
      <button type="button" class="btn" data-mb-add>Add bill</button>
    </div>
    ${b ? `
    <h3 class="mb-h">${e(b.provider)}</h3>
    <div class="mb-grid">
      ${f("account", "Account number")}${f("serviceOn", "Date of service", 'type="date"')}${f("dischargeOn", "Discharged", 'type="date"')}${f("firstBillOn", "First bill after discharge", 'type="date"')}
      ${f("charged", "Total charges", 'inputmode="decimal"')}${f("insurancePaid", "Insurance paid", 'inputmode="decimal"')}${f("adjustments", "Adjustments", 'inputmode="decimal"')}${f("patientBalance", "Balance they say you owe", 'inputmode="decimal"')}
      ${f("itemizedRequestedOn", "Itemized bill asked for", 'type="date"')}${f("itemizedReceivedOn", "Itemized bill received", 'type="date"')}
      ${f("estimate", "Good-faith estimate (self-pay)", 'inputmode="decimal"')}${f("faaAppliedOn", "Applied for assistance", 'type="date"')}
      <label>Assistance result <select class="field-input" data-mb="faaResult"><option value="">Not yet</option>${Object.entries(M.RESULTS).map(([k, l]) => `<option value="${k}"${b.faaResult === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${f("disputeSentOn", "Dispute sent", 'type="date"')}
      <label class="mb-wide">Billing address ${`<input class="field-input" data-mb="address" value="${e(b.address || "")}">`}</label>
    </div>
    <div class="mb-flags">${box("nonprofit", "Nonprofit hospital")}${box("selfPay", "Self-pay (no insurance used)")}${box("collections", "Sent to collections")}</div>
    <fieldset class="mb-surprise"><legend>Surprise bill (No Surprises Act)</legend>
      <div class="mb-grid">
        <label>Was this <select class="field-input" data-mb="surprise"><option value="">None of these</option>${Object.entries(M.SURPRISE).map(([k, l]) => `<option value="${k}"${b.surprise === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
        ${b.surprise ? f("inNetworkShare", "Your in-network cost sharing (from the plan's EOB)", 'inputmode="decimal"') : ""}
      </div>
      ${b.surprise === "facility" ? `<div class="mb-flags">${box("ancillary", "Anesthesia, radiology, pathology, lab, assistant surgeon, hospitalist or intensivist")}${box("consent", "I signed a form agreeing to out-of-network prices")}</div>` : ""}
      ${s.surprise ? `<p class="mb-sp-status">${s.surprise.protected ? `<strong>Protected.</strong> You owe ${s.surprise.owe != null ? `<strong>${e(M.money(s.surprise.owe))}</strong>` : "your in-network cost sharing"}${s.surprise.over ? `; the bill is <strong>${e(M.money(s.surprise.over))}</strong> too high` : ""}.` : s.surprise.reason === "consent" ? "The protection may have been given up by the signed form; see below." : "Balance-billing protection needs insurance that covers the care; see the good-faith estimate instead."}</p>` : ""}
    </fieldset>
    <p class="mb-status">Balance <strong>${e(M.money(s.balance))}</strong>${s.lineTotal ? ` · itemized lines ${e(M.money(s.lineTotal))}` : ""}${s.faaDue ? ` · assistance application until <strong>${e(s.faaDue)}</strong>` : ""}${s.nsa ? ` · ${s.nsa.eligible ? `<strong>${e(M.money(s.nsa.over))} over the estimate</strong>${s.nsa.dueOn ? `, dispute by ${e(s.nsa.dueOn)}` : ""}` : `${e(M.money(s.nsa.over))} over the estimate`}` : ""}</p>
    <h3 class="mb-h">Itemized lines</h3>
    <div class="mb-table-wrap"><table class="mb-lines"><thead><tr><th>Date</th><th>Code</th><th>Description</th><th>Qty</th><th>Amount</th><th></th></tr></thead><tbody>
      ${(b.lines || []).map(l => `<tr class="${flagged.has(l.id) ? "is-flagged" : ""}"><td>${e(l.date)}</td><td>${e(l.code)}</td><td>${e(l.description)}${flagged.has(l.id) ? `<div class="mb-why">${s.flags.filter(x => x.lineId === l.id).map(x => e(x.why)).join(" ")}</div>` : ""}</td><td>${l.qty}</td><td>${e(M.money(l.amount))}</td><td><button type="button" class="btn btn-small" data-mb-del-line="${e(l.id)}" aria-label="Remove line ${e(l.id)}">Remove</button></td></tr>`).join("") || `<tr><td colspan="6" class="field-hint">Paste the lines from the itemized bill below.</td></tr>`}
    </tbody></table></div>
    ${window.MedBillRead ? renderMedicalBillMatch(b) : ""}
    <label class="mb-paste">Paste lines (date, code, description, amount; one per line) <textarea class="field-input" rows="3" data-mb-paste placeholder="03/01/2026	85025	CBC with differential	$48.00"></textarea></label>
    <button type="button" class="btn" data-mb-import>Add lines</button>
    <div class="mb-actions">
      <button type="button" class="btn btn-primary" data-mb-letter="itemized">Draft: ask for the itemized bill</button>
      <button type="button" class="btn" data-mb-letter="dispute">Draft: billing dispute</button>
      <button type="button" class="btn" data-mb-letter="assistance">Draft: financial assistance cover letter</button>
      ${s.surprise && s.surprise.protected ? `<button type="button" class="btn" data-mb-letter="surprise">Draft: surprise bill letter</button><button type="button" class="btn" data-mb-letter="complaint">Draft: Help Desk complaint</button>` : ""}
      <button type="button" class="btn btn-small" data-mb-remove>Remove this bill</button>
    </div>` : ""}
    <div class="mb-warn">${M.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <div class="mb-links"><button type="button" class="btn-link" data-mb-open="appeal">Health insurance denial</button><button type="button" class="btn-link" data-mb-open="debt">Debt collection defense</button></div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openMedicalBills = async function openMedicalBills() {
  const wrap = document.createElement("div");
  wrap.className = "medical-bills";
  const view = {};
  const draw = () => renderMedicalBills(wrap, view);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const readingOf = t => t.closest("[data-mbr]")?.dataset.mbr;
  wrap.addEventListener("change", async ev => {
    const t = ev.target;
    if (t.matches("[data-mbr-upload]")) {
      const files = [...t.files];
      if (!files.length) return;
      await handleFiles(files, "exhibits");
      await readMedicalBillsInExhibits();
      return draw();
    }
    if (t.dataset.mbrF) return done(MedBillRead.updateReading(caseData, readingOf(t), { [t.dataset.mbrF]: t.value }));
    if (t.dataset.mbrCell) {
      const [index, field] = t.dataset.mbrCell.split(":");
      const rid = readingOf(t), n = MedBillRead.findReading(caseData, rid)?.lines.length || 0, isNew = Number(index) >= n;
      if (!t.value.trim() && isNew) return;
      const r = MedBillRead.updateReading(caseData, rid, { line: { index: Number(index), field, value: t.value } });
      if (r.error) { notify(r.error, "error"); return draw(); }
      saveCaseState();
      // Redraw only to show the new line's row, so moving between cells keeps the cursor
      if (isNew) { draw(); wrap.querySelector(`[data-mbr="${rid}"] [data-mbr-cell="${index}:${field}"]`)?.focus(); }
      return;
    }
    if (t.dataset.mb) done(MedicalBills.updateBill(caseData, view.id, { [t.dataset.mb]: t.value }));
    else if (t.dataset.mbFlag) done(MedicalBills.updateBill(caseData, view.id, { [t.dataset.mbFlag]: t.checked }));
  });
  wrap.addEventListener("click", async ev => {
    const ref = ev.target.closest("[data-mbr-ref]");
    if (ref) { ev.preventDefault(); return goToExhibitRef(ref.dataset.mbrRef); }
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-mbr-read")) {
      b.disabled = true; b.textContent = "Reading…";
      const r = await readMedicalBillsInExhibits({ onProgress: (d, n) => { b.textContent = `Reading ${d} of ${n}…`; } });
      if (!r.pages) notify("No bill or explanation of benefits pages were found in the exhibits.", "info");
      return draw();
    }
    if (b.dataset.mbrView != null && b.dataset.mbrView !== "-1") return openPageViewer("exhibit", Number(b.dataset.mbrView), Number(b.dataset.mbrPage) || 0, b);
    if (b.hasAttribute("data-mbr-confirm")) {
      const r = MedBillRead.confirm(caseData, readingOf(b));
      if (r.bill) view.id = r.bill.id;
      return done(r);
    }
    if (b.hasAttribute("data-mbr-remove")) { MedBillRead.removeReading(caseData, readingOf(b)); return done(); }
    if (b.dataset.mbrDelLine != null) return done(MedBillRead.updateReading(caseData, readingOf(b), { line: { index: Number(b.dataset.mbrDelLine), remove: true } }));
    if (b.dataset.mbrUnconfirm) return done(MedBillRead.unconfirm(caseData, b.dataset.mbrUnconfirm));
    if (b.hasAttribute("data-mbr-appeal")) {
      const d = MedBillRead.denials(caseData).find(x => x.billId === view.id && x.eobId === b.getAttribute("data-mbr-appeal"));
      if (!d) return;
      const r = await startHealthAppealFromDenial(d);
      if (r && r.error) notify(r.error, "error");
      return;
    }
    if (b.hasAttribute("data-mbr-dmg")) {
      const r = MedBillRead.toDamages(caseData, view.id, { use: wrap.querySelector("[data-mbr-dmg-use]").value });
      if (r.error) return notify(r.error, "error");
      notify(r.added.length ? `Added ${r.added.length} line${r.added.length === 1 ? "" : "s"} to Damages.` : "Those lines are already in Damages.", r.added.length ? "success" : "info");
      return done();
    }
    if (b.dataset.mbPick) { view.id = b.dataset.mbPick; draw(); }
    else if (b.hasAttribute("data-mb-add")) {
      const r = MedicalBills.addBill(caseData, { provider: wrap.querySelector('[data-mb-new="provider"]').value, serviceOn: wrap.querySelector('[data-mb-new="serviceOn"]').value });
      if (r.bill) view.id = r.bill.id;
      done(r);
    } else if (b.hasAttribute("data-mb-import")) {
      const r = MedicalBills.importLines(caseData, view.id, wrap.querySelector("[data-mb-paste]").value);
      if (!r.error && !r.added) return notify("No lines with an amount were found.", "error");
      done(r);
    } else if (b.dataset.mbDelLine) { MedicalBills.removeLine(caseData, view.id, b.dataset.mbDelLine); done(); }
    else if (b.hasAttribute("data-mb-remove")) { if (confirm("Remove this bill and its lines?")) { MedicalBills.removeBill(caseData, view.id); view.id = ""; done(); } }
    else if (b.dataset.mbOpen) { wrap.closest("dialog")?.close(); ({ appeal: () => openHealthAppeal?.(), debt: () => openDebtCollectors?.() })[b.dataset.mbOpen]?.(); }
    else if (b.dataset.mbLetter) {
      const r = draftMedicalBillLetter(view.id, b.dataset.mbLetter);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Medical bills", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
