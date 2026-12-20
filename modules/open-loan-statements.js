// Function Module: Loan statements (#1213). Read monthly loan or mortgage statements, line them up by month, see what
// doesn't follow from one month to the next, add the payments to Loans and draft a notice of error about the months
// picked. Logic in loan-statements.js; the notice is Mortgage servicer errors' own.

const lsPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** Reads one statement exhibit and keeps it for the loan: { statement } or { error } */
window.readLoanStatement = async function readLoanStatement(exhibit, { loanId = "", useModel = window.readerUseModel ? readerUseModel("loanstatement") : !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = lsPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let reading = LoanStatements.readText(pages), readBy = "text";
  let fromModel = null;
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: LoanStatements.messages(pages), temperature: 0, response_format: LoanStatements.SCHEMA }, `Reading the statement ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Loan statement · ${exhibit.id}`, group: "loan-statements", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      fromModel = LoanStatements.fromModel(parsed, pages);
      const merged = LoanStatements.merge(reading, fromModel);
      if (Object.keys(merged.fields).length > Object.keys(reading.fields).length) { reading = merged; readBy = "model"; }
    } catch { /* the text reader's reading stands */ }
  }
  const money = ["paymentReceived", "principal", "amountDue"].filter(k => reading.fields[k] != null).length;
  if (!money) return { error: `No payment, balance or amount due was found in ${exhibit.id}.` };
  if (!loanId) { const ls = (window.Loans ? Loans.list(caseData) : []).filter(l => !l.paidOff); if (ls.length === 1) loanId = ls[0].id; }
  const out = LoanStatements.add(caseData, reading, { loanId, exhibitUid: journalExhibitUid(exhibit), cite: exhibit.id, readBy });
  if (out && out.statement && window.ToCheck) ToCheck.setAlt(out.statement, fromModel ? ToCheck.disagree("loanstatement", fromModel, reading) : null, "model");
  if (out && out.statement && window.askAgainDisagreements) await askAgainDisagreements({ kind: "loanstatement", recordId: out.statement.id, outside });
  CaseDocs.addTag(caseData, exhibit, "loan-statement");
  saveCaseState();
  return out;
};

/** Adds the picked points to Mortgage servicer errors and drafts the notice of error: { title, letter } or { error } */
window.draftStatementNotice = function draftStatementNotice(loanId, pointIds) {
  const { points } = LoanStatements.lineUp(LoanStatements.list(caseData, loanId));
  const picked = points.filter(p => !pointIds || pointIds.includes(p.id));
  if (!picked.length) return { error: "Pick at least one month to ask about." };
  const loan = (window.Loans ? Loans.list(caseData) : []).find(l => l.id === loanId), t = MortgageServicer.read(caseData);
  if (loan && !t.servicer) MortgageServicer.set(caseData, { servicer: loan.lender || "", loanNumber: t.loanNumber || loan.number || "" });
  const ids = picked.map(p => MortgageServicer.addError(caseData, { kind: p.kind, on: p.on, what: p.what, amount: p.amount / 100 })).filter(r => r.added).map(r => r.added.id);
  const st = LoanStatements.list(caseData, loanId).filter(s => picked.some(p => p.statementId === s.id)).map(s => s.exhibitUid).filter(Boolean);
  MortgageServicer.attachDocs(caseData, st);
  const l = MortgageServicer.addLetter(caseData, { type: "noe", errors: ids });
  if (l.error) return l;
  const d = draftMortgageServicerDoc(l.letter.id);
  return d.error ? d : { title: d.title, letter: l.letter };
};

