// Function Module: openTheirProduction, makeDeficiencyLetter (issue #120)
// Evidence → Their production: log each production the other side sends (date, label, which uploaded exhibits it
// held), see for each of our requests for production what was received and its Bates range, and flag the requests
// that got nothing, only objections or no response. Draft deficiency letter turns the flags into a meet-and-confer
// letter, logged in Correspondence and conferences.
window.openTheirProduction = async function openTheirProduction() {
  const box = document.createElement("div");
  box.className = "their-prod";
  const keyOf = ex => ProductionExport.keyOf(ex);
  const render = () => {
    const exhibits = CaseDocs.exhibits(caseData);
    exhibits.forEach(keyOf);
    const produced = TheirProduction.producedKeys(caseData);
    const rows = TheirProduction.status(caseData);
    const prods = TheirProduction.productions(caseData);
    const flagged = rows.filter(r => r.issue).length;
    const exLabel = key => exhibits.find(e => e.uid === key)?.id || "removed exhibit";
    box.innerHTML = `
      <p class="muted">Upload what they produce as exhibits first, then log it here. Bates numbers are read from the pages, and files named for a request ("RFP 3 - invoices.pdf") are linked to it.</p>
      <fieldset class="their-prod-add">
        <legend>Log a production received</legend>
        <div class="their-prod-fields">
          <label>Received <input type="date" class="field-input" name="date"></label>
          <label>Name <input type="text" class="field-input" name="label" placeholder="Defendant's first production"></label>
        </div>
        <div class="their-prod-picks">${exhibits.length ? exhibits.map(ex => `<label><input type="checkbox" value="${esc(ex.uid)}"> ${esc(ex.id)} <span class="muted">${esc((ex.userDescription || ex.description || "").slice(0, 70))}${produced.has(ex.uid) ? " · already logged" : ""}</span></label>`).join("") : `<span class="muted">No exhibits yet.</span>`}</div>
        <button type="button" class="btn btn-primary" data-act="add">Log production</button>
      </fieldset>
      ${prods.length ? `<ul class="their-prod-log">${prods.map(p => `<li><strong>${esc(p.label)}</strong>${p.date ? ` <span class="muted">received ${esc(DiscoveryResponse.formatDate(p.date))}</span>` : ""}: ${p.keys.map(exLabel).map(esc).join(", ") || "no documents"} <button type="button" class="btn-link" data-remove-prod="${esc(p.id)}">Remove</button></li>`).join("")}</ul>` : ""}
      <h3>Our requests for production${flagged ? ` <span class="their-prod-flag">${flagged} need${flagged === 1 ? "s" : ""} follow-up</span>` : ""}</h3>
      ${rows.length ? `<table class="their-prod-table">
        <thead><tr><th>RFP</th><th>Their response</th><th>Received</th><th></th></tr></thead>
        <tbody>${rows.map(r => `<tr class="${r.issue ? "is-deficient" : ""}">
          <td><strong>${r.number}</strong> ${esc(r.text.length > 90 ? `${r.text.slice(0, 90)}…` : r.text)}</td>
          <td>${esc(PartySide.discoveryStatusLabel("documentRequests", r.status))}${r.response ? `<div class="muted">${esc(r.response.slice(0, 80))}</div>` : ""}</td>
          <td>${r.received.map(d => `<span class="their-prod-doc">${esc(d.label)}${d.bates ? ` <span class="muted">${esc(d.bates)}</span>` : ""} <button type="button" class="btn-link" aria-label="Unlink ${esc(d.label)}" data-unlink="${r.number}" data-key="${esc(d.key)}">×</button></span>`).join("")}
            <select class="field-input their-prod-link" data-link="${r.number}" aria-label="Link a document to RFP ${r.number}"><option value="">Link…</option>${exhibits.filter(e => !r.received.some(d => d.key === e.uid)).map(e => `<option value="${esc(e.uid)}">${esc(e.id)}</option>`).join("")}</select></td>
          <td>${r.issue ? `<span class="their-prod-issue">${esc(r.issue.text)}</span>` : ""}</td>
        </tr>`).join("")}</tbody></table>` : `<p class="muted">No requests for production from our side yet.</p>`}
      <div class="their-prod-actions"><button type="button" class="btn" data-act="letter" ${flagged ? "" : "disabled"}>Draft deficiency letter</button></div>`;
  };
  const changed = () => { saveCaseState(); render(); };

  box.addEventListener("click", ev => {
    const t = ev.target;
    if (t.closest("[data-act=add]")) {
      const keys = [...box.querySelectorAll(".their-prod-picks input:checked")].map(i => i.value);
      if (!keys.length) { notify("Tick the exhibits this production held.", "info"); return; }
      const { linked } = TheirProduction.addProduction(caseData, {
        date: box.querySelector("[name=date]").value, label: box.querySelector("[name=label]").value, keys
      });
      const n = Object.keys(linked).length;
      notify(`Logged ${keys.length} document${keys.length === 1 ? "" : "s"}${n ? `, linked to RFP ${Object.keys(linked).join(", ")} from their names` : ""}.`, "success");
      changed();
    } else if (t.closest("[data-remove-prod]")) {
      TheirProduction.removeProduction(caseData, t.closest("[data-remove-prod]").dataset.removeProd);
      changed();
    } else if (t.closest("[data-unlink]")) {
      const b = t.closest("[data-unlink]");
      TheirProduction.link(caseData, Number(b.dataset.unlink), [], { remove: [b.dataset.key] });
      changed();
    } else if (t.closest("[data-act=letter]")) {
      box.closest("dialog")?.close("letter");
    }
  });
  box.addEventListener("change", ev => {
    const sel = ev.target.closest("[data-link]");
    if (!sel || !sel.value) return;
    TheirProduction.link(caseData, Number(sel.dataset.link), [sel.value]);
    changed();
  });

  render();
  const choice = await openDialog({ title: "Their production", content: box, actions: [{ label: "Close", value: "close" }] });
  renderAll();
  if (choice === "letter") makeDeficiencyLetter();
};

