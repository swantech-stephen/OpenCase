// Function Module: renderRelief
window.renderRelief = function renderRelief() {
  const reliefEl = document.getElementById("reliefSummaryView");
  if (!reliefEl) return;

  // Handles either string array or raw text format
  const currentVal = Array.isArray(caseData.relief)
    ? caseData.relief.join("\n")
    : (caseData.relief || '');

  reliefEl.innerHTML = `
    <div class="section-header">
      <label class="field-label" for="edit-relief-val">What you are asking the court for, one item per line</label>
      <button type="button" class="btn-action" data-requires-ai onclick="generateReliefPackage()">${icon("refresh")} Draft with AI</button>
    </div>
    <textarea id="edit-relief-val" class="field-input" rows="5" placeholder="e.g. Damages of $48,500&#10;Court costs" oninput="saveReliefText()">${esc(currentVal)}</textarea>
    <p class="autosave-hint">Saved automatically. Each line becomes a lettered item in the prayer for relief.</p>
  `;
}
