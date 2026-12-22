// Function Module: Read pay stubs (#1182). Finds exhibits that look like pay stubs, reads each one's numbers (a model
// when AI is set up, else the text reader), shows them next to the stub's image to check and confirm, lines confirmed
// stubs up by week next to the Work hours clock, and fills Unpaid wages. Logic in pay-stubs.js.

/** The exhibits that look like pay stubs, and those already read: [{ ex, idx, stub }] */
window.payStubCandidates = function payStubCandidates() {
  const all = CaseDocs.exhibits(caseData), stubs = PayStubs.list(caseData);
  return all.map((ex, idx) => ({ ex, idx, stub: (ex.uid && stubs.find(s => s.exhibitUid === ex.uid)) || null }))
    .filter(x => x.stub || /pay\s*stub|paystub|payroll|earnings|pay\s*slip|paycheck/i.test(`${x.ex.id} ${x.ex.name || ""} ${x.ex.title || ""}`) || PayStubs.looksLikeStub(PayStubs.textOf(x.ex)));
};

/** The hours worked by week: the Work hours clock if it has shifts, else the weeks typed in Unpaid wages */
window.payStubWorked = function payStubWorked() {
  const l = window.WorkClock ? WorkClock.log(caseData) : { weeks: [], weekStart: 0 };
  if (l.weeks.length) return { weekStart: l.weekStart, worked: l.weeks.map(w => ({ weekOf: w.weekOf, hours: w.hours })), from: "Work hours clock" };
  const w = (caseData.wageClaim && Array.isArray(caseData.wageClaim.weeks)) ? caseData.wageClaim.weeks : [];
  const start = w.length ? new Date(`${w[0].weekOf}T12:00:00Z`).getUTCDay() : 0;
  return { weekStart: start, worked: w.map(x => ({ weekOf: x.weekOf, hours: x.hours })), from: w.length ? "Unpaid wages" : "" };
};

/** Reads one exhibit's stub; returns { stub, readBy } or { error }. A confirmed stub is left as it is */
window.readPayStub = async function readPayStub(exhibit, { useModel = window.readerUseModel ? readerUseModel("paystub") : !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const uid = window.journalExhibitUid ? journalExhibitUid(exhibit) : exhibit.uid;
  const text = PayStubs.textOf(exhibit);
  const fromText = PayStubs.readText(text);
  let fields = fromText, readBy = "text";
  if (useModel && text) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: PayStubs.messages(text), temperature: 0, response_format: PayStubs.SCHEMA }, `Reading pay stub ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Pay stub · ${exhibit.id}`, group: "pay-stubs", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const got = PayStubs.fromModel(parsed);
      if (Object.keys(got).length) { fields = { ...fromText, ...got }; readBy = "model"; }
    } catch { /* the text reader's result stands */ }
  }
  if (!text && !Object.keys(fields).length) {
    // A scanned stub with no text: add it empty so the person can type what it says
    const r = PayStubs.add(caseData, { exhibitUid: uid, readBy: "person" });
    return r.error ? r : { stub: r.stub, readBy: "person", empty: true };
  }
  const r = PayStubs.add(caseData, { exhibitUid: uid, readBy, ...fields });
  if (!r.error && !r.kept && window.ToCheck) ToCheck.setAlt(r.stub, readBy === "model" ? ToCheck.disagree("paystub", fromText, fields) : null);
  if (!r.error && !r.kept && window.askAgainDisagreements) await askAgainDisagreements({ kind: "paystub", recordId: r.stub.id, outside });
  return r.error ? r : { stub: r.stub, readBy, kept: !!r.kept };
};

