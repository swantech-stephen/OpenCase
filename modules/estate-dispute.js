// Will or estate dispute as an heir (#1039): people named in a will, or left out of one, often learn of probate late
// and miss the time to object or claim. Keeps the person who died (name, date of death, county), the court and case
// number, the executor, the will (date, what it leaves you, whether a later will or change exists), when notice came,
// the days to contest or claim from the notice (state rule the user enters), inventory and accounting due dates and
// whether they were filed, concerns K1.. (undue influence, capacity, missing assets, self-dealing, no communication,
// other) and documents (exhibits). Flags the contest deadline, an inventory or accounting overdue, capacity or undue
// influence concerns, and no deadline entered. Drafts a request for the will, inventory and accounting, a demand for
// an accounting and an outline of an objection or claim.
//
//   caseData.estateDispute = { decedent, diedOn, county, court, caseNumber, executor, willDated, share, laterWill,
//     noticeOn, contestDays, inventoryDue, inventoryFiled, accountingDue, accountingFiled, concerns: [{ id, kind, note }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.EstateDispute) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EstateDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };

  const KINDS = { influence: "Undue influence", capacity: "Capacity when signed", assets: "Missing or hidden assets", selfDealing: "Executor self-dealing", silence: "Executor not communicating", other: "Other" };
  const TAG = "estate-dispute";
  const NEAR = 21;
  const DATES = ["diedOn", "willDated", "noticeOn", "inventoryDue", "accountingDue"];

  function read(caseData) {
    const s = caseData && caseData.estateDispute && typeof caseData.estateDispute === "object" ? caseData.estateDispute : {};
    const o = { decedent: str(s.decedent), county: str(s.county), court: str(s.court), caseNumber: str(s.caseNumber), executor: str(s.executor), share: str(s.share),
      contestDays: whole(s.contestDays), laterWill: s.laterWill === true, inventoryFiled: s.inventoryFiled === true, accountingFiled: s.accountingFiled === true,
      concerns: (Array.isArray(s.concerns) ? s.concerns : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", note: str(x.note) })),
      docs: uids(s.docs) };
    for (const k of DATES) o[k] = date(s[k]);
    return o;
  }
  const save = (caseData, s) => { caseData.estateDispute = s; return s; };

  function set(caseData, f = {}) {
    const s = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["decedent", "county", "court", "caseNumber", "executor", "share", ...DATES]) if (k in f) s[k] = str(f[k]);
    for (const k of ["laterWill", "inventoryFiled", "accountingFiled"]) if (k in f) s[k] = yes(f[k]);
    if ("contestDays" in f) s.contestDays = whole(f.contestDays);
    return { record: save(caseData, s) };
  }
  function addConcern(caseData, f = {}) {
    if (!str(f.note)) return { error: "note is required." };
    if (str(f.kind) && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    const s = read(caseData), x = { id: `K${s.concerns.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, kind: str(f.kind) || "other", note: str(f.note) };
    s.concerns.push(x); save(caseData, s); return { item: x };
  }
  function removeConcern(caseData, id) {
    const s = read(caseData), n = s.concerns.length;
    s.concerns = s.concerns.filter(y => y.id !== id);
    if (s.concerns.length === n) return { error: `No concern ${id}.` };
    save(caseData, s); return { ok: true };
  }
  function attachDocs(caseData, list) { const s = read(caseData); s.docs = uids([...s.docs, ...(list || [])]); save(caseData, s); return s.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const s = read(caseData);
    const contestBy = s.noticeOn && s.contestDays ? addDays(s.noticeOn, s.contestDays) : "";
    const contestLeft = contestBy ? days(today, contestBy) : null;
    const has = k => s.concerns.some(x => x.kind === k);
    return { contestBy, contestLeft, contestNear: contestLeft != null && contestLeft >= 0 && contestLeft <= NEAR, contestPassed: contestLeft != null && contestLeft < 0,
      noRule: !!s.noticeOn && !s.contestDays, inventoryLate: !!s.inventoryDue && !s.inventoryFiled && today > s.inventoryDue,
      accountingLate: !!s.accountingDue && !s.accountingFiled && today > s.accountingDue, willContest: has("influence") || has("capacity") || s.laterWill,
      lateSigned: !!s.willDated && !!s.diedOn && days(s.willDated, s.diedOn) >= 0 && days(s.willDated, s.diedOn) <= 180 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!s.decedent || !s.court) out.push("Enter the person who died and the probate court (and case number, if you have it).");
    if (A.noRule) out.push("Find your state's time limit to contest a will or file a claim after notice (often a few months, sometimes shorter) and enter the number of days. Missing it usually ends the right.");
    if (A.contestNear) out.push(`The time to contest or claim ends ${longDate(A.contestBy)} (${A.contestLeft} day${A.contestLeft === 1 ? "" : "s"} left), using the number you entered. Check the court's file for the exact date.`);
    else if (A.contestPassed) out.push(`The time you entered to contest or claim ended ${longDate(A.contestBy)}. Check with the court whether any exception applies (for example, notice never properly given).`);
    if (A.inventoryLate) out.push(`The inventory was due ${longDate(s.inventoryDue)} and hasn't been filed. An heir can ask the court to order it.`);
    if (A.accountingLate) out.push(`The accounting was due ${longDate(s.accountingDue)} and hasn't been filed. An heir can ask the court to order one.`);
    if (A.lateSigned) out.push(`The will was signed ${longDate(s.willDated)}, within six months of death. Medical records from that time and who was present when it was signed matter if capacity or undue influence is in question.`);
    if (A.willContest) out.push("A will contest usually needs evidence from the time the will was signed: medical records, witnesses, who arranged the lawyer, who benefited. Write down what you know now.");
    out.push("Probate files are usually public; you can ask the clerk for the will, inventory and accountings.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, relationship to the person who died]")}`);
  const re = s => `Estate of ${esc(s.decedent) || "[name]"}${s.caseNumber ? `, case ${esc(s.caseNumber)}` : ""}${s.court ? `, ${esc(s.court)}` : ""}`;

  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(s.executor) || "[executor or administrator]"}`) + p(`Re: ${re(s)}`)
      + p(`I am an heir or beneficiary of ${esc(s.decedent) || "[name]"}${s.diedOn ? `, who died on ${longDate(s.diedOn)}` : ""}. Please send me a copy of the will and any codicils, the inventory of the estate, any accountings, and a list of distributions made so far.`)
      + p("Please also tell me the status of the estate and when you expect to close it.") + sign(name);
  }
  function accountingHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(s.executor) || "[executor or administrator]"}`) + p(`Re: ${re(s)}; demand for an accounting`)
      + p(`As an heir or beneficiary, I ask for a full accounting of the estate: assets at death, income received, expenses and fees paid, sales, and distributions.${A.inventoryLate ? ` The inventory was due ${longDate(s.inventoryDue)} and has not been filed.` : ""}${A.accountingLate ? ` The accounting was due ${longDate(s.accountingDue)} and has not been filed.` : ""}`)
      + p("If I don't receive it within 30 days, I may ask the court to order it.") + sign(name);
  }
  function objectionHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today });
    const list = s.concerns.length ? `<ul>${s.concerns.map(x => `<li>${esc(KINDS[x.kind])}: ${esc(x.note)}</li>`).join("")}</ul>` : p("[the facts]");
    return p(`Outline: objection or claim in the ${re(s)}`) + p(`Filed by ${esc(name) || "[your name]"}, ${esc("[relationship]")}. Prepared ${longDate(today)}.`)
      + p(`1. ${esc(s.decedent) || "[Name]"} died${s.diedOn ? ` on ${longDate(s.diedOn)}` : ""}${s.county ? ` in ${esc(s.county)} County` : ""}. ${s.willDated ? `The will offered is dated ${longDate(s.willDated)}.` : ""}`)
      + p(`2. My interest: ${esc(s.share) || "[what the will leaves me, or what I would inherit without it]"}.${s.laterWill ? " I believe a later will or change exists." : ""}`)
      + p("3. The grounds and facts:") + list
      + p(`4. Timing: notice received${s.noticeOn ? ` ${longDate(s.noticeOn)}` : " [date]"}${A.contestBy ? `; time to file ends ${longDate(A.contestBy)} (number entered)` : ""}.`)
      + p("5. What I ask the court for: [deny probate of the will, admit the later will, order an accounting, remove the executor, or allow my claim].")
      + p("Check the court's forms and rules for the exact document and filing requirements.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.contestBy) out.push({ id: "esd-contest", type: "deadline", kind: "estate-dispute", title: `Last day to contest or claim${s.decedent ? ` (estate of ${s.decedent})` : ""}`, due: A.contestBy,
      rule: `${s.contestDays} days from notice (state rule entered)`, steps: ["Confirm the date with the court file.", "File the objection or claim before then."], servedOn: s.noticeOn, method: "", count: 1, done: false });
    if (s.accountingDue && !s.accountingFiled) out.push({ id: "esd-accounting", type: "deadline", kind: "estate-dispute", title: "Estate accounting due", due: s.accountingDue,
      rule: "Due date entered", steps: ["If not filed, send the accounting demand."], servedOn: s.noticeOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, TAG, read, set, addConcern, removeConcern, attachDocs, analysis, warnings, recordsHtml, accountingHtml, objectionHtml, deadlineEntries };
});
