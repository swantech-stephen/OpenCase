// Function Module: openProceduralHistory (issue #458)
// The case's procedural history, written from its docket, filings, court dates and service log, each step citing
// where it came from. Steps with nothing filed behind them are marked for the person to fill in.
window.proceduralHistoryOpts = function proceduralHistoryOpts(extra = {}) {
  return { labelOf: typeof journalExhibitLabel === "function" ? journalExhibitLabel : () => "", ...extra };
};

window.openProceduralHistory = async function openProceduralHistory() {
  const wrap = document.createElement("div");
  wrap.className = "ph-dialog";
  const steps = ProceduralHistory.steps(caseData, proceduralHistoryOpts());
  const missing = steps.filter(s => s.missing).length;
  const SOURCE = { docket: "Docket", filing: "E-filing", clerk: "Court paper", service: "Service log" };
  wrap.innerHTML = `
    <p class="muted">Built only from the docket, filings you recorded, dates read from court papers, and the service log. Nothing is added that isn't in the case.</p>
    ${steps.length ? `
      ${missing ? `<p class="ph-warn">${missing} step${missing === 1 ? " has" : "s have"} nothing filed behind ${missing === 1 ? "it" : "them"} yet; ${missing === 1 ? "it's" : "they're"} marked for you to fill in.</p>` : ""}
      <ol class="ph-steps">${steps.map(s => `
        <li class="${s.missing ? "is-missing" : ""}">
          <span class="ph-source">${esc(SOURCE[s.source] || "")}</span>
          ${esc(ProceduralHistory.lineOf(s))}
        </li>`).join("")}</ol>
      <div class="ph-actions">
        <button type="button" class="btn btn-sm" data-ph="copy">Copy</button>
        <button type="button" class="btn btn-sm" data-ph="copy-cited">Copy the cited steps only</button>
      </div>` : `<p class="muted">Nothing to build from yet. Link the docket (Docket watch), record filings, read court papers for their dates, or log service.</p>`}`;
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-ph]");
    if (!b) return;
    const text = ProceduralHistory.text(caseData, proceduralHistoryOpts({ includeMissing: b.dataset.ph === "copy" }));
    await navigator.clipboard?.writeText(text).catch(() => {});
    notify("Procedural history copied.", "success");
  });
  await openDialog({ title: "Procedural history", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
