// Citation checker (issue #211): checks every citation in the open document against CourtListener, shows what
// was found, flagged or not checked, and stops an export when a citation looks wrong until the user decides.

/** { findings, available, error } for some text; remembers the last result for the same text */
window.runCitationCheck = async function runCitationCheck(text) {
  const hash = CitationCheck.hashText(text);
  if (runCitationCheck.last && runCitationCheck.last.hash === hash) return runCitationCheck.last;
  let lookup = null, error = "";
  if (/\b\d{1,4}\s+[A-Z][\w. ]{0,20}?\s+\d{1,5}\b/.test(text)) {
    try {
      const res = await fetch("/api/citations/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
      lookup = out.results || [];
    } catch (err) { error = err.message; }
  } else lookup = [];
  const result = { hash, findings: CitationCheck.check(text, lookup), available: !!lookup, error, at: new Date().toISOString() };
  if (!error) runCitationCheck.last = result;
  return result;
};

const citationDocText = (container) => (container || document.getElementById("pleadingPaper"))?.innerText || "";

function citationResultsHtml(result) {
  const f = result.findings;
  const head = !f.length ? `<p>No case or statute citations found in this document.</p>`
    : `<p class="muted">${esc(CitationCheck.summarize(f))}.${result.error ? ` Case citations weren't checked: ${esc(result.error)}` : ""}</p>`;
  return `${head}<ul class="citation-findings">${f.map(x => {
    const link = (x.matches[0] && x.matches[0].url) || x.url || "";
    return `<li class="citation-finding is-${esc(x.status)}">
      <span class="citation-status">${esc(x.label)}</span>
      <div><strong>${x.writtenName ? `${esc(x.writtenName)}, ` : ""}${esc(x.citation)}</strong>
      <div class="muted">${esc(x.note || "")}${link ? ` · <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</div></div>
    </li>`;
  }).join("")}</ul>`;
}

/** Toolbar / header button: check and show every citation in the open document */
window.checkDraftCitations = async function checkDraftCitations(container) {
  if (typeof flushActiveDraft === "function") flushActiveDraft();
  notify("Checking citations…", "info");
  const result = await runCitationCheck(citationDocText(container));
  const draft = (caseData.drafts || []).find(d => d.id === activeDraftId);
  if (draft && !result.error) { draft.citationCheck = { hash: result.hash, at: result.at, summary: CitationCheck.summarize(result.findings), flagged: CitationCheck.blocking(result.findings).length }; saveCaseState(); }
  const box = document.createElement("div");
  box.className = "citation-results";
  box.innerHTML = citationResultsHtml(result);
  await openDialog({ title: "Citation check", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
  return result;
};

/** Before an export: true to go ahead. Asks first when a citation wasn't found or doesn't match. */
window.citationExportGate = async function citationExportGate(container) {
  const text = citationDocText(container);
  if (!CitationCheck.hasCitations(text)) return true;
  const result = await runCitationCheck(text);
  const flagged = CitationCheck.blocking(result.findings);
  if (!flagged.length) {
    if (result.error) notify(`Case citations weren't checked: ${result.error}`, "info");
    return true;
  }
  const box = document.createElement("div");
  box.className = "citation-results";
  box.innerHTML = `<p><strong>${flagged.length} citation${flagged.length === 1 ? "" : "s"} may be wrong.</strong> Courts sanction filings that cite cases that don't exist.</p>${citationResultsHtml({ ...result, findings: flagged })}`;
  const choice = await openDialog({ title: "Check these citations first", content: box, actions: [
    { label: "Fix them", value: "fix", variant: "primary" },
    { label: "Export anyway", value: "export" }
  ] });
  return choice === "export";
};
