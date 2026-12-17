// Rule 11 (#522): the self-check of the open draft, and the window for safe-harbor notices about their filings.
// The logic is in rule-eleven.js.
const r11Esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Today as YYYY-MM-DD in local time */
window.rule11Today = function rule11Today() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** Georgia's statute for a Georgia case, Rule 11 otherwise */
window.rule11Law = function rule11Law() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

/** The self-check of a draft (the open one by default) */
window.rule11CheckDraft = function rule11CheckDraft(draftId) {
  if (!draftId && typeof flushActiveDraft === "function") flushActiveDraft();
  const d = (caseData.drafts || []).find(x => x.id === (draftId || activeDraftId)) || (caseData.drafts || [])[0];
  if (!d) return { error: "There is no draft to check." };
  return { draft: d, ...RuleEleven.selfCheck(d.html, { citationCheck: d.citationCheck, law: rule11Law() }) };
};

/** The Rule 11 self-check of the open draft, in a dialog */
window.openRule11SelfCheck = async function openRule11SelfCheck(draftId) {
  const r = rule11CheckDraft(draftId);
  if (r.error) return notify(r.error, "error");
  const box = document.createElement("div");
  box.className = "r11-check";
  const bad = r.items.filter(i => !i.ok);
  const label = { fact: "Fact", request: "Request", law: "Law" };
  box.innerHTML = `<p class="field-hint">${r11Esc(r.duty)}</p>
    <p class="r11-summary"><strong>${r.summary.facts}</strong> factual statement${r.summary.facts === 1 ? "" : "s"}, <strong>${r.summary.uncited}</strong> with no evidence cited; <strong>${r.summary.requests}</strong> request${r.summary.requests === 1 ? "" : "s"} naming no rule. ${r11Esc(r.cases.text)}</p>
    ${bad.length ? `<ol class="r11-items">${bad.map(i => `<li><span class="r11-kind">${label[i.kind]}</span> “${r11Esc(i.text)}”<br><span class="field-hint">${r11Esc(i.fix)}</span></li>`).join("")}</ol>` : `<p>Every factual statement cites support or is marked as on information and belief, and every request names a rule.</p>`}
    <p class="field-hint">A reading aid: it looks for sentences that state facts and for citations next to them. It can miss some and flag others that are fine. This is information, not legal advice.</p>`;
  const actions = [{ label: "Close", value: "close", variant: "primary" }];
  if (!r.cases.ok && r.items.some(i => i.kind === "law")) actions.unshift({ label: "Check citations", value: "cite" });
  const out = await openDialog({ title: `Rule 11 check: ${r.draft.title}`, content: withRuleSourceNote(box), actions });
  if (out === "cite") checkDraftCitations();
  return r;
};

