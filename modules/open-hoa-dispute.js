// Function Module: HOA dispute (#800). Notices and fines, the ledger, governing document sections, a records
// request and a hearing request. Logic in hoa-dispute.js.
window.hoaEsc = function hoaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the records request (which = "records") or a hearing request for noticeId; returns { title } or { error } */
window.draftHoaLetter = function draftHoaLetter(which = "records", noticeId = "") {
  const H = HoaDispute, h = H.read(caseData);
  if (!h.association) return { error: "Enter the association's name first." };
  const me = getDocumentContext().activeParty || "";
  let title, html;
  if (which === "records") { title = `Records request to ${h.association}`; html = H.recordsRequestHtml(caseData, { me }); }
  else if (which === "hearing") { html = H.hearingRequestHtml(caseData, noticeId, { me }); if (!html) return { error: `No notice ${noticeId}.` }; title = `Hearing request to ${h.association}`; }
  else return { error: "Letter is records or hearing." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderHoaDispute = function renderHoaDispute(wrap) {
  const H = HoaDispute, e = hoaEsc, h = H.read(caseData), t = H.totals(caseData);
  const f = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-hoa="${k}" value="${e(h[k])}" ${attrs}></label>`;
  const opts = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(typeof v === "string" ? v : v.name)}</option>`).join("");
  const rm = (list, id) => `<button type="button" class="btn btn-small" data-hoa-del="${list}:${e(id)}" aria-label="Remove ${e(id)}">Remove</button>`;
  wrap.innerHTML = `
    <p class="field-hint">Most HOA disputes turn on the declaration, bylaws and rules. Keep every letter, pay attention to cure dates and lien letters, and ask for a hearing in writing.</p>
    <p class="hoa-total">Charged ${e(H.money(t.charged))} · paid ${e(H.money(t.paid))} · <strong>balance ${e(H.money(t.balance))}</strong>${t.extras ? ` · fees, fines and interest ${e(H.money(t.extras))}` : ""}</p>
    <div class="hoa-grid">
      ${f("association", "Association")}${f("manager", "Management company")}${f("account", "Account number")}${f("property", "Property address")}
      <label class="hoa-wide">Association's address <input class="field-input" data-hoa="associationAddress" value="${e(h.associationAddress)}"></label>
      <label>State <select class="field-input" data-hoa="state"><option value="">Choose…</option>${opts(H.STATES, h.state)}</select></label>
      ${f("recordsRequestedOn", "Records asked for", 'type="date"')}${f("recordsReceivedOn", "Records received", 'type="date"')}
    </div>
    <h3 class="hoa-h">Notices and letters</h3>
    <ul class="hoa-list">${h.notices.map(n => `<li><strong>${e(H.NOTICE_KINDS[n.kind])}</strong> ${e(n.on)}${n.rule ? ` · ${e(n.rule)}` : ""}${n.amount ? ` · ${e(H.money(n.amount))}` : ""}${n.cureBy ? ` · cure by ${e(n.cureBy)}` : ""}${n.hearingOffered ? " · hearing offered" : ""}
      <label class="hoa-inline">Responded <input type="date" class="field-input" data-hoa-resp="${e(n.id)}" value="${e(n.respondedOn)}"></label>
      <button type="button" class="btn btn-small" data-hoa-hearing="${e(n.id)}">Draft hearing request</button> ${rm("notices", n.id)}</li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="hoa-grid hoa-add">
      <label>Date <input type="date" class="field-input" data-hoa-n="on"></label>
      <label>Kind <select class="field-input" data-hoa-n="kind">${opts(H.NOTICE_KINDS, "violation")}</select></label>
      <label>Rule cited <input class="field-input" data-hoa-n="rule" placeholder="Rule 4.2"></label>
      <label>Fine amount <input class="field-input" inputmode="decimal" data-hoa-n="amount"></label>
      <label>Cure or respond by <input type="date" class="field-input" data-hoa-n="cureBy"></label>
      <label class="hoa-check"><input type="checkbox" data-hoa-n="hearingOffered"> Offers a hearing</label>
      <button type="button" class="btn" data-hoa-add="notice">Add notice</button>
    </div>
    <h3 class="hoa-h">Ledger</h3>
    <ul class="hoa-list">${h.ledger.map(x => `<li>${e(x.on)} · ${e(H.LEDGER_KINDS[x.kind])} · ${e(H.money(x.amount))}${x.note ? ` · ${e(x.note)}` : ""} ${rm("ledger", x.id)}</li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="hoa-grid hoa-add">
      <label>Date <input type="date" class="field-input" data-hoa-l="on"></label>
      <label>Kind <select class="field-input" data-hoa-l="kind">${opts(H.LEDGER_KINDS, "assessment")}</select></label>
      <label>Amount <input class="field-input" inputmode="decimal" data-hoa-l="amount"></label>
      <label>Note <input class="field-input" data-hoa-l="note"></label>
      <button type="button" class="btn" data-hoa-add="entry">Add to ledger</button>
    </div>
    <h3 class="hoa-h">Governing documents</h3>
    <ul class="hoa-list">${h.sections.map(s => `<li>${e(s.doc)}${s.section ? ` § ${e(s.section)}` : ""}${s.says ? `: ${e(s.says)}` : ""} ${rm("sections", s.id)}</li>`).join("") || `<li class="field-hint">Add the sections the notices rely on.</li>`}</ul>
    <div class="hoa-grid hoa-add">
      <label>Document <select class="field-input" data-hoa-s="doc"><option>Declaration</option><option>Bylaws</option><option>Rules and regulations</option><option>Architectural guidelines</option></select></label>
      <label>Section <input class="field-input" data-hoa-s="section" placeholder="7.3"></label>
      <label class="hoa-wide">What it says <input class="field-input" data-hoa-s="says"></label>
      <button type="button" class="btn" data-hoa-add="section">Add section</button>
    </div>
    <div class="hoa-actions"><button type="button" class="btn btn-primary" data-hoa-records>Draft a records request</button></div>
    <div class="hoa-warn">${H.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openHoaDispute = async function openHoaDispute() {
  const wrap = document.createElement("div");
  wrap.className = "hoa-dispute";
  const draw = () => renderHoaDispute(wrap);
  draw();
  const H = HoaDispute;
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const val = sel => { const el = wrap.querySelector(sel); return el ? (el.type === "checkbox" ? el.checked : el.value) : ""; };
  const letter = r => { if (r.error) return notify(r.error, "error"); notify(`Drafted "${r.title}".`, "success"); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.hoa) done(H.set(caseData, { [t.dataset.hoa]: t.value }));
    else if (t.dataset.hoaResp) done(H.respond(caseData, t.dataset.hoaResp, { respondedOn: t.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.hoaAdd === "notice") done(H.addNotice(caseData, { on: val('[data-hoa-n="on"]'), kind: val('[data-hoa-n="kind"]'), rule: val('[data-hoa-n="rule"]'), amount: val('[data-hoa-n="amount"]'), cureBy: val('[data-hoa-n="cureBy"]'), hearingOffered: val('[data-hoa-n="hearingOffered"]') }));
    else if (b.dataset.hoaAdd === "entry") done(H.addEntry(caseData, { on: val('[data-hoa-l="on"]'), kind: val('[data-hoa-l="kind"]'), amount: val('[data-hoa-l="amount"]'), note: val('[data-hoa-l="note"]') }));
    else if (b.dataset.hoaAdd === "section") done(H.addSection(caseData, { doc: val('[data-hoa-s="doc"]'), section: val('[data-hoa-s="section"]'), says: val('[data-hoa-s="says"]') }));
    else if (b.dataset.hoaDel) { const [list, id] = b.dataset.hoaDel.split(":"); H.remove(caseData, list, id); done(); }
    else if (b.dataset.hoaHearing) letter(draftHoaLetter("hearing", b.dataset.hoaHearing));
    else if (b.hasAttribute("data-hoa-records")) letter(draftHoaLetter("records"));
  });
  await openDialog({ title: "HOA dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
