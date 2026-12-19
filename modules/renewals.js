// Dates and renewals (#1071): licenses, permits, certifications, leases, contracts, insurance, registrations and
// warranties a business, a farm or a person has to keep current. Each item has a due date, how often it comes back
// and, for a lease or contract, how many days before the due date notice has to be given. They feed the deadline
// list. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Renewals = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = [
    { id: "license", label: "License", every: 12 },
    { id: "permit", label: "Permit", every: 12 },
    { id: "certification", label: "Certification", every: 12 },
    { id: "lease", label: "Lease", every: 0, notice: 60 },
    { id: "contract", label: "Contract", every: 0, notice: 30 },
    { id: "insurance", label: "Insurance policy", every: 12 },
    { id: "registration", label: "Registration", every: 12 },
    { id: "warranty", label: "Warranty", every: 0 },
    { id: "tax", label: "Tax filing or payment", every: 12 },
    { id: "other", label: "Something else", every: 0 }
  ];
  const EVERY = [
    { months: 0, label: "Once" }, { months: 1, label: "Every month" }, { months: 3, label: "Every 3 months" },
    { months: 6, label: "Every 6 months" }, { months: 12, label: "Every year" }, { months: 24, label: "Every 2 years" },
    { months: 36, label: "Every 3 years" }, { months: 60, label: "Every 5 years" }
  ];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const kindOf = id => KINDS.find(k => k.id === id) || KINDS[KINDS.length - 1];
  const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const clean = (s, n = 200) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
  const newId = () => `rn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  function addDays(iso, days) {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  /** Adds months, keeping the day or the month's last day (Jan 31 + 1 month = Feb 28/29) */
  function addMonths(iso, months, day) {
    const [y, m, dd] = iso.split("-").map(Number);
    const d = day || dd;
    const total = y * 12 + (m - 1) + months;
    const ny = Math.floor(total / 12), nm = total % 12;
    const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return `${ny}-${String(nm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  }

  function list(caseData) {
    const rows = caseData && Array.isArray(caseData.renewals) ? caseData.renewals : [];
    return rows.filter(r => r && r.id && r.title).slice().sort((a, b) => (a.done !== b.done ? (a.done ? 1 : -1) : (a.due || "9") < (b.due || "9") ? -1 : 1));
  }

  function normalize(input) {
    const k = kindOf(input.kind);
    const every = Number.isFinite(Number(input.every)) && input.every !== "" && input.every != null ? Math.max(0, Math.min(120, Math.round(Number(input.every)))) : k.every;
    const notice = input.notice != null && input.notice !== "" ? Math.max(0, Math.min(730, Math.round(Number(input.notice) || 0))) : (k.notice || 0);
    return {
      title: clean(input.title, 140), kind: k.id, due: ISO.test(String(input.due || "")) ? input.due : "",
      every, notice, who: clean(input.who, 120), number: clean(input.number, 80), notes: clean(input.notes, 500),
      exhibitUid: clean(input.exhibitUid, 80)
    };
  }

  /** Adds one: { title, kind, due (YYYY-MM-DD), every (months, 0 = once), notice (days), who, number, notes } */
  function add(caseData, input = {}) {
    const r = normalize(input);
    if (!r.title) return { error: "Give it a name, like \"Food handler permit\" or \"Barn lease\"." };
    if (!r.due) return { error: "Enter the date it's due or ends." };
    if (!Array.isArray(caseData.renewals)) caseData.renewals = [];
    const item = { id: newId(), ...r, done: false, history: [] };
    caseData.renewals.push(item);
    return { item };
  }

  function update(caseData, id, patch = {}) {
    const r = list(caseData).find(x => x.id === id);
    if (!r) return { error: "No date with that id." };
    const merged = normalize({ ...r, ...patch });
    if (!merged.title || !merged.due) return { error: "A name and a date are needed." };
    if (patch.due && patch.due !== r.due) delete r.day;
    Object.assign(r, merged);
    if (patch.done != null) r.done = !!patch.done;
    return { item: r };
  }

  function remove(caseData, id) {
    if (!Array.isArray(caseData.renewals)) return false;
    const n = caseData.renewals.length;
    caseData.renewals = caseData.renewals.filter(r => r.id !== id);
    return caseData.renewals.length < n;
  }

  /** Renewed (or handled): a repeating item moves to its next date; a one-time item is marked done */
  function markRenewed(caseData, id, { on = todayIso() } = {}) {
    const r = list(caseData).find(x => x.id === id);
    if (!r) return { error: "No date with that id." };
    if (!Array.isArray(r.history)) r.history = [];
    r.history.push({ due: r.due, renewedOn: on });
    if (r.every > 0) {
      const day = r.day || Number(r.due.slice(8));
      r.day = day;
      let next = addMonths(r.due, r.every, day);
      while (next <= on) next = addMonths(next, r.every, day);
      r.due = next;
      r.done = false;
    } else r.done = true;
    return { item: r };
  }

  /** The last day to give notice (lease or contract), or "" */
  const noticeBy = r => (r.notice > 0 && r.due ? addDays(r.due, -r.notice) : "");

  /** Entries for DeadlineRules.list: the due date, and the notice date when there is one and it hasn't passed */
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    for (const r of list(caseData)) {
      if (!r.due) continue;
      const k = kindOf(r.kind);
      const what = `${r.title}${r.number ? ` (${r.number})` : ""}`;
      const base = { type: "renewal", kind: "renewal", servedOn: "", method: "", count: 1, steps: [] };
      const nb = noticeBy(r);
      if (nb && !r.done && nb >= today) out.push({ ...base, id: `rn-notice-${r.id}`, title: `Last day to give notice: ${what}`, due: nb, rule: `${r.notice} days before it ${r.kind === "lease" || r.kind === "contract" ? "renews or ends" : "is due"} (${r.due}). Check the ${k.label.toLowerCase()} for the exact notice terms.`, done: false });
      out.push({ ...base, id: `rn-${r.id}`, title: r.kind === "warranty" ? `Warranty ends: ${what}` : r.kind === "lease" || r.kind === "contract" ? `${k.label} renews or ends: ${what}` : `Renew: ${what}`, due: r.due, rule: r.every > 0 ? `${(EVERY.find(e => e.months === r.every) || { label: `Every ${r.every} months` }).label}${r.who ? `, with ${r.who}` : ""}` : (r.who ? `With ${r.who}` : ""), done: !!r.done });
    }
    return out;
  }

  /** A short text summary for the agent */
  function summary(caseData, { today = todayIso() } = {}) {
    const rows = list(caseData).filter(r => !r.done);
    if (!rows.length) return "No dates or renewals kept yet.";
    return rows.map(r => `${r.due}: ${kindOf(r.kind).label} — ${r.title}${r.number ? ` (${r.number})` : ""}${r.due < today ? " [past due]" : ""}${noticeBy(r) ? `; notice by ${noticeBy(r)}` : ""}`).join("\n");
  }

  return { KINDS, EVERY, kindOf, list, add, update, remove, markRenewed, noticeBy, deadlineEntries, summary, addMonths, addDays };
});
