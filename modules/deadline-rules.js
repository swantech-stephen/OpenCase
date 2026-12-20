// Rules-aware deadlines (issue #273): every paper served on us starts a clock under the case's court rules. The
// response period comes from the jurisdiction (Jurisdictions), extra days for the way it was served (mail and
// the like, only where the rule is on record), and a due date on a weekend or court holiday moves to the next
// court day (ClerkDates). Warnings start two weeks out, not on the day.
//
// Pure logic with no DOM code, shared by the browser (window.DeadlineRules), the agent tool and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DeadlineRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const jurisdictions = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);
  const clerkDates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const actionItems = () => (isNode ? require("./get-action-items") : self.ActionItems);
  const partySide = () => (isNode ? require("./party-side") : self.PartySide);

  const DAY_MS = 24 * 60 * 60 * 1000;
  /** Warnings start this many days before a deadline, and get louder at each step */
  const WARN_DAYS = [14, 7, 3, 1];

  /** How a paper can be served on us. Which of these add days depends on the court's rules. */
  const METHODS = [
    { id: "hand", label: "By hand or in person" },
    { id: "electronic", label: "Electronically (e-filing system or email)" },
    { id: "mail", label: "By mail" },
    { id: "clerk", label: "Left with the clerk" },
    { id: "consented", label: "Another way we agreed to" }
  ];
  const METHOD_IDS = METHODS.map(m => m.id);

  /** The discovery kinds as the lists name them, with the rule key in Jurisdictions and a plain name */
  const KINDS = {
    interrogatories: { rule: "interrogatories", noun: "interrogatories" },
    documentRequests: { rule: "rfp", noun: "requests for production" },
    timeline: { rule: "rfa", noun: "requests for admission" },
    admissions: { rule: "rfa", noun: "requests for admission" }
  };

  const str = (v) => String(v == null ? "" : v);
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const toUtc = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (iso, n) => fromUtc(toUtc(iso) + n * DAY_MS);
  const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pretty = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };

  function todayIso(now = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  /** "YYYY-MM-DD" from a date string the case may hold, or "" */
  function isoOf(value) {
    const text = str(value).trim();
    if (ISO.test(text)) return text;
    if (!text) return "";
    const shared = (typeof module === "object" && module.exports ? require("./date-input") : self.DateInput);
    if (shared) return shared.iso(text);
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? "" : fromUtc(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
  }

  const methodId = (m) => (METHOD_IDS.includes(str(m)) ? str(m) : "");
  const methodLabel = (m) => (METHODS.find(x => x.id === m) || {}).label || "";

  /**
   * Extra days for the way a paper was served: { days, cite } when the court's rule adds them, { days: 0 } when
   * it adds none (hand, electronic), and { days: 0, unknown: true } when the method may add days but this court's
   * rule is not on record, so the user is told to check.
   */
  function extraFor(caseData, method) {
    const m = methodId(method);
    if (!m || m === "hand") return { days: 0 };
    const J = jurisdictions();
    const j = J.forCase(caseData);
    const rule = J.serviceExtra(j, m);
    if (rule) return rule;
    if (m === "electronic") return { days: 0 }; // only where the court's rule adds days (California's two court days)
    const known = J.isSet(caseData) && j.rules.serviceExtra;
    return known ? { days: 0 } : { days: 0, unknown: true };
  }

  /** The response period for a kind of paper: { days, cite }. "answer" is the answer to the complaint. */
  function periodFor(caseData, kind) {
    const J = jurisdictions();
    const j = J.forCase(caseData);
    if (kind === "answer") {
      const days = J.answerDays(j);
      return { days, cite: (j.rules.answer && j.rules.answer.cite) || "", then: (j.rules.answer && j.rules.answer.then) || "", unchecked: !J.isChecked(j, "answer") };
    }
    const spec = KINDS[kind];
    // The case's own response days (case settings) win over the court's rule
    const own = [caseData && caseData.settings, caseData && caseData.caseInfo, caseData].some(place => place && typeof place === "object" &&
      ["responseDeadlineDays", "responseDays"].some(key => Number(place[key]) > 0));
    const ruled = Number.isInteger(j.rules.discoveryResponse && j.rules.discoveryResponse.days);
    return {
      days: actionItems().responseDays(caseData),
      cite: (spec && j.rules[spec.rule] && j.rules[spec.rule].cite) || "",
      unchecked: !own && J.isSet(caseData) && !J.isChecked(j, "discoveryResponse"),
      // No court picked, or none on record: the app counts 30 days, and says so
      assumed: own ? "" : !J.isSet(caseData) ? "unset" : ruled ? "" : "unknown"
    };
  }

  /**
   * Counts a deadline: { due, counted, rolled, reason, days, extra, steps } or null without a valid served date
   * or period. `steps` explains the count in plain words with each rule cited.
   */
  function compute({ servedOn, days, cite = "", extra = { days: 0 }, method = "", extendedTo = "", then = "", unchecked = false, assumed = false }) {
    const served = isoOf(servedOn);
    if (!served || !Number.isInteger(days) || days <= 0) return null;
    const extraDays = extra && extra.days > 0 ? extra.days : 0;
    const extended = isoOf(extendedTo);
    let counted = extended;
    if (!counted) {
      counted = addDays(served, days + (extra && extra.courtDays ? 0 : extraDays));
      if (extraDays && extra.courtDays) counted = clerkDates().addCourtDays(counted, extraDays);
      // Texas: "on or before 10:00 a.m. on the Monday next after the expiration of twenty days"
      if (then === "monday") { do { counted = addDays(counted, 1); } while (clerkDates().weekday(counted) !== 1); }
    }
    const roll = clerkDates().rollToCourtDay(counted);
    const steps = [`Served ${pretty(served)}${method ? ` (${methodLabel(method).toLowerCase()})` : ""}.`];
    if (extended) steps.push(`Extended to ${pretty(extended)}.`);
    else {
      steps.push(`${plural(days, "day")} to respond${cite ? ` (${cite})` : ""}.`);
      if (assumed === "unset") steps.push("No court is picked for this case, so the usual period is counted; pick the court in the case details to use its rules.");
      else if (assumed) steps.push("This court's response period isn't on record here, so 30 days is counted; check the rules or set the case's response days.");
      if (extraDays) steps.push(`Plus ${plural(extraDays, extra.courtDays ? "court day" : "day")} because it was served ${method === "mail" ? "by mail" : method === "electronic" ? "electronically" : "that way"}${extra.cite ? ` (${extra.cite})` : ""}${extra.note ? `: ${extra.note}` : ""}.`);
      else if (extra && extra.unknown) steps.push("Some courts add days for this way of service; this court's rule isn't on record here, so check it.");
      if (then === "monday") steps.push("Then the next Monday, by 10:00 a.m.");
      if (unchecked || (extraDays && extra.unchecked)) steps.push("These day counts were entered from memory and haven't been checked against the rule text yet; check the rule before relying on this date.");
    }
    if (roll.rolled) steps.push(`${pretty(counted)} is ${roll.reason}, so it moves to the next court day.`);
    steps.push(`Due ${pretty(roll.date)}.`);
    return { due: roll.date, counted, rolled: roll.rolled, reason: roll.reason || "", days, extra: extraDays, steps };
  }

  /** "overdue", "today", then 1, 3, 7 or 14 for the nearest warning step reached, or null when further out */
  function warnLevel(daysLeft) {
    if (daysLeft == null) return null;
    if (daysLeft < 0) return "overdue";
    if (daysLeft === 0) return "today";
    const step = WARN_DAYS.slice().reverse().find(d => daysLeft <= d);
    return step == null ? null : step;
  }

  function whenText(daysLeft) {
    if (daysLeft < 0) return `${plural(-daysLeft, "day")} overdue`;
    if (daysLeft === 0) return "due today";
    return `due in ${plural(daysLeft, "day")}`;
  }

  /** True when we are the defendant, so the complaint was served on us */
  const weDefend = (caseData) => partySide().ourSide(caseData && caseData.partyRole) === partySide().DEFENDANT;

  /**
   * Every deadline the case holds, soonest first: our answer to the complaint, our responses to the discovery the
   * other side served (one per kind and served date), and deadlines on the clerk calendar. Each is
   * { id, type, kind, title, due, daysLeft, level, when, rule, steps, servedOn, method, count, done }.
   */
  const sources = new Map();

  function list(caseData, { now = new Date() } = {}) {
    if (!caseData || typeof caseData !== "object") return [];
    const today = typeof now === "string" ? now : todayIso(now);
    const out = [];
    const push = (entry) => {
      const daysLeft = entry.done ? null : daysBetween(today, entry.due);
      out.push({ ...entry, daysLeft, level: entry.done ? null : warnLevel(daysLeft), when: entry.done ? "done" : whenText(daysLeft) });
    };

    // Our answer to the complaint
    const info = caseData.caseInfo || {};
    if (weDefend(caseData) && isoOf(info.complaintServedOn)) {
      const period = periodFor(caseData, "answer");
      const result = period.days ? compute({ servedOn: info.complaintServedOn, days: period.days, cite: period.cite, extendedTo: info.answerExtendedTo, then: period.then, unchecked: period.unchecked }) : null;
      if (result) {
        push({
          id: "answer", type: "answer", kind: "answer", title: "Our answer to the complaint",
          due: result.due, rule: period.cite, steps: result.steps, servedOn: isoOf(info.complaintServedOn),
          method: "", count: 1, done: !!info.answerFiled
        });
      } else {
        out.push({ id: "answer", type: "answer", kind: "answer", title: "Our answer to the complaint", due: "", daysLeft: null, level: null,
          when: "unknown", rule: "", steps: ["The answer period for this court isn't on record here. Check the rules or the summons."],
          servedOn: isoOf(info.complaintServedOn), method: "", count: 1, done: !!info.answerFiled });
      }
    }

    // Our responses to their discovery: one deadline per kind, served date and way of service
    for (const kind of ["interrogatories", "documentRequests", "timeline"]) {
      const items = Array.isArray(caseData[kind]) ? caseData[kind] : [];
      const groups = new Map();
      items.forEach((item, index) => {
        if (!item || typeof item !== "object" || !partySide().isTheirs(item, caseData.partyRole)) return;
        if (!partySide().awaitingResponse(kind, item)) return;
        const servedOn = isoOf(item.servedOn);
        if (!servedOn) return;
        const method = methodId(item.serviceMethod);
        const key = `${servedOn}|${method}|${isoOf(item.extendedTo)}`;
        if (!groups.has(key)) groups.set(key, { servedOn, method, extendedTo: isoOf(item.extendedTo), indexes: [] });
        groups.get(key).indexes.push(index);
      });
      for (const g of groups.values()) {
        const period = periodFor(caseData, kind);
        const extra = extraFor(caseData, g.method);
        const result = compute({ servedOn: g.servedOn, days: period.days, cite: period.cite, extra, method: g.method, extendedTo: g.extendedTo, unchecked: period.unchecked, assumed: period.assumed });
        if (!result) continue;
        const n = g.indexes.length;
        const noun = KINDS[kind].noun;
        push({
          id: `${kind}-${g.servedOn}-${g.method || "unknown"}`, type: "response", kind,
          title: `Our response to ${n === 1 ? `1 of their ${noun}` : `${n} of their ${noun}`}`,
          due: result.due, rule: [period.cite, extra.cite].filter(Boolean).join("; "), steps: result.steps,
          servedOn: g.servedOn, method: g.method, count: n, indexes: g.indexes, done: false,
          ...(kind === "timeline" ? { warning: "Requests for admission not answered in time may be deemed admitted." } : {})
        });
      }
    }

    // The notice of appeal, counted from the judgment (appeals.js)
    const appeals = typeof module === "object" && module.exports ? require("./appeals") : self.Appeals;
    if (appeals && caseData.appeal) appeals.deadlineEntries(caseData).forEach(e => push(e));
    // Witnesses for trial: confirm them and serve trial subpoenas in time (witness-logistics.js, #555)
    const witnessPlan = typeof module === "object" && module.exports ? require("./witness-logistics") : self.WitnessLogistics;
    if (witnessPlan && caseData.witnessPlan) witnessPlan.deadlineEntries(caseData).forEach(e => push(e));

    // Deadlines on the clerk calendar (from orders and notices)
    const events = Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [];
    events.forEach((e, index) => {
      if (!e || !ISO.test(str(e.date))) return;
      if (!/deadline|due|response|file by|brief/i.test(`${str(e.type)} ${str(e.title)}`)) return;
      if (daysBetween(today, e.date) < -30) return;
      push({
        id: `clerk-${index}`, type: "court", kind: "clerk", title: str(e.title) || str(e.type) || "Court deadline",
        due: e.date, rule: "", servedOn: "", method: "", count: 1, done: !!e.done,
        steps: [e.sourceDocName ? `From ${e.sourceDocName}${e.sourcePage ? `, page ${e.sourcePage}` : ""}.` : "On the clerk calendar."]
      });
    });

    // Expert disclosure dates the court set (experts.js)
    const experts = typeof module === "object" && module.exports ? require("./experts") : self.Experts;
    if (experts && caseData.expertDeadlines) experts.deadlineEntries(caseData).forEach(e => push({ servedOn: "", method: "", ...e }));

    // Renewing a judgment before it lapses (judgment-collection.js)
    const collection = typeof module === "object" && module.exports ? require("./judgment-collection") : self.JudgmentCollection;
    if (collection && caseData.judgment) collection.deadlineEntries(caseData).forEach(e => push(e));
    // Agency replies to public records requests, and appeal windows (records-requests.js)
    const records = typeof module === "object" && module.exports ? require("./records-requests") : self.RecordsRequests;
    if (records && Array.isArray(caseData.recordsRequests) && caseData.recordsRequests.length) records.deadlineEntries(caseData).forEach(e => push(e));
    // Responses to amended pleadings (amend-pleading.js)
    const amend = typeof module === "object" && module.exports ? require("./amend-pleading") : self.AmendPleading;
    if (amend && Array.isArray(caseData.amendments) && caseData.amendments.length) amend.deadlineEntries(caseData).forEach(e => push(e));
    // The bill of costs after judgment (bill-of-costs.js, #534)
    const costs = typeof module === "object" && module.exports ? require("./bill-of-costs") : self.BillOfCosts;
    if (costs && caseData.billOfCosts) costs.deadlineEntries(caseData).forEach(e => push(e));
    // Motions to reconsider, for a new trial or for relief (reconsideration.js, #532)
    const recon = typeof module === "object" && module.exports ? require("./reconsideration") : self.Reconsideration;
    if (recon && caseData.reconsideration) recon.deadlineEntries(caseData).forEach(e => push(e));
    // The time limit to file each count (limitations.js, #449)
    const limitations = typeof module === "object" && module.exports ? require("./limitations") : self.Limitations;
    if (limitations && Array.isArray(caseData.counts) && caseData.counts.some(c => c && c.limitations)) limitations.deadlineEntries(caseData).forEach(e => push(e));
    // The time to act after a ruling against us (after-ruling.js)
    const afterRuling = typeof module === "object" && module.exports ? require("./after-ruling") : self.AfterRuling;
    if (afterRuling && Array.isArray(caseData.rulings) && caseData.rulings.length) afterRuling.deadlineEntries(caseData).forEach(e => push(e));
    // Their time to comply with a discovery order (discovery-sanctions.js, #644)
    const discSanctions = typeof module === "object" && module.exports ? require("./discovery-sanctions") : self.DiscoverySanctions;
    if (discSanctions && Array.isArray(caseData.discoveryOrders) && caseData.discoveryOrders.length) discSanctions.deadlineEntries(caseData).forEach(e => push(e));
    // Opening a default against us (set-aside-default.js, #643)
    const setAside = typeof module === "object" && module.exports ? require("./set-aside-default") : self.SetAsideDefault;
    if (setAside && caseData.defaultAgainstUs && (caseData.defaultAgainstUs.defaultOn || caseData.defaultAgainstUs.judgmentOn)) {
      setAside.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));
    }

    // Emergency relief: the hearing and the TRO's end (emergency-relief.js, #642)
    const emergency = typeof module === "object" && module.exports ? require("./emergency-relief") : self.EmergencyRelief;
    if (emergency && caseData.emergencyRelief) emergency.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));

    // Our reply to their response, on the days the user entered (reply-brief.js, #647)
    const replyBrief = typeof module === "object" && module.exports ? require("./reply-brief") : self.ReplyBrief;
    if (replyBrief && Array.isArray(caseData.replyBriefs) && caseData.replyBriefs.length) replyBrief.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The witness's errata review period after a deposition (depo-errata.js, #657)
    const errata = typeof module === "object" && module.exports ? require("./depo-errata") : self.DepoErrata;
    if (errata) errata.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The time to object to their subpoenas (their-subpoenas.js, #656)
    const theirSubs = typeof module === "object" && module.exports ? require("./their-subpoenas") : self.TheirSubpoenas;
    if (theirSubs && Array.isArray(caseData.theirSubpoenas) && caseData.theirSubpoenas.length) theirSubs.deadlineEntries(caseData, { today, law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));

    // The time to demand a jury (jury-demand.js, #660)
    const juryDemand = typeof module === "object" && module.exports ? require("./jury-demand") : self.JuryDemand;
    if (juryDemand && caseData.juryDemand && caseData.juryDemand.lastPleadingOn) {
      const jur = str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US";
      juryDemand.deadlineEntries(caseData, { law: jur, today }).forEach(e => push(e));
    }

    // The time to ask for fees and expenses after the final ruling (fee-motion.js, #661)
    const feeMotion = typeof module === "object" && module.exports ? require("./fee-motion") : self.FeeMotion;
    if (feeMotion && caseData.feeMotion) feeMotion.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));

    // Medical and mental examinations: the exam day and the report reminder (medical-exam.js, #659)
    const medExam = typeof module === "object" && module.exports ? require("./medical-exam") : self.MedicalExam;
    if (medExam && Array.isArray(caseData.medicalExams) && caseData.medicalExams.length) medExam.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Removal to federal court and the motion to remand (removal.js, #658)
    const removal = typeof module === "object" && module.exports ? require("./removal") : self.Removal;
    if (removal && caseData.removal && typeof caseData.removal === "object") removal.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // A dormant case and the renewal window (case-activity.js, #672)
    const activity = typeof module === "object" && module.exports ? require("./case-activity") : self.CaseActivity;
    const actLaw = str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US";
    if (activity && (actLaw === "GA" || (caseData.caseActivity && caseData.caseActivity.dismissedOn))) activity.deadlineEntries(caseData, { law: actLaw, today }).forEach(e => push(e));

    // Cross, redirect and recross questions for a deposition upon written questions (written-depo.js, #671)
    const writtenDepo = typeof module === "object" && module.exports ? require("./written-depo") : self.WrittenDepo;
    if (writtenDepo && Array.isArray(caseData.writtenDepos) && caseData.writtenDepos.length) writtenDepo.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));

    // Pre-suit notices: the time to give notice and the earliest day to sue (presuit-notices.js, #668)
    const presuit = typeof module === "object" && module.exports ? require("./presuit-notices") : self.PresuitNotices;
    if (presuit && Array.isArray(caseData.presuit) && caseData.presuit.length) presuit.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // A motion to recuse the judge (recusal.js, #669)
    const recusal = typeof module === "object" && module.exports ? require("./recusal") : self.Recusal;
    if (recusal && caseData.recusal && typeof caseData.recusal === "object") recusal.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));

    // Substituting a party who died (substitute-party.js, #682)
    const subst = typeof module === "object" && module.exports ? require("./substitute-party") : self.SubstituteParty;
    if (subst && caseData.substitution && typeof caseData.substitution === "object") subst.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));
    // The automatic stay of execution after a judgment (stay-appeal.js, #683)
    const stayAppeal = typeof module === "object" && module.exports ? require("./stay-appeal") : self.StayAppeal;
    if (stayAppeal && caseData.stay && typeof caseData.stay === "object") stayAppeal.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US", today }).forEach(e => push(e));
    // The answer after a motion for a more definite statement is decided (more-definite.js, #691)
    const moreDefinite = typeof module === "object" && module.exports ? require("./more-definite") : self.MoreDefinite;
    if (moreDefinite && caseData.moreDefinite && typeof caseData.moreDefinite === "object") moreDefinite.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // The window to file a third-party complaint without leave (other-claims.js, #692)
    const otherClaims = typeof module === "object" && module.exports ? require("./other-claims") : self.OtherClaims;
    if (otherClaims && caseData.otherClaims && typeof caseData.otherClaims === "object") otherClaims.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // Answering and appealing an eviction (eviction.js, #697)
    const eviction = typeof module === "object" && module.exports ? require("./eviction") : self.Eviction;
    if (eviction && caseData.eviction && typeof caseData.eviction === "object") eviction.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // The attorney general's time to intervene after a constitutional challenge (constitutional-notice.js, #699)
    const constNotice = typeof module === "object" && module.exports ? require("./constitutional-notice") : self.ConstitutionalNotice;
    if (constNotice && caseData.constitutionalNotice && typeof caseData.constitutionalNotice === "object") constNotice.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // Objections to a magistrate judge's report and recommendation (magistrate-objections.js, #709)
    const rr = typeof module === "object" && module.exports ? require("./magistrate-objections") : self.MagistrateObjections;
    if (rr && caseData.magistrateRR && typeof caseData.magistrateRR === "object") rr.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // The claim-of-exemption deadline from a garnishment notice (garnishment-exemptions.js, #714)
    const gx = typeof module === "object" && module.exports ? require("./garnishment-exemptions") : self.GarnishmentExemptions;
    if (gx && caseData.garnishment && typeof caseData.garnishment === "object") gx.deadlineEntries(caseData).forEach(e => push(e));
    // The 21-day window to amend after their Rule 12 motion (rule-12.js, #713)
    const r12 = typeof module === "object" && module.exports ? require("./rule-12") : self.Rule12;
    if (r12 && caseData.rule12 && typeof caseData.rule12 === "object") r12.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // The protective order hearing and when the order ends (civil-protection.js, #715)
    const cpo = typeof module === "object" && module.exports ? require("./civil-protection") : self.CivilProtection;
    if (cpo && caseData.civilProtection && typeof caseData.civilProtection === "object") cpo.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // The response to their summary judgment motion when asking for more discovery (sj-discovery.js, #726)
    const sjd = typeof module === "object" && module.exports ? require("./sj-discovery") : self.SjDiscovery;
    if (sjd && caseData.sjDiscovery && typeof caseData.sjDiscovery === "object") sjd.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // Interlocutory appeal clocks: certificate, petition or application, injunction notice (interlocutory-appeal.js, #725)
    const ia = typeof module === "object" && module.exports ? require("./interlocutory-appeal") : self.InterlocutoryAppeal;
    if (ia && caseData.interlocutory && typeof caseData.interlocutory === "object") ia.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    const rjm = typeof module === "object" && module.exports ? require("./register-judgment") : self.RegisterJudgment;
    if (rjm && caseData.registerJudgment && typeof caseData.registerJudgment === "object") rjm.deadlineEntries(caseData).forEach(e => push(e));
    const ecm = typeof module === "object" && module.exports ? require("./expert-challenge") : self.ExpertChallenge;
    if (ecm && Array.isArray(caseData.expertChallenges)) ecm.deadlineEntries(caseData).forEach(e => push(e));
    const jml = typeof module === "object" && module.exports ? require("./matter-of-law") : self.MatterOfLaw;
    if (jml && caseData.matterOfLaw && typeof caseData.matterOfLaw === "object") jml.deadlineEntries(caseData, { law: str(caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US" }).forEach(e => push(e));
    // A bankruptcy stay pauses deadlines and moves them after it ends (bankruptcy.js, #531)
    const bankruptcy = typeof module === "object" && module.exports ? require("./bankruptcy") : self.Bankruptcy;
    if (bankruptcy && caseData.bankruptcy && bankruptcy.filings(caseData).length) {
      out.forEach((e, i) => {
        const a = bankruptcy.adjust(e, caseData, today);
        if (a === e) return;
        const daysLeft = a.paused ? null : daysBetween(today, a.due);
        out[i] = { ...a, daysLeft, level: a.paused ? null : warnLevel(daysLeft), when: a.paused ? "paused (bankruptcy stay)" : whenText(daysLeft) };
      });
    }

    // Dates a court order set for the other side to comply (enforce-orders.js, #544)
    const enforce = typeof module === "object" && module.exports ? require("./enforce-orders") : self.EnforceOrders;
    if (enforce && Array.isArray(caseData.orderEnforcement) && caseData.orderEnforcement.length) enforce.deadlineEntries(caseData).forEach(e => push(e));
    // Serving the complaint in time (alt-service.js, #554)
    const altService = typeof module === "object" && module.exports ? require("./alt-service") : self.AltService;
    if (altService && caseData.altService && caseData.altService.complaintFiledOn) altService.deadlineEntries(caseData).forEach(e => push(e));

    // Inspections of a place or thing: their answer and the visit day (entry-inspection.js, #766)
    const inspect = typeof module === "object" && module.exports ? require("./entry-inspection") : self.EntryInspection;
    if (inspect && Array.isArray(caseData.inspections) && caseData.inspections.length) inspect.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The damages hearing after a default and its notice (default-damages.js, #768)
    const defDamages = typeof module === "object" && module.exports ? require("./default-damages") : self.DefaultDamages;
    if (defDamages && caseData.defaultHearing && typeof caseData.defaultHearing === "object") defDamages.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Pretrial disclosures and objections to theirs (pretrial-disclosures.js, #774)
    const pretrialDisc = typeof module === "object" && module.exports ? require("./pretrial-disclosures") : self.PretrialDisclosures;
    if (pretrialDisc && caseData.pretrialDisclosures && typeof caseData.pretrialDisclosures === "object") {
      const pdJur = str(caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() === "GA" ? "GA" : "US";
      pretrialDisc.deadlineEntries(caseData, { today, law: pdJur }).forEach(e => push(e));
    }

    // Disputing a debt in writing after the collector's first notice (debt-defense.js, #775)
    const debtDef = typeof module === "object" && module.exports ? require("./debt-defense") : self.DebtDefense;
    if (debtDef && caseData.debtCase && typeof caseData.debtCase === "object") debtDef.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The notice of a change of address (contact-change.js, #776)
    const contactChange = typeof module === "object" && module.exports ? require("./contact-change") : self.ContactChange;
    if (contactChange && Array.isArray(caseData.contactChanges) && caseData.contactChanges.length) contactChange.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The job discrimination charge and the right-to-sue notice (agency-charge.js, #780)
    const agencyCharge = typeof module === "object" && module.exports ? require("./agency-charge") : self.AgencyCharge;
    if (agencyCharge && caseData.agencyCharge && typeof caseData.agencyCharge === "object") agencyCharge.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The landlord's deadline to return a security deposit (security-deposit.js, #784)
    const deposit = typeof module === "object" && module.exports ? require("./security-deposit") : self.SecurityDeposit;
    if (deposit && caseData.securityDeposit && typeof caseData.securityDeposit === "object") deposit.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Credit report disputes waiting on an investigation (credit-dispute.js, #785)
    const credit = typeof module === "object" && module.exports ? require("./credit-dispute") : self.CreditDispute;
    if (credit && caseData.creditDisputes && typeof caseData.creditDisputes === "object") credit.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // An insurance claim: the answer to the demand and promised follow-ups (insurance-claim.js, #786)
    const insurance = typeof module === "object" && module.exports ? require("./insurance-claim") : self.InsuranceClaim;
    if (insurance && caseData.insuranceClaim && typeof caseData.insuranceClaim === "object") insurance.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // The end of the state's lemon law period for a vehicle with repeat repairs (vehicle-claim.js, #793)
    const vehicle = typeof module === "object" && module.exports ? require("./vehicle-claim") : self.VehicleClaim;
    if (vehicle && caseData.vehicleClaim && typeof caseData.vehicleClaim === "object") vehicle.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Medical bills: the financial assistance window and the No Surprises Act dispute (medical-bills.js, #794)
    const medBills = typeof module === "object" && module.exports ? require("./medical-bills") : self.MedicalBills;
    if (medBills && caseData.medicalBills && typeof caseData.medicalBills === "object") medBills.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // A contractor's time to answer the demand letter (contractor-dispute.js, #798)
    const contractor = typeof module === "object" && module.exports ? require("./contractor-dispute") : self.ContractorDispute;
    if (contractor && caseData.contractorDispute && typeof caseData.contractorDispute === "object") contractor.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Unemployment appeal and hearing (unemployment-appeal.js, #799)
    const unemployment = typeof module === "object" && module.exports ? require("./unemployment-appeal") : self.UnemploymentAppeal;
    if (unemployment && caseData.unemployment && typeof caseData.unemployment === "object") unemployment.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // HOA cure dates and records (hoa-dispute.js, #800)
    const hoa = typeof module === "object" && module.exports ? require("./hoa-dispute") : self.HoaDispute;
    if (hoa && caseData.hoa && typeof caseData.hoa === "object") hoa.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Card billing disputes (billing-dispute.js, #806)
    const billing = typeof module === "object" && module.exports ? require("./billing-dispute") : self.BillingDispute;
    if (billing && Array.isArray(caseData.billingDisputes)) billing.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Car repossession: the sale and the deficiency explanation (repossession.js, #804)
    const repo = typeof module === "object" && module.exports ? require("./repossession") : self.Repossession;
    if (repo && caseData.repossession && typeof caseData.repossession === "object") repo.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Tenant repair requests (tenant-repairs.js, #805)
    const repairs = typeof module === "object" && module.exports ? require("./tenant-repairs") : self.TenantRepairs;
    if (repairs && caseData.tenantRepairs && typeof caseData.tenantRepairs === "object") repairs.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Clearing a record: background check disputes and waiting periods (record-restriction.js, #807)
    const recordClear = typeof module === "object" && module.exports ? require("./record-restriction") : self.RecordRestriction;
    if (recordClear && caseData.recordRestriction && typeof caseData.recordRestriction === "object") recordClear.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Identity theft blocks, disputes and records requests (identity-theft.js, #812)
    const idTheft = typeof module === "object" && module.exports ? require("./identity-theft") : self.IdentityTheft;
    if (idTheft && caseData.identityTheft && typeof caseData.identityTheft === "object") idTheft.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Social Security disability appeals and the hearing evidence deadline (disability-appeal.js, #813)
    const ssa = typeof module === "object" && module.exports ? require("./disability-appeal") : self.DisabilityAppeal;
    if (ssa && caseData.disabilityAppeal && typeof caseData.disabilityAppeal === "object") ssa.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Public benefits fair hearings (benefits-hearing.js, #814)
    const benefits = typeof module === "object" && module.exports ? require("./benefits-hearing") : self.BenefitsHearing;
    if (benefits && caseData.benefitsHearing && typeof caseData.benefitsHearing === "object") benefits.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Name change publication and hearing (name-change.js, #815)
    const nameChange = typeof module === "object" && module.exports ? require("./name-change") : self.NameChange;
    if (nameChange && caseData.nameChange && typeof caseData.nameChange === "object") nameChange.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Debt collector dispute windows (debt-collectors.js, #823)
    const debtCollectors = typeof module === "object" && module.exports ? require("./debt-collectors") : self.DebtCollectors;
    if (debtCollectors && caseData.debtCollectors && typeof caseData.debtCollectors === "object") debtCollectors.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Disconnection dates on utility bills (utility-bills.js, #1214)
    const utilityBills = typeof module === "object" && module.exports ? require("./utility-bills") : self.UtilityBills;
    if (utilityBills && Array.isArray(caseData.utilityBills) && caseData.utilityBills.length) utilityBills.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Notices and decision letters (notice-reader.js, #1211)
    const noticeReader = typeof module === "object" && module.exports ? require("./notice-reader") : self.NoticeReader;
    if (noticeReader && Array.isArray(caseData.notices) && caseData.notices.length) noticeReader.deadlineEntries(caseData).forEach(e => push(e));
    // Court orders: what each requires and the dates it sets, once checked (order-reader.js, #1235)
    const orderReader = typeof module === "object" && module.exports ? require("./order-reader") : self.OrderReader;
    if (orderReader && Array.isArray(caseData.orders) && caseData.orders.length) orderReader.deadlineEntries(caseData).forEach(e => push(e));

    // Child support hearing and agency review (child-support.js, #820)
    const childSupport = typeof module === "object" && module.exports ? require("./child-support") : self.ChildSupport;
    if (childSupport && caseData.childSupport && typeof caseData.childSupport === "object") childSupport.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Small estate waiting period (small-estate.js, #821)
    const smallEstate = typeof module === "object" && module.exports ? require("./small-estate") : self.SmallEstate;
    if (smallEstate && caseData.smallEstate && typeof caseData.smallEstate === "object") smallEstate.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Workers' comp notice and claim (workers-comp.js, #822)
    const workersComp = typeof module === "object" && module.exports ? require("./workers-comp") : self.WorkersComp;
    if (workersComp && caseData.workersComp && typeof caseData.workersComp === "object") workersComp.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Benefit overpayment appeal and collection windows (overpayment.js, #828)
    const overpayment = typeof module === "object" && module.exports ? require("./overpayment") : self.Overpayment;
    if (overpayment && caseData.overpayment && typeof caseData.overpayment === "object") overpayment.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Neighbor dispute reply and time limit (neighbor-dispute.js, #829)
    const neighborDispute = typeof module === "object" && module.exports ? require("./neighbor-dispute") : self.NeighborDispute;
    if (neighborDispute && caseData.neighborDispute && typeof caseData.neighborDispute === "object") neighborDispute.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Court fines and fees due dates and hearings (court-debt.js, #830)
    const courtDebt = typeof module === "object" && module.exports ? require("./court-debt") : self.CourtDebt;
    if (courtDebt && caseData.courtDebt && typeof caseData.courtDebt === "object") courtDebt.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Utility shutoff date and medical certificate delay (utility-shutoff.js, #831)
    const utilityShutoff = typeof module === "object" && module.exports ? require("./utility-shutoff") : self.UtilityShutoff;
    if (utilityShutoff && caseData.utilityShutoff && typeof caseData.utilityShutoff === "object") utilityShutoff.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Tow hearing window and lien sale (towed-car.js, #838)
    const towedCar = typeof module === "object" && module.exports ? require("./towed-car") : self.TowedCar;
    if (towedCar && caseData.towedCar && typeof caseData.towedCar === "object") towedCar.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Airline refund due date and bag claim window (airline-refund.js, #839)
    const airlineRefund = typeof module === "object" && module.exports ? require("./airline-refund") : self.AirlineRefund;
    if (airlineRefund && caseData.airlineRefund && typeof caseData.airlineRefund === "object") airlineRefund.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Student loan garnishment hearing window and lawsuit answer (student-loans.js, #836)
    const studentLoans = typeof module === "object" && module.exports ? require("./student-loans") : self.StudentLoans;
    if (studentLoans && caseData.studentLoans && typeof caseData.studentLoans === "object") studentLoans.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Special education evaluation, records, annual review and OCR window (special-education.js, #837)
    const specialEducation = typeof module === "object" && module.exports ? require("./special-education") : self.SpecialEducation;
    if (specialEducation && caseData.specialEducation && typeof caseData.specialEducation === "object") specialEducation.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Scam loss dispute windows (scam-loss.js, #845)
    const scamLoss = typeof module === "object" && module.exports ? require("./scam-loss") : self.ScamLoss;
    if (scamLoss && caseData.scamLoss && typeof caseData.scamLoss === "object") scamLoss.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Fair housing windows and accommodation follow-ups (fair-housing.js, #844)
    const fairHousing = typeof module === "object" && module.exports ? require("./fair-housing") : self.FairHousing;
    if (fairHousing && caseData.fairHousing && typeof caseData.fairHousing === "object") fairHousing.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Nursing home records and discharge appeal (nursing-home.js, #846)
    const nursingHome = typeof module === "object" && module.exports ? require("./nursing-home") : self.NursingHome;
    if (nursingHome && caseData.nursingHome && typeof caseData.nursingHome === "object") nursingHome.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Takedown follow-ups (content-takedown.js, #847)
    const contentTakedown = typeof module === "object" && module.exports ? require("./content-takedown") : self.ContentTakedown;
    if (contentTakedown && caseData.contentTakedown && typeof caseData.contentTakedown === "object") contentTakedown.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Mortgage servicing dates (foreclosure.js, #852)
    const foreclosure = typeof module === "object" && module.exports ? require("./foreclosure") : self.Foreclosure;
    if (foreclosure && caseData.foreclosure && typeof caseData.foreclosure === "object") foreclosure.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Traffic ticket dates (traffic-ticket.js, #854)
    const traffic = typeof module === "object" && module.exports ? require("./traffic-ticket") : self.TrafficTicket;
    if (traffic && caseData.trafficTicket && typeof caseData.trafficTicket === "object") traffic.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Car accident dates (car-accident.js, #855)
    const carAccident = typeof module === "object" && module.exports ? require("./car-accident") : self.CarAccident;
    if (carAccident && caseData.carAccident && typeof caseData.carAccident === "object") carAccident.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Health plan appeal dates (health-appeal.js, #860)
    const healthAppeal = typeof module === "object" && module.exports ? require("./health-appeal") : self.HealthAppeal;
    if (healthAppeal && caseData.healthAppeal && typeof caseData.healthAppeal === "object") healthAppeal.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // School discipline dates (school-discipline.js, #861)
    const schoolDiscipline = typeof module === "object" && module.exports ? require("./school-discipline") : self.SchoolDiscipline;
    if (schoolDiscipline && caseData.schoolDiscipline && typeof caseData.schoolDiscipline === "object") schoolDiscipline.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Elder exploitation follow-ups (elder-exploitation.js, #862)
    const elderExploitation = typeof module === "object" && module.exports ? require("./elder-exploitation") : self.ElderExploitation;
    if (elderExploitation && caseData.elderExploitation && typeof caseData.elderExploitation === "object") elderExploitation.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Product warranty dates (product-warranty.js, #863)
    const productWarranty = typeof module === "object" && module.exports ? require("./product-warranty") : self.ProductWarranty;
    if (productWarranty && caseData.productWarranty && typeof caseData.productWarranty === "object") productWarranty.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Police misconduct dates (police-misconduct.js, #870)
    const policeMisconduct = typeof module === "object" && module.exports ? require("./police-misconduct") : self.PoliceMisconduct;
    if (policeMisconduct && caseData.policeMisconduct && typeof caseData.policeMisconduct === "object") policeMisconduct.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // IRS notice dates (irs-notice.js, #871)
    const irsNotice = typeof module === "object" && module.exports ? require("./irs-notice") : self.IrsNotice;
    if (irsNotice && caseData.irsNotice && typeof caseData.irsNotice === "object") irsNotice.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Illegal lockout dates (illegal-lockout.js, #872)
    const illegalLockout = typeof module === "object" && module.exports ? require("./illegal-lockout") : self.IllegalLockout;
    if (illegalLockout && caseData.lockout && typeof caseData.lockout === "object") illegalLockout.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Servicemember protection dates (scra.js, #873)
    const scra = typeof module === "object" && module.exports ? require("./scra") : self.Scra;
    if (scra && caseData.scra && typeof caseData.scra === "object") scra.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Robocall time limits (robocalls.js, #880)
    const robocalls = typeof module === "object" && module.exports ? require("./robocalls") : self.Robocalls;
    if (robocalls && caseData.robocalls && typeof caseData.robocalls === "object") robocalls.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Whistleblower retaliation deadlines (whistleblower.js, #883)
    const whistleblower = typeof module === "object" && module.exports ? require("./whistleblower") : self.Whistleblower;
    if (whistleblower && caseData.whistleblower && typeof caseData.whistleblower === "object") whistleblower.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // VA decision review dates (va-appeal.js, #879)
    const vaAppeal = typeof module === "object" && module.exports ? require("./va-appeal") : self.VaAppeal;
    if (vaAppeal && caseData.vaAppeal && typeof caseData.vaAppeal === "object") vaAppeal.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Divorce response, disclosure and waiting period (divorce.js, #881)
    const divorce = typeof module === "object" && module.exports ? require("./divorce") : self.Divorce;
    if (divorce && caseData.divorce && typeof caseData.divorce === "object") divorce.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Guardianship hearing, inventory and yearly report (guardianship.js, #882)
    const guardianship = typeof module === "object" && module.exports ? require("./guardianship") : self.Guardianship;
    if (guardianship && caseData.guardianship && typeof caseData.guardianship === "object") guardianship.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Paternity response, rescission, test and hearing (paternity.js, #889)
    const paternity = typeof module === "object" && module.exports ? require("./paternity") : self.Paternity;
    if (paternity && caseData.paternity && typeof caseData.paternity === "object") paternity.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Prison grievance filings and answers (prison-grievance.js, #890)
    const prisonGrievance = typeof module === "object" && module.exports ? require("./prison-grievance") : self.PrisonGrievance;
    if (prisonGrievance && caseData.prisonGrievance && typeof caseData.prisonGrievance === "object") prisonGrievance.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Premises and dog-bite injury time limit and demand (premises-injury.js, #891)
    const premisesInjury = typeof module === "object" && module.exports ? require("./premises-injury") : self.PremisesInjury;
    if (premisesInjury && caseData.premisesInjury && typeof caseData.premisesInjury === "object") premisesInjury.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Privacy request answer dates (data-requests.js, #892)
    const dataRequests = typeof module === "object" && module.exports ? require("./data-requests") : self.DataRequests;
    if (dataRequests && caseData.dataRequests && typeof caseData.dataRequests === "object") dataRequests.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Data breach notice: monitoring enroll-by and settlement dates (data-breach.js)
    const dataBreach = typeof module === "object" && module.exports ? require("./data-breach") : self.DataBreach;
    if (dataBreach && caseData.dataBreach && typeof caseData.dataBreach === "object") dataBreach.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Funeral home charges: check for a reply 30 days after the written request (funeral-home.js)
    const funeralHome = typeof module === "object" && module.exports ? require("./funeral-home") : self.FuneralHome;
    if (funeralHome && caseData.funeralHome && typeof caseData.funeralHome === "object") funeralHome.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Severance agreement: OWBPA time to consider and to revoke (severance.js)
    const severance = typeof module === "object" && module.exports ? require("./severance") : self.Severance;
    if (severance && caseData.severance && typeof caseData.severance === "object") severance.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Property tax appeal: the appeal period printed on the notice, and the hearing (property-tax.js)
    const propertyTax = typeof module === "object" && module.exports ? require("./property-tax") : self.PropertyTax;
    if (propertyTax && caseData.propertyTax && typeof caseData.propertyTax === "object") propertyTax.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Disaster assistance (FEMA): deadlines (disaster-aid.js)
    const disasterAidMod = typeof module === "object" && module.exports ? require("./disaster-aid") : self.DisasterAid;
    if (disasterAidMod && caseData.disasterAid && typeof caseData.disasterAid === "object") disasterAidMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Remove my info from people-search sites: deadlines (data-brokers.js)
    const dataBrokersMod = typeof module === "object" && module.exports ? require("./data-brokers") : self.DataBrokers;
    if (dataBrokersMod && caseData.dataBrokers && typeof caseData.dataBrokers === "object") dataBrokersMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Total-loss offer: deadlines (total-loss.js)
    const totalLossMod = typeof module === "object" && module.exports ? require("./total-loss") : self.TotalLoss;
    if (totalLossMod && caseData.totalLoss && typeof caseData.totalLoss === "object") totalLossMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Breaking a lease early: deadlines (lease-break.js)
    const leaseBreakMod = typeof module === "object" && module.exports ? require("./lease-break") : self.LeaseBreak;
    if (leaseBreakMod && caseData.leaseBreak && typeof caseData.leaseBreak === "object") leaseBreakMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Life insurance claim: deadlines (life-insurance.js)
    const lifeInsuranceMod = typeof module === "object" && module.exports ? require("./life-insurance") : self.LifeInsurance;
    if (lifeInsuranceMod && caseData.lifeInsurance && typeof caseData.lifeInsurance === "object") lifeInsuranceMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Getting out of a timeshare: deadlines (timeshare.js)
    const timeshareMod = typeof module === "object" && module.exports ? require("./timeshare") : self.Timeshare;
    if (timeshareMod && caseData.timeshare && typeof caseData.timeshare === "object") timeshareMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Jury duty: deadlines (jury-duty.js)
    const juryDutyMod = typeof module === "object" && module.exports ? require("./jury-duty") : self.JuryDuty;
    if (juryDutyMod && caseData.juryDuty && typeof caseData.juryDuty === "object") juryDutyMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Wedding or event vendor: deadlines (event-vendor.js)
    const eventVendorMod = typeof module === "object" && module.exports ? require("./event-vendor") : self.EventVendor;
    if (eventVendorMod && caseData.eventVendor && typeof caseData.eventVendor === "object") eventVendorMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Police report: deadlines (police-report.js)
    const policeReportMod = typeof module === "object" && module.exports ? require("./police-report") : self.PoliceReport;
    if (policeReportMod && caseData.policeReport && typeof caseData.policeReport === "object") policeReportMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Pet hurt in someone's care: deadlines (pet-injury.js)
    const petInjuryMod = typeof module === "object" && module.exports ? require("./pet-injury") : self.PetInjury;
    if (petInjuryMod && caseData.petInjury && typeof caseData.petInjury === "object") petInjuryMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Dog bite injury claim: deadlines (dog-bite.js)
    const dogBiteMod = typeof module === "object" && module.exports ? require("./dog-bite") : self.DogBite;
    if (dogBiteMod && caseData.dogBite && typeof caseData.dogBite === "object") dogBiteMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Frozen payment app or exchange account: deadlines (frozen-account.js)
    const frozenMod = typeof module === "object" && module.exports ? require("./frozen-account") : self.FrozenAccount;
    if (frozenMod && caseData.frozenAccount && typeof caseData.frozenAccount === "object") frozenMod.deadlineEntries(caseData).forEach(e => push(e));
    // Event ticket refund: deadlines (event-refund.js)
    const eventRefundMod = typeof module === "object" && module.exports ? require("./event-refund") : self.EventRefund;
    if (eventRefundMod && caseData.eventRefund && typeof caseData.eventRefund === "object") eventRefundMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Probation conditions and early termination: deadlines (probation.js)
    const probationMod = typeof module === "object" && module.exports ? require("./probation") : self.Probation;
    if (probationMod && caseData.probation && typeof caseData.probation === "object") probationMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Bed bugs in a rental or hotel: deadlines (bed-bugs.js)
    const bedBugsMod = typeof module === "object" && module.exports ? require("./bed-bugs") : self.BedBugs;
    if (bedBugsMod && caseData.bedBugs && typeof caseData.bedBugs === "object") bedBugsMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    const chargebackMod = typeof module === "object" && module.exports ? require("./merchant-chargeback") : self.MerchantChargeback;
    if (chargebackMod && caseData.merchantChargebacks && typeof caseData.merchantChargebacks === "object") chargebackMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Mortgage servicer errors: deadlines (mortgage-servicer.js)
    const mortgageServicerMod = typeof module === "object" && module.exports ? require("./mortgage-servicer") : self.MortgageServicer;
    if (mortgageServicerMod && caseData.mortgageServicer && typeof caseData.mortgageServicer === "object") mortgageServicerMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Get bail money back: deadlines (bail-refund.js)
    const bailRefundMod = typeof module === "object" && module.exports ? require("./bail-refund") : self.BailRefund;
    if (bailRefundMod && caseData.bailRefund && typeof caseData.bailRefund === "object") bailRefundMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Co-signed a loan or lease: deadlines (cosigner.js)
    const cosignerMod = typeof module === "object" && module.exports ? require("./cosigner") : self.Cosigner;
    if (cosignerMod && caseData.cosigner && typeof caseData.cosigner === "object") cosignerMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Vacation rental or hotel problem: deadlines (vacation-rental.js)
    const vacationRentalMod = typeof module === "object" && module.exports ? require("./vacation-rental") : self.VacationRental;
    if (vacationRentalMod && caseData.vacationRental && typeof caseData.vacationRental === "object") vacationRentalMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Deactivated by a gig app: deadlines (gig-deactivation.js)
    const gigDeactivationMod = typeof module === "object" && module.exports ? require("./gig-deactivation") : self.GigDeactivation;
    if (gigDeactivationMod && caseData.gigDeactivation && typeof caseData.gigDeactivation === "object") gigDeactivationMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Home warranty claim denied: deadlines (home-warranty.js)
    const homeWarrantyMod = typeof module === "object" && module.exports ? require("./home-warranty") : self.HomeWarranty;
    if (homeWarrantyMod && caseData.homeWarranty && typeof caseData.homeWarranty === "object") homeWarrantyMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Driver's license suspended: deadlines (license-suspension.js)
    const licenseSuspensionMod = typeof module === "object" && module.exports ? require("./license-suspension") : self.LicenseSuspension;
    if (licenseSuspensionMod && caseData.licenseSuspension && typeof caseData.licenseSuspension === "object") licenseSuspensionMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Property seized by police: deadlines (forfeiture.js)
    const forfeitureMod = typeof module === "object" && module.exports ? require("./forfeiture") : self.Forfeiture;
    if (forfeitureMod && caseData.forfeiture && typeof caseData.forfeiture === "object") forfeitureMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Noncompete or nonsolicit agreement: deadlines (noncompete.js)
    const noncompeteMod = typeof module === "object" && module.exports ? require("./noncompete") : self.Noncompete;
    if (noncompeteMod && caseData.noncompete && typeof caseData.noncompete === "object") noncompeteMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Solar or home energy contract: deadlines (solar-contract.js)
    const solarContractMod = typeof module === "object" && module.exports ? require("./solar-contract") : self.SolarContract;
    if (solarContractMod && caseData.solarContract && typeof caseData.solarContract === "object") solarContractMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Rent increase notice: deadlines (rent-increase.js)
    const rentIncreaseMod = typeof module === "object" && module.exports ? require("./rent-increase") : self.RentIncrease;
    if (rentIncreaseMod && caseData.rentIncrease && typeof caseData.rentIncrease === "object") rentIncreaseMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Mobile home park: deadlines (mobile-home-park.js)
    const mobileHomeParkMod = typeof module === "object" && module.exports ? require("./mobile-home-park") : self.MobileHomePark;
    if (mobileHomeParkMod && caseData.mobileHomePark && typeof caseData.mobileHomePark === "object") mobileHomeParkMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Disability benefits through work: deadlines (work-disability.js)
    const workDisabilityMod = typeof module === "object" && module.exports ? require("./work-disability") : self.WorkDisability;
    if (workDisabilityMod && caseData.workDisability && typeof caseData.workDisability === "object") workDisabilityMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Phone, internet or cable bill: deadlines (telecom-bill.js)
    const telecomBillMod = typeof module === "object" && module.exports ? require("./telecom-bill") : self.TelecomBill;
    if (telecomBillMod && caseData.telecomBill && typeof caseData.telecomBill === "object") telecomBillMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Car add-on refunds: deadlines (car-addons.js)
    const carAddonsMod = typeof module === "object" && module.exports ? require("./car-addons") : self.CarAddons;
    if (carAddonsMod && caseData.carAddons && typeof caseData.carAddons === "object") carAddonsMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Toll bills: deadlines (toll-bills.js)
    const tollBillsMod = typeof module === "object" && module.exports ? require("./toll-bills") : self.TollBills;
    if (tollBillsMod && caseData.tollBills && typeof caseData.tollBills === "object") tollBillsMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Remove PMI: deadlines (pmi-removal.js)
    const pmiRemovalMod = typeof module === "object" && module.exports ? require("./pmi-removal") : self.PmiRemoval;
    if (pmiRemovalMod && caseData.pmiRemoval && typeof caseData.pmiRemoval === "object") pmiRemovalMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Roommate dispute: deadlines (roommate-dispute.js)
    const roommateDisputeMod = typeof module === "object" && module.exports ? require("./roommate-dispute") : self.RoommateDispute;
    if (roommateDisputeMod && caseData.roommateDispute && typeof caseData.roommateDispute === "object") roommateDisputeMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Landlord entry: deadlines (landlord-entry.js)
    const landlordEntryMod = typeof module === "object" && module.exports ? require("./landlord-entry") : self.LandlordEntry;
    if (landlordEntryMod && caseData.landlordEntry && typeof caseData.landlordEntry === "object") landlordEntryMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Buy now, pay later: deadlines (bnpl-dispute.js)
    const bnplDisputeMod = typeof module === "object" && module.exports ? require("./bnpl-dispute") : self.BnplDispute;
    if (bnplDisputeMod && caseData.bnplDispute && typeof caseData.bnplDispute === "object") bnplDisputeMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Lost or damaged package: deadlines (package-claim.js)
    const packageClaimMod = typeof module === "object" && module.exports ? require("./package-claim") : self.PackageClaim;
    if (packageClaimMod && caseData.packageClaim && typeof caseData.packageClaim === "object") packageClaimMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Overdraft and bank fees: deadlines (overdraft-fees.js)
    const overdraftFeesMod = typeof module === "object" && module.exports ? require("./overdraft-fees") : self.OverdraftFees;
    if (overdraftFeesMod && caseData.overdraftFees && typeof caseData.overdraftFees === "object") overdraftFeesMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Hospital financial assistance: deadlines (hospital-aid.js)
    const hospitalAidMod = typeof module === "object" && module.exports ? require("./hospital-aid") : self.HospitalAid;
    if (hospitalAidMod && caseData.hospitalAid && typeof caseData.hospitalAid === "object") hospitalAidMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Car lease end charges: deadlines (car-lease-end.js)
    const carLeaseEndMod = typeof module === "object" && module.exports ? require("./car-lease-end") : self.CarLeaseEnd;
    if (carLeaseEndMod && caseData.carLeaseEnd && typeof caseData.carLeaseEnd === "object") carLeaseEndMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Debt relief company fees: deadlines (debt-relief.js)
    const debtReliefMod = typeof module === "object" && module.exports ? require("./debt-relief") : self.DebtRelief;
    if (debtReliefMod && caseData.debtRelief && typeof caseData.debtRelief === "object") debtReliefMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Home or renters insurance claim: deadlines (property-claim.js)
    const propertyClaimMod = typeof module === "object" && module.exports ? require("./property-claim") : self.PropertyClaim;
    if (propertyClaimMod && caseData.propertyClaim && typeof caseData.propertyClaim === "object") propertyClaimMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Parking or traffic ticket: deadlines (ticket-contest.js)
    const ticketContestMod = typeof module === "object" && module.exports ? require("./ticket-contest") : self.TicketContest;
    if (ticketContestMod && caseData.ticketContest && typeof caseData.ticketContest === "object") ticketContestMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Rent-to-own agreement: deadlines (rent-to-own.js)
    const rentToOwnMod = typeof module === "object" && module.exports ? require("./rent-to-own") : self.RentToOwn;
    if (rentToOwnMod && caseData.rentToOwn && typeof caseData.rentToOwn === "object") rentToOwnMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Tax preparer problems: deadlines (tax-preparer.js)
    const taxPreparerMod = typeof module === "object" && module.exports ? require("./tax-preparer") : self.TaxPreparer;
    if (taxPreparerMod && caseData.taxPreparer && typeof caseData.taxPreparer === "object") taxPreparerMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Retirement plan claim: deadlines (retirement-plan.js)
    const retirementPlanMod = typeof module === "object" && module.exports ? require("./retirement-plan") : self.RetirementPlan;
    if (retirementPlanMod && caseData.retirementPlan && typeof caseData.retirementPlan === "object") retirementPlanMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Child care provider dispute: deadlines (child-care-provider.js)
    const childCareProviderMod = typeof module === "object" && module.exports ? require("./child-care-provider") : self.ChildCareProvider;
    if (childCareProviderMod && caseData.childCareProvider && typeof caseData.childCareProvider === "object") childCareProviderMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Car title or registration: deadlines (car-title.js)
    const carTitleMod = typeof module === "object" && module.exports ? require("./car-title") : self.CarTitle;
    if (carTitleMod && caseData.carTitle && typeof caseData.carTitle === "object") carTitleMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Military discharge upgrade: deadlines (discharge-upgrade.js)
    const dischargeUpgradeMod = typeof module === "object" && module.exports ? require("./discharge-upgrade") : self.DischargeUpgrade;
    if (dischargeUpgradeMod && caseData.dischargeUpgrade && typeof caseData.dischargeUpgrade === "object") dischargeUpgradeMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Housing voucher hearing: deadlines (housing-hearing.js)
    const housingHearingMod = typeof module === "object" && module.exports ? require("./housing-hearing") : self.HousingHearing;
    if (housingHearingMod && caseData.housingHearing && typeof caseData.housingHearing === "object") housingHearingMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Will or estate dispute: deadlines (estate-dispute.js)
    const estateDisputeMod = typeof module === "object" && module.exports ? require("./estate-dispute") : self.EstateDispute;
    if (estateDisputeMod && caseData.estateDispute && typeof caseData.estateDispute === "object") estateDisputeMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Workplace safety (OSHA): deadlines (workplace-safety.js)
    const workplaceSafetyMod = typeof module === "object" && module.exports ? require("./workplace-safety") : self.WorkplaceSafety;
    if (workplaceSafetyMod && caseData.workplaceSafety && typeof caseData.workplaceSafety === "object") workplaceSafetyMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Sick pet from a seller: deadlines (pet-purchase.js)
    const petPurchaseMod = typeof module === "object" && module.exports ? require("./pet-purchase") : self.PetPurchase;
    if (petPurchaseMod && caseData.petPurchase && typeof caseData.petPurchase === "object") petPurchaseMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // School records (FERPA): deadlines (school-records.js)
    const schoolRecordsMod = typeof module === "object" && module.exports ? require("./school-records") : self.SchoolRecords;
    if (schoolRecordsMod && caseData.schoolRecords && typeof caseData.schoolRecords === "object") schoolRecordsMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Code enforcement notice: fix-by, appeal and hearing dates (code-enforcement.js)
    const codeEnforcement = typeof module === "object" && module.exports ? require("./code-enforcement") : self.CodeEnforcement;
    if (codeEnforcement && caseData.codeEnforcement && typeof caseData.codeEnforcement === "object") codeEnforcement.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Your health records: the 30-day answer date (one extension) and the OCR complaint window (health-records-access.js)
    const healthRecords = typeof module === "object" && module.exports ? require("./health-records-access") : self.HealthRecordsAccess;
    if (healthRecords && caseData.healthRecordsAccess && typeof caseData.healthRecordsAccess === "object") healthRecords.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Unclaimed property: check on a claim with no word after 90 days (unclaimed-property.js)
    const unclaimedProperty = typeof module === "object" && module.exports ? require("./unclaimed-property") : self.UnclaimedProperty;
    if (unclaimedProperty && caseData.unclaimedProperty && typeof caseData.unclaimedProperty === "object") unclaimedProperty.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Licensing board complaint: ask for an update after 60 days without word (board-complaint.js)
    const boardComplaint = typeof module === "object" && module.exports ? require("./board-complaint") : self.BoardComplaint;
    if (boardComplaint && caseData.boardComplaint && typeof caseData.boardComplaint === "object") boardComplaint.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Payday or title loan: the last day to stop the next bank pull (payday-loan.js)
    const paydayLoan = typeof module === "object" && module.exports ? require("./payday-loan") : self.PaydayLoan;
    if (paydayLoan && caseData.paydayLoan && typeof caseData.paydayLoan === "object") paydayLoan.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Cancel in the cooling-off period: the last day to cancel and the refund due date (cooling-off.js)
    const coolingOff = typeof module === "object" && module.exports ? require("./cooling-off") : self.CoolingOff;
    if (coolingOff && caseData.coolingOff && typeof caseData.coolingOff === "object") coolingOff.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Bank froze or closed my account: a follow-up reminder (bank-freeze.js)
    const bankFreeze = typeof module === "object" && module.exports ? require("./bank-freeze") : self.BankFreeze;
    if (bankFreeze && caseData.bankFreeze && typeof caseData.bankFreeze === "object") bankFreeze.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Lien on my home: last day for the lienholder to sue (home-lien.js)
    const homeLien = typeof module === "object" && module.exports ? require("./home-lien") : self.HomeLien;
    if (homeLien && caseData.homeLien && typeof caseData.homeLien === "object") homeLien.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Rental car damage claim: card benefit notice and card dispute windows (rental-car.js)
    const rentalCar = typeof module === "object" && module.exports ? require("./rental-car") : self.RentalCar;
    if (rentalCar && caseData.rentalCar && typeof caseData.rentalCar === "object") rentalCar.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Medical leave: certification due, FMLA and EEOC time limits (medical-leave.js)
    const medicalLeave = typeof module === "object" && module.exports ? require("./medical-leave") : self.MedicalLeave;
    if (medicalLeave && caseData.medicalLeave && typeof caseData.medicalLeave === "object") medicalLeave.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Worker misclassification: when the oldest listed pay drops out of a federal wage claim (misclassification.js)
    const misclassification = typeof module === "object" && module.exports ? require("./misclassification") : self.Misclassification;
    if (misclassification && caseData.misclassification && typeof caseData.misclassification === "object") misclassification.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Storage unit lien sale: the last day to pay before the sale (storage-lien.js)
    const storageLien = typeof module === "object" && module.exports ? require("./storage-lien") : self.StorageLien;
    if (storageLien && caseData.storageLien && typeof caseData.storageLien === "object") storageLien.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Screening report errors: free copy, reinvestigation results and the FCRA limit (screening-report.js)
    const screeningReport = typeof module === "object" && module.exports ? require("./screening-report") : self.ScreeningReport;
    if (screeningReport && caseData.screeningReport && typeof caseData.screeningReport === "object") screeningReport.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Online marketplace purchase: platform claim and payment dispute windows (online-purchase.js)
    const onlinePurchase = typeof module === "object" && module.exports ? require("./online-purchase") : self.OnlinePurchase;
    if (onlinePurchase && caseData.onlinePurchase && typeof caseData.onlinePurchase === "object") onlinePurchase.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Auto repair shop dispute: card dispute and the shop's answer (auto-repair.js)
    const autoRepair = typeof module === "object" && module.exports ? require("./auto-repair") : self.AutoRepair;
    if (autoRepair && caseData.autoRepair && typeof caseData.autoRepair === "object") autoRepair.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Car dealer problems: title follow-up, Odometer Act limit and the demand (car-dealer.js)
    const carDealer = typeof module === "object" && module.exports ? require("./car-dealer") : self.CarDealer;
    if (carDealer && caseData.carDealer && typeof caseData.carDealer === "object") carDealer.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Class action settlements: claim, opt-out and objection deadlines and the hearing (class-settlements.js, #901)
    const classSettlements = typeof module === "object" && module.exports ? require("./class-settlements") : self.ClassSettlements;
    if (classSettlements && Array.isArray(caseData.classSettlements)) classSettlements.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Defamation: the time limit per statement and the retraction wait (defamation.js, #899)
    const defamation = typeof module === "object" && module.exports ? require("./defamation") : self.Defamation;
    if (defamation && caseData.defamation && typeof caseData.defamation === "object") defamation.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Disability access: the 180-day agency complaint and the lawsuit limit (disability-access.js, #902)
    const disabilityAccess = typeof module === "object" && module.exports ? require("./disability-access") : self.DisabilityAccess;
    if (disabilityAccess && caseData.disabilityAccess && typeof caseData.disabilityAccess === "object") disabilityAccess.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Subscription cancellations: the card dispute window for charges after cancelling (subscription-cancel.js, #903)
    const subscriptionCancel = typeof module === "object" && module.exports ? require("./subscription-cancel") : self.SubscriptionCancel;
    if (subscriptionCancel && caseData.subscriptionCancel && typeof caseData.subscriptionCancel === "object") subscriptionCancel.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Moving company claims: the 9-month claim, the mover's 30 and 120 days, and the 2 years to sue (moving-claim.js, #900)
    const movingClaim = typeof module === "object" && module.exports ? require("./moving-claim") : self.MovingClaim;
    if (movingClaim && caseData.movingClaim && typeof caseData.movingClaim === "object") movingClaim.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Unpaid invoices: the contract time limit and the demand (unpaid-invoice.js, #893)
    const unpaidInvoice = typeof module === "object" && module.exports ? require("./unpaid-invoice") : self.UnpaidInvoice;
    if (unpaidInvoice && caseData.unpaidInvoice && typeof caseData.unpaidInvoice === "object") unpaidInvoice.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Dates and renewals: licenses, permits, leases, contracts, insurance (renewals.js, #1071)
    const renewals = typeof module === "object" && module.exports ? require("./renewals") : self.Renewals;
    if (renewals && Array.isArray(caseData.renewals) && caseData.renewals.length) renewals.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Equipment: warranty ends and service due (equipment.js, #1071)
    const equipment = typeof module === "object" && module.exports ? require("./equipment") : self.Equipment;
    if (equipment && Array.isArray(caseData.equipment) && caseData.equipment.length) equipment.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Important papers: renew before they expire (important-papers.js, #1090)
    const papers = typeof module === "object" && module.exports ? require("./important-papers") : self.ImportantPapers;
    if (papers && Array.isArray(caseData.importantPapers) && caseData.importantPapers.length) papers.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Contracts: what each side promised and the time to fix after a notice of breach (contracts.js, #1091)
    const contractsMod = typeof module === "object" && module.exports ? require("./contracts") : self.Contracts;
    if (contractsMod && Array.isArray(caseData.contracts) && caseData.contracts.length) contractsMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Crop or livestock insurance: notice of loss and written disagreement, from the user's policy (crop-insurance.js, #1089)
    const cropIns = typeof module === "object" && module.exports ? require("./crop-insurance") : self.CropInsurance;
    if (cropIns && caseData.cropInsurance && typeof caseData.cropInsurance === "object") cropIns.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Farm program paperwork: report and sign-up dates, practice due dates, reconsideration (farm-programs.js, #1087)
    const farmProg = typeof module === "object" && module.exports ? require("./farm-programs") : self.FarmPrograms;
    if (farmProg && caseData.farmPrograms && typeof caseData.farmPrograms === "object") farmProg.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Farmland leases: last day for notice to end or change, rent due (farm-leases.js, #1098)
    const farmLease = typeof module === "object" && module.exports ? require("./farm-leases") : self.FarmLeases;
    if (farmLease && caseData.farmLeases && typeof caseData.farmLeases === "object") farmLease.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // A home lease's end and the last day to give notice (lease-terms.js, #1190)
    const leaseTermsMod = typeof module === "object" && module.exports ? require("./lease-terms") : self.LeaseTerms;
    if (leaseTermsMod && caseData.leaseTerms && typeof caseData.leaseTerms === "object") leaseTermsMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Pesticide applicator certification renewal (pesticide-records.js, #1097)
    const pestRec = typeof module === "object" && module.exports ? require("./pesticide-records") : self.PesticideRecords;
    if (pestRec && caseData.pesticideRecords && typeof caseData.pesticideRecords === "object") pestRec.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Grain and livestock contracts: end of each delivery window (farm-marketing.js, #1099)
    const farmMkt = typeof module === "object" && module.exports ? require("./farm-marketing") : self.FarmMarketing;
    if (farmMkt && caseData.farmMarketing && typeof caseData.farmMarketing === "object") farmMkt.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Business records: the yearly report to the state (business-records.js, #1101)
    const bizRec = typeof module === "object" && module.exports ? require("./business-records") : self.BusinessRecords;
    if (bizRec && caseData.businessRecords && typeof caseData.businessRecords === "object") bizRec.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Insurance policies: renewal dates (insurance-policies.js, #1110)
    const insPol = typeof module === "object" && module.exports ? require("./insurance-policies") : self.InsurancePolicies;
    if (insPol && Array.isArray(caseData.insurancePolicies)) insPol.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Loans: payments, maturity and reports for the lender (loans.js, #1126)
    const loansMod = typeof module === "object" && module.exports ? require("./loans") : self.Loans;
    if (loansMod && Array.isArray(caseData.loans) && caseData.loans.length) loansMod.deadlineEntries(caseData, { today }).forEach(e => push(e));
    // Farm: withdrawal times after animal treatments (farm-logs.js, #1071)
    const farmLogs = typeof module === "object" && module.exports ? require("./farm-logs") : self.FarmLogs;
    if (farmLogs && caseData.farm && Array.isArray(caseData.farm.treatments) && caseData.farm.treatments.length) farmLogs.deadlineEntries(caseData, { today }).forEach(e => push(e));

    // Deadlines a plugin adds (OpenCasePlugins.addDeadlines): each source returns { id, title, due, rule?, done? }
    for (const [source, fn] of sources) {
      let entries = [];
      try { entries = fn(caseData) || []; } catch { entries = []; }
      for (const e of entries) {
        if (!e || !e.title || !isoOf(e.due)) continue;
        push({ type: "plugin", kind: source, servedOn: "", method: "", count: 1, rule: "", steps: [], ...e, id: `${source}:${e.id || e.title}`, due: isoOf(e.due), done: !!e.done });
      }
    }

    // Deadlines that fall on a date the user can't make (unavailable-dates.js, #568)
    const away = typeof module === "object" && module.exports ? require("./unavailable-dates") : self.UnavailableDates;
    if (away && Array.isArray(caseData.unavailableDates) && caseData.unavailableDates.length) {
      out.forEach(e => {
        const range = !e.done && e.due ? away.covering(caseData, e.due) : null;
        if (range) { e.unavailable = range; e.unavailableNote = away.deadlineNote(range); }
      });
    }

    return out.sort((a, b) => (a.done !== b.done ? (a.done ? 1 : -1) : !a.due ? 1 : !b.due ? -1 : a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }

  /** The open deadlines that should warn now (within WARN_DAYS[0] days, or overdue), soonest first */
  function warnings(caseData, opts) {
    return list(caseData, opts).filter(d => !d.done && d.level != null);
  }

  /** One line for a deadline: "Our answer to the complaint: due in 3 days (Mar 4, 2026)" */
  function line(d) {
    if (!d.due) return `${d.title}: due date unknown`;
    return `${d.title}: ${d.when} (${pretty(d.due)})${d.rule ? `, ${d.rule}` : ""}`;
  }

  /** A plugin's deadlines: fn(caseData) → [{ id, title, due, rule?, done? }], listed with the case's own */
  function addSource(id, fn) { if (id && typeof fn === "function") sources.set(String(id), fn); }
  function removeSource(id) { sources.delete(String(id)); }

  return { WARN_DAYS, METHODS, METHOD_IDS, methodLabel, extraFor, periodFor, compute, warnLevel, list, warnings, line, pretty, isoOf, addSource, removeSource };
});
