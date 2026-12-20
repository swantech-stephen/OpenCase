// Function Module: Read medical bills and EOBs (#1189). Finds bill and Explanation of Benefits pages in the exhibits,
// reads each (the AI model if set up, else the page text), and shows the readings next to the page in Medical bills
// for the person to fix and confirm. Logic in medical-bill-read.js.

/** Exhibit pages that look like a medical bill or an EOB: [{ ex, idx, page, text, kind, cite }] */
window.medicalBillPages = function medicalBillPages() {
  const out = [];
  (CaseDocs.exhibits(caseData) || []).forEach((ex, idx) => (ex.pages || []).forEach((pg, page) => {
    const text = String((pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text)) || "");
    const named = /\b(eob|explanation of benefits|medical bill|hospital bill|itemized)\b/i.test(`${ex.name || ""} ${ex.description || ""}`);
    const kind = MedBillRead.docKind(text);
    if (kind || (named && page === 0)) out.push({ ex, idx, page, text, kind: kind || (/eob|explanation/i.test(`${ex.name || ""} ${ex.description || ""}`) ? "eob" : "bill"), cite: `${ex.id}, Pg ${page + 1}` });
  }));
  return out;
};

/** Reads one exhibit page into a reading; returns { reading, readBy } or { error }. A confirmed reading is kept */
window.readMedicalBillPage = async function readMedicalBillPage(p, { useModel = !!window.aiAvailable, outside = false } = {}) {
  if (!p || !p.ex) return { error: "No such page." };
  const uid = window.journalExhibitUid ? journalExhibitUid(p.ex) : p.ex.uid;
  let got = p.text ? MedBillRead.readText(p.text) : { kind: p.kind, provider: "", account: "", lines: [] }, readBy = p.text ? "text" : "person";
  const img = (p.ex.pages[p.page] || {}).imageBase64;
  const hasImg = /^data:image\//.test(String(img || ""));
  if (useModel && (p.text || hasImg)) {
    try {
      const msgs = MedBillRead.messages(p.text || "(no text layer; read the image)");
      if (hasImg) msgs[1] = { role: "user", content: [{ type: "text", text: msgs[1].content }, { type: "image_url", image_url: { url: img } }] };
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: msgs, temperature: 0, response_format: MedBillRead.SCHEMA }, `Reading ${p.cite}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Medical bill · ${p.cite}`, group: "medical-bills", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = MedBillRead.fromModel(parsed);
      if (m.lines.length) { got = { kind: m.kind || got.kind, provider: m.provider || got.provider, account: m.account || got.account, lines: m.lines }; readBy = "model"; }
    } catch { /* the text reader's result stands */ }
  }
  const r = MedBillRead.addReading(caseData, { exhibitUid: uid, cite: p.cite, page: p.page, readBy, ...got, kind: got.kind || p.kind });
  return r.error ? r : { reading: r.reading, readBy, kept: !!r.kept };
};

/** Reads every bill and EOB page in the exhibits; returns { read, kept } */
window.readMedicalBillsInExhibits = async function readMedicalBillsInExhibits({ useModel = !!window.aiAvailable, outside = false, onProgress } = {}) {
  const pages = medicalBillPages();
  let read = 0, kept = 0, done = 0;
  await Promise.all(pages.map(p => readMedicalBillPage(p, { useModel, outside }).then(r => { if (r.kept) kept++; else if (r.reading) read++; onProgress?.(++done, pages.length); })));
  if (read) saveCaseState();
  return { read, kept, pages: pages.length };
};

