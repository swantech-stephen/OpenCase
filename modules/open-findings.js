// Function Module: openFindings (issue #553)
// Proposed findings of fact and conclusions of law, built from the proof chart. Shows what each claim's
// findings are, what isn't proved yet (left out of the document), and makes the draft.

/** Makes the draft from the case as it is now; returns { draft, findings, conclusions, gaps } */
window.draftFindings = function draftFindings() {
  const r = Findings.build(caseData);
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "PROPOSED FINDINGS OF FACT AND CONCLUSIONS OF LAW";
  const style = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;";
  createDraft("proposed-findings", "Proposed Findings of Fact and Conclusions of Law",
    `<div data-template="proposed-findings" style="${style}">${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${Findings.body(r)}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, "Proposed Findings of Fact and Conclusions of Law")}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], findings: r.findings.length, conclusions: r.conclusions.length, gaps: r.gaps };
};

window.openFindings = async function openFindings() {
  const r = Findings.build(caseData);
  const wrap = document.createElement("div");
  wrap.className = "fnd";
  const advice = g => g.status === "none" ? "Nothing proves this yet. Connect evidence to it on the case board." : "Something cuts against this. Make sure the evidence at trial answers it.";
  wrap.innerHTML = r.empty
    ? `<p class="muted">No claims with elements yet. Open the case board, add the elements of each claim and connect the evidence that proves them; the findings are built from that.</p>
       <button type="button" class="btn btn-sm" data-board>Open the case board</button>`
    : `
      <p class="fnd-sum"><strong>${r.findings.length}</strong> finding${r.findings.length === 1 ? "" : "s"} of fact and <strong>${r.conclusions.length}</strong> conclusion${r.conclusions.length === 1 ? "" : "s"}, each citing the findings that support it.</p>
      ${r.gaps.length ? `<div class="fnd-gaps"><h4>Not proved yet</h4><ul>${r.gaps.map(g => `<li><strong>${esc(g.element)}</strong> <span class="muted">(${esc(g.claim)})</span><br><span class="field-hint">${esc(advice(g))}</span></li>`).join("")}</ul></div>` : `<p class="fnd-ok">Every element of your claims has something proving it.</p>`}
      ${r.skipped.length ? `<p class="field-hint">Left out because they weren't admitted at trial: ${esc(r.skipped.join(", "))}.</p>` : ""}
      <details class="fnd-preview" open><summary>Preview</summary><pre>${esc(Findings.text(r))}</pre></details>
      <p class="field-hint">Some courts ask for these after a bench trial or a hearing; check your judge's order or rules for when and how. Fill in the highlighted parts and check every finding against the record. This is information, not legal advice.</p>`;
  wrap.addEventListener("click", ev => {
    if (ev.target.closest("[data-board]")) { ev.target.closest("dialog")?.close("close"); openCaseBoard(); }
  });
  const choice = await openDialog({
    title: "Proposed findings and conclusions", content: wrap,
    actions: r.empty ? [{ label: "Close", value: "close", variant: "primary" }]
      : [{ label: "Close", value: "close" }, { label: "Create the draft", value: "draft", variant: "primary" }]
  });
  if (choice === "draft") draftFindings();   // createDraft opens it
};
