// Function Module: Benefits hearing (#814). Notices, deadlines, keeping benefits during the appeal, proof and drafts.
// Logic in benefits-hearing.js.
window.bhEsc = function bhEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the hearing request (which = "request", target = notice id), the case file request ("file") or the hearing
 *  statement ("statement", target = notice id); returns { title } or { error } */
window.draftBenefitsDoc = function draftBenefitsDoc(which, target) {
  const B = BenefitsHearing, t = B.read(caseData), n = t.notices.find(x => x.id === target);
  let kind = "letter", title = "", html = "";
  if (which === "file") { title = "Request for my case file"; html = B.fileRequestHtml(caseData); }
  else if (which === "request" || which === "statement") {
    if (!n) return { error: "Pick a notice." };
    const label = B.PROGRAMS[n.program].label.split(" (")[0];
    if (which === "request") { title = `Fair hearing request: ${label}`; html = B.requestHtml(caseData, target); }
    else { kind = "brief"; title = `Hearing statement: ${label}`; html = B.statementHtml(caseData, target); }
  } else return { error: "Document is request, file or statement." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderBenefitsHearing = function renderBenefitsHearing(wrap) {
  const B = BenefitsHearing, e = bhEsc, t = B.read(caseData), ds = B.dates(caseData);
  const opts = (map, cur, f = x => x) => Object.entries(map).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(f(l))}</option>`).join("");
  const fl = (k, label, type = "text") => `<label>${e(label)} <input type="${type}" class="field-input" data-bh="${k}" value="${e(t[k])}"></label>`;
  const have = new Set(t.proof.map(p => p.what.toLowerCase()));
  wrap.innerHTML = `
    <p class="field-hint">Act fast: asking for a hearing before the change takes effect usually keeps benefits going until the decision. Follow the deadline on your notice if it's different.</p>
    <div class="bh-grid">${fl("name", "Your name")}${fl("caseNumber", "Case number")}${fl("agency", "Agency")}<label class="bh-wide">Agency address (from the notice) <input class="field-input" data-bh="agencyAddress" value="${e(t.agencyAddress)}"></label></div>
    <h3 class="bh-h">Notices</h3>
    <ul class="bh-list">${t.notices.map(n => { const d = ds.find(x => x.id === n.id); return `<li class="bh-item"><div><strong>${e(B.PROGRAMS[n.program].label)}: ${e(B.ACTIONS[n.action])}</strong> <span class="bh-meta">notice ${e(n.noticeOn)}${n.effectiveOn ? ` · effective ${e(n.effectiveOn)}` : ""}${d.keepBy && !n.requestedOn ? ` · keep benefits: ask by ${e(d.keepBy)}` : ""}${d.requestBy ? ` · hearing request by ${e(d.requestBy)}` : ""}</span></div>
      <div class="bh-row">${[["requestedOn", "Hearing asked"], ["effectiveOn", "Takes effect"], ["hearingOn", "Hearing date"]].map(([f, l]) => `<label>${e(l)} <input type="date" class="field-input" data-bh-n="${e(n.id)}:${f}" value="${e(n[f])}"></label>`).join("")}
        <label>Days to ask <input class="field-input" inputmode="numeric" data-bh-n="${e(n.id)}:requestDays" value="${e(n.requestDays || "")}" placeholder="${e(B.PROGRAMS[n.program].days || "?")}"></label>
        <label>Result <select class="field-input" data-bh-n="${e(n.id)}:result">${opts(B.RESULTS, n.result)}</select></label></div>
      <div class="bh-row"><button type="button" class="btn btn-small btn-primary" data-bh-doc="request:${e(n.id)}">Draft hearing request</button><button type="button" class="btn btn-small" data-bh-doc="statement:${e(n.id)}">Draft statement</button><button type="button" class="btn btn-small" data-bh-del="notices:${e(n.id)}">Remove</button></div></li>`; }).join("") || '<li class="field-hint">Add the notice you got.</li>'}</ul>
    <div class="bh-add" data-bh-add="notice"><select class="field-input" name="program">${opts(B.PROGRAMS, "snap", p => p.label)}</select><select class="field-input" name="action">${opts(B.ACTIONS, "ended")}</select><input type="date" class="field-input" name="noticeOn" title="Date on the notice"><input type="date" class="field-input" name="effectiveOn" title="Takes effect on"><input class="field-input" name="reason" placeholder="Reason given"><button type="button" class="btn" data-bh-go="notice">Add notice</button></div>
    <h3 class="bh-h">Case file and proof</h3>
    <div class="bh-grid">${fl("fileRequestedOn", "Case file asked for", "date")}${fl("fileReceivedOn", "Case file received", "date")}</div>
    <ul class="bh-list">${t.proof.map(p => `<li class="bh-proof"><label class="bh-check"><input type="checkbox" data-bh-p="${e(p.id)}"${p.have ? " checked" : ""}> ${e(p.what)}</label><button type="button" class="btn btn-small" data-bh-del="proof:${e(p.id)}">Remove</button></li>`).join("")}</ul>
    <div class="bh-add" data-bh-add="proof"><input class="field-input" name="what" placeholder="Proof to gather"><button type="button" class="btn" data-bh-go="proof">Add</button>
      ${B.suggestedProof(caseData).filter(s => !have.has(s.toLowerCase())).map(s => `<button type="button" class="btn btn-small" data-bh-suggest="${e(s)}">+ ${e(s)}</button>`).join("")}</div>
    <div class="bh-actions"><button type="button" class="btn" data-bh-doc="file:">Draft: ask for the case file</button></div>
    <div class="bh-warn">${B.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Legal aid offices often help with benefits hearings at no cost. Information, not legal advice.</p>`;
};

window.openBenefitsHearing = async function openBenefitsHearing() {
  const B = BenefitsHearing, wrap = document.createElement("div");
  wrap.className = "benefits-hearing";
  const draw = () => renderBenefitsHearing(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.bh) done(B.set(caseData, { [x.dataset.bh]: x.value }));
    else if (x.dataset.bhN) { const [id, f] = x.dataset.bhN.split(":"); done(B.updateNotice(caseData, id, { [f]: x.value })); }
    else if (x.dataset.bhP) done(B.toggleProof(caseData, x.dataset.bhP, x.checked));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.bhDoc) { const [w, target] = b.dataset.bhDoc.split(":"); const r = draftBenefitsDoc(w, target); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.bhDel) { const [list, id] = b.dataset.bhDel.split(":"); B.remove(caseData, list, id); return done(); }
    if (b.dataset.bhSuggest) return done(B.addProof(caseData, { what: b.dataset.bhSuggest }));
    if (b.dataset.bhGo) {
      const row = wrap.querySelector(`[data-bh-add="${b.dataset.bhGo}"]`), v = n => row.querySelector(`[name="${n}"]`).value;
      done(b.dataset.bhGo === "notice" ? B.addNotice(caseData, { program: v("program"), action: v("action"), noticeOn: v("noticeOn"), effectiveOn: v("effectiveOn"), reason: v("reason") }) : B.addProof(caseData, { what: v("what") }));
    }
  });
  await openDialog({ title: "Benefits fair hearing", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