/** The readings section of Medical bills: each page's lines next to it, to fix and confirm */
window.renderMedicalBillReadings = function renderMedicalBillReadings() {
  const e = esc, R = MedBillRead, list = R.readings(caseData), m = c => (c == null ? "" : (c / 100).toFixed(2));
  const exFor = r => (CaseDocs.exhibits(caseData) || []).findIndex(x => x.uid && x.uid === r.exhibitUid);
  const open = list.filter(r => !r.confirmed), done = list.filter(r => r.confirmed);
  const cols = r => r.kind === "eob" ? [["billed", "Billed"], ["allowed", "Allowed"], ["insPaid", "Plan paid"], ["owes", "You may owe"]] : [["billed", "Amount"]];
  const card = r => {
    const idx = exFor(r), pg = idx >= 0 ? ((CaseDocs.exhibits(caseData)[idx].pages || [])[r.page] || {}) : {};
    const thumb = /^data:image\//.test(String(pg.imageBase64 || "")) ? `<img class="mbr-thumb" src="${e(pg.imageBase64)}" alt="${e(r.cite)}">` : `<span class="mbr-thumb mbr-thumb-none">No image</span>`;
    const c = cols(r);
    return `<article class="mbr-card" data-mbr="${e(r.id)}">
      <button type="button" class="mbr-view" data-mbr-view="${idx}" data-mbr-page="${r.page}" title="Open the page to check the numbers"${idx < 0 ? " disabled" : ""}>${thumb}<span>${e(r.cite)}</span></button>
      <div class="mbr-body">
        <div class="mb-grid">
          <label>This is <select class="field-input" data-mbr-f="kind">${Object.entries(R.KINDS).map(([k, l]) => `<option value="${k}"${r.kind === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
          <label>Provider <input class="field-input" data-mbr-f="provider" value="${e(r.provider)}" placeholder="Who gave the care"></label>
          <label>${r.kind === "eob" ? "Claim number" : "Account number"} <input class="field-input" data-mbr-f="account" value="${e(r.account)}"></label>
        </div>
        <div class="mb-table-wrap"><table class="mb-lines mbr-lines"><thead><tr><th>Date</th><th>Code</th><th>Description</th>${c.map(([, l]) => `<th>${e(l)}</th>`).join("")}${r.kind === "eob" ? "<th>Remark or denial code</th>" : ""}<th><span class="sr-only">Remove</span></th></tr></thead><tbody>
          ${r.lines.concat([null]).map((l, i) => `<tr${l ? "" : ' class="mbr-new"'}>
            <td><input class="field-input" type="date" data-mbr-cell="${i}:date" value="${e(l ? l.date : "")}" aria-label="Date, line ${i + 1}"></td>
            <td><input class="field-input mbr-code" data-mbr-cell="${i}:code" value="${e(l ? l.code : "")}" aria-label="Code, line ${i + 1}"></td>
            <td><input class="field-input" data-mbr-cell="${i}:description" value="${e(l ? l.description : "")}" placeholder="${l ? "" : "Add a line"}" aria-label="Description, line ${i + 1}"></td>
            ${c.map(([k, lab]) => `<td><input class="field-input mbr-amt" inputmode="decimal" data-mbr-cell="${i}:${k}" value="${e(l ? m(l[k]) : "")}" aria-label="${e(lab)}, line ${i + 1}"></td>`).join("")}
            ${r.kind === "eob" ? `<td><input class="field-input mbr-remark" data-mbr-cell="${i}:remark" value="${e(l ? l.remark || "" : "")}" aria-label="Remark or denial code, line ${i + 1}"></td>` : ""}
            <td>${l ? `<button type="button" class="btn btn-small" data-mbr-del-line="${i}" aria-label="Remove line ${i + 1}">×</button>` : ""}</td></tr>`).join("")}
        </tbody></table></div>
        <div class="mb-actions"><button type="button" class="btn btn-primary" data-mbr-confirm>Confirm</button><button type="button" class="btn btn-small" data-mbr-remove>Remove</button>
          <span class="field-hint">Read by ${r.readBy === "model" ? "the AI model" : r.readBy === "person" ? "you" : "the page text"}. Check each line against the page.</span></div>
      </div>
    </article>`;
  };
  return `<section class="mbr" aria-label="Bills and EOBs in the exhibits">
    <div class="mbr-head"><h3 class="mb-h">Bills and explanations of benefits in your exhibits</h3>
      <button type="button" class="btn" data-mbr-read>Read them</button>
      <label class="btn">Upload bills or EOBs<input type="file" accept="image/*,application/pdf" multiple hidden data-mbr-upload></label>
      <span class="field-hint">${window.aiAvailable ? "Uses your AI model, with the text reader as a backup." : "AI isn't set up, so the page text is read; check the numbers closely."}</span></div>
    ${open.length ? open.map(card).join("") : list.length ? "" : `<p class="field-hint">Upload itemized bills and your insurer's explanations of benefits, then press Read them. Each page's lines appear here to check against the page.</p>`}
    ${done.length ? `<ul class="mbr-done">${done.map(r => `<li>${e(r.cite)}: ${e(R.KINDS[r.kind])}, ${e(r.provider)}, ${r.lines.length} line${r.lines.length === 1 ? "" : "s"} <button type="button" class="btn-link" data-mbr-unconfirm="${e(r.id)}">Undo</button></li>`).join("")}</ul>` : ""}
  </section>`;
};

/** The EOB side of a bill: its lines matched to the EOB's, the checks, and Add to Damages */
window.renderMedicalBillMatch = function renderMedicalBillMatch(bill) {
  const e = esc, R = MedBillRead, M = MedicalBills;
  const mt = R.match(bill), checks = R.checks(bill), denied = R.denials(caseData).filter(d => d.billId === bill.id);
  if (!mt.hasEob && !(bill.lines || []).some(l => l.cite)) return "";
  const v = c => (c == null ? "" : e(M.money(c)));
  return `<section class="mbr-match" aria-label="Bill and EOB side by side">
    ${mt.hasEob ? `<h3 class="mb-h">Bill and explanation of benefits</h3>
    <div class="mb-table-wrap"><table class="mb-lines"><thead><tr><th>Date</th><th>Code</th><th>Description</th><th>Billed</th><th>EOB billed</th><th>Allowed</th><th>Plan paid</th><th>You may owe</th><th>Remark</th></tr></thead><tbody>
      ${mt.pairs.map(p => `<tr class="${p.eob ? "" : "is-flagged"}"><td>${e(p.line.date)}</td><td>${e(p.line.code)}</td><td>${e(p.line.description)}${p.line.cite ? ` <a href="#" data-mbr-ref="${e(p.line.cite)}">${e(p.line.cite)}</a>` : ""}</td><td>${v(p.line.amount)}</td><td>${p.eob ? v(p.eob.billed) : "No match"}</td><td>${p.eob ? v(p.eob.allowed) : ""}</td><td>${p.eob ? v(p.eob.insPaid) : ""}</td><td>${p.eob ? v(p.eob.owes) : ""}</td><td>${p.eob ? e(p.eob.remark || "") : ""}</td></tr>`).join("")}
      ${mt.eobOnly.map(x => `<tr><td>${e(x.date)}</td><td>${e(x.code)}</td><td>${e(x.description)} <span class="field-hint">on the EOB only</span> <a href="#" data-mbr-ref="${e(x.cite)}">${e(x.cite)}</a></td><td></td><td>${v(x.billed)}</td><td>${v(x.allowed)}</td><td>${v(x.insPaid)}</td><td>${v(x.owes)}</td><td>${e(x.remark || "")}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="mb-status">Patient share on the explanations of benefits: <strong>${e(M.money(mt.share))}</strong></p>` : ""}
    ${denied.length ? `<div class="mbr-denied"><h4 class="mb-h">Denied on the explanation of benefits</h4><ul>${denied.map(d => `<li><span>${e(d.date)} ${e(d.code ? `${d.code} ` : "")}${e(d.description)}${d.billed != null ? `, ${e(M.money(d.billed))}` : ""}: <em>${e(d.remark)}</em>${d.cite ? ` <a href="#" data-mbr-ref="${e(d.cite)}">${e(d.cite)}</a>` : ""}</span> <button type="button" class="btn btn-small" data-mbr-appeal="${e(d.eobId)}">Start a health appeal</button></li>`).join("")}</ul>
      <p class="field-hint">A plan's denial can usually be appealed. Starting one fills in the claim, the service and the reason given; you decide whether to send it.</p></div>` : ""}
    ${checks.length ? `<div class="mb-warn">${checks.map(x => `<p>${e(x.text)}</p>`).join("")}</div>` : ""}
    <div class="mb-actions"><label>Add to Damages using <select class="field-input" data-mbr-dmg-use>${mt.hasEob ? `<option value="owes">the patient share where the EOB shows it</option>` : ""}<option value="billed">the amount billed</option></select></label><button type="button" class="btn" data-mbr-dmg>Add to Damages</button></div>
    <p class="field-hint">This lays the documents side by side. What is actually owed is between you, the provider and your plan.</p>
  </section>`;
};
