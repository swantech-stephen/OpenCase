// Function Module: Debt collector letters (#823). Each collector, the dispute window, a log of calls and letters with
// flags to check, and drafts of the dispute, a stop or writing-only letter and a complaint summary. Logic in
// debt-collectors.js.
window.dcEsc = function dcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts "dispute", "stop", "writing" (writing only) for a collector, or "complaint"; returns { title } or { error } */
window.draftDebtCollectorDoc = function draftDebtCollectorDoc(which = "dispute", collectorId = "") {
  const D = DebtCollectors, t = D.read(caseData), c = t.collectors.find(x => x.id === collectorId);
  const name = getDocumentContext?.().activeParty?.name || "";
  if (which !== "complaint" && !c) return { error: "Pick a collector first." };
  const [title, html] = which === "dispute" ? [`Debt dispute and validation request to ${c.name}`, D.disputeHtml(caseData, c.id, { name })]
    : which === "stop" ? [`Stop contact letter to ${c.name}`, D.stopHtml(caseData, c.id, { name })]
    : which === "writing" ? [`Writing-only letter to ${c.name}`, D.stopHtml(caseData, c.id, { name, writingOnly: true })]
    : which === "complaint" ? ["Debt collector complaint summary", D.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute, stop, writing or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDebtCollectors = function renderDebtCollectors(wrap) {
  const D = DebtCollectors, e = dcEsc, t = D.read(caseData), fl = D.flags(caseData);
  const flagBy = Object.fromEntries(fl.map(f => [f.contactId, f.reasons]));
  const opts = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(l)}</option>`).join("");
  const date = (c, k, label) => `<label>${label} <input type="date" class="field-input" data-dc="${e(c.id)}:${k}" value="${e(c[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">For collection letters and calls before anyone sues. If you've been sued, use Sued over a debt as well.</p>
    <h3 class="dc-h">Collectors</h3>
    <ul class="dc-list">${t.collectors.map(c => `<li class="dc-item">
      <div><strong>${e(c.name)}</strong> <span class="dc-meta">${c.account ? `account ending ${e(c.account)}` : ""}${c.amount ? ` · ${e(D.money(c.amount))}` : ""}${c.creditor ? ` · original creditor ${e(c.creditor)}` : ""}${D.disputeBy(c) ? ` · dispute by ${e(D.disputeBy(c))}` : ""}</span></div>
      <div class="dc-row">${date(c, "noticeReceivedOn", "First letter received")}${date(c, "disputedOn", "Disputed")}${date(c, "validatedOn", "Validation received")}${date(c, "stopSentOn", "Stop letter sent")}
        <label class="dc-check"><input type="checkbox" data-dc-writing="${e(c.id)}"${c.writingOnly ? " checked" : ""}> Writing only</label></div>
      <div class="dc-row"><button type="button" class="btn btn-small" data-dc-doc="dispute:${e(c.id)}">Draft dispute</button><button type="button" class="btn btn-small" data-dc-doc="writing:${e(c.id)}">Draft writing-only letter</button>
        <button type="button" class="btn btn-small" data-dc-doc="stop:${e(c.id)}">Draft stop letter</button><button type="button" class="btn btn-small" data-dc-del="collectors:${e(c.id)}">Remove</button></div></li>`).join("") || '<li class="field-hint">No collectors yet.</li>'}</ul>
    <div class="dc-add" data-dc-add="collector"><input class="field-input" name="name" placeholder="Collector name"><input class="field-input" name="account" placeholder="Account (last 4)"><input class="field-input" name="amount" placeholder="Amount claimed">
      <input class="field-input" name="creditor" placeholder="Original creditor"><input type="date" class="field-input" name="noticeReceivedOn" title="First letter received"><button type="button" class="btn" data-dc-go="collector">Add</button></div>
    ${t.collectors.length ? `<h3 class="dc-h">Calls and letters</h3>
    <ul class="dc-list">${t.contacts.map(k => `<li class="dc-item${flagBy[k.id] ? " dc-flagged" : ""}"><div><strong>${e(k.at.replace("T", " "))}</strong> <span class="dc-meta">${e((t.collectors.find(c => c.id === k.collectorId) || {}).name)} · ${e(D.HOW[k.how])} · ${e(D.WHO[k.who])}${k.note ? ` · ${e(k.note)}` : ""}</span>
      <button type="button" class="btn btn-small" data-dc-del="contacts:${e(k.id)}">Remove</button></div>${flagBy[k.id] ? `<p class="dc-note">${flagBy[k.id].map(e).join("<br>")}</p>` : ""}</li>`).join("") || '<li class="field-hint">Log each call, text and letter as it happens.</li>'}</ul>
    <div class="dc-add" data-dc-add="contact"><select class="field-input" name="collectorId">${t.collectors.map(c => `<option value="${e(c.id)}">${e(c.name)}</option>`).join("")}</select><input type="datetime-local" class="field-input" name="at">
      <select class="field-input" name="how">${opts(D.HOW, "call")}</select><select class="field-input" name="who">${opts(D.WHO, "me")}</select><input class="field-input" name="note" placeholder="What they said"><button type="button" class="btn" data-dc-go="contact">Log</button></div>` : ""}
    <div class="dc-actions"><button type="button" class="btn" data-dc-doc="complaint:">Draft complaint summary (CFPB or attorney general)</button></div>
    <div class="dc-warn">${D.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">The flags are things to check, not findings. Information, not legal advice.</p>`;
};

window.openDebtCollectors = async function openDebtCollectors() {
  const D = DebtCollectors, wrap = document.createElement("div");
  wrap.className = "debt-collectors";
  const draw = () => renderDebtCollectors(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.dc) { const [id, k] = x.dataset.dc.split(":"); done(D.updateCollector(caseData, id, { [k]: x.value })); }
    else if (x.dataset.dcWriting) done(D.updateCollector(caseData, x.dataset.dcWriting, { writingOnly: x.checked }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.dcDoc) { const [which, id] = b.dataset.dcDoc.split(":"); const r = draftDebtCollectorDoc(which, id); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.dcDel) { const [list, id] = b.dataset.dcDel.split(":"); D.remove(caseData, list, id); return done(); }
    if (b.dataset.dcGo) {
      const row = wrap.querySelector(`[data-dc-add="${b.dataset.dcGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.dcGo === "collector" ? D.addCollector(caseData, { name: v("name"), account: v("account"), amount: v("amount"), creditor: v("creditor"), noticeReceivedOn: v("noticeReceivedOn") })
        : D.addContact(caseData, { collectorId: v("collectorId"), at: v("at"), how: v("how"), who: v("who"), note: v("note") }));
    }
  });
  await openDialog({ title: "Debt collector letters", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
