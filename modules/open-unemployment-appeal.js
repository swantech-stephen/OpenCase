// Function Module: Unemployment appeal (#799). The claim, the appeal deadline, hearing prep, an appeal letter and a
// hearing outline. Logic in unemployment-appeal.js.
window.uaEsc = function uaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the appeal letter (which = "appeal") or the hearing outline ("outline"); returns { title } or { error } */
window.draftUnemploymentDoc = function draftUnemploymentDoc(which = "appeal") {
  const U = UnemploymentAppeal, u = U.read(caseData);
  if (!u.employer) return { error: "Enter the employer first." };
  const ctx = getDocumentContext(), me = ctx.activeParty || "";
  const [type, title, html] = which === "outline" ? ["outline", "Unemployment hearing outline", U.outlineHtml(caseData, { me })] : which === "appeal" ? ["letter", "Unemployment appeal", U.appealHtml(caseData, { me })] : [];
  if (!title) return { error: "Draft is appeal or outline." };
  createDraft(type, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderUnemploymentAppeal = function renderUnemploymentAppeal(wrap) {
  const U = UnemploymentAppeal, e = uaEsc, u = U.read(caseData), a = U.appealDue(caseData);
  const f = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-ua="${k}" value="${e(u[k])}" ${attrs}></label>`;
  const opts = (obj, cur, get) => `<option value="">Choose…</option>${Object.entries(obj).map(([k, v]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(get(v))}</option>`).join("")}`;
  const rm = (list, id) => `<button type="button" class="btn btn-small" data-ua-del="${list}:${e(id)}" aria-label="Remove">Remove</button>`;
  const own = u.questions;
  const preset = u.issue ? U.ISSUES[u.issue].questions : [];
  wrap.innerHTML = `
    <p class="field-hint">Unemployment appeals have short deadlines that run from the mailing date on the determination. The hearing is usually by phone, and it's often the only chance to put in evidence.</p>
    ${a ? `<p class="ua-due">Appeal due by <strong>${e(a.due)}</strong> · ${a.days} days from mailing (${e(a.rule)}) · the notice controls</p>` : ""}
    <div class="ua-grid">
      <label>State <select class="field-input" data-ua="state">${opts(U.STATES, u.state, s => s.name)}</select></label>
      ${f("claimNumber", "Claim number")}${f("employer", "Employer")}${f("lastDay", "Last day worked", 'type="date"')}
      ${f("determinationOn", "Determination mailed", 'type="date"')}${f("appealedOn", "Appeal filed", 'type="date"')}${f("hearingOn", "Hearing date", 'type="date"')}${f("hearingTime", "Hearing time")}
      <label>Issue <select class="field-input" data-ua="issue">${opts(U.ISSUES, u.issue, i => i.label)}</select></label>
      ${f("hearingHow", "How it's held", 'placeholder="Phone: they call me"')}
      <label class="ua-wide">What the employer says <input class="field-input" data-ua="employerReason" value="${e(u.employerReason)}"></label>
      <label class="ua-wide">What happened <textarea class="field-input" rows="3" data-ua="myReason">${e(u.myReason)}</textarea></label>
    </div>
    ${u.issue ? `<p class="field-hint">${e(U.ISSUES[u.issue].burden)}</p>` : ""}
    <h3 class="ua-h">Witnesses</h3>
    <ul class="ua-list">${u.witnesses.map(w => `<li>${e(w.name)}${w.knows ? `: ${e(w.knows)}` : ""} ${rm("witnesses", w.id)}</li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="ua-grid ua-add"><label>Name <input class="field-input" data-ua-w="name"></label><label class="ua-wide">What they know <input class="field-input" data-ua-w="knows"></label><button type="button" class="btn" data-ua-add="witness">Add witness</button></div>
    <h3 class="ua-h">Documents for the hearing</h3>
    <ul class="ua-list">${u.documents.map(d => `<li>${e(d.what)} · <label class="ua-sent">sent <input type="date" class="field-input" data-ua-sent="${e(d.id)}" value="${e(d.sentOn)}"></label> ${rm("documents", d.id)}</li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="ua-grid ua-add"><label class="ua-wide">Document <input class="field-input" data-ua-d="what" placeholder="Doctor's note dated March 3"></label><button type="button" class="btn" data-ua-add="document">Add document</button></div>
    <h3 class="ua-h">Questions for the employer's witness</h3>
    <ol class="ua-list">${preset.map(q => `<li>${e(q)}</li>`).join("")}${own.map((q, i) => `<li>${e(q)} ${rm("questions", i)}</li>`).join("")}</ol>
    <div class="ua-grid ua-add"><label class="ua-wide">Your question <input class="field-input" data-ua-q></label><button type="button" class="btn" data-ua-add="question">Add question</button></div>
    <div class="ua-actions">
      <button type="button" class="btn btn-primary" data-ua-draft="appeal">Draft the appeal letter</button>
      <button type="button" class="btn" data-ua-draft="outline">Draft the hearing outline</button>
    </div>
    <div class="ua-warn">${U.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openUnemploymentAppeal = async function openUnemploymentAppeal() {
  const wrap = document.createElement("div");
  wrap.className = "unemployment-appeal";
  const draw = () => renderUnemploymentAppeal(wrap);
  draw();
  const U = UnemploymentAppeal;
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const val = sel => (wrap.querySelector(sel) || {}).value || "";
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.ua) done(U.set(caseData, { [t.dataset.ua]: t.value }));
    else if (t.dataset.uaSent) done(U.markSent(caseData, t.dataset.uaSent, t.value));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.uaAdd === "witness") done(U.addWitness(caseData, { name: val('[data-ua-w="name"]'), knows: val('[data-ua-w="knows"]') }));
    else if (b.dataset.uaAdd === "document") done(U.addDocument(caseData, { what: val('[data-ua-d="what"]') }));
    else if (b.dataset.uaAdd === "question") done(U.addQuestion(caseData, val("[data-ua-q]")));
    else if (b.dataset.uaDel) { const [list, id] = b.dataset.uaDel.split(":"); U.remove(caseData, list, id); done(); }
    else if (b.dataset.uaDraft) {
      const r = draftUnemploymentDoc(b.dataset.uaDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Unemployment appeal", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
