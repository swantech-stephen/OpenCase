// Shared logic: time limits to file each claim (issue #449). Each count can carry the date the claim arose and the
// kind of claim; the period listed for that kind of claim in the case's jurisdiction comes from LIMITS below (or
// is typed in), and the last day to file is worked out from them. Informational only: every period here was
// entered from memory and is marked to be checked against the statute cited, and the list of things that can move
// the start date or pause the clock is for the person to look into, not a decision. No DOM code.
//
//   Limitations.TYPES                          -> [{ id, label }]
//   Limitations.guessType(count)               -> a type id from the count's name, or ""
//   Limitations.periodFor(jurisdictionId, type) -> { years, cite, checked: false } or null
//   Limitations.forCount(caseData, count, { now }) -> { type, arose, years, cite, lastDay, daysLeft, level, flags, missing }
//   Limitations.all(caseData, { now })         -> one per count, with its index
//   Limitations.events(caseData)               -> calendar events for counts with a last day
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Limitations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const jurisdictions = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const TYPES = [
    { id: "personal-injury", label: "Personal injury (negligence)", words: /negligen|personal injur|injur|wrongful|premises|slip|car accident|motor vehicle|assault|battery/i },
    { id: "property-damage", label: "Damage to property", words: /property damage|damage to (?:property|vehicle|home)|trespass|conversion/i },
    { id: "written-contract", label: "Written contract", words: /written contract|breach of (?:the )?(?:written |lease|contract|agreement|warranty)|lease/i },
    { id: "oral-contract", label: "Oral or implied contract, open account", words: /oral|implied|unjust enrichment|quantum meruit|open account|account stated/i },
    { id: "fraud", label: "Fraud or misrepresentation", words: /fraud|misrepresent|deceit|deceptive/i },
    { id: "defamation", label: "Defamation (libel or slander)", words: /defam|libel|slander/i },
    { id: "medical-malpractice", label: "Medical malpractice", words: /malpractice|medical negligen/i }
  ];

  // The period listed for each kind of claim. All entered from memory: `checked: false` until someone checks
  // the statute cited. A missing entry means the period isn't on file here; the person types it in.
  const u = (years, cite) => ({ years, cite, checked: false });
  const LIMITS = {
    GA: { "personal-injury": u(2, "O.C.G.A. § 9-3-33"), "property-damage": u(4, "O.C.G.A. § 9-3-30"), "written-contract": u(6, "O.C.G.A. § 9-3-24"), "oral-contract": u(4, "O.C.G.A. § 9-3-25"), "defamation": u(1, "O.C.G.A. § 9-3-33"), "medical-malpractice": u(2, "O.C.G.A. § 9-3-71") },
    FL: { "personal-injury": u(2, "Fla. Stat. § 95.11(4)(a)"), "written-contract": u(5, "Fla. Stat. § 95.11(2)(b)"), "oral-contract": u(4, "Fla. Stat. § 95.11(3)(k)"), "fraud": u(4, "Fla. Stat. § 95.11(3)(j)"), "defamation": u(2, "Fla. Stat. § 95.11(4)(g)") },
    AL: { "personal-injury": u(2, "Ala. Code § 6-2-38(l)"), "written-contract": u(6, "Ala. Code § 6-2-34"), "defamation": u(2, "Ala. Code § 6-2-38(k)") },
    SC: { "personal-injury": u(3, "S.C. Code § 15-3-530"), "property-damage": u(3, "S.C. Code § 15-3-530"), "written-contract": u(3, "S.C. Code § 15-3-530"), "oral-contract": u(3, "S.C. Code § 15-3-530"), "defamation": u(2, "S.C. Code § 15-3-550") },
    TN: { "personal-injury": u(1, "Tenn. Code § 28-3-104"), "property-damage": u(3, "Tenn. Code § 28-3-105"), "written-contract": u(6, "Tenn. Code § 28-3-109"), "oral-contract": u(6, "Tenn. Code § 28-3-109") },
    CA: { "personal-injury": u(2, "Cal. Civ. Proc. Code § 335.1"), "property-damage": u(3, "Cal. Civ. Proc. Code § 338(c)"), "written-contract": u(4, "Cal. Civ. Proc. Code § 337"), "oral-contract": u(2, "Cal. Civ. Proc. Code § 339"), "fraud": u(3, "Cal. Civ. Proc. Code § 338(d)"), "defamation": u(1, "Cal. Civ. Proc. Code § 340(c)") },
    NC: { "personal-injury": u(3, "N.C. Gen. Stat. § 1-52(16)"), "property-damage": u(3, "N.C. Gen. Stat. § 1-52"), "written-contract": u(3, "N.C. Gen. Stat. § 1-52(1)"), "oral-contract": u(3, "N.C. Gen. Stat. § 1-52(1)"), "fraud": u(3, "N.C. Gen. Stat. § 1-52(9)"), "defamation": u(1, "N.C. Gen. Stat. § 1-54(3)") },
    VA: { "personal-injury": u(2, "Va. Code § 8.01-243(A)"), "property-damage": u(5, "Va. Code § 8.01-243(B)"), "written-contract": u(5, "Va. Code § 8.01-246(2)"), "oral-contract": u(3, "Va. Code § 8.01-246(4)"), "fraud": u(2, "Va. Code § 8.01-243(A)"), "defamation": u(1, "Va. Code § 8.01-247.1") },
    TX: { "personal-injury": u(2, "Tex. Civ. Prac. & Rem. Code § 16.003"), "property-damage": u(2, "Tex. Civ. Prac. & Rem. Code § 16.003"), "written-contract": u(4, "Tex. Civ. Prac. & Rem. Code § 16.004"), "oral-contract": u(4, "Tex. Civ. Prac. & Rem. Code § 16.004"), "fraud": u(4, "Tex. Civ. Prac. & Rem. Code § 16.004(a)(4)"), "defamation": u(1, "Tex. Civ. Prac. & Rem. Code § 16.002") }
  };

  // What can move the start date or pause the clock, to look into. Never decided here.
  const FLAGS = {
    any: [
      "When the harm was discovered, if it couldn't have been known right away (some claims start then instead).",
      "Whether the person bringing the claim was a minor or legally incapacitated when it arose.",
      "Whether the other side was out of the state, hiding, or in bankruptcy for a time (these can pause the clock).",
      "Whether the other side made a written promise to pay or a payment on the debt (this can restart some contract periods).",
      "Whether the last day falls on a weekend or court holiday, and the court's rule for that.",
      "Any shorter deadline in a contract, or a notice that must be given first (for example to a government body)."
    ],
    "medical-malpractice": ["Medical malpractice usually has an outer limit (a statute of repose) as well as the period; check both."],
    "written-contract": ["When the contract was breached (the last payment missed, the work not done), which is usually when the period starts."],
    "oral-contract": ["When the contract was breached, which is usually when the period starts."],
    "fraud": ["When the fraud was discovered or should have been."],
    "defamation": ["When the statement was first published, and whether it was republished."]
  };

  function guessType(count) {
    const text = `${str(count && count.title)} ${str(count && count.description).slice(0, 300)}`;
    const hit = TYPES.find(t => t.words.test(str(count && count.title))) || TYPES.find(t => t.words.test(text));
    return hit ? hit.id : "";
  }

  function periodFor(jurisdictionId, type) {
    const row = LIMITS[str(jurisdictionId).toUpperCase()];
    return (row && row[type]) || null;
  }

  /** The same month and day, `years` later (Feb 29 → Feb 28 when the year has none) */
  function addYears(iso, years) {
    const [y, m, d] = iso.split("-").map(Number);
    const whole = Math.floor(years), months = Math.round((years - whole) * 12);
    let ty = y + whole, tm = m + months;
    while (tm > 12) { tm -= 12; ty += 1; }
    const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    return `${ty}-${String(tm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  }
  const dayOf = now => { const t = new Date(now); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

  /** The count's time limit to file, as far as it can be worked out */
  function forCount(caseData, count, { now = Date.now() } = {}) {
    const lim = (count && count.limitations) || {};
    const j = jurisdictions().forInfo((caseData && caseData.caseInfo) || {});
    const type = str(lim.type) || guessType(count);
    const listed = type ? periodFor(j.id, type) : null;
    const typed = Number(lim.years);
    const years = typed > 0 ? typed : listed ? listed.years : 0;
    const arose = ISO.test(str(lim.arose)) ? lim.arose : "";
    const out = {
      type, typeLabel: (TYPES.find(t => t.id === type) || {}).label || "", guessed: !lim.type && !!type,
      arose, years, typedYears: typed > 0, cite: typed > 0 ? str(lim.cite) : listed ? listed.cite : "",
      checked: typed > 0 ? true : !!(listed && listed.checked !== false),
      jurisdiction: j.name || j.id,
      lastDay: "", daysLeft: null, level: "", flags: [...FLAGS.any, ...(FLAGS[type] || [])], missing: []
    };
    if (!type) out.missing.push("the kind of claim");
    if (!years) out.missing.push(type ? `the period (none on file for this kind of claim in ${out.jurisdiction})` : "the period");
    if (!arose) out.missing.push("the date the claim arose");
    if (years && arose) {
      out.lastDay = addYears(arose, years);
      out.daysLeft = daysBetween(dayOf(now), out.lastDay);
      out.level = out.daysLeft < 0 ? "passed" : out.daysLeft <= 7 ? "7" : out.daysLeft <= 30 ? "30" : out.daysLeft <= 90 ? "90" : "ok";
    }
    if (count && count.filed) out.filed = true;
    return out;
  }

  function all(caseData, opts = {}) {
    return ((caseData && caseData.counts) || []).map((count, index) => ({ index, count, ...forCount(caseData, count, opts) }));
  }

  /** Calendar events: the last day to file each count that isn't filed yet */
  function events(caseData) {
    return all(caseData).filter(r => r.lastDay && !r.filed).map(r => ({
      uid: `limitations-${str(r.count.id) || r.index}`,
      date: r.lastDay,
      time: "",
      title: `Last day to file (time limit listed): ${str(r.count.title) || `Count ${r.index + 1}`}`,
      location: "",
      description: [`${r.years} year${r.years === 1 ? "" : "s"} from ${r.arose}${r.cite ? ` (${r.cite})` : ""}.`, r.checked ? "" : "This period was entered from memory; check the statute.", "Things that can move this date are listed in SuperSuit under Time limits to file."].filter(Boolean).join("\n"),
      alarmDays: 7
    }));
  }

  /** Entries for the Deadlines list (deadline-rules.js): each count not yet filed with a last day worked out */
  function deadlineEntries(caseData) {
    return all(caseData).filter(r => r.lastDay).map(r => ({
      id: `limitations-${str(r.count.id) || r.index}`, type: "limitations", kind: "limitations",
      title: `Time limit to file: ${str(r.count.title) || `Count ${r.index + 1}`}`,
      due: r.lastDay, rule: r.cite, servedOn: "", method: "", count: 1, done: !!r.filed,
      steps: [`The period listed for ${r.typeLabel ? r.typeLabel.toLowerCase() : "this kind of claim"} is ${r.years} year${r.years === 1 ? "" : "s"}, counted from ${r.arose}.`,
        r.checked ? "" : "Entered from memory: check the statute cited.", "Things that can move this date are listed under Claims → Time limits to file."].filter(Boolean)
    }));
  }

  return { TYPES: TYPES.map(({ id, label }) => ({ id, label })), LIMITS, FLAGS, guessType, periodFor, addYears, forCount, all, events, deadlineEntries };
});
