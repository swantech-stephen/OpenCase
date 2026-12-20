// Function Module: Insurance declarations pages (#1192). Inside Insurance policies: read the policy's declarations
// page (the AI model if set up, else the text), show each item with the page's words next to the page to fix and
// confirm, fill the policy from it, and "Which policy would this fall under?". Logic in insurance-dec.js.

const decPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** The exhibit holding a policy's declarations page: the one attached, else the one picked */
window.policyDecExhibit = function policyDecExhibit(policy, pickIdx) {
  const all = CaseDocs.exhibits(caseData) || [];
  if (pickIdx != null && pickIdx >= 0 && all[pickIdx]) return all[pickIdx];
  return policy && policy.decUid ? all.find(x => journalExhibitUid(x) === policy.decUid) || null : null;
};

/** Reads a policy's declarations page; returns { dec, readBy } or { error }. A confirmed reading is kept unless replace */
window.readPolicyDeclarations = async function readPolicyDeclarations(policyId, exhibit, { useModel = !!window.aiAvailable, outside = false, replace = false } = {}) {
  const policy = InsurancePolicies.list(caseData).find(p => p.id === policyId);
  if (!policy) return { error: `No policy ${policyId}.` };
  exhibit = exhibit || policyDecExhibit(policy);
  if (!exhibit) return { error: "Add the declarations page first (upload it, or pick it from your exhibits)." };
  const pages = decPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first, or type the coverages.` };
  let got = InsuranceDec.readText(pages), readBy = "text";
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: InsuranceDec.messages(pages), temperature: 0, response_format: InsuranceDec.SCHEMA }, `Reading the declarations ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Declarations · ${exhibit.id}`, group: "insurance-dec", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = InsuranceDec.fromModel(parsed, pages);
      if (Object.keys(m.fields).length || m.coverages.length) {
        got = { fields: { ...got.fields, ...m.fields }, coverages: m.coverages.length ? m.coverages : got.coverages, endorsements: m.endorsements.length ? m.endorsements : got.endorsements };
        readBy = "model";
      }
    } catch { /* the text reader's reading stands */ }
  }
  CaseDocs.addTag(caseData, exhibit, InsurancePolicies.TAG);
  const r = InsuranceDec.setReading(caseData, policyId, { ...got, exhibitUid: journalExhibitUid(exhibit), cite: exhibit.id, readBy }, { replace });
  if (r.error) return r;
  saveCaseState();
  return r.kept ? { dec: r.dec, kept: true } : { dec: r.dec, readBy };
};

/** Which policy and coverage a loss might fall under, quoting the declarations */
window.whichPolicyCovers = function whichPolicyCovers(question) {
  return InsuranceDec.ask(caseData, question, { kindsLabel: InsurancePolicies.KINDS });
};

/** The declarations section of a policy's editor */
window.renderInsuranceDec = function renderInsuranceDec(p, view) {
  const e = esc, D = InsuranceDec, d = D.read(caseData, p.id), all = CaseDocs.exhibits(caseData) || [];
  const attached = p.decUid ? all.findIndex(x => journalExhibitUid(x) === p.decUid) : -1;
  const shownIdx = d && d.exhibitUid ? all.findIndex(x => journalExhibitUid(x) === d.exhibitUid) : attached;
  const pg = shownIdx >= 0 ? (all[shownIdx].pages || [])[0] : null;
  const thumb = pg && /^data:image\//.test(String(pg.imageBase64 || "")) ? `<img class="idc-thumb" src="${e(pg.imageBase64)}" alt="${e(all[shownIdx].id)}">` : `<span class="idc-thumb idc-thumb-none">${shownIdx >= 0 ? e((pg && String(pg.rawText || pg.textExtract || pg.text || "").slice(0, 400)) || "No image") : "No page yet"}</span>`;
  const ro = d && d.confirmed ? " readonly" : "";
  const fieldRow = f => {
    const x = d.fields[f.key], v = x ? (f.kind === "money" ? (x.value / 100).toFixed(2) : x.value) : "";
    const input = f.kind === "kind" ? `<select class="field-input" id="idc-${f.key}" data-idc-field="${f.key}"${d.confirmed ? " disabled" : ""}><option value="">—</option>${D.KINDS.map(k => `<option value="${k}"${v === k ? " selected" : ""}>${e(InsurancePolicies.KINDS[k])}</option>`).join("")}</select>`
      : `<input class="field-input" id="idc-${f.key}" ${f.kind === "date" ? 'type="date"' : f.kind === "money" ? 'inputmode="decimal"' : ""} data-idc-field="${f.key}" value="${e(v)}"${ro}>`;
    return `<tr class="${x ? "" : "idc-missing"}"><th scope="row"><label for="idc-${f.key}">${e(f.label)}</label></th><td>${input}</td><td class="idc-quote">${x && x.quote ? `“${e(x.quote)}”` : x ? "" : '<span class="field-hint">Not found</span>'}${x && x.cite ? ` <button type="button" class="btn-link" data-idc-cite="${e(x.cite)}">${e(x.cite)}</button>` : ""}</td></tr>`;
  };
  const covRow = (c, i) => `<tr><td><input class="field-input" data-idc-cov="${i}" data-k="name" value="${e(c.name)}" aria-label="Coverage"${ro}></td>
    <td><input class="field-input" data-idc-cov="${i}" data-k="limit" value="${e(c.limitText)}" placeholder="Not printed" aria-label="Limit for ${e(c.name)}"${ro}></td>
    <td><input class="field-input" inputmode="decimal" data-idc-cov="${i}" data-k="deductible" value="${c.deductible ? e((c.deductible / 100).toFixed(2)) : ""}" aria-label="Deductible for ${e(c.name)}"${ro}></td>
    <td class="idc-quote">${c.cite ? `<button type="button" class="btn-link" data-idc-cite="${e(c.cite)}">${e(c.cite)}</button>` : ""}</td>
    <td>${d.confirmed ? "" : `<button type="button" class="btn btn-small" data-idc-cov-del="${i}" aria-label="Remove ${e(c.name)}">Remove</button>`}</td></tr>`;
  return `<section class="idc" aria-label="Declarations page">
    <h4>Read the declarations page</h4>
    <div class="idc-pick">
      <label>Page <select class="field-input" data-idc-pick>${attached < 0 ? '<option value="-1">Pick an exhibit…</option>' : ""}${all.map((x, i) => `<option value="${i}"${i === (view.decPick != null ? view.decPick : attached) ? " selected" : ""}>${e(x.id)}${x.name ? ` · ${e(x.name)}` : ""}</option>`).join("")}</select></label>
      <button type="button" class="btn${d ? "" : " btn-primary"}" data-idc-read${all.length ? "" : " disabled"}>${d ? "Read again" : "Read it"}</button>
      <span class="field-hint">${window.aiAvailable ? "Uses your AI model, with the text reader as a backup." : "AI isn't set up, so the text is read by pattern; check each line."}</span>
    </div>
    ${d ? `<div class="idc-body">
      <button type="button" class="idc-view" data-idc-view="${shownIdx}" title="Open the page"${shownIdx < 0 ? " disabled" : ""}>${thumb}<span>${e(d.cite)}</span></button>
      <div class="idc-read">
        <table class="idc-table"><tbody>${D.FIELDS.map(fieldRow).join("")}</tbody></table>
        <h5>Coverages</h5>
        <table class="idc-table idc-cov"><thead><tr><th>Coverage</th><th>Limit</th><th>Deductible</th><th>Page</th><th></th></tr></thead><tbody>${d.coverages.map(covRow).join("") || '<tr><td colspan="5" class="field-hint">No coverage lines found. Add them from the page.</td></tr>'}</tbody></table>
        ${d.confirmed ? "" : `<div class="idc-add"><input class="field-input" id="idcNewName" placeholder="Coverage, as printed" aria-label="New coverage"><input class="field-input" id="idcNewLimit" placeholder="Limit" aria-label="New coverage limit"><input class="field-input" id="idcNewDed" inputmode="decimal" placeholder="Deductible" aria-label="New coverage deductible"><button type="button" class="btn btn-small" data-idc-cov-add>Add coverage</button></div>`}
        ${d.endorsements.length ? `<h5>Endorsements and forms listed</h5><ul class="idc-end">${d.endorsements.map(x => `<li><strong>${e(x.code)}</strong> ${e(x.name)}${x.cite ? ` <button type="button" class="btn-link" data-idc-cite="${e(x.cite)}">${e(x.cite)}</button>` : ""}</li>`).join("")}</ul>` : ""}
        <div class="mb-actions idc-foot">${d.confirmed
          ? `<span class="idc-ok">Confirmed${d.confirmedOn ? ` on ${e(d.confirmedOn)}` : ""}; the policy above uses it.</span> <button type="button" class="btn btn-small" data-idc-unconfirm>Undo</button>`
          : `<button type="button" class="btn btn-primary" data-idc-confirm>Confirm and fill the policy</button><span class="field-hint">Read by ${d.readBy === "model" ? "the AI model" : "the text reader"}. Check each line against the page.</span>`}</div>
      </div>
    </div>` : ""}
  </section>`;
};

/** "Which policy would this fall under?" box and its answer */
window.renderWhichPolicy = function renderWhichPolicy(view) {
  const e = esc, a = view.ask;
  return `<section class="idc-ask" aria-label="Which policy">
    <div class="idc-ask-row"><input class="field-input" id="idcAsk" value="${e(view.askText || "")}" placeholder="What happened? (a tree fell on the garage, my car was hit, a guest slipped)" aria-label="What happened"><button type="button" class="btn" data-idc-ask>Which policy?</button></div>
    ${a ? `<div class="idc-answer">${a.matches.length ? `<ul>${a.matches.map(m => `<li><strong>${e(m.policy)}</strong> · ${e(m.coverage)}${m.limitText ? ` · limit ${e(m.limitText)}` : ""}${m.deductible ? ` · deductible ${e(InsuranceDec.money(m.deductible))}` : ""}${m.quote ? `<br><span class="idc-quote">“${e(m.quote)}”</span>` : ""}${m.cite ? ` <button type="button" class="btn-link" data-idc-cite="${e(m.cite)}">${e(m.cite)}</button>` : ""}</li>`).join("")}</ul>` : `<p>No coverage line on file matches${a.policies.length ? "" : ", and no policy of that kind is on file"}. Read each policy's declarations page so its coverages are listed.</p>`}<p class="field-hint">${e(a.note)}</p></div>` : ""}
  </section>`;
};

/** Wires the declarations section and the "which policy" box into the Insurance policies window */
window.wireInsuranceDec = function wireInsuranceDec(wrap, view, getPick, draw) {
  const D = InsuranceDec, all = () => CaseDocs.exhibits(caseData) || [];
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); renderDeadlines?.(); draw(); return true; };
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.matches("[data-idc-pick]")) { view.decPick = Number(el.value); return; }
    if (el.dataset.idcField) return done(D.setField(caseData, getPick(), el.dataset.idcField, el.value));
    if (el.dataset.idcCov != null && el.dataset.k) return done(D.setCoverage(caseData, getPick(), Number(el.dataset.idcCov), { [el.dataset.k]: el.value }));
  });
  wrap.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.id === "idcAsk") { ev.preventDefault(); wrap.querySelector("[data-idc-ask]")?.click(); } });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const pick = getPick();
    if (b.hasAttribute("data-idc-read")) {
      const p = InsurancePolicies.list(caseData).find(x => x.id === pick);
      const ex = policyDecExhibit(p, view.decPick);
      b.disabled = true; b.textContent = "Reading…";
      const r = await readPolicyDeclarations(pick, ex, { replace: true });
      if (r.error) notify(r.error, "error");
      else notify(`Read ${ex ? ex.id : "the page"}: ${r.dec.coverages.length} coverage line${r.dec.coverages.length === 1 ? "" : "s"}. Check each against the page, then confirm.`, "success");
      draw(); return;
    }
    if (b.hasAttribute("data-idc-confirm")) { const r = D.confirm(caseData, pick); if (done(r)) notify(r.filled.length ? `Filled the policy: ${r.filled.join(", ")}.` : "Confirmed; the policy already had these.", "success"); return; }
    if (b.hasAttribute("data-idc-unconfirm")) return done(D.unconfirm(caseData, pick));
    if (b.dataset.idcCovDel != null) return done(D.setCoverage(caseData, pick, Number(b.dataset.idcCovDel), { remove: true }));
    if (b.hasAttribute("data-idc-cov-add")) { const v = id => wrap.querySelector(`#${id}`).value; return done(D.setCoverage(caseData, pick, -1, { name: v("idcNewName"), limit: v("idcNewLimit"), deductible: v("idcNewDed") })); }
    if (b.dataset.idcCite) { goToExhibitRef?.(b.dataset.idcCite); return; }
    if (b.dataset.idcView != null && Number(b.dataset.idcView) >= 0) { openPageViewer("exhibit", Number(b.dataset.idcView), 0, b); return; }
    if (b.hasAttribute("data-idc-ask")) { view.askText = wrap.querySelector("#idcAsk").value; view.ask = view.askText.trim() ? whichPolicyCovers(view.askText) : null; draw(); }
  });
};
