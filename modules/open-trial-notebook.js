// Function Module: openTrialNotebook, printTrialNotebook, saveTrialNotebookDraft (issue #490)
// The trial notebook dialog: pick the tabs, see what still needs work, print it or keep it as a draft.

const trialNotebookOpts = (only) => ({ only, today: DiscoveryResponse.todayIso(), fmt: d => DiscoveryResponse.formatDate(d) });

window.printTrialNotebook = function printTrialNotebook(only) {
  let host = document.getElementById("trialNotebookPrint");
  if (!host) { host = document.createElement("div"); host.id = "trialNotebookPrint"; document.body.appendChild(host); }
  host.innerHTML = TrialNotebook.html(caseData, trialNotebookOpts(only));
  document.body.classList.add("printing-trial-notebook");
  const done = () => { document.body.classList.remove("printing-trial-notebook"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
};

window.saveTrialNotebookDraft = function saveTrialNotebookDraft(only) {
  const nb = TrialNotebook.build(caseData, trialNotebookOpts(only));
  createDraft("trial-notebook", nb.title, TrialNotebook.html(caseData, { ...trialNotebookOpts(only), built: nb }));
  saveCaseState();
  return nb;
};

window.openTrialNotebook = function openTrialNotebook() {
  const content = document.createElement("div");
  content.className = "trial-notebook";
  const done = openDialog({ title: "Trial notebook", content, actions: [{ label: "Close", value: null }] });
  const chosen = new Set(TrialNotebook.SECTIONS.map(s => s.id));

  const render = () => {
    const nb = TrialNotebook.build(caseData, trialNotebookOpts([...chosen]));
    const gaps = nb.gaps;
    content.innerHTML = `
      <p class="tn-intro">Everything for trial day in one binder, from what's already in the case: the proof for each claim, each witness's outline, the exhibits and their foundation, objections, damages and key dates. Print it, or keep it as a draft to edit.</p>
      <fieldset class="tn-pick"><legend>Tabs</legend>${TrialNotebook.SECTIONS.map(s => `<label><input type="checkbox" data-tn-section="${esc(s.id)}"${chosen.has(s.id) ? " checked" : ""}> ${esc(s.title)}</label>`).join("")}</fieldset>
      ${gaps.length ? `<div class="tn-gaps"><strong>Still to do before trial (${gaps.length})</strong><ul>${gaps.slice(0, 12).map(g => `<li>${esc(g.text)}</li>`).join("")}</ul>${gaps.length > 12 ? `<p>And ${gaps.length - 12} more, listed in the notebook.</p>` : ""}</div>` : `<p class="tn-ok">No gaps found in the proof, witness outlines or exhibit foundations.</p>`}
      <div class="tn-actions">
        <button type="button" class="btn btn-primary" data-tn-print${chosen.size ? "" : " disabled"}>Print the notebook</button>
        <button type="button" class="btn" data-tn-draft${chosen.size ? "" : " disabled"}>Save as a draft</button>
      </div>
      <details class="tn-preview"><summary>Preview (${nb.sections.length} tab${nb.sections.length === 1 ? "" : "s"})</summary>${TrialNotebook.html(caseData, { ...trialNotebookOpts([...chosen]), built: nb })}</details>`;
  };
  render();

  content.addEventListener("change", e => {
    const box = e.target.closest("[data-tn-section]");
    if (!box) return;
    if (box.checked) chosen.add(box.dataset.tnSection); else chosen.delete(box.dataset.tnSection);
    render();
  });
  content.addEventListener("click", e => {
    if (e.target.closest("[data-tn-print]")) return printTrialNotebook([...chosen]);
    if (e.target.closest("[data-tn-draft]")) { saveTrialNotebookDraft([...chosen]); notify("Trial notebook saved as a draft."); }
  });
  return done;
};