window.renderLoanStatements = function renderLoanStatements(wrap, ui) {
  const e = esc, S = LoanStatements, all = CaseDocs.exhibits(caseData) || [], loans = window.Loans ? Loans.list(caseData) : [];
  const mine = S.list(caseData).filter(s => (s.loanId || "") === (ui.loanId || ""));
  const kept = new Set(S.list(caseData).map(s => s.exhibitUid));
  const looks = all.map((ex, i) => ({ ex, i })).filter(x => !kept.has(journalExhibitUid(x.ex)) && S.looksLike(lsPages(x.ex).slice(0, 2).map(p => p.text).join("\n")));
  const order = [...looks.map(x => x.i), ...all.map((_, i) => i).filter(i => !looks.some(x => x.i === i))];
  const { rows, points } = S.lineUp(mine);
  const COLS = ["statementDate", "dueDate", "receivedOn", "paymentReceived", "toPrincipal", "toInterest", "toEscrow", "toFees", "unapplied", "principal", "escrowBalance", "lateFee", "pastDue"];
  const flagged = new Set(points.map(p => p.statementId));
  const cell = (s, k) => { const v = s.fields[k], q = s.quotes[k]; return `<td${q ? ` title="${e(`“${q.quote}” ${q.cite}`)}"` : ""}${S.MONEY_F.includes(k) ? ' class="ls-num"' : ""}>${v == null || v === "" ? "" : e(S.show(k, v))}</td>`; };
  if (!ui.picked) ui.picked = new Set(points.map(p => p.id));
  wrap.innerHTML = `
    <p class="field-hint">Read each month's statement, then look across the months. The points below are things to check against your own records, not findings.</p>
    <div class="ls-row"><label>Loan <select class="field-input" data-ls-loan>${loans.map(l => `<option value="${e(l.id)}"${l.id === ui.loanId ? " selected" : ""}>${e(Loans.KINDS[l.kind] || l.kind)}: ${e(l.lender || l.id)}</option>`).join("")}<option value=""${ui.loanId ? "" : " selected"}>Not in Loans</option></select></label>
      <label>Statement <select class="field-input" data-ls-ex>${order.map(i => `<option value="${i}">${e(all[i].id)}${all[i].name || all[i].userDescription ? ` · ${e(all[i].name || all[i].userDescription)}` : ""}${looks.some(x => x.i === i) ? " (looks like one)" : ""}</option>`).join("") || `<option value="">No exhibits yet</option>`}</select></label>
      <button type="button" class="btn" data-ls-read${all.length ? "" : " disabled"}>Read the statement</button>${looks.length > 1 ? `<button type="button" class="btn" data-ls-readall>Read all ${looks.length}</button>` : ""}</div>
    ${rows.length ? `<div class="ls-table-wrap"><table class="ls-table"><thead><tr><th></th>${COLS.map(k => `<th>${e(S.LABELS[k])}</th>`).join("")}</tr></thead><tbody>${rows.map(s => {
      const idx = all.findIndex(x => journalExhibitUid(x) === s.exhibitUid);
      return `<tr class="${flagged.has(s.id) ? "ls-flag" : ""}"><td>${idx >= 0 ? `<button type="button" class="btn-link" data-ls-view="${idx}">${e(all[idx].id)}</button>` : e(s.cite)} <button type="button" class="btn-link ls-x" data-ls-remove="${e(s.id)}" aria-label="Remove ${e(s.cite)}">×</button></td>${COLS.map(k => cell(s, k)).join("")}</tr>`;
    }).join("")}</tbody></table></div>
      <p class="field-hint">Hover a number to see the words it came from, or open the statement.</p>
      <h3 class="ls-h">What doesn't follow</h3>
      ${points.length ? `<ul class="ls-points">${points.map(p => `<li><label><input type="checkbox" data-ls-pick="${e(p.id)}"${ui.picked.has(p.id) ? " checked" : ""}> ${e(p.what)}</label></li>`).join("")}</ul>` : `<p class="ls-ok">Nothing stands out across these months.</p>`}
      <div class="ls-row">${ui.loanId ? `<button type="button" class="btn" data-ls-toloan>Add the payments to Loans</button>` : ""}${points.length ? `<button type="button" class="btn btn-primary" data-ls-notice>Draft a notice of error about the months picked</button>` : ""}</div>`
    : `<p class="field-hint">No statements read for this loan yet.</p>`}`;
};

window.openLoanStatements = async function openLoanStatements(loanId) {
  const wrap = document.createElement("div");
  wrap.className = "loan-statements";
  const ls = window.Loans ? Loans.list(caseData) : [];
  const ui = { loanId: loanId != null ? loanId : (ls.find(l => l.kind === "mortgage" && !l.paidOff) || ls.find(l => !l.paidOff) || {}).id || "" };
  const draw = () => renderLoanStatements(wrap, ui);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.matches("[data-ls-loan]")) { ui.loanId = t.value; ui.picked = null; draw(); }
    if (t.dataset.lsPick) { if (t.checked) ui.picked.add(t.dataset.lsPick); else ui.picked.delete(t.dataset.lsPick); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.lsView) return openPageViewer("exhibit", Number(b.dataset.lsView), 0, b);
    if (b.dataset.lsRemove) { LoanStatements.remove(caseData, b.dataset.lsRemove); ui.picked = null; saveCaseState(); return draw(); }
    if (b.hasAttribute("data-ls-read") || b.hasAttribute("data-ls-readall")) {
      const all = CaseDocs.exhibits(caseData) || [];
      const list = b.hasAttribute("data-ls-readall") ? [...wrap.querySelectorAll("[data-ls-ex] option")].filter(o => /looks like one/.test(o.textContent)).map(o => all[Number(o.value)]) : [all[Number(wrap.querySelector("[data-ls-ex]").value)]];
      b.disabled = true; b.textContent = "Reading…";
      for (const ex of list) { const r = await readLoanStatement(ex, { loanId: ui.loanId }); if (r.error) notify(r.error, "error"); }
      ui.picked = null;
      return draw();
    }
    if (b.hasAttribute("data-ls-toloan")) {
      const r = LoanStatements.toLoan(caseData, ui.loanId);
      if (r.error) return notify(r.error, "error");
      saveCaseState(); renderDeadlines?.();
      return notify(`Added ${r.added} payment${r.added === 1 ? "" : "s"} to Loans; balance ${Loans.money(r.balance)}.`, "success");
    }
    if (b.hasAttribute("data-ls-notice")) {
      const r = draftStatementNotice(ui.loanId, [...ui.picked]);
      if (r.error) return notify(r.error, "error");
      saveCaseState();
      notify(`Drafted "${r.title}". Its deadlines are in Mortgage servicer errors once you enter the date you sent it.`, "success");
    }
  });
  await openDialog({ title: "Loan statements", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
