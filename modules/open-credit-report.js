// Function Module: Credit reports read (#1201), in Credit report errors. Read a credit report exhibit into its accounts
// and inquiries (the AI model if set up, else the text), see where reports from different bureaus disagree, and add an
// account as an item to dispute with the page's words. Logic in credit-report.js.

const creditReportPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** The exhibits that look like credit reports, and the ones already read: [{ ex, idx, report }] */
window.creditReportCandidates = function creditReportCandidates() {
  const all = CaseDocs.exhibits(caseData) || [], reports = CreditReport.list(caseData);
  return all.map((ex, idx) => ({ ex, idx, report: reports.find(r => r.exhibitUid && r.exhibitUid === journalExhibitUid(ex)) || null }))
    .filter(x => x.report || CreditReport.looksLike(creditReportPages(x.ex).slice(0, 3).map(p => p.text).join("\n")));
};

/** Reads one exhibit; returns { report, readBy } or { error } */
window.readCreditReport = async function readCreditReport(exhibit, { useModel = !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = creditReportPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let got = CreditReport.readText(pages), readBy = "text";
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: CreditReport.messages(pages), temperature: 0, response_format: CreditReport.SCHEMA }, `Reading the credit report ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Credit report · ${exhibit.id}`, group: "credit-report", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = CreditReport.fromModel(parsed, pages);
      // The model's reading if it found at least as many accounts; the text reader's field quotes fill in
      if (m.accounts.length && m.accounts.length >= got.accounts.length) {
        got = { bureau: m.bureau || got.bureau, reportDate: m.reportDate || got.reportDate, inquiries: m.inquiries.length ? m.inquiries : got.inquiries,
          accounts: m.accounts.map(a => { const t = got.accounts.find(x => CreditReport.sameAccount(x, a)); return t ? { ...a, quotes: t.quotes } : a; }) };
        readBy = "model";
      }
    } catch { /* the text reader's reading stands */ }
  }
  const r = CreditReport.add(caseData, got, { exhibitUid: journalExhibitUid(exhibit), cite: exhibit.id, readBy });
  if (r.error) return r;
  CaseDocs.addTag(caseData, exhibit, "credit");
  saveCaseState();
  return { report: r.report, readBy };
};

/** Adds a read account as an item to dispute; returns { item } or { error } */
window.addCreditReportDispute = function addCreditReportDispute(reportId, accountId, problem) {
  const it = CreditReport.disputeItem(caseData, reportId, accountId, { problem });
  if (it.error) return it;
  const r = CreditDispute.addItem(caseData, it);
  if (!r.error) saveCaseState();
  return r;
};

const crAdded = a => CreditDispute.read(caseData).items.some(i => i.furnisher === a.creditor && (!a.last4 || i.account === `ending ${a.last4}`));