/** A meet-and-confer letter listing each deficient request, logged in Correspondence and conferences */
window.makeDeficiencyLetter = function makeDeficiencyLetter() {
  const rows = TheirProduction.deficiencies(caseData);
  if (!rows.length) { notify("Every one of our requests for production has been answered with documents.", "info"); return 0; }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const georgia = ctx.jurisdiction && ctx.jurisdiction.id === "GA";
  const rule = georgia ? "O.C.G.A. § 9-11-37 and Uniform Superior Court Rule 6.4(B)" : "the rules governing motions to compel discovery";
  const caseNo = caseData.caseInfo?.caseNumber ? `, Civil Action No. ${caseData.caseInfo.caseNumber}` : "";
  const today = DiscoveryResponse.formatDate(DiscoveryResponse.todayIso());
  const html = `<div data-template="deficiency-letter" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">
    <p>${esc(today)}</p>
    <p>Counsel for ${esc(ctx.opposingRole || "the opposing party")}</p>
    <p><strong>Re: ${esc(ctx.plaintiff || "Plaintiff")} v. ${esc(ctx.defendant || "Defendant")}${esc(caseNo)}: deficiencies in the response to our requests for production</strong></p>
    <p>Dear Counsel:</p>
    <p>I write in a good-faith effort to resolve the following deficiencies in your client's response to our requests for production without involving the court.</p>
    ${rows.map(r => `<p><strong>Request for Production No. ${r.number}:</strong> ${esc(r.text)}</p>
      <p style="margin-left: 24pt;">${esc(r.issue.text)}${r.received.length ? ` Documents received so far: ${esc(r.received.map(d => d.bates || d.label).join(", "))}.` : ""}${r.issue.code === "objection" || r.issue.code === "partial" ? " Please withdraw the objection, or state with specificity the grounds for it and whether any responsive documents are being withheld on its basis." : " Please produce all responsive documents."}</p>`).join("")}
    <p>Please provide complete responses and the responsive documents within ten days of this letter, or let me know when you are available to confer about these requests. If we cannot resolve them, we intend to file a motion to compel under ${esc(rule)}, and to ask for the expenses of bringing it.</p>
    <p>Sincerely,</p>
    ${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft("deficiency-letter", "Discovery Deficiency Letter", html);
  // Log it, so the conference certificate for a motion to compel can cite it
  if (window.Correspondence) {
    const numbers = new Set(rows.map(r => r.number));
    const ours = TheirProduction.ourRequests(caseData).filter(r => numbers.has(r.number)).map(r => r.item);
    const keys = Correspondence.requests(caseData).filter(r => ours.includes(r.item)).map(r => r.key);
    Correspondence.add(caseData, {
      date: DiscoveryResponse.todayIso(), type: "sent", method: "Letter", with: "Opposing counsel",
      topic: "Deficiency letter: requests for production",
      summary: `Asked for complete responses to RFP ${[...numbers].join(", ")} within ten days.`, requests: keys
    });
    saveCaseState();
  }
  notify(`Drafted the deficiency letter for ${rows.length} request${rows.length === 1 ? "" : "s"} and logged it in Correspondence and conferences.`, "success");
  return rows.length;
};
