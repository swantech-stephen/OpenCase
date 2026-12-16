// Function Module: openAltService (issue #554)
// Service another way: log each try to serve and each search for an address, see whether the tries look
// diligent enough to ask, and draft the motion, the declaration of diligence and a proposed order.

/** Runs an AltService change, saves, and returns its result */
window.changeAltService = function changeAltService(fn, ...args) {
  const out = AltService[fn](caseData, ...args);
  if (!out || !out.error) saveCaseState();
  return out;
};

/** Drafts the proposed order, the declaration and the motion (the motion ends up first); returns them */
window.draftAltServiceMotion = function draftAltServiceMotion({ party = "", method = "publication" } = {}) {
  const who = party || AltService.parties(caseData)[0] || "";
  const d = AltService.diligence(caseData, who);
  if (!d.attempts.length) return { error: "Log at least one try to serve first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const o = { party: who, method, filer: ctx.activeParty || ctx.activeRole, role: ctx.activeRole, signer: ctx.activeParty };
  const style = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;";
  const doc = (type, title, heading, body, sign) => createDraft(type, title,
    `<div data-template="${type}" style="${style}">${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${sign ? chrome.signatureBlock(ctx) + chrome.certificateOfService(ctx, title) : ""}</div>`);
  doc("proposed-order", "Proposed Order", "[PROPOSED] ORDER ALLOWING SERVICE BY OTHER MEANS", AltService.proposedOrderBody(caseData, o), false);
  const order = caseData.drafts[0];
  doc("declaration", "Declaration of Diligence", "DECLARATION OF DILIGENT EFFORTS TO SERVE", AltService.declarationBody(caseData, o), false);
  const declaration = caseData.drafts[0];
  doc("motion-alt-service", "Motion for Leave to Serve by Other Means", "MOTION FOR LEAVE TO SERVE BY OTHER MEANS", AltService.motionBody(caseData, o), true);
  saveCaseState();
  return { motion: caseData.drafts[0], declaration, proposedOrder: order, diligence: d };
};

window.openAltService = async function openAltService() {
  const wrap = document.createElement("div");
  wrap.className = "alts";
  const parties = AltService.parties(caseData);
  let party = parties[0] || "";
  const law = AltService.lawFor(caseData);
  const opt = (list, sel) => list.map(x => `<option value="${esc(x.id)}"${x.id === sel ? " selected" : ""}>${esc(x.label)}</option>`).join("");
  const draw = () => {
    const r = AltService.read(caseData);
    const d = AltService.diligence(caseData, party);
    wrap.innerHTML = `
      <div class="alts-row">
        <label>Who you're trying to serve ${parties.length > 1 ? `<select class="field-input" data-party>${parties.map(p => `<option${p === party ? " selected" : ""}>${esc(p)}</option>`).join("")}</select>`
          : `<input class="field-input" data-party-text value="${esc(party)}" placeholder="Their name">`}</label>
        <label>Complaint filed on <input type="date" class="field-input" data-filed value="${esc(r.complaintFiledOn)}"></label>
      </div>
      ${d.served ? `<p class="alts-ok">Service of papers shows ${esc(party)} was served with the complaint. You don't need this unless that service is in question.</p>` : ""}
      ${law ? `<p class="field-hint">${esc(law.deadline)}</p>` : ""}
      <h4>Is it enough to ask the court?</h4>
      <ul class="alts-checks">${d.checks.map(c => `<li class="${c.ok ? "is-ok" : "is-missing"}"><span aria-hidden="true">${c.ok ? "✓" : "○"}</span> ${esc(c.text)}<span class="visually-hidden">${c.ok ? " (done)" : " (not yet)"}</span></li>`).join("")}</ul>
      <p class="alts-verdict">${d.ready ? "These tries look like the kind of diligence courts ask for." : "Not yet: the open items above are what courts usually look for."}</p>
      <h4>Tries to serve (${d.attempts.length})</h4>
      <ul class="alts-list">${d.attempts.map(a => `<li><strong>${esc(a.on)}${a.time ? ` ${esc(a.time)}` : ""}</strong> ${esc(a.where || "(no address)")} · ${esc(a.by || "(who?)")} · ${esc(AltService.resultOf(a.result).label)}${a.note ? ` · ${esc(a.note)}` : ""} <button type="button" class="btn-link" data-remove="${esc(a.id)}" aria-label="Remove the try on ${esc(a.on)}">×</button></li>`).join("") || `<li class="muted">None logged yet.</li>`}</ul>
      <fieldset class="alts-add" data-form="attempt"><legend>Log a try</legend>
        <input type="date" class="field-input" name="on" aria-label="Date">
        <input type="time" class="field-input" name="time" aria-label="Time">
        <input class="field-input" name="where" placeholder="Address" aria-label="Address">
        <input class="field-input" name="by" placeholder="Who tried (server's name)" aria-label="Who tried">
        <select class="field-input" name="result" aria-label="What happened">${opt(AltService.RESULTS, "no-answer")}</select>
        <input class="field-input" name="note" placeholder="Details (optional)" aria-label="Details">
        <button type="button" class="btn btn-sm" data-add="attempt">Add the try</button>
      </fieldset>
      <h4>Searches for an address (${d.searches.length})</h4>
      <ul class="alts-list">${d.searches.map(q => `<li>${q.on ? `<strong>${esc(q.on)}</strong> ` : ""}${esc(q.what)}${q.found ? ` → ${esc(q.found)}` : ""} <button type="button" class="btn-link" data-remove="${esc(q.id)}" aria-label="Remove the search ${esc(q.what)}">×</button></li>`).join("") || `<li class="muted">None logged yet.</li>`}</ul>
      <fieldset class="alts-add" data-form="search"><legend>Log a search</legend>
        <input class="field-input" name="what" placeholder="What you searched (property records, post office, social media…)" aria-label="What you searched">
        <input type="date" class="field-input" name="on" aria-label="Date">
        <input class="field-input" name="found" placeholder="What it showed" aria-label="What it showed">
        <button type="button" class="btn btn-sm" data-add="search">Add the search</button>
      </fieldset>
      <p class="alts-error" role="alert"></p>
      <div class="alts-row alts-draft">
        <label>Ask to serve by <select class="field-input" data-method>${opt(AltService.METHODS, "publication")}</select></label>
        <button type="button" class="btn btn-primary btn-sm" data-draft${d.attempts.length ? "" : " disabled"}>Draft the motion, declaration and order</button>
      </div>
      <p class="field-hint">${esc(AltService.CHECK)}</p>`;
  };
  const error = t => { const el = wrap.querySelector(".alts-error"); if (el) el.textContent = t || ""; };
  wrap.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches("input")) ev.preventDefault(); });
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.matches("[data-party]")) { party = t.value; draw(); }
    if (t.matches("[data-party-text]")) { party = t.value.trim(); draw(); }
    if (t.matches("[data-filed]")) { changeAltService("set", { complaintFiledOn: t.value }); draw(); }
  });
  wrap.addEventListener("click", ev => {
    const rm = ev.target.closest("[data-remove]");
    if (rm) { changeAltService("remove", rm.dataset.remove); draw(); return; }
    const add = ev.target.closest("[data-add]");
    if (add) {
      const box = add.closest("fieldset");
      const f = Object.fromEntries([...box.querySelectorAll("[name]")].map(i => [i.name, i.value]));
      const out = changeAltService(add.dataset.add === "attempt" ? "addAttempt" : "addSearch", { ...f, party });
      if (out && out.error) { error(out.error); return; }
      draw();
      wrap.querySelector(`[data-form="${add.dataset.add}"] [name]`)?.focus();
      return;
    }
    if (ev.target.closest("[data-draft]")) {
      const out = draftAltServiceMotion({ party, method: wrap.querySelector("[data-method]").value });
      if (out.error) { error(out.error); return; }
      ev.target.closest("dialog")?.close("close");
    }
  });
  draw();
  await openDialog({ title: "Serve them another way", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
