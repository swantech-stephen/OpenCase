// Deadline digest (issue #180): what's overdue, what's due in the next few days, and requests for admission close to
// being deemed admitted, for one case, as the text and HTML of a reminder email. Built from the same events as the
// calendar export (calendar-export.js). Pure logic shared by the server (which sends it) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DeadlineDigest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const calendar = () => (isNode ? require("./calendar-export") : self.CalendarExport);
  const comments = () => (isNode ? require("./case-comments") : self.CaseComments);
  const str = v => (v == null ? "" : String(v));
  const esc = t => str(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // The parties, and the case number when there is one ("Ann v. Bob (26-CV-0180)")
  const titleOf = caseData => {
    const no = str(caseData && caseData.caseInfo && caseData.caseInfo.caseNumber).trim();
    return `${calendar().caseTitle(caseData)}${no ? ` (${no})` : ""}`;
  };
  const DEFAULT_PREFS = { enabled: false, days: 7, overdue: true, admissions: true };

  /** Cleans a user's reminder choices */
  function prefs(input) {
    const p = input && typeof input === "object" ? input : {};
    return {
      enabled: p.enabled === true,
      days: [1, 3, 7, 14, 30].includes(Number(p.days)) ? Number(p.days) : DEFAULT_PREFS.days,
      overdue: p.overdue !== false,
      admissions: p.admissions !== false
    };
  }

  const isoDay = d => d.toISOString().slice(0, 10);
  const addDays = (iso, n) => isoDay(new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000));

  /**
   * { overdue, upcoming, admissions, total } for one case. upcoming is due today through `days` ahead;
   * admissions are the requests for admission among them (or overdue), listed on their own when asked for.
   */
  function build(caseData, { now = new Date(), prefs: p = DEFAULT_PREFS, me = "" } = {}) {
    const choice = prefs({ ...p, enabled: true });
    // today on this computer's clock: at 9 pm in New York it is already tomorrow in UTC
    const today = isoDay(new Date(now.getTime() - now.getTimezoneOffset() * 60000));
    const until = addDays(today, choice.days);
    const all = calendar().events(caseData, { now });
    const isRfa = e => e.kind === "timeline";
    const overdue = choice.overdue ? all.filter(e => e.date < today && /^(response|rule)-/.test(str(e.uid))) : [];
    const upcoming = all.filter(e => e.date >= today && e.date <= until);
    const admissions = choice.admissions ? [...overdue, ...upcoming].filter(isRfa) : [];
    const notRfa = list => (choice.admissions ? list.filter(e => !isRfa(e)) : list);
    // Open comments that @mention the recipient (#202)
    const mentions = me ? comments().mentionsFor(caseData, me).map(({ thread, message }) => ({
      date: str(message.at).slice(0, 10), title: `${message.author || "Someone"} on ${comments().placeOf(thread)}: ${message.text.length > 160 ? `${message.text.slice(0, 159)}…` : message.text}`,
    })) : [];
    // New docket entries not reviewed yet (#218)
    const docket = (caseData?.docketWatch?.entries || []).filter(e => e && !e.reviewed)
      .map(e => ({ date: str(e.date), title: `${e.number ? `No. ${e.number}: ` : ""}${str(e.text).slice(0, 200)}${e.deadline ? ` (response due ${e.deadline.date})` : ""}` }));
    const out = { today, until, overdue: notRfa(overdue), upcoming: notRfa(upcoming), admissions, mentions, docket };
    out.total = out.overdue.length + out.upcoming.length + out.admissions.length + out.mentions.length + out.docket.length;
    return out;
  }

  const line = e => `${e.date}${e.time ? ` ${e.time}` : ""}: ${e.title}`;

  /** The email for one or more cases: { subject, text, html }, or null when nothing is due. cases: [{ caseData, digest, url }] */
  function email(cases, { days = DEFAULT_PREFS.days } = {}) {
    const withItems = cases.filter(c => c.digest && c.digest.total);
    if (!withItems.length) return null;
    const total = withItems.reduce((n, c) => n + c.digest.total, 0);
    // requests for admission that are overdue are listed on their own, but they're overdue all the same
    const overdue = withItems.reduce((n, c) => n + c.digest.overdue.length + c.digest.admissions.filter(e => e.date < c.digest.today).length, 0);
    const mentions = withItems.reduce((n, c) => n + (c.digest.mentions || []).length, 0);
    const docket = withItems.reduce((n, c) => n + (c.digest.docket || []).length, 0);
    const due = total - mentions - docket;
    const subject = `SuperSuit: ${[due ? `${due} deadline${due === 1 ? "" : "s"}${overdue ? `, ${overdue} overdue` : ""}` : "", docket ? `${docket} new docket entr${docket === 1 ? "y" : "ies"}` : "", mentions ? `${mentions} mention${mentions === 1 ? "" : "s"} of you` : ""].filter(Boolean).join("; ")}`;
    const sections = c => [
      ["Requests for admission: answer or they may be deemed admitted", c.digest.admissions],
      ["Overdue", c.digest.overdue],
      [`Due in the next ${days} day${days === 1 ? "" : "s"}`, c.digest.upcoming],
      ["New on the docket", c.digest.docket || []],
      ["Mentions of you", c.digest.mentions || []]
    ].filter(([, list]) => list.length);
    const text = withItems.map(c => [
      `Case: ${titleOf(c.caseData)}`,
      ...sections(c).map(([h, list]) => `\n${h}\n${list.map(e => `- ${line(e)}`).join("\n")}`),
      c.url ? `\nOpen the case: ${c.url}` : ""
    ].join("\n")).join("\n\n") + "\n\nYou get this email because deadline reminders are on in SuperSuit (File → Email reminders).";
    const html = `<div style="font-family: Arial, sans-serif; font-size: 14px; color: #222;">${withItems.map(c => `
      <h2 style="font-size: 16px;">${esc(titleOf(c.caseData))}</h2>
      ${sections(c).map(([h, list]) => `<p style="margin: 12px 0 4px;"><strong>${esc(h)}</strong></p><ul style="margin: 0;">${list.map(e => `<li>${esc(line(e))}</li>`).join("")}</ul>`).join("")}
      ${c.url ? `<p><a href="${esc(c.url)}">Open the case in SuperSuit</a></p>` : ""}`).join("")}
      <p style="color: #777; font-size: 12px;">You get this email because deadline reminders are on in SuperSuit (File → Email reminders).</p></div>`;
    return { subject, text, html };
  }

  return { DEFAULT_PREFS, prefs, build, email };
});
