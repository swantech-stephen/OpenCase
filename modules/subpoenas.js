// Subpoenas to people outside the case (issue #319): draft one for documents or testimony, track its service, the
// date to respond, objections and what was produced. Produced records come in as exhibits tagged with the subpoena;
// notice to the other parties is logged in correspondence (Correspondence).
//
//   caseData.subpoenas = [{ id, recipient, address, kind: "documents" | "testimony" | "both", items: [text],
//                           dueOn, place, issuedOn, serviceId, noticeId, objections, produced: [exhibit uid], closed }]
//
// Pure logic with no DOM code, shared by the browser (window.Subpoenas) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Subpoenas = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const iso = v => ((typeof module === "object" && module.exports) ? require("./date-input") : self.DateInput).iso(v);   // 3/3/2026, March 3, 2026…
  const KINDS = { documents: "Documents", testimony: "Testimony", both: "Documents and testimony" };
  const list = caseData => (Array.isArray(caseData.subpoenas) ? caseData.subpoenas : (caseData.subpoenas = []));
  const find = (caseData, id) => list(caseData).find(s => str(s.id).toLowerCase() === str(id).trim().toLowerCase()) || null;

  function clean(f) {
    const items = (Array.isArray(f.items) ? f.items : str(f.items).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter(Boolean).slice(0, 60);
    return {
      recipient: str(f.recipient).trim().slice(0, 200),
      address: str(f.address).trim().slice(0, 400),
      kind: KINDS[f.kind] ? f.kind : "documents",
      items,
      dueOn: iso(f.dueOn), place: str(f.place).trim().slice(0, 300), issuedOn: iso(f.issuedOn),
      objections: str(f.objections).trim().slice(0, 4000),
      closed: !!f.closed
    };
  }
  function add(caseData, fields) {
    const c = clean(fields);
    if (!c.recipient) return { error: "Name who the subpoena is for." };
    if (c.kind !== "testimony" && !c.items.length) return { error: "List the documents to produce, one per line." };
    const n = list(caseData).reduce((m, s) => Math.max(m, Number(str(s.id).replace(/\D/g, "")) || 0), 0) + 1;
    const s = { id: `SP${n}`, ...c, serviceId: "", noticeId: "", produced: [] };
    list(caseData).push(s);
    return { subpoena: s };
  }
  function edit(caseData, id, fields) {
    const s = find(caseData, id);
    if (!s) return { error: `No subpoena ${id}.` };
    const c = clean({ ...s, ...fields });
    if (!c.recipient) return { error: "Name who the subpoena is for." };
    Object.assign(s, c);
    return { subpoena: s };
  }

  /** The tag its produced records carry */
  const tagOf = s => `Subpoena ${s.id}`;

  /** Where it stands: draft → served → (objected) → produced / overdue → closed */
  function status(caseData, s, today) {
    const served = s.serviceId ? (caseData.service || []).find(e => e.id === s.serviceId) : null;
    if (s.closed) return { state: "closed", text: "Closed" };
    if ((s.produced || []).length) return { state: "produced", text: `${s.produced.length} record${s.produced.length === 1 ? "" : "s"} produced` };
    if (s.objections) return { state: "objected", text: "Objections received" };
    if (!served) return { state: "draft", text: "Not served yet" };
    if (s.dueOn && today && s.dueOn < today) return { state: "overdue", text: `No response; it was due ${s.dueOn}` };
    return { state: "served", text: `Served ${served.on || ""}${s.dueOn ? `; response due ${s.dueOn}` : ""}`.trim() };
  }

  /** Correspondence entry for notice to the other parties of the subpoena */
  function noticeEntry(caseData, s, { date, with: to = "", method = "Email" } = {}) {
    return { date: iso(date), type: "sent", method, with: to, topic: `Notice of subpoena ${s.id} to ${s.recipient}`,
      summary: `Notice that a subpoena for ${KINDS[s.kind].toLowerCase()} is being served on ${s.recipient}${s.dueOn ? `, to respond by ${s.dueOn}` : ""}${s.items.length ? `. It asks for: ${s.items.join("; ")}` : ""}.` };
  }

  /** A draft subpoena filled from the record, for the user to put on their court's form */
  function draftHtml(caseData, s, { requester = "", place = "" } = {}) {
    const info = caseData.caseInfo || {};
    const due = s.dueOn ? new Date(`${s.dueOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "____________";
    const where = s.place || place || "____________________";
    const docs = s.kind !== "testimony";
    const testify = s.kind !== "documents";
    return `<p class="sp-caption">${esc(info.court || "[Court]")}</p>
      <p class="sp-caption">${esc(info.plaintiff || "")}, Plaintiff,<br>v.<br>${esc(info.defendant || "")}, Defendant.${info.caseNumber ? `<br>Case No. ${esc(info.caseNumber)}` : ""}</p>
      <h1>Subpoena ${docs && testify ? "to testify and produce documents" : docs ? "to produce documents" : "to testify"}</h1>
      <p>To: <strong>${esc(s.recipient)}</strong>${s.address ? `<br>${esc(s.address).replace(/\n/g, "<br>")}` : ""}</p>
      ${testify ? `<p>YOU ARE COMMANDED to appear at ${esc(where)} on ${esc(due)} to testify in this case.</p>` : ""}
      ${docs ? `<p>YOU ARE COMMANDED to produce the following documents, electronically stored information or objects at ${esc(where)} on or before ${esc(due)}, and to permit inspection and copying:</p>
      <ol>${s.items.map(t => `<li>${esc(t)}</li>`).join("")}</ol>` : ""}
      <p>Requested by: ${esc(requester || "____________________")}</p>
      <p class="sp-sign">Issued: ____________<br><br>______________________________<br>Clerk of Court or attorney authorized to issue</p>
      <p class="sp-note">Filled in from your record. Courts have their own subpoena forms and rules on who may issue one, notice to the other parties before service, fees and mileage, and the recipient's rights: use your court's form and check those rules before you serve it.</p>`;
  }

  /** Subpoenas past their response date with nothing produced and no objections, for the overview */
  const overdue = (caseData, today) => list(caseData).filter(s => status(caseData, s, today).state === "overdue");

  return { KINDS, list, find, add, edit, tagOf, status, noticeEntry, draftHtml, overdue };
});
