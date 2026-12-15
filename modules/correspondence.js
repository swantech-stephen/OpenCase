// Correspondence and meet-and-confer log (issue #174): letters, emails, calls and conferences with opposing
// counsel, the discovery requests each concerns, agreed extensions (which move those requests' due dates) and
// follow-up dates, plus the facts a good-faith conference certificate needs. Pure logic shared by the browser
// and the tests; the dialog is open-correspondence.js.
//
//   caseData.correspondence = [{ id, date, type, method, with, topic, summary, requests: ["documentRequests:<id>"],
//                                extendedTo, followUp, record }]
//   type: sent | received | conference; dates are "YYYY-MM-DD"; record is an exhibit's uid (the letter itself).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Correspondence = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const responses = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const sides = () => (isNode ? require("./party-side") : self.PartySide);

  const TYPES = { sent: "Sent", received: "Received", conference: "Conference" };
  const METHODS = ["Letter", "Email", "Phone call", "Video call", "In person"];
  const KINDS = [
    { kind: "interrogatories", listKey: "interrogatories", short: "Interrog." },
    { kind: "documentRequests", listKey: "documentRequests", short: "RFP" },
    { kind: "admissions", listKey: "timeline", short: "RFA" }
  ];
  const str = v => (v == null ? "" : String(v));
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const newId = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  function list(caseData) {
    if (!Array.isArray(caseData.correspondence)) caseData.correspondence = [];
    caseData.correspondence = caseData.correspondence.filter(e => e && typeof e === "object");
    return caseData.correspondence;
  }

  /** Newest first. */
  function sorted(caseData) {
    return list(caseData).slice().sort((a, b) => str(b.date).localeCompare(str(a.date)));
  }

  function clean(entry) {
    return {
      date: iso(entry.date),
      type: TYPES[entry.type] ? entry.type : "sent",
      method: str(entry.method).trim() || "Letter",
      with: str(entry.with).trim(),
      topic: str(entry.topic).trim(),
      summary: str(entry.summary).trim(),
      requests: Array.isArray(entry.requests) ? [...new Set(entry.requests.map(str).filter(k => /^(interrogatories|documentRequests|admissions):./.test(k)))] : [],
      extendedTo: iso(entry.extendedTo),
      followUp: iso(entry.followUp),
      record: str(entry.record)
    };
  }

  function add(caseData, entry) {
    const e = { id: newId("corr"), ...clean(entry) };
    list(caseData).push(e);
    applyExtension(caseData, e);
    return e;
  }

  function update(caseData, id, entry) {
    const e = list(caseData).find(x => x.id === id);
    if (!e) return null;
    Object.assign(e, clean({ ...e, ...entry }));
    applyExtension(caseData, e);
    return e;
  }

  function remove(caseData, id) {
    const before = list(caseData).length;
    caseData.correspondence = list(caseData).filter(e => e.id !== id);
    return caseData.correspondence.length < before;
  }

  // A key that lasts for a request: discovery items have ids; requests for admission (chronology items) get a uid
  // With `readOnly`, an item without one gets a key for this call only (`fallback`) and the case is left unchanged
  function keyOf(kind, item, readOnly = false, fallback = "") {
    if (kind === "admissions") {
      if (!item.uid) { if (readOnly) return `admissions:~${fallback}`; item.uid = newId("ev"); }
      return `admissions:${item.uid}`;
    }
    if (!item.id) { if (readOnly) return `${kind}:~${fallback}`; item.id = newId("disc"); }
    return `${kind}:${item.id}`;
  }

  /**
   * Every discovery request either side served, with a lasting key and a label like "Their RFP 3" or "Our Interrog. 2".
   * Requests for admission are chronology items served as requests (they have a servedBy and request text).
   */
  function requests(caseData, { readOnly = false } = {}) {
    const role = caseData.partyRole;
    const out = [];
    KINDS.forEach(k => {
      const items = Array.isArray(caseData[k.listKey]) ? caseData[k.listKey] : [];
      const usable = k.kind === "admissions" ? items.filter(i => i && i.servedBy && str(i.event).trim()) : items.filter(i => i && typeof i === "object");
      const numbers = responses().servedNumbers(usable, role);
      usable.forEach((item, i) => {
        const ours = sides().isOurs(item, role);
        out.push({
          key: keyOf(k.kind, item, readOnly, i), kind: k.kind, item, number: numbers[i], ours,
          label: `${ours ? "Our" : "Their"} ${k.short} ${numbers[i]}`,
          text: str(k.kind === "admissions" ? item.event : item.text)
        });
      });
    });
    return out;
  }

  /**
   * An agreed extension moves each linked request's response date ("Response extended to"), unless that request
   * already has a later one. Returns the number of requests changed.
   */
  function applyExtension(caseData, entry) {
    if (!entry || !iso(entry.extendedTo) || !entry.requests.length) return 0;
    const byKey = new Map(requests(caseData).map(r => [r.key, r]));
    let changed = 0;
    entry.requests.forEach(key => {
      const r = byKey.get(key);
      if (!r) return;
      if (iso(r.item.extendedTo) && r.item.extendedTo >= entry.extendedTo) return;
      r.item.extendedTo = entry.extendedTo;
      changed++;
    });
    return changed;
  }

  /** Follow-ups due on or before `today` ("YYYY-MM-DD"), oldest first. */
  function followUpsDue(caseData, today) {
    // Read-only: list() would add an empty `correspondence` to a case that has none, which makes a freshly loaded
    // cloud copy look edited (and then merges it with itself)
    const entries = Array.isArray(caseData && caseData.correspondence) ? caseData.correspondence.filter(e => e && typeof e === "object") : [];
    return entries.filter(e => iso(e.followUp) && e.followUp <= today).sort((a, b) => a.followUp.localeCompare(b.followUp));
  }

  /**
   * What a good-faith conference certificate states: the conferences and letters about the chosen requests (or all,
   * when none are chosen), oldest first, each as one sentence.
   */
  const article = w => (/^[aeio]/i.test(str(w).trim()) ? "an" : "a");
  // `by` is who made the contact ("counsel", or a party representing themselves, by name); `other` is who was
  // contacted when the entry doesn't say
  function conferenceStatements(caseData, requestKeys = [], { by = "counsel", other = "opposing counsel" } = {}) {
    const want = new Set(requestKeys);
    const labels = new Map(requests(caseData).map(r => [r.key, r.label]));
    return list(caseData)
      .filter(e => !want.size || e.requests.some(k => want.has(k)))
      .slice().sort((a, b) => str(a.date).localeCompare(str(b.date)))
      .map(e => {
        const about = e.requests.filter(k => !want.size || want.has(k)).map(k => labels.get(k)).filter(Boolean);
        const verb = e.type === "conference" ? `conferred with ${e.with || other} by ${e.method.toLowerCase()}`
          : e.type === "received" ? `received ${article(e.method)} ${e.method.toLowerCase()} from ${e.with || other}`
          : `sent ${article(e.method)} ${e.method.toLowerCase()} to ${e.with || other}`;
        const topic = e.topic ? ` regarding ${e.topic.replace(/[.\s]+$/, "")}` : "";
        const reqs = about.length ? ` (${about.join(", ")})` : "";
        const summary = e.summary ? ` ${e.summary.replace(/\s+$/, "")}${/[.!?]$/.test(e.summary.trim()) ? "" : "."}` : "";
        return { id: e.id, date: e.date, type: e.type, sentence: `On ${e.date || "[date]"}, ${by} ${verb}${topic}${reqs}.${summary}` };
      });
  }

  return { TYPES, METHODS, list, sorted, add, update, remove, requests, applyExtension, followUpsDue, conferenceStatements };
});