/** Adds a safe-harbor notice for one of their filings */
window.saveRule11Notice = function saveRule11Notice(fields) {
  const out = RuleEleven.add(caseData, { law: rule11Law(), ...fields });
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Records that the letter was served: logs it in Correspondence and calendars the safe-harbor date */
window.markRule11Served = function markRule11Served(id, date, method = "Email") {
  const out = RuleEleven.markServed(caseData, id, { date: date || rule11Today(), method, correspondence: Correspondence });
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** The letter asking them to withdraw, in a new window */
window.printRule11Letter = function printRule11Letter(id) {
  const e = RuleEleven.find(caseData, id);
  if (!e) return notify(`No notice ${id}.`, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the letter.", "error");
  const ctx = getDocumentContext();
  const info = caseData.caseInfo || {};
  const body = RuleEleven.letterHtml(e, { to: ctx.opposingParty || "", from: ctx.activeParty || "", today: rule11Today(), caseName: [info.plaintiff, info.defendant].filter(Boolean).join(" v. "), caseNumber: info.caseNumber || "" });
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Safe-harbor letter ${r11Esc(e.id)}</title><style>
    body { font-family: Georgia, serif; font-size: 12pt; line-height: 1.5; margin: 1in; color: #111; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${body}</body></html>`);
  w.document.close();
};

/** Drafts the motion for sanctions as a captioned draft */
window.draftRule11Motion = function draftRule11Motion(id) {
  const e = RuleEleven.find(caseData, id);
  if (!e) return { error: `No notice ${id}.` };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = e.law === "GA" ? "MOTION FOR ATTORNEY'S FEES AND EXPENSES UNDER O.C.G.A. § 9-15-14" : "MOTION FOR SANCTIONS UNDER RULE 11";
  const html = `<div data-template="rule11-motion" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${RuleEleven.motionBody(e, { filer: ctx.activeParty || ctx.activeRole || "The undersigned", other: ctx.opposingParty || "the other party" })}
    ${chrome.signatureBlock(ctx)}</div>`;
  createDraft("rule11-motion", e.law === "GA" ? "Motion for Fees Under 9-15-14" : "Motion for Rule 11 Sanctions", html);
  e.motionDraft = caseData.drafts[0].id;
  saveCaseState();
  return { draft: caseData.drafts[0] };
};

window.openRule11Notices = function openRule11Notices() {
  const wrap = document.createElement("div");
  wrap.className = "r11";
  const R = RuleEleven;
  const draw = () => {
    const law = R.lawOf(rule11Law());
    const list = R.list(caseData);
    const today = rule11Today();
    wrap.innerHTML = `<p class="field-hint">If the other side files something with no factual or legal basis, you can ask the court for sanctions (${r11Esc(law.cite)}). ${r11Esc(law.safeHarbor)} Courts expect this to be rare; a weak motion can backfire.</p>
      <details class="r11-new"${list.length ? "" : " open"}><summary class="btn">New notice about their filing</summary>
        <div class="r11-form">
          <div class="r11-row"><label>Their filing <input class="field-input" name="filing" placeholder="Defendant's Motion to Dismiss"></label>
          <label>Filed on <input type="date" class="field-input" name="filedOn"></label></div>
          <fieldset class="r11-reasons"><legend>Why it has no basis</legend>${Object.entries(R.REASONS).map(([k, t]) => `<label><input type="checkbox" name="reason" value="${k}"> ${r11Esc(t)}</label>`).join("")}</fieldset>
          <label>Details (what is untrue or unsupported, with your evidence) <textarea class="field-input" name="details" rows="3"></textarea></label>
          <button type="button" class="btn btn-primary r11-add">Add notice</button>
        </div></details>
      <ol class="r11-list">${list.map(e => {
        const after = R.fileAfter(e);
        const state = e.withdrawn ? "Withdrawn or corrected" : e.servedOn ? (after ? (after <= today ? `Safe harbor ended ${after}: the motion can be filed` : `Served ${e.servedOn}; safe harbor ends ${after}`) : `Served ${e.servedOn}`) : "Letter not served yet";
        return `<li class="r11-entry" data-id="${r11Esc(e.id)}"><div><strong>${r11Esc(e.id)}</strong> ${r11Esc(e.filing)} <span class="r11-badge">${r11Esc(state)}</span></div>
          <p class="field-hint">${e.reasons.map(r => r11Esc(R.REASONS[r])).join(" ")}</p>
          <div class="r11-actions"><button type="button" class="btn btn-sm r11-letter">Letter</button>
            ${e.servedOn ? "" : `<button type="button" class="btn btn-sm r11-served">Served today</button>`}
            <button type="button" class="btn btn-sm r11-motion">${e.motionDraft ? "Draft the motion again" : "Draft the motion"}</button>
            <button type="button" class="btn btn-sm r11-withdrawn">${e.withdrawn ? "Not withdrawn" : "They withdrew it"}</button></div></li>`;
      }).join("") || `<li class="muted">No notices yet.</li>`}</ol>
      <p class="field-hint">This is information, not legal advice. Read ${r11Esc(law.cite)} before serving a notice.</p>`;
  };
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const id = b.closest(".r11-entry")?.dataset.id;
    if (b.matches(".r11-add")) {
      const out = saveRule11Notice({ filing: wrap.querySelector("[name=filing]").value, filedOn: wrap.querySelector("[name=filedOn]").value,
        reasons: [...wrap.querySelectorAll("[name=reason]:checked")].map(x => x.value), details: wrap.querySelector("[name=details]").value });
      if (out.error) return notify(out.error, "error");
    } else if (b.matches(".r11-letter")) return printRule11Letter(id);
    else if (b.matches(".r11-served")) {
      const out = markRule11Served(id);
      if (out.error) return notify(out.error, "error");
      notify(out.fileAfter ? `Logged. The safe harbor ends ${out.fileAfter}; it's on the calendar.` : "Logged in Correspondence.", "success");
    } else if (b.matches(".r11-motion")) {
      draftRule11Motion(id);
      wrap.closest("dialog")?.close();
      notify("Drafted the motion. Don't file it before the safe harbor ends.", "success");
      return;
    } else if (b.matches(".r11-withdrawn")) {
      const e = RuleEleven.find(caseData, id);
      RuleEleven.setWithdrawn(caseData, id, !e.withdrawn);
      saveCaseState(); renderAll();
    } else return;
    draw();
  });
  draw();
  openDialog({ title: "Rule 11 and frivolous filings", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