window.renderPayStubs = function renderPayStubs(wrap) {
  const e = esc, m = PayStubs.money, cand = payStubCandidates(), work = payStubWorked();
  const rows = PayStubs.compare(caseData, { weekStart: work.weekStart, worked: work.worked });
  const dollars = c => (c == null ? "" : (c / 100).toFixed(2));
  const thumb = ex => { const pg = (ex.pages || [])[0]; return pg && /^data:image\//.test(String(pg.imageBase64 || "")) ? `<img class="ps-thumb" src="${e(pg.imageBase64)}" alt="Page 1 of ${e(ex.id)}">` : `<div class="ps-thumb ps-thumb-none">No image</div>`; };
  const field = (s, k, label, val, type = "text") => `<label>${label}<input class="field-input" ${type === "date" ? 'type="date"' : 'inputmode="decimal"'} data-ps-field="${k}" data-ps-id="${e(s.id)}" value="${e(val)}"${s.status === "confirmed" ? " readonly" : ""}></label>`;
  const card = ({ ex, idx, stub: s }) => `<article class="ps-card${s && s.status === "confirmed" ? " is-confirmed" : ""}" data-ps-uid="${e(ex.uid || "")}">
      <button type="button" class="ps-view" data-ps-view="${idx}" title="Open the stub to check the numbers">${thumb(ex)}<span>${e(ex.id)}${ex.name ? ` · ${e(ex.name)}` : ""}</span></button>
      <div class="ps-body">${s ? `
        <div class="ps-fields">
          ${field(s, "periodStart", "Period from", s.periodStart, "date")}${field(s, "periodEnd", "to", s.periodEnd, "date")}${field(s, "payDate", "Pay date", s.payDate, "date")}
          ${field(s, "hoursRegular", "Regular hours", s.hoursRegular ?? "")}${field(s, "hoursOvertime", "Overtime hours", s.hoursOvertime ?? "")}
          ${field(s, "rate", "Rate", dollars(s.rate))}${field(s, "gross", "Gross pay", dollars(s.gross))}${field(s, "net", "Net pay", dollars(s.net))}
        </div>
        <p class="field-hint">${s.status === "confirmed" ? "✓ Checked against the stub." : `Read by ${s.readBy === "model" ? "the AI model" : s.readBy === "person" ? "you" : "the text reader"}. Compare with the stub, fix anything that's off, then confirm.`}</p>
        <div class="ps-actions">
          <button type="button" class="btn btn-small" data-ps-view="${idx}">View stub</button>
          ${s.status === "confirmed" ? `<button type="button" class="btn btn-small" data-ps-unconfirm="${e(s.id)}">Edit again</button>` : `<button type="button" class="btn btn-small btn-primary" data-ps-confirm="${e(s.id)}">Numbers match the stub</button><button type="button" class="btn btn-small" data-ps-read="${idx}">Read again</button>`}
          <button type="button" class="btn btn-small" data-ps-remove="${e(s.id)}" aria-label="Forget what was read from ${e(ex.id)}">Forget</button>
        </div>` : `<p class="field-hint">Looks like a pay stub; not read yet.</p><div class="ps-actions"><button type="button" class="btn btn-small btn-primary" data-ps-read="${idx}">Read it</button><button type="button" class="btn btn-small" data-ps-view="${idx}">View</button></div>`}
      </div></article>`;
  const unread = cand.filter(x => !x.stub).length;
  wrap.innerHTML = `
    <p class="field-hint">Upload or scan your pay stubs, then read them. Check what was read against each stub before you confirm it. Confirmed stubs are split over the weeks they cover and set next to the hours you worked${work.from ? ` (from ${e(work.from)})` : ""}. This reads the numbers printed on the stubs; it doesn't decide what is owed.</p>
    <div class="ps-top">
      <label class="btn">Add pay stubs<input type="file" accept="image/*,application/pdf" multiple hidden data-ps-upload></label>
      ${unread ? `<button type="button" class="btn btn-primary" data-ps-read-all>Read ${unread} stub${unread === 1 ? "" : "s"}</button>` : ""}
      <span class="field-hint">${window.aiAvailable ? "Uses your AI model, with the text reader as a backup." : "AI isn't set up, so the text reader is used; check the numbers closely."}</span>
    </div>
    <div class="ps-list">${cand.map(card).join("") || `<p class="field-hint">No pay stubs yet. Add the stub images or PDFs; ones already in the case are found by their text.</p>`}</div>
    <h3 class="ps-h">By week</h3>
    ${rows.length ? `<div class="wc-table-wrap"><table class="wc-table ps-table"><thead><tr><th>Week of</th><th>Hours worked</th><th>Hours on stubs</th><th>Paid (gross)</th><th>Rate</th><th>Difference</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.gap > 0.01 ? "is-short" : ""}"><td>${e(r.weekOf)}${r.split ? ' <span class="field-hint" title="This stub covers more than one week; its hours and pay are shared by the days in each">(split)</span>' : ""}</td><td>${r.worked ?? "—"}</td><td>${r.paidHours ?? "—"}</td><td>${r.paid == null ? "—" : e(m(r.paid))}</td><td>${r.rate ? e(m(r.rate)) : "—"}</td><td>${r.gap == null ? "—" : r.gap > 0.01 ? `<strong>${r.gap} more worked</strong>` : r.gap < -0.01 ? `${-r.gap} fewer worked` : "matches"}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="wc-actions"><button type="button" class="btn btn-primary" data-ps-apply${rows.some(r => r.stubs.length) ? "" : " disabled"}>Fill Unpaid wages from confirmed stubs</button></div>` : `<p class="field-hint">Confirm a stub to see it by week.</p>`}`;
};

