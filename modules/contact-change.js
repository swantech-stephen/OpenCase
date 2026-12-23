// Changing my address or contact info (#776). A party who moves and doesn't tell the court and the other side misses
// notices, hearing dates and orders, and a case can be dismissed for it. Recording a change updates the filer's
// address, phone and email (so every new draft's signature block uses them), keeps the old ones, and tracks the
// notice: drafted, filed, served, and the other places to update. Kept as:
//
//   caseData.contactChanges = [{ id: "C1", effectiveOn, recordedOn, before: { address, phone, email },
//                                after: { address, phone, email }, filedOn, servedOn, done: { efiling, docketWatch,
//                                postOffice, otherCases } }]
//
// Pure logic with no DOM code, shared by the browser (window.ContactChange) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ContactChange = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const FILE_WITHIN = 7;   // courts set their own rules; many say "promptly"
  const FIELDS = { address: "filerAddress", phone: "filerPhone", email: "filerEmail" };
  const OTHER_STEPS = {
    efiling: "Update your e-filing account",
    docketWatch: "Update the email for court notices (docket alerts)",
    postOffice: "Forward mail at the post office",
    otherCases: "Tell the court in any other case you have"
  };

  const list = caseData => (Array.isArray(caseData && caseData.contactChanges) ? caseData.contactChanges : []);
  const current = caseData => { const i = (caseData && caseData.caseInfo) || {}; return { address: str(i.filerAddress), phone: str(i.filerPhone), email: str(i.filerEmail) }; };
  const nextId = caseData => `C${list(caseData).reduce((m, c) => Math.max(m, Number(String(c.id).slice(1)) || 0), 0) + 1}`;

  /**
   * Records a change and updates the filer's contact info. fields: { address?, phone?, email?, effectiveOn? }.
   * Returns { change } or { error }.
   */
  function record(caseData, fields = {}, { today = todayIso() } = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const before = current(caseData);
    const after = { ...before };
    let changed = false;
    for (const k of Object.keys(FIELDS)) {
      if (!(k in fields)) continue;
      const v = k === "address" ? str(fields[k]).replace(/[ \t]*\n[ \t]*/g, "\n").slice(0, 300) : str(fields[k]).slice(0, 120);
      if (k === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { error: "That email doesn't look right." };
      if (v !== before[k]) { after[k] = v; changed = true; }
    }
    if (!changed) return { error: "Nothing changed: enter the new address, phone or email." };
    const effectiveOn = str(fields.effectiveOn) || today;
    if (!ISO.test(effectiveOn)) return { error: "The date must be YYYY-MM-DD." };
    if (!caseData.caseInfo || typeof caseData.caseInfo !== "object") caseData.caseInfo = {};
    for (const [k, key] of Object.entries(FIELDS)) caseData.caseInfo[key] = after[k];
    if (!Array.isArray(caseData.contactChanges)) caseData.contactChanges = [];
    const change = { id: nextId(caseData), effectiveOn, recordedOn: today, before, after, filedOn: "", servedOn: "", done: {} };
    caseData.contactChanges.push(change);
    return { change };
  }

  /** Marks progress on a change: { filedOn, servedOn, done: { step: true } }. Returns { change } or { error }. */
  function update(caseData, id, fields = {}) {
    const c = list(caseData).find(x => x.id === id);
    if (!c) return { error: `No change ${id}.` };
    for (const k of ["filedOn", "servedOn"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (v && !ISO.test(v)) return { error: `${k} must be a date (YYYY-MM-DD).` };
      c[k] = v;
    }
    if (fields.done && typeof fields.done === "object") {
      if (!c.done || typeof c.done !== "object") c.done = {};
      for (const [k, v] of Object.entries(fields.done)) {
        if (!(k in OTHER_STEPS)) return { error: `Unknown step ${k}.` };
        c.done[k] = v === true || v === "true" || v === "on";
      }
    }
    return { change: c };
  }

  /** What changed, in words: ["mailing address", "phone"] */
  const whatChanged = c => Object.keys(FIELDS).filter(k => str(c.before && c.before[k]) !== str(c.after && c.after[k])).map(k => ({ address: "mailing address", phone: "phone", email: "email" }[k]));
  /** The latest change */
  const latest = caseData => list(caseData)[list(caseData).length - 1] || null;

  function checklist(c, { watching = false } = {}) {
    if (!c) return [];
    const done = c.done || {};
    return [
      { text: "Notice of change of address filed with the clerk", done: !!c.filedOn },
      { text: "A copy served on every other party", done: !!c.servedOn },
      ...Object.entries(OTHER_STEPS).filter(([k]) => k !== "docketWatch" || watching).map(([k, text]) => ({ key: k, text, done: !!done[k] }))
    ];
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const out = [], c = latest(caseData);
    const info = current(caseData);
    if (!info.address) out.push("No mailing address on file. The court and the other side need one to send you notices.");
    if (!c) return out;
    const by = addDays(c.recordedOn > c.effectiveOn ? c.recordedOn : c.effectiveOn, FILE_WITHIN);
    if (!c.filedOn) out.push(by < today ? `The notice isn't marked filed yet (aim was ${longDate(by)}). Until it's filed, the court will keep using your old ${whatChanged(c).join(" and ")}.` : `File the notice by ${longDate(by)}. Many courts require a self-represented party to keep their address current and can dismiss a case for missed notices.`);
    if (c.filedOn && !c.servedOn) out.push("Serve a copy on every other party too, so they stop using the old address.");
    return out;
  }

  /** The body of the notice (the caller adds caption, signature and certificate) */
  function noticeHtml(caseData, id, { party = "Plaintiff", name = "" } = {}) {
    const c = list(caseData).find(x => x.id === id) || latest(caseData);
    if (!c) return "";
    const changed = whatChanged(c);
    const rows = [["Mailing address", c.after.address], ["Telephone", c.after.phone], ["Email", c.after.email]].filter(([, v]) => v);
    return `<p>PLEASE TAKE NOTICE that ${esc(name || party)}, ${esc(party)}, has a new ${esc(changed.join(" and ") || "contact information")}, effective ${esc(longDate(c.effectiveOn))}. All future notices, orders, pleadings and correspondence in this case should be sent to:</p>
      <p style="margin-left: 0.5in; white-space: pre-line;">${rows.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join("<br>")}</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const c = latest(caseData);
    if (!c || c.filedOn) return [];
    const due = addDays(c.recordedOn > c.effectiveOn ? c.recordedOn : c.effectiveOn, FILE_WITHIN);
    return [{ id: `contact-change-${c.id}`, type: "filing", kind: "contact-change", title: "File a notice of change of address", due,
      rule: "Courts expect a prompt notice when your address or contact info changes", steps: ["File the notice with the clerk.", "Serve a copy on every other party.", "Update your e-filing account."], servedOn: "", method: "", count: 1, done: false }];
  }

  return { FILE_WITHIN, OTHER_STEPS, list, current, record, update, whatChanged, latest, checklist, warnings, noticeHtml, deadlineEntries };
});
