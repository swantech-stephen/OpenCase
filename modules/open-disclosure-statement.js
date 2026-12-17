// Function Module: Disclosure statement (#694). Case → Disclosure statement: who has to file one (business parties, and
// everyone in a diversity case), whether theirs is on file, and the draft of ours.
window.dsEsc = function dsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.dsOpts = function dsOpts() {
  const ctx = getDocumentContext(), info = ctx.info || {};
  const P = DisclosureStatement.splitParties(info.plaintiff || ctx.plaintiff), D = DisclosureStatement.splitParties(info.defendant || ctx.defendant);
  const weDefend = /defend|respond/i.test(ctx.activeRole || "");
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), ours: weDefend ? D : P, theirs: weDefend ? P : D,
    party: [ctx.activeRole, ctx.activeParty].filter(Boolean).join(" ") || "Plaintiff" };
};

/** Drafts our disclosure statement; returns { title } or { error } */
window.draftDisclosureStatement = function draftDisclosureStatement() {
  const o = dsOpts();
  if (!DisclosureStatement.review(caseData, o).federal) return { error: "State courts generally don't use this statement. Check your local rules." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "DISCLOSURE STATEMENT";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  createDraft("notice", "Disclosure statement", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${DisclosureStatement.bodyHtml(caseData, { party: o.party, opts: o })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Disclosure statement" };
};

window.renderDisclosureStatement = function renderDisclosureStatement(wrap) {
  const D = DisclosureStatement, v = D.state(caseData), o = dsOpts(), r = D.review(caseData, o);
  const ent = r.ours.entity;
  wrap.innerHTML = `
    <p class="field-hint">In federal court, businesses (and, in a case based on the parties being from different states, every party) file a short statement saying who owns them or where they're a citizen, so the judge can check for conflicts.</p>
    <label class="ds-check"><input type="checkbox" data-ds="diversity"${v.diversity ? " checked" : ""}> The case is in federal court because the parties are from different states (diversity)</label>
    <div class="ds-fields">
      <label>We are <select class="field-input" data-ds="entity">${Object.entries(D.ENTITIES).map(([k, d]) => `<option value="${k}"${ent === k ? " selected" : ""}>${dsEsc(d)}</option>`).join("")}</select></label>
      <label>Our statement filed on <input type="date" class="field-input" data-ds="filedOn" value="${dsEsc(v.filedOn || "")}"></label>
    </div>
    ${ent !== "individual" && ent !== "government" ? `<div class="ds-fields">
      <label>Parent corporations (one per line) <textarea class="field-input" rows="2" data-ds="parents">${dsEsc(v.parents.join("\n"))}</textarea></label>
      <label>Public companies owning 10% or more <textarea class="field-input" rows="2" data-ds="owners">${dsEsc(v.owners.join("\n"))}</textarea></label></div>` : ""}
    ${v.diversity && ["llc", "partnership", "other"].includes(ent) ? `<label class="ds-block">Members and their state, one per line (Ann Lee, Florida) <textarea class="field-input" rows="3" data-ds="members">${dsEsc(v.members.map(m => `${m.name}, ${m.citizenship}`).join("\n"))}</textarea></label>` : ""}
    ${v.diversity && !["llc", "partnership", "other"].includes(ent) ? `<label class="ds-block">${ent === "individual" ? "State we live in and intend to stay" : "State of incorporation and principal place of business"} <input class="field-input" data-ds="citizenship" value="${dsEsc(v.citizenship || "")}"></label>` : ""}
    ${r.theirs.length ? `<h4>The other side</h4><ul class="ds-theirs">${r.theirs.map((t, i) => `<li><strong>${dsEsc(t.name)}</strong> <span class="muted">${dsEsc(D.ENTITIES[t.entity])}${t.required ? "" : ", not required"}</span>${t.required ? ` <label>Filed on <input type="date" class="field-input" data-ds-their="${i}" value="${dsEsc(t.filedOn)}" aria-label="${dsEsc(t.name)} statement filed on"></label>` : ""}</li>`).join("")}</ul>` : ""}
    ${D.warnings(caseData, o).map(w => `<p class="field-hint ds-warn">${dsEsc(w)}</p>`).join("")}
    ${r.ours.required ? `<div class="ds-actions"><button type="button" class="btn btn-primary" data-ds-draft>Draft our statement</button></div>` : r.federal ? `<p class="field-hint">We don't appear to need one. A person needs one only in a diversity case.</p>` : ""}
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openDisclosureStatement = async function openDisclosureStatement() {
  const wrap = document.createElement("div");
  wrap.className = "disclosure-statement";
  const draw = () => renderDisclosureStatement(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.dsTheir != null) {
      const them = DisclosureStatement.review(caseData, dsOpts()).theirs[Number(t.dataset.dsTheir)];
      if (them) DisclosureStatement.set(caseData, { theirFiled: { name: them.name, on: t.value } });
    } else if (t.dataset.ds) DisclosureStatement.set(caseData, { [t.dataset.ds]: t.type === "checkbox" ? t.checked : t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-ds-draft]")) return;
    const out = draftDisclosureStatement();
    notify(out.error || "Drafted the disclosure statement.", out.error ? "error" : "success");
  });
  await openDialog({ title: "Disclosure statement", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
