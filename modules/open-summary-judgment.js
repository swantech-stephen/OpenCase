// Function Module: openSummaryJudgment, makeSummaryJudgmentDraft
// Summary judgment from the proof chart (issue #173). The dialog lists the facts the board's admitted and
// supported elements stand on, each with its citations: you tick and edit the ones to use, see the elements
// summary judgment can't reach, and make a draft with the statement of undisputed material facts, the argument
// outline element by element and an appendix of the exhibits cited. The logic is in summary-judgment.js.

window.openSummaryJudgment = async function openSummaryJudgment() {
  const facts = SummaryJudgment.facts(caseData);
  const problems = SummaryJudgment.outline(caseData, facts)
    .flatMap(c => c.elements.filter(e => e.problem && e.status !== "admitted" && e.status !== "supported").map(e => ({ count: c.label, ...e })));
  const hasElements = CaseBoard.boardOf(caseData).elements.length > 0;
  if (!hasElements) {
    notify("Give your claims their elements on the case board first, and connect the evidence that proves them (the Case board button on the toolbar).", "info");
    return;
  }

  const box = document.createElement("div");
  box.className = "sj-dialog";
  box.innerHTML = `
    <p class="muted">Facts behind the elements the proof chart shows as admitted or supported. Tick the ones to state as undisputed and edit their wording; each keeps its citations.</p>
    ${facts.length ? `<ol class="sj-facts">${facts.map((f, i) => `
      <li class="sj-fact">
        <label class="sj-fact-head">
          <input type="checkbox" data-fact="${i}" checked>
          <span class="badge ${f.strength === "admitted" ? "badge-success" : ""}">${f.strength === "admitted" ? "Admitted" : "Supported"}</span>
          <span class="muted">${esc(f.elements.map(e => `${e.count}: ${e.element}`).join("; "))}</span>
        </label>
        <textarea class="field-input" rows="2" data-fact-text="${i}" aria-label="Fact ${i + 1}">${esc(f.text)}</textarea>
        <small class="sj-cites">${esc(f.cites.join("; ") || "No citation: add one before filing")}</small>
      </li>`).join("")}</ol>` : `<p class="panel-hint">No element is admitted or supported yet, so there's nothing to state as undisputed.</p>`}
    ${problems.length ? `<div class="sj-problems">
      <strong>Summary judgment would fail on ${problems.length} element${problems.length === 1 ? "" : "s"}:</strong>
      <ul>${problems.map(p => `<li><strong>${esc(p.count)}:</strong> ${esc(p.text)}: ${esc(p.problem)}</li>`).join("")}</ul>
    </div>` : ""}
  `;
  const choice = await openDialog({
    title: "Summary judgment",
    content: box,
    actions: [{ label: "Cancel", value: "cancel" }, ...(facts.length ? [{ label: "Make draft", value: "draft", variant: "primary" }] : [])]
  });
  if (choice !== "draft") return null;
  const chosen = facts
    .map((f, i) => ({ ...f, text: box.querySelector(`[data-fact-text="${i}"]`).value.trim() || f.text, on: box.querySelector(`[data-fact="${i}"]`).checked }))
    .filter(f => f.on);
  if (!chosen.length) {
    notify("Tick at least one fact.", "info");
    return null;
  }
  return makeSummaryJudgmentDraft(chosen);
};

/** The statement of undisputed material facts, the argument outline and the appendix, as a captioned draft. */
window.makeSummaryJudgmentDraft = function makeSummaryJudgmentDraft(chosen) {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const party = ctx.activeParty || ctx.activeRole || "Plaintiff";
  const title = `${String(ctx.activeRole || "Plaintiff").toUpperCase()}'S STATEMENT OF UNDISPUTED MATERIAL FACTS IN SUPPORT OF MOTION FOR SUMMARY JUDGMENT`;
  const outline = SummaryJudgment.outline(caseData, chosen);
  const appendix = SummaryJudgment.appendix(chosen);
  const note = text => `<p style="background: #fff3bf; padding: 2px 6px;">[Drafting note: ${esc(text)}]</p>`;
  const html = `<div data-template="summary-judgment" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${ProceduralHistory.html(caseData, proceduralHistoryOpts({ esc }))}
    <p style="text-indent: 36pt;">${esc(party)} states that there is no genuine dispute as to the following material facts, each supported by the record cited.</p>
    <ol>${chosen.map(f => `<li style="margin-bottom: 8px;">${esc(f.text)}${f.cites.length ? ` (${esc(f.cites.join("; "))}.)` : ""}</li>`).join("")}</ol>
    <h3 style="text-align: center;">ARGUMENT OUTLINE</h3>
    ${outline.map(c => `
      <p><strong>${esc(c.label)}: ${esc(c.title)}</strong></p>
      ${c.elements.length ? `<ol type="A">${c.elements.map(e => `<li>${esc(e.text)}.${e.factNumbers.length ? ` See SUMF ¶${e.factNumbers.length > 1 ? "¶" : ""} ${e.factNumbers.join(", ")}.` : ""}${e.problem ? note(e.problem) : ""}</li>`).join("")}</ol>` : note("This claim has no elements on the case board.")}
    `).join("")}
    ${appendix.length ? `<h3 style="text-align: center;">APPENDIX OF EXHIBITS CITED</h3><ul>${appendix.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
    ${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}
  </div>`;
  createDraft("summary-judgment", "Statement of Undisputed Material Facts", html);
  return chosen.length;
};
