// Function Module: The rule of witnesses (#740). Trial → Exclude witnesses from the courtroom: who waits outside, who may
// stay and why, the script to invoke it, what to tell our witnesses, a log of violations, and a written request.
window.rwEsc = function rwEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rwOpts = function rwOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" };
};

window.draftRuleOfWitnesses = function draftRuleOfWitnesses() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), heading = "MOTION TO EXCLUDE WITNESSES FROM THE COURTROOM";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const title = "Motion to Exclude Witnesses";
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${RuleOfWitnesses.motionHtml(caseData, rwOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderRuleOfWitnesses = function renderRuleOfWitnesses(wrap) {
  const R = RuleOfWitnesses, e = rwEsc, o = rwOpts(), v = R.state(caseData), g = R.groups(caseData);
  const opts = (map, cur) => Object.entries(map).map(([k, t]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(t)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">Either side can ask the judge to keep witnesses out of the courtroom so they can't hear each other testify (${e(R.rule(o.law))}). Parties, an organization's representative, and someone shown to be essential (often an expert) can stay.</p>
    <div class="rw-row">
      <label>Invoked <select class="field-input" data-rw="invokedBy">${opts(R.BY, v.invokedBy)}</select></label>
      <label>On <input type="date" class="field-input" data-rw="invokedOn" value="${e(v.invokedOn)}"></label>
    </div>
    <p class="rw-sum">${g.excluded.length} excluded · ${g.exempt.length} may stay${g.notTestifying.length ? ` · ${g.notTestifying.length} not testifying` : ""}</p>
    ${v.people.length ? `<div class="rw-people">${v.people.map(p => `<div class="rw-person" data-rw-person="${e(p.id)}">
      <div><strong>${e(p.name)}</strong><span class="field-hint">${e(p.role)}${p.organization ? `, ${e(p.organization)}` : ""}</span></div>
      <select class="field-input" data-rw-p="status" aria-label="Status of ${e(p.name)}">${opts(R.STATUS, p.status)}</select>
      ${R.EXEMPT.has(p.status) && p.status !== "party" ? `<label class="rw-wide">Why they may stay <input class="field-input" data-rw-p="reason" value="${e(p.reason)}" placeholder="${p.status === "essential" ? "e.g. must hear the testimony to give an opinion" : "e.g. store manager, designated by the company"}"></label>` : ""}
      ${p.status === "excluded" ? `<label class="rw-wide rw-told">Told about the rule on <input type="date" class="field-input" data-rw-p="toldOn" value="${e(p.toldOn)}"></label>` : ""}
    </div>`).join("")}</div>` : `<p class="field-hint">Add the trial witnesses in People first.</p>`}
    <h4>Say it in court</h4>
    <pre class="rw-script">${e(R.scriptText(caseData, o))}</pre>
    <h4>What to tell your witnesses</h4>
    <pre class="rw-script">${e(R.instructionText(caseData))}</pre>
    <h4>If a witness breaks the rule</h4>
    ${v.violations.map(x => `<div class="rw-card" data-rw-v="${e(x.id)}">
      <div class="rw-row">
        <label>Who <select class="field-input" data-rw-vf="who"><option value="">—</option>${v.people.map(p => `<option value="${e(p.id)}"${x.who === p.id ? " selected" : ""}>${e(p.name)}</option>`).join("")}</select></label>
        <label>On <input type="date" class="field-input" data-rw-vf="on" value="${e(x.on)}"></label>
      </div>
      <label>What happened <textarea class="field-input" data-rw-vf="what">${e(x.what)}</textarea></label>
      <label>What we did / the ruling <select class="field-input" data-rw-vf="action">${opts(R.ACTIONS, x.action)}</select></label>
      <button type="button" class="btn btn-small" data-rw-remove>Remove</button>
    </div>`).join("")}
    <div class="rw-add"><input class="field-input" data-rw-new placeholder="e.g. Their witness sat in the gallery during the plaintiff's testimony"><button type="button" class="btn btn-small" data-rw-add>Log it</button></div>
    <p class="field-hint">Object right away, outside the jury's hearing; you can ask the court to exclude the testimony, or to tell the jury about the violation.</p>
    <div class="rw-warn">${R.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="rw-actions"><button type="button" class="btn btn-primary" data-rw-draft>Draft the written request</button><button type="button" class="btn btn-small" data-rw-copy>Copy the script</button><button type="button" class="btn btn-small" data-rw-people>Open People</button></div>`;
};

window.openRuleOfWitnesses = async function openRuleOfWitnesses() {
  const wrap = document.createElement("div");
  wrap.className = "rule-of-witnesses";
  const draw = () => renderRuleOfWitnesses(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, row = t.closest("[data-rw-person]"), vio = t.closest("[data-rw-v]");
    if (row && t.dataset.rwP) RuleOfWitnesses.setPerson(caseData, row.dataset.rwPerson, { [t.dataset.rwP]: t.value });
    else if (vio && t.dataset.rwVf) RuleOfWitnesses.editViolation(caseData, vio.dataset.rwV, { [t.dataset.rwVf]: t.value });
    else if (t.dataset.rw) RuleOfWitnesses.set(caseData, { [t.dataset.rw]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-rw-add")) { const r = RuleOfWitnesses.addViolation(caseData, { what: wrap.querySelector("[data-rw-new]").value }); if (r.error) return notify(r.error, "error"); }
    else if (btn.hasAttribute("data-rw-remove")) RuleOfWitnesses.removeViolation(caseData, btn.closest("[data-rw-v]").dataset.rwV);
    else if (btn.hasAttribute("data-rw-draft")) { const r = draftRuleOfWitnesses(); notify(`Drafted: ${r.title}.`, "success"); return; }
    else if (btn.hasAttribute("data-rw-copy")) { navigator.clipboard?.writeText(RuleOfWitnesses.scriptText(caseData, rwOpts())).then(() => notify("Copied the script.", "success"), () => {}); return; }
    else if (btn.hasAttribute("data-rw-people")) { wrap.closest("dialog")?.close(); openPeople(); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Exclude witnesses from the courtroom", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
