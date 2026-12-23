// Whistleblower retaliation (#883). An employee fired, demoted, cut back or threatened after reporting safety
// problems, fraud, wage violations or other wrongdoing. Many retaliation laws have very short deadlines (30 days for
// OSHA 11(c) and the environmental laws), counted from the retaliation, and which law applies depends on what was
// reported. Keeps the report, the retaliation and a timeline, suggests the laws, works out each filing deadline and
// drafts a complaint worksheet, a timeline exhibit and a preservation letter. Kept as:
//
//   caseData.whistleblower = { employer, reported, reportedTo, reportedOn, retaliation, retaliationOn, filedOn,
//     filedWith, notes, laws: [law ids], events: [{ id, on, what, kind: report|retaliation|other }] }
//
// Pure logic with no DOM code, shared by the browser (window.Whistleblower) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Whistleblower = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1 + n, dd, 12)); if (x.getUTCDate() !== dd) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  // Federal retaliation laws by what was reported. Filing periods from the retaliation. Short summaries: check the law.
  const LAWS = {
    osha: { label: "Workplace safety or health (OSHA 11(c))", cite: "29 U.S.C. § 660(c)", agency: "OSHA", days: 30, words: ["safety", "unsafe", "osha", "injury", "hazard", "health"] },
    env: { label: "Pollution or environmental (Clean Air, Clean Water, Safe Drinking Water and others)", cite: "42 U.S.C. § 7622; 33 U.S.C. § 1367", agency: "OSHA", days: 30, words: ["pollution", "environmental", "dumping", "toxic", "epa", "water", "spill"] },
    air: { label: "Airline or aviation safety (AIR21)", cite: "49 U.S.C. § 42121", agency: "OSHA", days: 90, words: ["airline", "aviation", "aircraft", "faa", "pilot"] },
    staa: { label: "Truck or bus safety (STAA)", cite: "49 U.S.C. § 31105", agency: "OSHA", days: 180, words: ["truck", "trucking", "driver", "hours of service", "dot", "bus"] },
    rail: { label: "Railroad safety (FRSA)", cite: "49 U.S.C. § 20109", agency: "OSHA", days: 180, words: ["railroad", "rail", "train"] },
    sox: { label: "Fraud at a public company (Sarbanes-Oxley)", cite: "18 U.S.C. § 1514A", agency: "OSHA", days: 180, words: ["securities", "shareholder", "accounting fraud", "public company", "financial statements", "sec"] },
    aca: { label: "Health insurance rights (Affordable Care Act § 1558)", cite: "29 U.S.C. § 218c", agency: "OSHA", days: 180, words: ["health insurance", "aca", "marketplace", "premium tax credit"] },
    product: { label: "Unsafe consumer product (CPSIA)", cite: "15 U.S.C. § 2087", agency: "OSHA", days: 180, words: ["product safety", "defective product", "recall", "cpsc"] },
    food: { label: "Food safety (FSMA)", cite: "21 U.S.C. § 399d", agency: "OSHA", days: 180, words: ["food safety", "contaminated", "fda", "food"] },
    wages: { label: "Wage or overtime complaint (FLSA)", cite: "29 U.S.C. § 215(a)(3)", agency: "Department of Labor Wage and Hour Division, or court", months: 24, note: "two years, three if willful", words: ["wage", "wages", "overtime", "minimum wage", "paid", "tips"] },
    fca: { label: "Fraud on the government (False Claims Act)", cite: "31 U.S.C. § 3730(h)", agency: "Federal court", months: 36, words: ["medicare", "medicaid", "government contract", "billing fraud", "false claims", "federal funds"] },
    dodd: { label: "Reported securities violations to the SEC (Dodd-Frank)", cite: "15 U.S.C. § 78u-6(h)", agency: "Federal court", months: 72, note: "six years, or three after you knew the facts, at most ten", words: ["sec", "reported to the sec", "securities"] },
    nlra: { label: "Complained with coworkers about pay or conditions (NLRA)", cite: "29 U.S.C. §§ 157, 158, 160(b)", agency: "National Labor Relations Board", months: 6, words: ["coworkers", "union", "together", "petition", "working conditions", "concerted"] },
    discrimination: { label: "Complained about discrimination or harassment (Title VII, ADA, ADEA)", cite: "42 U.S.C. § 2000e-3(a)", agency: "EEOC or the state agency", days: 180, note: "180 days, 300 in most states with their own agency", words: ["discrimination", "harassment", "race", "sex", "disability", "age", "pregnant", "hostile"] },
    state: { label: "State whistleblower law", cite: "", agency: "State court or agency", note: "varies by state; some are as short as 90 days", words: [] }
  };
  const KIND = { report: "I reported something", retaliation: "Something was done to me", other: "Other" };
  const TEXT = ["employer", "reported", "reportedTo", "retaliation", "filedWith", "notes"];
  const DATES = ["reportedOn", "retaliationOn", "filedOn"];

  function read(caseData) {
    const t = caseData && caseData.whistleblower && typeof caseData.whistleblower === "object" ? caseData.whistleblower : {};
    const out = { laws: [...new Set((Array.isArray(t.laws) ? t.laws : []).filter(k => LAWS[k]))],
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object" && ISO.test(str(x.on)) && str(x.what))
        .map(x => ({ id: str(x.id), on: str(x.on), what: str(x.what), kind: KIND[x.kind] ? x.kind : "other" })).sort((a, b) => a.on.localeCompare(b.on)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.whistleblower = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("laws" in f) { const bad = (Array.isArray(f.laws) ? f.laws : []).filter(k => !LAWS[k]); if (bad.length || !Array.isArray(f.laws)) return { error: `laws is a list of: ${Object.keys(LAWS).join(", ")}.` }; t.laws = [...new Set(f.laws)]; }
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    save(caseData, t);
    return { record: t };
  }
  function toggleLaw(caseData, law, on) {
    if (!LAWS[law]) return { error: `No law ${law}.` };
    const t = read(caseData), s = new Set(t.laws);
    on ? s.add(law) : s.delete(law);
    t.laws = Object.keys(LAWS).filter(k => s.has(k));
    save(caseData, t);
    return { laws: t.laws };
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.on))) return { error: "on (the date) should be YYYY-MM-DD." };
    if (!str(f.what)) return { error: "Say what happened." };
    if (str(f.kind) && !KIND[f.kind]) return { error: `kind is one of: ${Object.keys(KIND).join(", ")}.` };
    const t = read(caseData), x = { id: id(), on: str(f.on), what: str(f.what).slice(0, 1000), kind: KIND[f.kind] ? f.kind : "other" };
    t.events.push(x);
    save(caseData, t);
    return { event: x };
  }
  function removeEvent(caseData, eid) {
    const t = read(caseData), n = t.events.length;
    t.events = t.events.filter(x => x.id !== eid);
    if (t.events.length === n) return { error: `No event ${eid}.` };
    save(caseData, t);
    return { removed: eid };
  }

  /** Laws whose words appear in what was reported, best first */
  function suggest(caseData) {
    const t = read(caseData), text = ` ${[t.reported, t.reportedTo, t.notes].join(" ").toLowerCase()} `;
    return Object.entries(LAWS).map(([k, l]) => ({ id: k, hits: l.words.filter(w => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text)).length }))
      .filter(x => x.hits).sort((a, b) => b.hits - a.hits).map(x => x.id);
  }

  const period = l => (l.note || (l.days ? `${l.days} days` : l.months ? `${l.months % 12 ? `${l.months} months` : `${l.months / 12} year${l.months === 12 ? "" : "s"}`}` : "varies"));
  /** Each picked law with its deadline from the retaliation date */
  function deadlines(caseData) {
    const t = read(caseData), from = t.retaliationOn || "";
    return t.laws.map(k => { const l = LAWS[k]; return { id: k, label: l.label, cite: l.cite, agency: l.agency, period: period(l), due: from && (l.days || l.months) ? (l.days ? addDays(from, l.days) : addMonths(from, l.months)) : "" }; })
      .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), dl = deadlines(caseData), out = [], next = dl.find(d => d.due && d.due >= today);
    if (!t.retaliationOn) out.push("Add the date of the retaliation (when you were told you were fired, demoted or cut back). The deadlines count from that date, not from your report.");
    if (!t.laws.length) { const s = suggest(caseData); out.push(s.length ? `From what you reported, these laws may apply: ${s.map(k => LAWS[k].label).join("; ")}. Pick every one that might fit; each has its own deadline.` : "Pick the law from what you reported: safety, the environment, transportation, fraud, wages, discrimination. If more than one could fit, file under each before the shortest deadline."); }
    if (next && !t.filedOn) { const left = daysBetween(today, next.due); out.push(`${left <= 7 ? "Urgent: " : ""}The shortest open deadline is ${next.due} (${next.label}: ${next.period}, ${next.agency}), ${left} day${left === 1 ? "" : "s"} from today.`); }
    const gone = dl.filter(d => d.due && d.due < today);
    if (gone.length && !t.filedOn) out.push(`Passed: ${gone.map(d => `${d.label} (${d.due})`).join("; ")}. Other laws may still be open; ask quickly.`);
    if (dl.some(d => d.agency === "OSHA")) out.push("An OSHA whistleblower complaint can be filed online (whistleblowers.gov), by phone (1-800-321-OSHA) or in person, in any language, with no special form. Filing on time is what matters; the details can come later.");
    if (t.reportedOn && t.retaliationOn) { const gap = daysBetween(t.reportedOn, t.retaliationOn); if (gap >= 0) out.push(`The retaliation came ${gap} day${gap === 1 ? "" : "s"} after the report.${gap <= 90 ? " Close timing can help show the report caused it." : " With a longer gap, other evidence (comments, changed treatment) matters more."}`); }
    out.push("Keep copies of your report, performance reviews, the termination or discipline notice, and messages; don't take documents you weren't allowed to have. Write down who said what and when.");
    if (t.laws.includes("state")) out.push("State whistleblower laws vary a lot in who is covered and how long you have; some are as short as 90 days. See Time limits to file.");
    out.push("Information, not legal advice. Many employment lawyers offer free consultations and take these cases on contingency.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const td = s => `<td style="border: 1px solid #000; padding: 4px;">${s}</td>`;
  function timelineRows(t) {
    const rows = [...t.events];
    if (t.reportedOn && !rows.some(x => x.kind === "report" && x.on === t.reportedOn)) rows.push({ on: t.reportedOn, kind: "report", what: `Reported ${t.reported || "[what]"}${t.reportedTo ? ` to ${t.reportedTo}` : ""}` });
    if (t.retaliationOn && !rows.some(x => x.kind === "retaliation" && x.on === t.retaliationOn)) rows.push({ on: t.retaliationOn, kind: "retaliation", what: t.retaliation || "[what was done]" });
    return rows.sort((a, b) => a.on.localeCompare(b.on));
  }

  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), dl = deadlines(caseData);
    return p("<strong>Worksheet: whistleblower retaliation complaint</strong>") +
      p("File with the agency named for each law (for OSHA: whistleblowers.gov or 1-800-321-OSHA). This gathers what they will ask.") +
      p(`<strong>Employee:</strong> ${esc(name || "[name, address, phone]")}. <strong>Employer:</strong> ${esc(t.employer || "[name and address]")}.`) +
      p(`<strong>What I reported:</strong> ${esc(t.reported || "[what you reported]")}${t.reportedTo ? `, to ${esc(t.reportedTo)}` : ""}${t.reportedOn ? `, on ${esc(longDate(t.reportedOn))}` : ""}.`) +
      p(`<strong>What the employer did:</strong> ${esc(t.retaliation || "[fired, demoted, cut hours, disciplined, threatened]")}${t.retaliationOn ? `, on ${esc(longDate(t.retaliationOn))}` : ""}.`) +
      p("<strong>Why I believe it was because of my report:</strong> [the timing, what was said, who knew about the report, how you were treated before and after].") +
      p(`<strong>Laws:</strong> ${dl.length ? dl.map(d => `${esc(d.label)}${d.cite ? ` (${esc(d.cite)})` : ""}${d.due ? `, file by ${esc(d.due)}` : ""}`).join("; ") : "[which laws]"}.`) +
      p("<strong>What I want:</strong> [reinstatement, back pay, other relief].");
  }

  function timelineHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), rows = timelineRows(t);
    return p(`<strong>Timeline: ${esc(name || "[Employee]")} and ${esc(t.employer || "[Employer]")}</strong>`) +
      (rows.length ? `<table style="border-collapse: collapse; width: 100%; margin: 0 0 12pt;"><thead><tr>${["Date", "What happened", ""].map(h => `<th style="border: 1px solid #000; padding: 4px; text-align: left;">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(x => `<tr>${td(esc(x.on))}${td(esc(x.what))}${td(x.kind === "report" ? "Report" : x.kind === "retaliation" ? "Retaliation" : "")}</tr>`).join("")}</tbody></table>` : p("[Add each report, each reaction, and each step against you, with dates.]"));
  }

  function preserveHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.employer || "[Employer]")}<br>Attn: Human Resources / Legal<br>[Address]`) +
      p("<strong>Re: Request to keep records about my employment</strong>") +
      p(`I believe the action taken against me${t.retaliation ? ` (${esc(t.retaliation)})` : ""}${t.retaliationOn ? ` on ${esc(longDate(t.retaliationOn))}` : ""} was in retaliation for my report${t.reportedOn ? ` on ${esc(longDate(t.reportedOn))}` : ""}. Please keep, and do not delete or change, all records about my employment, my report and the decision, including:`) +
      p("my personnel file, evaluations and discipline records; emails, texts, chat messages and notes about me or my report; records of who made the decision and why; timecards and pay records; and any investigation of my report.") +
      p("Please also send me a copy of my personnel file and pay records.") +
      p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address, phone and email]`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    if (t.filedOn) return [];
    return deadlines(caseData).filter(d => d.due && d.due >= today).map(d => ({ id: `wbl-${d.id}`, type: "filing", kind: "whistleblower", title: `Retaliation complaint: ${d.label}`, due: d.due, rule: `${d.period} from the retaliation (${d.agency})`, steps: [], servedOn: t.retaliationOn, method: "", count: 1, done: false }));
  }

  return { LAWS, KIND, period, read, set, toggleLaw, addEvent, removeEvent, suggest, deadlines, warnings, complaintHtml, timelineHtml, preserveHtml, deadlineEntries };
});
