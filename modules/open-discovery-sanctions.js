// Function Module: After a discovery order (#644). Record the order (a granted motion to compel or any order to
// answer discovery), track their compliance, and draft a motion for expenses or for sanctions with a proposed order.
// Logic is in discovery-sanctions.js.

/** The conference history and deficiency letters for the requests the order covers, as sentences */
window.dsHistory = function dsHistory(order) {
  const ctx = getDocumentContext();
  try { return Correspondence.conferenceStatements(caseData, order.requests || [], conferenceVoice(ctx)).map(c => c.sentence); } catch { return []; }
};

/** The labels of the requests the order covers ("Interrogatory No. 3") */
window.dsRequestLabels = function dsRequestLabels(order) {
  const keys = new Set(order.requests || []);
  return Deficiencies.rows(caseData).filter(r => keys.has(r.key)).map(r => `${Deficiencies.kindName(r.kind)} No. ${r.number}`);
};

/** The first letter or conference about these requests, so costs are counted from when the dispute began */
window.dsSince = function dsSince(order) {
  const keys = new Set(order.requests || []);
  const dates = Correspondence.list(caseData).filter(e => !keys.size || (e.requests || []).some(k => keys.has(k))).map(e => e.date).filter(Boolean).sort();
  return dates[0] || "";
};

/** Drafts the motion ("expenses" or "sanctions") and its proposed order; returns the draft titles */
window.draftDiscoverySanctions = function draftDiscoverySanctions(id, kind = "sanctions", { include = "costs" } = {}) {
  const order = DiscoverySanctions.find(caseData, id);
  if (!order) { notify("That discovery order isn't in the case.", "error"); return []; }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const law = (ctx.jurisdiction && ctx.jurisdiction.id) || "US";
  const opts = { law, role: ctx.activeRole || "Movant", other: ctx.opposingRole || "the opposing party", history: dsHistory(order), requests: dsRequestLabels(order), since: dsSince(order), include };
  const title = kind === "expenses" ? "MOTION FOR EXPENSES OF MOTION TO COMPEL" : "MOTION FOR SANCTIONS FOR FAILURE TO OBEY DISCOVERY ORDER";
  const body = kind === "expenses" ? DiscoverySanctions.expensesHtml(caseData, order, opts) : DiscoverySanctions.sanctionsHtml(caseData, order, opts);
  const wrap = inner => `<div data-template="discovery-${kind}" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${inner}</div>`;
  createDraft(`discovery-${kind}`, kind === "expenses" ? "Motion for Expenses (Motion to Compel)" : "Motion for Discovery Sanctions",
    wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}`));
  const orderTitle = kind === "expenses" ? "[PROPOSED] ORDER ON MOTION FOR EXPENSES" : "[PROPOSED] ORDER ON MOTION FOR SANCTIONS";
  createDraft(`discovery-${kind}-order`, kind === "expenses" ? "Proposed Order (Expenses)" : "Proposed Order (Sanctions)",
    wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, orderTitle)}${chrome.titleBlock(orderTitle)}${DiscoverySanctions.proposedOrderHtml(caseData, order, { ...opts, kind })}`));
  saveCaseState();
  return [kind === "expenses" ? "Motion for Expenses (Motion to Compel)" : "Motion for Discovery Sanctions", kind === "expenses" ? "Proposed Order (Expenses)" : "Proposed Order (Sanctions)"];
};

