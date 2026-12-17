// Function Module: Ask to set aside a default against us (#643). The ways to open it with the time left on each,
// what the motion still needs, and drafts of the motion, the sworn statement and a proposed order.
// Logic is in set-aside-default.js.

window.sadLaw = function sadLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || "US"; };

/** Drafts the motion, the sworn statement and the proposed order; returns their titles */
window.draftSetAsideDefault = function draftSetAsideDefault(pathId = "") {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const law = sadLaw();
  const rec = SetAsideDefault.state(caseData);
  const role = ctx.activeRole || "Defendant";
  const other = ctx.opposingRole || "Plaintiff";
  const wrap = (type, inner) => `<div data-template="${type}" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${inner}</div>`;
  const doc = (type, name, title, body, sign = true) => createDraft(type, name, wrap(type, `${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${sign ? chrome.signatureBlock(ctx) + chrome.certificateOfService(ctx, title) : ""}`));
  const judgment = !!rec.judgmentOn;
  const motionTitle = judgment ? "MOTION TO SET ASIDE DEFAULT JUDGMENT" : "MOTION TO OPEN DEFAULT";
  const sworn = law === "GA" ? "AFFIDAVIT IN SUPPORT OF MOTION" : "DECLARATION IN SUPPORT OF MOTION";
  doc("set-aside-default", judgment ? "Motion to Set Aside Default Judgment" : "Motion to Open Default", motionTitle, SetAsideDefault.motionHtml(caseData, { law, role, other, path: pathId }));
  doc("set-aside-default-affidavit", law === "GA" ? "Affidavit (Default)" : "Declaration (Default)", sworn, SetAsideDefault.affidavitHtml(caseData, { law, name: ctx.activeParty || "[Your name]" }), false);
  doc("set-aside-default-order", "Proposed Order (Default)", "[PROPOSED] ORDER", SetAsideDefault.proposedOrderHtml(caseData, { role }), false);
  saveCaseState();
  return [judgment ? "Motion to Set Aside Default Judgment" : "Motion to Open Default", law === "GA" ? "Affidavit (Default)" : "Declaration (Default)", "Proposed Order (Default)"];
};

window.renderSetAsideDefault = function renderSetAsideDefault() {
  const box = document.querySelector("#setAsideDefaultBox");
  if (!box) return;
  const law = sadLaw();
  const rec = SetAsideDefault.state(caseData);
  const found = SetAsideDefault.detect(caseData);
  const paths = SetAsideDefault.paths(caseData, { law });
  const left = p => p.due ? (p.daysLeft < 0 ? `The time for this ended ${DiscoveryResponse.formatDate(p.due)}.` : `${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} left (by ${DiscoveryResponse.formatDate(p.due)}).`) : "No fixed deadline, but move promptly: delay counts against you.";
  box.innerHTML = `
    <p class="sad-intro">If your answer wasn't filed in time, the court can enter a default against you. Courts can open a default, but the time to ask is short. This shows the ways, the time left on each, and drafts the papers. Information, not legal advice; check the rules for your court.</p>
    ${found.inDefault && !rec.defaultOn ? `<p class="sad-found" role="status">Your answer was due ${esc(DiscoveryResponse.formatDate(found.answerDue))} and no answer is on record. <button type="button" class="btn btn-small" data-sad-use="${esc(found.defaultOn)}">Use ${esc(DiscoveryResponse.formatDate(found.defaultOn))} as the day of default</button></p>` : ""}
    <div class="sad-dates">
      <label>Day of default <input type="date" class="field-input" data-sad="defaultOn" value="${esc(rec.defaultOn)}"></label>
      <label>Default judgment entered <input type="date" class="field-input" data-sad="judgmentOn" value="${esc(rec.judgmentOn)}"></label>
    </div>
    <ul class="sad-paths">${paths.map(p => `<li class="sad-path${p.open ? "" : " is-closed"}"><div class="sad-path-head"><strong>${esc(p.label)}</strong> <span class="sad-cite">${esc(p.cite)}</span></div>
      <div class="sad-left${p.daysLeft != null && p.daysLeft <= 7 && p.open ? " is-urgent" : ""}">${esc(left(p))}</div>
      <p>${esc(p.text)}</p>
      ${(m => m.length ? `<ul class="sad-missing">${m.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "")(SetAsideDefault.missing(caseData, p.id, { law }))}</li>`).join("")}</ul>
    <label class="sad-field">Why the answer wasn't filed on time (goes in your sworn statement)
      <textarea class="field-input" rows="4" data-sad="why" placeholder="What happened, with dates. For example: when you were served, what you did, what got in the way.">${esc(rec.why)}</textarea></label>
    <label class="sad-field">Your defense on the merits
      <textarea class="field-input" rows="4" data-sad="defense" placeholder="The facts that, if proved, would defeat the claim.">${esc(rec.defense)}</textarea></label>
    <div class="sad-checks">
      ${law === "GA" ? `<label><input type="checkbox" data-sad="readyForTrial"${rec.readyForTrial ? " checked" : ""}> I'm ready to proceed with trial</label>` : ""}
      ${paths.some(p => p.id === "right") ? `<label><input type="checkbox" data-sad="costsPaid"${rec.costsPaid ? " checked" : ""}> I paid the court costs</label>` : ""}
      <label>Filed on <input type="date" class="field-input" data-sad="filedOn" value="${esc(rec.filedOn)}"></label>
    </div>
    <div class="sad-actions"><button type="button" class="btn btn-primary" data-sad-draft>Draft the motion, sworn statement and proposed order</button></div>`;
};

window.openSetAsideDefault = async function openSetAsideDefault() {
  const box = document.createElement("div");
  box.id = "setAsideDefaultBox";
  box.className = "set-aside-default";
  box.addEventListener("change", ev => {
    const t = ev.target.closest("[data-sad]");
    if (!t) return;
    SetAsideDefault.set(caseData, { [t.dataset.sad]: t.type === "checkbox" ? t.checked : t.value });
    saveCaseState();
    if (t.tagName !== "TEXTAREA") renderSetAsideDefault();
  });
  box.addEventListener("click", ev => {
    const use = ev.target.closest("[data-sad-use]");
    if (use) { SetAsideDefault.set(caseData, { defaultOn: use.dataset.sadUse }); saveCaseState(); renderSetAsideDefault(); return; }
    if (ev.target.closest("[data-sad-draft]")) {
      box.querySelectorAll("textarea[data-sad]").forEach(t => SetAsideDefault.set(caseData, { [t.dataset.sad]: t.value }));
      const titles = draftSetAsideDefault();
      notify(`Drafted the ${titles.join(", the ")}. Review them in Drafts before filing.`, "success");
      renderSetAsideDefault();
    }
  });
  const done = openDialog({ title: "Ask to set aside the default", content: box, actions: [{ label: "Close", value: "close" }] });
  renderSetAsideDefault();
  await done;
  box.querySelectorAll("textarea[data-sad]").forEach(t => SetAsideDefault.set(caseData, { [t.dataset.sad]: t.value }));
  saveCaseState();
};
