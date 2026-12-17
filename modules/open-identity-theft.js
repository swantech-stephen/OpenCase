// Function Module: Identity theft (#812). The recovery steps, the bureaus, each fraudulent account and letters.
// Logic in identity-theft.js.
window.itEsc = function itEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a bureau block request (which = "block", target = equifax|experian|transunion), a company dispute
 *  ("dispute", target = account id) or a records request ("records", target = account id); returns { title } or { error } */
window.draftIdentityLetter = function draftIdentityLetter(which, target) {
  const I = IdentityTheft, t = I.read(caseData);
  let title = "", html = "";
  if (which === "block") {
    if (!I.BUREAUS[target]) return { error: "Pick Equifax, Experian or TransUnion." };
    if (!t.accounts.length) return { error: "Add a fraudulent account first." };
    title = `Identity theft block request to ${I.BUREAUS[target].name}`; html = I.blockHtml(caseData, target);
  } else if (which === "dispute" || which === "records") {
    const a = t.accounts.find(x => x.id === target);
    if (!a) return { error: "Pick an account." };
    title = which === "dispute" ? `Identity theft dispute to ${a.company}` : `Request for application records to ${a.company}`;
    html = which === "dispute" ? I.companyDisputeHtml(caseData, target) : I.recordsRequestHtml(caseData, target);
  } else return { error: "Letter is block, dispute or records." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderIdentityTheft = function renderIdentityTheft(wrap) {
  const I = IdentityTheft, e = itEsc, t = I.read(caseData), tot = I.totals(caseData);
  const fl = (k, label, type = "text") => `<label>${e(label)} <input type="${type}" class="field-input" data-it="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(l)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">Work through the steps in order. Keep a copy of every report and letter; send letters by certified mail.</p>
    ${tot.accounts ? `<p class="it-total">${tot.open} of ${tot.accounts} account${tot.accounts === 1 ? "" : "s"} still open · <strong>${e(I.money(tot.openAmount))}</strong> in fraudulent charges or balances</p>` : ""}
    <ol class="it-steps">${I.steps(caseData).map(s => `<li class="${s.done ? "it-done" : ""}">${s.done ? "✓ " : ""}${e(s.label)}${s.on ? ` <span class="it-meta">${e(s.on)}</span>` : ""}</li>`).join("")}</ol>
    <h3 class="it-h">You</h3>
    <div class="it-grid">${fl("name", "Name")}<label class="it-wide">Address <input class="field-input" data-it="address" value="${e(t.address)}"></label>${fl("discoveredOn", "Found out on", "date")}
      ${fl("ftcReportOn", "FTC report filed", "date")}${fl("ftcReportNumber", "FTC report number")}${fl("policeReportOn", "Police report filed", "date")}${fl("policeReportNumber", "Police report number")}${fl("policeAgency", "Police agency")}</div>
    <h3 class="it-h">Credit bureaus</h3>
    <div class="it-bureaus">${Object.entries(I.BUREAUS).map(([k, b]) => `<div class="it-bureau"><div class="it-bureau-head"><strong>${e(b.name)}</strong><button type="button" class="btn btn-small" data-it-letter="block:${k}">Draft block</button></div>
      <div class="it-grid">${[["alertOn", "Fraud alert"], ["freezeOn", "Freeze"], ["reportRequestedOn", "Report pulled"], ["blockSentOn", "Block sent"]].map(([f, l]) => `<label>${e(l)} <input type="date" class="field-input" data-it-b="${k}:${f}" value="${e(t.bureaus[k][f])}"></label>`).join("")}</div></div>`).join("")}</div>
    <h3 class="it-h">Fraudulent accounts and charges</h3>
    <ul class="it-list">${t.accounts.map(a => `<li class="it-item"><div><strong>${e(a.company)}</strong> <span class="it-meta">${e(I.KINDS[a.kind])}${a.account ? ` · ending ${e(String(a.account).slice(-4))}` : ""}${a.amount != null ? ` · ${e(I.money(a.amount))}` : ""}</span></div>
      <div class="it-row"><label>Status <select class="field-input" data-it-a="${e(a.id)}:status">${opts(I.STATUS, a.status)}</select></label>
      <label>Disputed <input type="date" class="field-input" data-it-a="${e(a.id)}:disputedOn" value="${e(a.disputedOn)}"></label>
      <label>Records asked <input type="date" class="field-input" data-it-a="${e(a.id)}:recordsRequestedOn" value="${e(a.recordsRequestedOn)}"></label>
      <button type="button" class="btn btn-small" data-it-letter="dispute:${e(a.id)}">Draft dispute</button><button type="button" class="btn btn-small" data-it-letter="records:${e(a.id)}">Draft records request</button><button type="button" class="btn btn-small" data-it-del="${e(a.id)}">Remove</button></div></li>`).join("") || '<li class="field-hint">None listed yet.</li>'}</ul>
    <div class="it-add"><input class="field-input" name="company" placeholder="Company"><input class="field-input" name="account" placeholder="Account number"><input class="field-input" name="amount" inputmode="decimal" placeholder="Amount"><select class="field-input" name="kind">${opts(I.KINDS, "new-account")}</select><input type="date" class="field-input" name="foundOn" title="Found on"><button type="button" class="btn" data-it-go>Add</button></div>
    <div class="it-actions"><button type="button" class="btn" onclick="openCreditDispute?.()">Credit report disputes</button></div>
    <div class="it-warn">${I.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openIdentityTheft = async function openIdentityTheft() {
  const I = IdentityTheft, wrap = document.createElement("div");
  wrap.className = "identity-theft";
  const draw = () => renderIdentityTheft(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.it) done(I.set(caseData, { [x.dataset.it]: x.value }));
    else if (x.dataset.itB) { const [b, f] = x.dataset.itB.split(":"); done(I.setBureau(caseData, b, { [f]: x.value })); }
    else if (x.dataset.itA) { const [id, f] = x.dataset.itA.split(":"); done(I.updateAccount(caseData, id, { [f]: x.value })); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.itLetter) { const [w, target] = b.dataset.itLetter.split(":"); const r = draftIdentityLetter(w, target); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.itDel) { I.remove(caseData, b.dataset.itDel); return done(); }
    if (b.hasAttribute("data-it-go")) {
      const row = wrap.querySelector(".it-add"), v = n => row.querySelector(`[name="${n}"]`).value;
      done(I.addAccount(caseData, { company: v("company"), account: v("account"), amount: v("amount"), kind: v("kind"), foundOn: v("foundOn") }));
    }
  });
  await openDialog({ title: "Identity theft", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