window.renderDiscoverySanctions = function renderDiscoverySanctions() {
  const wrap = document.querySelector("#discoverySanctionsBox");
  if (!wrap) return;
  const orders = DiscoverySanctions.list(caseData);
  const rows = Deficiencies.rows(caseData);
  const reqPicker = (o) => rows.length ? `<details class="ds-requests"><summary>Requests the order covers (${(o.requests || []).length})</summary>
    ${rows.map(r => `<label class="ds-req"><input type="checkbox" data-ds-req="${esc(r.key)}"${(o.requests || []).includes(r.key) ? " checked" : ""}> ${esc(r.label)}: ${esc(r.text.slice(0, 90))}</label>`).join("")}</details>` : "";
  wrap.innerHTML = `
    <p class="ds-intro">After the court orders the other side to answer your discovery, record the order and the date they must comply. If they don't, you can ask the court for sanctions. You can also ask for the expenses of the motion to compel. Drafts only; nothing is filed.</p>
    <div class="ds-add" data-ds-add>
      <input class="field-input" name="title" placeholder="Order granting motion to compel" aria-label="Order title">
      <label>Entered <input class="field-input" type="date" name="enteredOn" required aria-label="Date entered"></label>
      <label>Comply by <input class="field-input" type="date" name="complyBy" aria-label="Comply by"></label>
      <button type="button" class="btn btn-primary" data-ds-new>Add the order</button>
    </div>
    ${orders.length ? `<ul class="ds-list">${orders.map(o => {
      const st = DiscoverySanctions.status(o);
      return `<li class="ds-order ds-${esc(st.state)}" data-ds="${esc(o.id)}">
        <div class="ds-head"><strong>${esc(o.title)}</strong> <span class="ds-meta">entered ${esc(DiscoveryResponse.formatDate(o.enteredOn))}</span>
          <button type="button" class="btn btn-small" data-ds-act="remove" aria-label="Remove ${esc(o.title)}">Remove</button></div>
        <div class="ds-status" role="status">${esc(st.text)}</div>
        <div class="ds-fields">
          <label>Comply by <input class="field-input" type="date" data-ds-field="complyBy" value="${esc(o.complyBy)}"></label>
          <label>Did they comply? <select class="field-input" data-ds-field="complied">${Object.entries(DiscoverySanctions.COMPLIED).map(([v, l]) => `<option value="${v}"${v === o.complied ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
          <label class="ds-check"><input type="checkbox" data-ds-field="expensesAwarded"${o.expensesAwarded ? " checked" : ""}> The order already awarded expenses</label>
        </div>
        ${reqPicker(o)}
        <input class="field-input ds-note" data-ds-field="note" value="${esc(o.note)}" placeholder="What they did or didn't do (goes in the motion)" aria-label="Note">
        ${o.complied === "no" || o.complied === "partly" || st.state === "overdue" ? `<fieldset class="ds-sanctions"><legend>What to ask the court for</legend>
          ${Object.entries(DiscoverySanctions.SANCTIONS).map(([k, s]) => `<label class="ds-check"><input type="checkbox" data-ds-sanction="${k}"${(o.sanctions || []).includes(k) ? " checked" : ""}> ${esc(s.label)}</label>`).join("")}
          <p class="field-hint">Courts usually start with the milder ones; dismissal or default is for willful or repeated failures.</p></fieldset>` : ""}
        <div class="ds-actions">
          <button type="button" class="btn" data-ds-act="expenses"${o.expensesAwarded ? " disabled title=\"Already awarded\"" : ""}>Ask for expenses</button>
          <button type="button" class="btn btn-primary" data-ds-act="sanctions"${o.complied === "yes" ? " disabled" : ""}>Ask for sanctions</button>
        </div>
      </li>`;
    }).join("")}</ul>` : `<p class="ds-empty">No discovery orders yet. Add one when the court rules on your motion to compel.</p>`}`;
};

window.openDiscoverySanctions = async function openDiscoverySanctions() {
  const wrap = document.createElement("div");
  wrap.id = "discoverySanctionsBox";
  wrap.className = "discovery-sanctions";
  const save = () => { saveCaseState(); renderDiscoverySanctions(); };
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-ds-new]")) return;
    const box = wrap.querySelector("[data-ds-add]");
    const f = Object.fromEntries([...box.querySelectorAll("input[name]")].map(i => [i.name, i.value]));
    holdCaseHistory?.();
    const out = DiscoverySanctions.add(caseData, f);
    if (out.error) { notify(out.error, "error"); return; }
    save();
  });
  wrap.addEventListener("change", ev => {
    const li = ev.target.closest("[data-ds]");
    if (!li) return;
    const id = li.dataset.ds;
    const o = DiscoverySanctions.find(caseData, id);
    if (!o) return;
    const t = ev.target;
    if (t.dataset.dsField) DiscoverySanctions.edit(caseData, id, { [t.dataset.dsField]: t.type === "checkbox" ? t.checked : t.value });
    if (t.dataset.dsReq) DiscoverySanctions.edit(caseData, id, { requests: [...li.querySelectorAll("[data-ds-req]:checked")].map(x => x.dataset.dsReq) });
    if (t.dataset.dsSanction) DiscoverySanctions.edit(caseData, id, { sanctions: [...li.querySelectorAll("[data-ds-sanction]:checked")].map(x => x.dataset.dsSanction) });
    if (t.dataset.dsField === "note") { saveCaseState(); return; }
    save();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-ds-act]");
    if (!b) return;
    const id = b.closest("[data-ds]").dataset.ds;
    if (b.dataset.dsAct === "remove") { DiscoverySanctions.remove(caseData, id); save(); return; }
    const titles = draftDiscoverySanctions(id, b.dataset.dsAct);
    if (titles.length) notify(`Drafted the ${titles.join(" and the ")}. Review them in Drafts before filing.`, "success");
  });
  const done = openDialog({ title: "After a discovery order", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderDiscoverySanctions();
  await done;
  saveCaseState();
};
