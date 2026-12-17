// Function Module: Ask the court to stop something now (#642). A motion for a temporary restraining order or a
// preliminary injunction: the four factors from the case, the facts showing harm now, notice and bond, and drafts.
window.erLaw = function erLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };
window.erEsc = function erEsc(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the motion, declaration, proposed order and (without notice) the certification; returns their titles */
window.draftEmergencyRelief = function draftEmergencyRelief() {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const law = erLaw();
  const rec = EmergencyRelief.state(caseData);
  const role = ctx.activeRole || "Plaintiff";
  const other = ctx.opposingRole || "Defendant";
  const name = ctx.activeParty || "";
  const wrap = (type, inner) => `<div data-template="${type}" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${inner}</div>`;
  const doc = (type, docName, title, body, sign) => { createDraft(type, docName, wrap(type, `${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${sign ? chrome.signatureBlock(ctx) + (rec.withoutNotice && rec.kind === "tro" ? "" : chrome.certificateOfService(ctx, title)) : ""}`)); return docName; };
  const tro = rec.kind === "tro";
  const titles = [
    doc("emergency-motion", tro ? "Motion for Temporary Restraining Order" : "Motion for Preliminary Injunction", tro ? "MOTION FOR TEMPORARY RESTRAINING ORDER AND PRELIMINARY INJUNCTION" : "MOTION FOR PRELIMINARY INJUNCTION", EmergencyRelief.motionHtml(caseData, { law, role, other }), true),
    doc("emergency-declaration", law === "GA" ? "Affidavit (Emergency Relief)" : "Declaration (Emergency Relief)", law === "GA" ? "AFFIDAVIT IN SUPPORT OF MOTION" : "DECLARATION IN SUPPORT OF MOTION", EmergencyRelief.declarationHtml(caseData, { law, name }), false)
  ];
  if (tro && rec.withoutNotice) titles.push(doc("emergency-notice-certification", "Certification About Notice", "CERTIFICATION REGARDING NOTICE", EmergencyRelief.certificationHtml(caseData, { law, name, other }), false));
  titles.push(doc("emergency-order", tro ? "Proposed Temporary Restraining Order" : "Proposed Preliminary Injunction", tro ? "[PROPOSED] TEMPORARY RESTRAINING ORDER" : "[PROPOSED] PRELIMINARY INJUNCTION", EmergencyRelief.proposedOrderHtml(caseData, { law, role, other }), false));
  saveCaseState();
  renderAll?.();
  return titles;
};

window.renderEmergencyRelief = function renderEmergencyRelief() {
  const box = document.querySelector("#emergencyReliefBox");
  if (!box) return;
  const e = erEsc;
  const law = erLaw();
  const rec = EmergencyRelief.state(caseData);
  const factors = EmergencyRelief.factors(caseData);
  const facts = EmergencyRelief.harmCandidates(caseData);
  const missing = EmergencyRelief.missing(caseData);
  const ends = EmergencyRelief.expiresOn(caseData, { law });
  const rules = EmergencyRelief.RULES[law];
  const area = (key, label, hint, rows = 3) => `<label class="er-field">${label}<textarea class="field-input" rows="${rows}" data-er="${key}" placeholder="${e(hint)}">${e(rec[key])}</textarea></label>`;
  box.innerHTML = `
    <p class="er-intro">When harm is happening now and can't wait for trial, you can ask the court for a temporary restraining order (fast, short) or a preliminary injunction (after a hearing). The court weighs four things. This fills them from your case and drafts the papers. Information, not legal advice; check the rules for your court (${e(rules.rule)}).</p>
    <fieldset class="er-kind"><legend>What to ask for</legend>${Object.entries(EmergencyRelief.KINDS).map(([id, label]) => `<label><input type="radio" name="er-kind" data-er="kind" value="${id}"${rec.kind === id ? " checked" : ""}> ${e(label)}</label>`).join("")}</fieldset>
    ${area("stop", "What the court should order the other side to stop (or do)", "For example: stop changing the locks on 12 Main St and give me a key; don't move money out of the joint account.", 2)}
    <ul class="er-factors">${factors.map(f => `<li class="er-factor er-${e(f.level)}"><div class="er-factor-head"><strong>${e(f.label)}</strong> <span class="er-level">${{ strong: "Strong", some: "Some support", missing: "Missing" }[f.level]}</span></div><p>${e(f.text)}</p>${f.points.length > 1 || f.id === "merits" && f.points.length ? `<ul class="er-points">${f.points.map(x => `<li>${e(x)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>
    ${area("harm", "The harm happening now, in your words", "What's happening, since when, and why money later won't fix it.", 4)}
    <div class="er-facts"><strong>Facts showing harm now</strong>${facts.length ? `<ul>${facts.map(f => `<li><label><input type="checkbox" data-er-fact="${f.index}"${f.picked ? " checked" : ""}> <span class="er-fact-text">${f.date ? `<span class="er-date">${e(f.date)}</span>` : ""}${e(f.text)}</span></label></li>`).join("")}</ul>` : `<p class="field-hint">No facts in the chronology read like harm happening now. Add them there (with dates), then pick them here.</p>`}</div>
    ${area("balance", "Balance of hardships", "What the order would cost them, compared with the harm to you without it.")}
    ${area("publicInterest", "Public interest", "Why the order is good for the public, or at least doesn't hurt it.")}
    <div class="er-notice">
      <label><input type="checkbox" data-er="withoutNotice"${rec.withoutNotice ? " checked" : ""}${rec.kind === "tro" ? "" : " disabled"}> Ask before the other side is told (${e(rules.notice)})</label>
      ${rec.kind === "tro" && rec.withoutNotice ? `${area("noticeEfforts", "Efforts to tell them", "When and how you tried to reach them, or why you didn't.", 2)}${area("whyNoNotice", "Why the court should act before they're heard", "What would happen before they could be heard.", 2)}` : ""}
    </div>
    <div class="er-dates">
      <label>Security (bond) to offer <input class="field-input" data-er="bond" value="${e(rec.bond)}" placeholder="$ amount, or ask to waive"></label>
      <label>Filed on <input type="date" class="field-input" data-er="filedOn" value="${e(rec.filedOn)}"></label>
      <label>Hearing on <input type="date" class="field-input" data-er="hearingOn" value="${e(rec.hearingOn)}"></label>
      ${rec.kind === "tro" ? `<label>Order entered on <input type="date" class="field-input" data-er="enteredOn" value="${e(rec.enteredOn)}"></label>` : ""}
    </div>
    ${ends ? `<p class="er-ends" role="status">The order ends ${e(DiscoveryResponse.formatDate(ends))} (${rules.troDays} days) unless extended. It's on your deadlines.</p>` : ""}
    ${missing.length ? `<div class="er-missing"><strong>Still needed</strong><ul>${missing.map(t => `<li>${e(t)}</li>`).join("")}</ul></div>` : ""}
    <div class="er-actions"><button type="button" class="btn btn-primary" data-er-draft>Draft the motion, declaration and proposed order</button></div>`;
};

window.openEmergencyRelief = async function openEmergencyRelief() {
  const box = document.createElement("div");
  box.id = "emergencyReliefBox";
  box.className = "emergency-relief";
  const saveText = () => box.querySelectorAll("textarea[data-er]").forEach(t => EmergencyRelief.set(caseData, { [t.dataset.er]: t.value }));
  box.addEventListener("change", ev => {
    const f = ev.target.closest("[data-er-fact]");
    if (f) {
      const picked = [...box.querySelectorAll("[data-er-fact]:checked")].map(x => Number(x.dataset.erFact));
      saveText(); EmergencyRelief.set(caseData, { harmFacts: picked }); saveCaseState(); renderEmergencyRelief(); return;
    }
    const t = ev.target.closest("[data-er]");
    if (!t) return;
    EmergencyRelief.set(caseData, { [t.dataset.er]: t.type === "checkbox" ? t.checked : t.value });
    saveCaseState();
    if (t.tagName !== "TEXTAREA") { saveText(); renderEmergencyRelief(); }
  });
  box.addEventListener("click", ev => {
    if (!ev.target.closest("[data-er-draft]")) return;
    saveText();
    const titles = draftEmergencyRelief();
    notify(`Drafted the ${titles.join(", the ")}. Review them in Drafts before filing.`, "success");
    renderEmergencyRelief();
  });
  const done = openDialog({ title: "Ask the court to stop something now", content: withRuleSourceNote(box), actions: [{ label: "Close", value: "close" }] });
  renderEmergencyRelief();
  await done;
  saveText();
  saveCaseState();
};
