// Function Module: Objections to the jury charge (#735). Trial → Objections to the jury charge: what the court did with
// each of our requests to charge, the court's wording checked against our elements, objections to its own charges,
// a checklist for the charge conference, a script, and the written objections to file.
window.ioEsc = function ioEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ioOpts = function ioOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" };
};

window.draftInstructionObjections = function draftInstructionObjections() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), heading = "OBJECTIONS TO THE JURY CHARGE AND REFUSED REQUESTS TO CHARGE";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const title = "Objections to the Jury Charge";
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${InstructionObjections.objectionsHtml(caseData, ioOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderInstructionObjections = function renderInstructionObjections(wrap) {
  const I = InstructionObjections, e = ioEsc, o = ioOpts(), R = I.rule(o.law), v = I.state(caseData), rows = I.review(caseData, o);
  const byRef = new Map(rows.map(r => [r.ref, r]));
  const chip = r => `<span class="io-chip io-${e(r.status)}">${e(I.STATUS[r.status])}</span>`;
  const opts = (map, cur) => Object.entries(map).map(([k, t]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(t)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">To complain on appeal about the jury charge, you must object on the record ${e(R.when)} and say what's wrong and why (${e(R.cite)}). Record what the court did with each of your requests, paste in the court's wording to check it against your elements, and add objections to the court's own charges.</p>
    <div class="io-row">
      <label>Charge conference <input type="date" class="field-input" data-io="conferenceOn" value="${e(v.conferenceOn)}"></label>
      <label>Jury charged on <input type="date" class="field-input" data-io="chargedOn" value="${e(v.chargedOn)}"></label>
    </div>
    <h4>Checklist</h4>
    <ul class="io-check">${I.checklist(caseData, o).map(c => `<li class="${c.done ? "io-done" : ""}">${c.done ? "✓" : "○"} ${e(c.text)}</li>`).join("")}</ul>
    <h4>Our requests to charge</h4>
    ${v.requests.length ? v.requests.map(q => { const r = byRef.get(`request:${q.no}`); return `<div class="io-card" data-io-req="${q.no}">
      <div class="io-head"><strong>No. ${q.no}: ${e(q.title)}</strong>${chip(r)}</div>
      <label>What the court did <select class="field-input" data-io-r="status">${opts(I.REQUEST_STATUS, q.status)}</select></label>
      <label>The court's wording (paste it to check it) <textarea class="field-input" data-io-r="courtText" placeholder="The charge as the court will read it">${e(q.courtText)}</textarea></label>
      ${r.flags.length ? `<ul class="io-flags">${r.flags.map(f => `<li>${e(f)}</li>`).join("")}</ul>` : ""}
      <label>Your objection: what's wrong and what it should say <textarea class="field-input" data-io-r="grounds">${e(q.grounds)}</textarea></label>
      <label>Stated on the record on <input type="date" class="field-input" data-io-r="raisedOn" value="${e(q.raisedOn)}"></label>
      <p class="field-hint">${e(r.advice)}</p>
    </div>`; }).join("") : `<p class="field-hint">Add the claims (counts) first: requests to charge are made one per claim.</p>`}
    <h4>Objections to the court's charges</h4>
    ${v.objections.map(x => { const r = byRef.get(`objection:${x.id}`); return `<div class="io-card" data-io-obj="${e(x.id)}">
      <div class="io-head"><input class="field-input" data-io-o="charge" value="${e(x.charge)}">${chip(r)}</div>
      <div class="io-row">
        <label>Problem <select class="field-input" data-io-o="problem">${opts(I.PROBLEMS, x.problem)}</select></label>
        <label>Ruling <select class="field-input" data-io-o="ruling">${opts(I.RULINGS, x.ruling)}</select></label>
      </div>
      <label>Ground: what's wrong and what it should say <textarea class="field-input" data-io-o="grounds">${e(x.grounds)}</textarea></label>
      <div class="io-row">
        <label>Authority <input class="field-input" data-io-o="cite" value="${e(x.cite)}" placeholder="e.g. pattern charge, statute, case"></label>
        <label>Stated on the record on <input type="date" class="field-input" data-io-o="raisedOn" value="${e(x.raisedOn)}"></label>
      </div>
      <p class="field-hint">${e(r.advice)}</p>
      <button type="button" class="btn btn-small" data-io-remove>Remove</button>
    </div>`; }).join("")}
    <div class="io-add"><input class="field-input" data-io-new placeholder="Which charge, e.g. the charge on comparative fault"><button type="button" class="btn btn-small" data-io-add>Add objection</button></div>
    <h4>Say it in court</h4>
    <pre class="io-script">${e(I.scriptText(caseData, o))}</pre>
    <div class="io-warn">${I.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="io-actions"><button type="button" class="btn btn-primary" data-io-draft>Draft the written objections</button><button type="button" class="btn btn-small" data-io-copy>Copy the script</button><button type="button" class="btn btn-small" data-io-instr>Open jury instructions</button></div>`;
};

window.openInstructionObjections = async function openInstructionObjections() {
  const wrap = document.createElement("div");
  wrap.className = "instruction-objections";
  const draw = () => renderInstructionObjections(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, req = t.closest("[data-io-req]"), obj = t.closest("[data-io-obj]");
    if (req && t.dataset.ioR) InstructionObjections.setRequest(caseData, req.dataset.ioReq, { [t.dataset.ioR]: t.value });
    else if (obj && t.dataset.ioO) InstructionObjections.editObjection(caseData, obj.dataset.ioObj, { [t.dataset.ioO]: t.value });
    else if (t.dataset.io) InstructionObjections.set(caseData, { [t.dataset.io]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-io-add")) { const r = InstructionObjections.addObjection(caseData, { charge: wrap.querySelector("[data-io-new]").value }); if (r.error) return notify(r.error, "error"); }
    else if (btn.hasAttribute("data-io-remove")) InstructionObjections.removeObjection(caseData, btn.closest("[data-io-obj]").dataset.ioObj);
    else if (btn.hasAttribute("data-io-draft")) { const r = draftInstructionObjections(); notify(`Drafted: ${r.title}.`, "success"); return; }
    else if (btn.hasAttribute("data-io-copy")) { navigator.clipboard?.writeText(InstructionObjections.scriptText(caseData, ioOpts())).then(() => notify("Copied the script.", "success"), () => {}); return; }
    else if (btn.hasAttribute("data-io-instr")) { wrap.closest("dialog")?.close(); makeJuryInstructions(); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Objections to the jury charge", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