window.openPayStubs = async function openPayStubs() {
  const wrap = document.createElement("div");
  wrap.className = "pay-stubs";
  const draw = () => renderPayStubs(wrap);
  draw();
  const readMany = async idxs => {
    const all = CaseDocs.exhibits(caseData);
    let ok = 0;
    await Promise.all(idxs.map(async i => { const r = await readPayStub(all[i]); if (!r.error) ok++; }));
    saveCaseState(); draw();
    notify(`Read ${ok} stub${ok === 1 ? "" : "s"}. Check each against its image before confirming.`, "success");
  };
  wrap.addEventListener("change", async ev => {
    const t = ev.target;
    if (t.matches("[data-ps-upload]")) {
      const files = [...t.files];
      if (!files.length) return;
      const before = new Set(CaseDocs.exhibits(caseData));
      await handleFiles(files, "exhibits");
      const all = CaseDocs.exhibits(caseData), idxs = all.map((x, i) => (before.has(x) ? -1 : i)).filter(i => i >= 0);
      if (idxs.length) await readMany(idxs); else draw();
      return;
    }
    if (t.dataset.psField) {
      const r = PayStubs.update(caseData, t.dataset.psId, { [t.dataset.psField]: t.value });
      if (r.error) { notify(r.error, "error"); return; }
      saveCaseState();
    }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.psView != null) openPageViewer("exhibit", Number(b.dataset.psView), 0, b);
    else if (b.dataset.psRead != null) { b.disabled = true; await readMany([Number(b.dataset.psRead)]); }
    else if (b.hasAttribute("data-ps-read-all")) { b.disabled = true; b.textContent = "Reading…"; await readMany(payStubCandidates().filter(x => !x.stub).map(x => x.idx)); }
    else if (b.dataset.psConfirm) { const r = PayStubs.confirm(caseData, b.dataset.psConfirm); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); }
    else if (b.dataset.psUnconfirm) { PayStubs.confirm(caseData, b.dataset.psUnconfirm, false); saveCaseState(); draw(); }
    else if (b.dataset.psRemove) { PayStubs.remove(caseData, b.dataset.psRemove); saveCaseState(); draw(); }
    else if (b.hasAttribute("data-ps-apply")) {
      const w = payStubWorked(), r = PayStubs.apply(caseData, WageClaim, { weekStart: w.weekStart, worked: w.worked });
      if (r.weeks.length) { if (window.syncWageDamages && caseData.wageClaim && caseData.wageClaim.damagesLineId) syncWageDamages(); saveCaseState(); }
      notify(r.weeks.length ? `Unpaid wages now has ${r.weeks.length} week${r.weeks.length === 1 ? "" : "s"} from your stubs.${r.errors.length ? ` ${r.errors[0]}` : ""}` : (r.errors[0] || "No confirmed stubs yet."), r.weeks.length ? "success" : "error");
    }
  });
  await openDialog({ title: "Read pay stubs", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
