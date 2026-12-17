// Function Module: Interpleader (#698). Case → Money several people claim: the fund, the claimants, the warnings, and
// the holder's complaint and deposit motion or a claimant's answer.
window.ipEsc = function ipEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ipOpts = function ipOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), holder: ctx.activeRole || "Plaintiff", claimant: ctx.activeRole || "Defendant" };
};

/** kind: complaint | deposit | answer. Returns { title }. */
window.draftInterpleader = function draftInterpleader(kind) {
  const I = Interpleader, o = ipOpts(), ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const k = ["complaint", "deposit", "answer"].includes(kind) ? kind : (I.state(caseData).role === "claimant" ? "answer" : "complaint");
  const meta = {
    complaint: ["complaint", "Complaint in interpleader", "COMPLAINT IN INTERPLEADER", I.complaintHtml(caseData, o)],
    deposit: ["motion", "Motion to deposit funds and for discharge", "MOTION TO DEPOSIT FUNDS INTO THE REGISTRY AND FOR DISCHARGE", I.depositMotionHtml(caseData, o)],
    answer: ["answer", "Answer and claim to the interpleaded fund", "ANSWER AND CLAIM TO INTERPLEADED FUND", I.claimantAnswerHtml(caseData, o)]
  }[k];
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  createDraft(meta[0], meta[1], wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, meta[2])}${chrome.titleBlock(meta[2])}${meta[3]}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, meta[2])}`));
  saveCaseState();
  return { title: meta[1] };
};

window.renderInterpleader = function renderInterpleader(wrap) {
  const I = Interpleader, v = I.state(caseData), holder = v.role === "holder";
  wrap.innerHTML = `
    <p class="field-hint">When several people claim the same money or property, the one holding it can hand it to the court and let them sort it out.</p>
    <div class="ip-fields">
      <label>Your side <select class="field-input" data-ip="role">${Object.entries(I.ROLES).map(([k, d]) => `<option value="${k}"${v.role === k ? " selected" : ""}>${ipEsc(d)}</option>`).join("")}</select></label>
      <label>Amount <input class="field-input" data-ip="amount" inputmode="decimal" value="${v.amount ? (v.amount / 100).toFixed(2) : ""}" placeholder="$0.00"></label>
      <label>What it is <input class="field-input" data-ip="fund" value="${ipEsc(v.fund)}" placeholder="e.g. life insurance proceeds on policy no. 123"></label>
      <label>Held by <input class="field-input" data-ip="heldBy" value="${ipEsc(v.heldBy)}" placeholder="e.g. the insurer"></label>
    </div>
    <h4>Claimants</h4>
    <ol class="ip-claimants">${v.claimants.map((c, i) => `<li><strong>${ipEsc(c.name)}</strong>${c.me ? " (me)" : ""}${c.state ? `, ${ipEsc(c.state)}` : ""}${c.amount ? `, claims $${(c.amount / 100).toFixed(2)}` : ""}${c.basis ? ` <span class="muted">${ipEsc(c.basis)}</span>` : ""} <button type="button" class="btn btn-sm" data-ip-remove="${i}" aria-label="Remove ${ipEsc(c.name)}">Remove</button></li>`).join("")}</ol>
    <div class="ip-add">
      <input class="field-input" data-ip-new="name" placeholder="Name" aria-label="Claimant name">
      <input class="field-input" data-ip-new="state" placeholder="State" maxlength="2" aria-label="State">
      <input class="field-input" data-ip-new="amount" placeholder="Claims $" inputmode="decimal" aria-label="Amount claimed">
      <input class="field-input" data-ip-new="basis" placeholder="Why (e.g. named beneficiary)" aria-label="Basis of the claim">
      ${holder ? "" : `<label class="ip-me"><input type="checkbox" data-ip-new="me"> This is me</label>`}
      <button type="button" class="btn" data-ip-add>Add</button>
    </div>
    ${holder ? `<div class="ip-fields"><label>Deposited with the court on <input type="date" class="field-input" data-ip="depositedOn" value="${ipEsc(v.depositedOn)}"></label>
      <label class="ip-check"><input type="checkbox" data-ip="discharged"${v.discharged ? " checked" : ""}> The court discharged me</label></div>` : ""}
    ${I.warnings(caseData, ipOpts()).map(w => `<p class="field-hint ip-warn">${ipEsc(w)}</p>`).join("")}
    <div class="ip-actions">${holder ? `<button type="button" class="btn btn-primary" data-ip-draft="complaint">Draft the complaint</button><button type="button" class="btn" data-ip-draft="deposit">Draft the deposit motion</button>`
      : `<button type="button" class="btn btn-primary" data-ip-draft="answer">Draft my answer and claim</button>`}</div>`;
};

window.openInterpleader = async function openInterpleader() {
  const wrap = document.createElement("div");
  wrap.className = "interpleader";
  const draw = () => renderInterpleader(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.ip) return;
    Interpleader.set(caseData, { [t.dataset.ip]: t.type === "checkbox" ? t.checked : t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-ip-add")) {
      const f = Object.fromEntries([...wrap.querySelectorAll("[data-ip-new]")].map(el => [el.dataset.ipNew, el.type === "checkbox" ? el.checked : el.value]));
      const out = Interpleader.addClaimant(caseData, f);
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.ipRemove != null) {
      Interpleader.removeClaimant(caseData, btn.dataset.ipRemove);
    } else if (btn.dataset.ipDraft) {
      const out = draftInterpleader(btn.dataset.ipDraft);
      notify(`Drafted: ${out.title}.`, "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Money several people claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