/** The "Read a credit report" part of Credit report errors */
window.creditReportsHtml = function creditReportsHtml() {
  const e = esc, C = CreditReport, reports = C.list(caseData), all = CaseDocs.exhibits(caseData) || [];
  const cands = creditReportCandidates(), unread = cands.filter(x => !x.report);
  const groups = C.compare(caseData), diffOf = (rid, aid) => (groups.find(g => g.rows.some(x => x.reportId === rid && x.account.id === aid)) || { diffs: [], missing: [] });
  const opts = [...cands.map(x => x.idx), ...all.map((_, i) => i).filter(i => !cands.some(x => x.idx === i))]
    .map(i => `<option value="${i}">${e(all[i].id)}${all[i].name ? ` · ${e(all[i].name)}` : ""}${cands.some(x => x.idx === i && x.report) ? " (read)" : ""}</option>`).join("");
  const exLink = r => { const i = all.findIndex(x => journalExhibitUid(x) === r.exhibitUid); return i >= 0 ? `<button type="button" class="btn-link" data-cr-view="${i}">${e(r.cite || all[i].id)}</button>` : e(r.cite); };
  const row = (r, a) => {
    const d = diffOf(r.id, a.id), added = crAdded(a);
    const meta = [a.type, a.opened && `opened ${a.opened}`, a.balance != null && `balance ${C.money(a.balance)}`, a.status].filter(Boolean).map(e).join(" · ");
    return `<li class="cr-acct-card${d.diffs.length ? " has-diff" : ""}">
      <div class="cr-acct-head"><strong>${e(a.creditor)}</strong>${a.last4 ? ` <span class="cr-acct">ending ${e(a.last4)}</span>` : ""}${a.collection ? ' <span class="cr-tag">collection</span>' : ""}${a.lates ? ` <span class="cr-late">${a.lates} late mark${a.lates === 1 ? "" : "s"}</span>` : ""}</div>
      ${meta ? `<div class="cr-meta">${meta}</div>` : ""}
      <div class="cr-quote">“${e(a.quote)}” ${e(a.cite)}</div>
      ${d.diffs.map(x => `<div class="cr-diff">${e(x.text)}</div>`).join("")}${d.missing.length ? `<div class="field-hint">Not on ${e(d.missing.join(", "))}</div>` : ""}
      <div class="cr-act">${added ? '<span class="cr-added">Added to the wrong items</span>' : `<select class="field-input" data-cr-problem="${e(r.id)}:${e(a.id)}" aria-label="What's wrong with ${e(a.creditor)}">${Object.entries(CreditDispute.PROBLEMS).map(([k, l]) => `<option value="${k}"${k === C.guessProblem(a, d.diffs) ? " selected" : ""}>${e(l)}</option>`).join("")}</select>
        <button type="button" class="btn btn-small" data-cr-dispute="${e(r.id)}:${e(a.id)}">Add as an item to dispute</button>`}</div></li>`;
  };
  const report = r => `<details class="cr-report"${reports.length <= 2 ? " open" : ""}><summary><strong>${e(C.BUREAUS[r.bureau] || "Bureau?")}</strong>${r.reportDate ? ` ${e(r.reportDate)}` : ""} · ${r.accounts.length} account${r.accounts.length === 1 ? "" : "s"} · ${r.inquiries.length} inquir${r.inquiries.length === 1 ? "y" : "ies"} · ${exLink(r)}</summary>
    <div class="cr-tools"><label>Bureau <select class="field-input" data-cr-bureau="${e(r.id)}"><option value="">Not sure</option>${Object.entries(C.BUREAUS).map(([k, l]) => `<option value="${k}"${k === r.bureau ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      <span class="field-hint">Read by ${r.readBy === "model" ? "the AI model" : "the text reader"}. Check each account against the page.</span> <button type="button" class="btn btn-small" data-cr-remove="${e(r.id)}">Remove</button></div>
    <ul class="cr-accts">${r.accounts.map(a => row(r, a)).join("")}</ul>
    ${r.inquiries.length ? `<p class="cr-inq"><strong>Inquiries:</strong> ${r.inquiries.map(i => `${e(i.name)}${i.date ? ` (${e(i.date)})` : ""}`).join("; ")}</p>` : ""}</details>`;
  const ndiff = groups.filter(g => g.diffs.length).length;
  return `<section class="cr-section">
    <h3 class="cd-h">Read a credit report</h3>
    <p class="field-hint">Add your report as an exhibit (one from each bureau if you can), then read it: each account with the report's words, and where the bureaus disagree. Account numbers are kept as their last 4 digits.</p>
    ${all.length ? `<div class="cr-read"><select class="field-input" id="crPick" aria-label="Exhibit to read">${opts}</select> <button type="button" class="btn" data-cr-read>Read it</button>${unread.length > 1 ? ` <button type="button" class="btn" data-cr-read-all>Read all ${unread.length} that look like credit reports</button>` : ""}</div>` : '<p class="field-hint">No exhibits yet.</p>'}
    ${reports.length > 1 ? `<p class="cr-sum">${ndiff ? `<strong>${ndiff} account${ndiff === 1 ? "" : "s"} where the bureaus disagree</strong>, marked below.` : "The bureaus agree on the accounts read."}</p>` : ""}
    ${reports.map(report).join("")}</section>`;
};

/** Handles a click inside the section; true if it was one of its buttons */
window.handleCreditReportClick = async function handleCreditReportClick(b, wrap, draw) {
  const all = CaseDocs.exhibits(caseData) || [];
  if (b.hasAttribute("data-cr-read") || b.hasAttribute("data-cr-read-all")) {
    const idxs = b.hasAttribute("data-cr-read-all") ? creditReportCandidates().filter(x => !x.report).map(x => x.idx) : [Number(wrap.querySelector("#crPick").value)];
    b.disabled = true;
    const rs = await Promise.all(idxs.map(i => readCreditReport(all[i])));
    const ok = rs.filter(r => !r.error), bad = rs.find(r => r.error);
    if (bad && !ok.length) notify(bad.error, "error");
    else notify(`Read ${ok.length} report${ok.length === 1 ? "" : "s"}: ${ok.reduce((s, r) => s + r.report.accounts.length, 0)} accounts. Check them against the pages.`, "success");
    draw(); return true;
  }
  if (b.dataset.crView != null) { openPageViewer("exhibit", Number(b.dataset.crView), 0, b); return true; }
  if (b.dataset.crRemove) { CreditReport.remove(caseData, b.dataset.crRemove); saveCaseState(); draw(); return true; }
  if (b.dataset.crDispute) {
    const [rid, aid] = b.dataset.crDispute.split(":");
    const sel = wrap.querySelector(`[data-cr-problem="${CSS.escape(b.dataset.crDispute)}"]`);
    const r = addCreditReportDispute(rid, aid, sel && sel.value);
    if (r.error) notify(r.error, "error"); else notify("Added to the wrong items, with the report's words as proof.", "success");
    draw(); return true;
  }
  return false;
};
