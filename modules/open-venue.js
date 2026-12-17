// Function Module: Move the case (#670). Case → Move the case: where each defendant lives and where the events
// happened, the places the case can be brought, the waiver warning, and a motion to transfer (or change) venue.
window.vnEsc = function vnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.vnLaw = function vnLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the motion; returns { title } or { error } */
window.draftVenueMotion = function draftVenueMotion() {
  const v = Venue.state(caseData);
  if (!v.basis) return { error: "Pick the reason to move the case first." };
  if (!v.proposed) return { error: "Enter where the case should go." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const t = v.basis === "convenience" ? "MOTION TO TRANSFER VENUE" : (vnLaw().toUpperCase() === "US" ? "MOTION TO DISMISS OR TRANSFER FOR IMPROPER VENUE" : "MOTION TO TRANSFER FOR IMPROPER VENUE");
  createDraft("motion-venue", "Motion to transfer venue", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${Venue.motionHtml(caseData, { law: vnLaw(), role: ctx.activeRole || "Plaintiff" })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Motion to transfer venue" };
};

window.renderVenue = function renderVenue(wrap) {
  const v = Venue.state(caseData), law = vnLaw();
  if (!v.defendants.length) v.defendants = Venue.defendantsFrom(caseData);
  const role = (getDocumentContext().activeRole) || "Plaintiff";
  const a = Venue.assess(caseData, { law });
  const verdict = a.currentProper == null ? "" : a.currentProper
    ? `<p class="vn-ok">${vnEsc(v.current)} looks like a proper ${vnEsc(a.unit)}.</p>`
    : `<p class="vn-bad">${vnEsc(v.current || "The current court")} doesn't match any of the places below.</p>`;
  wrap.innerHTML = `
    <p class="field-hint">Is the case in the right place? Venue depends on where the defendants live and where the events happened. A case in the wrong place can be moved, and even a proper one can sometimes be moved for convenience.</p>
    <div class="vn-fields">
      <label>Case is now in (${vnEsc(a.unit)}) <input class="field-input" data-vn="current" value="${vnEsc(v.current || "")}"></label>
      <label>Move it to <input class="field-input" data-vn="proposed" value="${vnEsc(v.proposed || "")}"></label>
      <label>First response filed on <input class="field-input" type="date" data-vn="respondedOn" value="${vnEsc(v.respondedOn || "")}"></label>
      <label>Venue objection raised on <input class="field-input" type="date" data-vn="objectedOn" value="${vnEsc(v.objectedOn || "")}"></label>
    </div>
    <h4>Defendants</h4>
    <table class="vn-defs"><thead><tr><th>Name</th><th>Lives in (or registered office)</th><th>State</th><th>Company</th></tr></thead><tbody>
      ${v.defendants.map((d, i) => `<tr><td><input class="field-input" data-vn-def="${i}" data-k="name" value="${vnEsc(d.name)}" aria-label="Defendant ${i + 1} name"></td>
        <td><input class="field-input" data-vn-def="${i}" data-k="place" value="${vnEsc(d.place)}" aria-label="Where defendant ${i + 1} lives"></td>
        <td><input class="field-input vn-state" data-vn-def="${i}" data-k="state" value="${vnEsc(d.state)}" aria-label="Defendant ${i + 1} state"></td>
        <td><input type="checkbox" data-vn-def="${i}" data-k="corporation"${d.corporation ? " checked" : ""} aria-label="Defendant ${i + 1} is a company"></td></tr>`).join("")}
    </tbody></table>
    <button type="button" class="btn btn-sm" data-vn-adddef>Add defendant</button>
    <label class="vn-block">Where the events happened (one per line) <textarea class="field-input" rows="2" data-vn="events">${vnEsc(v.events.join("\n"))}</textarea></label>
    ${verdict}
    ${a.proper.length ? `<h4>Places the case can be brought</h4><ul class="vn-proper">${a.proper.map(p => `<li><strong>${vnEsc(p.place)}</strong>: ${vnEsc(p.why.join("; "))}</li>`).join("")}</ul>` : ""}
    <fieldset class="vn-basis"><legend>Reason to move it</legend>
      <label><input type="radio" name="vn-basis" value="improper"${v.basis === "improper" ? " checked" : ""}> It's in the wrong place</label>
      <label><input type="radio" name="vn-basis" value="convenience"${v.basis === "convenience" ? " checked" : ""}> Another place is more convenient for witnesses and evidence</label>
    </fieldset>
    ${v.basis === "convenience" ? `<label class="vn-block">Why (one per line: each witness and where they are, where the evidence is) <textarea class="field-input" rows="3" data-vn="reasons">${vnEsc(v.reasons.join("\n"))}</textarea></label>
      <details class="vn-factors"><summary>What courts weigh</summary><ul>${Venue.FACTORS.map(f => `<li>${vnEsc(f)}</li>`).join("")}</ul></details>` : ""}
    ${Venue.warnings(caseData, { law, role }).map(w => `<p class="field-hint vn-warn">${vnEsc(w)}</p>`).join("")}
    <div class="vn-actions"><button type="button" class="btn btn-primary" data-vn-draft>Draft the motion</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openVenue = async function openVenue() {
  const wrap = document.createElement("div");
  wrap.className = "venue";
  const draw = () => renderVenue(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, v = Venue.state(caseData);
    if (t.name === "vn-basis") Venue.set(caseData, { basis: t.value });
    else if (t.dataset.vnDef != null) {
      const d = v.defendants[Number(t.dataset.vnDef)];
      if (!d) return;
      d[t.dataset.k] = t.type === "checkbox" ? t.checked : t.value.trim().slice(0, 200);
    } else if (t.dataset.vn) Venue.set(caseData, { [t.dataset.vn]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-vn-adddef")) {
      Venue.state(caseData).defendants.push({ name: "", place: "", state: "", corporation: false });
      saveCaseState();
      draw();
    } else if (btn.hasAttribute("data-vn-draft")) {
      const out = draftVenueMotion();
      notify(out.error || "Drafted the motion to transfer venue.", out.error ? "error" : "success");
    }
  });
  await openDialog({ title: "Move the case", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
