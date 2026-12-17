// Function Module: Severance agreement review (#946). The offer and its terms, OWBPA dates for workers 40 and over,
// what the release could reach from the case's other panels, and drafts. Logic in severance.js.
window.sevEsc = function sevEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the questions to the employer ("questions") or the counter-proposal ("counter") */
window.draftSeveranceDoc = function draftSeveranceDoc(which = "questions") {
  const S = Severance, t = S.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "questions" ? [`Severance questions: ${t.employer || "employer"}`, S.questionsHtml(caseData, { name })]
    : which === "counter" ? [`Severance counter-proposal: ${t.employer || "employer"}`, S.counterHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is questions or counter." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderSeverance = function renderSeverance(wrap) {
  const S = Severance, e = sevEsc, t = S.read(caseData), d = S.dates(caseData), R = S.releaseChecklist(caseData), sug = S.suggestions(caseData);
  const yn = (k, label) => `<label>${e(label)} <select class="field-input" data-sev="${k}"><option value=""${t[k] ? "" : " selected"}>Not sure</option><option value="yes"${t[k] === "yes" ? " selected" : ""}>Yes</option><option value="no"${t[k] === "no" ? " selected" : ""}>No</option></select></label>`;
  const date = (k, label) => `<label>${e(label)} <input type="date" class="field-input" data-sev="${k}" value="${e(t[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Don't sign the day you get it. Read what you give up, ask questions in writing, and know your dates.</p>
    <div class="sev-grid">
      <label>Employer <input class="field-input" data-sev="employer" value="${e(t.employer)}"></label>
      ${date("givenOn", "Agreement given to you")}${date("lastDay", "Last day of work")}
      <label>Severance pay ($) <input class="field-input" inputmode="decimal" data-sev="amount" value="${t.amount ? (t.amount / 100).toFixed(2) : ""}"></label>
      ${yn("over40", "Are you 40 or older?")}${yn("group", "Part of a group layoff?")}
      ${date("signedOn", "Signed on")}${date("revokedOn", "Revoked on")}
      <label class="sev-wide">Benefits offered (COBRA, equity, outplacement) <input class="field-input" data-sev="benefits" value="${e(t.benefits)}"></label>
    </div>
    ${d.considerBy || d.revokeBy ? `<p class="sev-dates">${[d.considerBy && !t.signedOn && `Consider until <strong>${e(d.considerBy)}</strong> (${d.considerDays} days)`, d.revokeBy && `Revoke until <strong>${e(d.revokeBy)}</strong>; takes effect ${e(d.effectiveOn)}`].filter(Boolean).join(" · ")}</p>` : ""}
    <h4>What the agreement has</h4>
    <ul class="sev-checks">${Object.entries(S.TERMS).map(([k, x]) => `<li><label><input type="checkbox" data-sev-term="${k}"${t.terms[k] ? " checked" : ""}> ${e(x.label)}</label></li>`).join("")}</ul>
    ${t.over40 === "yes" ? `<h4>Older Workers Benefit Protection Act</h4><ul class="sev-checks">${Object.entries(S.OWBPA).filter(([k]) => k !== "groupList" || t.group === "yes").map(([k, l]) => `<li><label><input type="checkbox" data-sev-owbpa="${k}"${t.owbpa[k] ? " checked" : ""}> ${e(l)}</label></li>`).join("")}</ul>` : ""}
    <h4>What the release could give up in this case</h4>
    ${R.length ? `<ul class="sev-release">${R.map(r => `<li><button type="button" class="btn-link" data-sev-open="${e(r.open)}">${e(r.label)}</button>: ${e(r.note)}</li>`).join("")}</ul>` : `<p class="field-hint">Nothing in the other panels yet. Think about unpaid wages, discrimination, leave, injuries at work or retaliation before you sign.</p>`}
    <h4>Your counter-proposal</h4>
    ${t.counters.length ? `<ol class="sev-counters">${t.counters.map(c => `<li><span>${e(c.ask)}${c.why ? `<small>${e(c.why)}</small>` : ""}</span><button type="button" class="btn btn-small" data-sev-del="${e(c.id)}" aria-label="Remove ${e(c.ask)}">Remove</button></li>`).join("")}</ol>` : ""}
    ${sug.length ? `<p class="field-hint">Ideas:</p><ul class="sev-ideas">${sug.filter(s => !t.counters.some(c => c.ask === s.ask)).map(s => `<li><span>${e(s.ask)}<small>${e(s.why)}</small></span><button type="button" class="btn btn-small" data-sev-take="${e(s.ask)}" data-why="${e(s.why)}" aria-label="Add: ${e(s.ask)}">Add</button></li>`).join("")}</ul>` : ""}
    <div class="sev-add"><input class="field-input" data-sev-new="ask" placeholder="Ask for..." aria-label="Your own ask"><button type="button" class="btn" data-sev-add>Add</button></div>
    <div class="sev-actions"><button type="button" class="btn btn-primary" data-sev-doc="questions">Draft: questions to the employer</button><button type="button" class="btn" data-sev-doc="counter">Draft: counter-proposal</button></div>
    <div class="sev-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openSeverance = async function openSeverance() {
  const S = Severance, wrap = document.createElement("div");
  wrap.className = "severance";
  const draw = () => renderSeverance(wrap);
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.sev) done(S.set(caseData, { [x.dataset.sev]: x.value }));
    else if (x.dataset.sevTerm) done(S.set(caseData, { terms: { [x.dataset.sevTerm]: x.checked } }));
    else if (x.dataset.sevOwbpa) done(S.set(caseData, { owbpa: { [x.dataset.sevOwbpa]: x.checked } }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("sevAdd" in b.dataset) done(S.addCounter(caseData, { ask: wrap.querySelector('[data-sev-new="ask"]').value }));
    else if (b.dataset.sevTake) done(S.addCounter(caseData, { ask: b.dataset.sevTake, why: b.dataset.why }));
    else if (b.dataset.sevDel) done(S.removeCounter(caseData, b.dataset.sevDel));
    else if (b.dataset.sevDoc) { const r = draftSeveranceDoc(b.dataset.sevDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.sevOpen) { wrap.closest("dialog")?.close(); window[b.dataset.sevOpen]?.(); }
  });
  await openDialog({ title: "Severance agreement", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
