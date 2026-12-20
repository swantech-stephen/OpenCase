// Case card (#1168): what a person needs in a hallway, at the clerk's window or on a call, as the Case card phone app
// gets it: the case title and number, the court and judge, each side and who represents it with their phone and email,
// the next dates and deadlines, and the people list with roles. Read-only on the phone; built here from the case and
// sent as the app's settings. Pure logic shared by the browser and the tests.
//   CaseCard.build(caseData, { now }) -> { caseTitle, caseNumber, court, judge, sides: [...], dates: [...], people: [...], sentAt }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseCard = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const calendar = () => (isNode ? require("./calendar-export") : self.CalendarExport);
  const people = () => (isNode ? require("./people") : self.People);
  const counsel = () => (isNode ? require("./counsel") : self.Counsel);
  const hearings = () => (isNode ? require("./hearing-prep") : self.HearingPrep);
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?:\s*(?:x|ext\.?)\s*\d+)?/;
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  const phoneIn = t => (PHONE_RE.exec(str(t)) || [""])[0].trim();
  const emailIn = t => (EMAIL_RE.exec(str(t)) || [""])[0];
  const MAX_DATES = 10;

  const isoDay = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  /** The court as people say it: "Superior Court of Cobb County" style, from the case details */
  function courtName(info) {
    const type = clip(info.courtType, 80);
    const county = clip(str(info.county).replace(/\s+county$/i, ""), 60);
    const district = clip(info.courtDistrict, 80);
    return [type && county ? `${type}, ${county} County` : type || (county ? `${county} County` : ""), district].filter(Boolean).join(", ");
  }

  function build(caseData, { now = new Date() } = {}) {
    const c = caseData || {};
    const info = c.caseInfo || {};
    const defense = str(c.partyRole).toUpperCase() === "DEFENDANT";
    const today = isoDay(now);
    let ours = {}, theirs = {};
    try { ours = counsel().current(c, "ours") || {}; theirs = counsel().current(c, "theirs") || {}; } catch { /* no counsel yet */ }
    const lawyer = x => (x && !x.proSe && x.name ? { name: clip(x.name, 120), firm: clip(x.firm, 120), phone: clip(x.phone || phoneIn(x.address), 40), email: clip(x.email || emailIn(x.address), 120), address: clip(str(x.address).replace(EMAIL_RE, "").replace(PHONE_RE, ""), 300).replace(/[,;\s]+$/, "") } : null);
    const side = (role, name, mine, rep) => ({ role, name: clip(name, 200), mine,
      phone: mine ? clip(info.filerPhone, 40) : "", email: mine ? clip(info.filerEmail, 120) : "", lawyer: lawyer(rep) });
    const sides = [
      side("Plaintiff", info.plaintiff, !defense, defense ? theirs : ours),
      side("Defendant", info.defendant, defense, defense ? ours : theirs)
    ].filter(s => s.name || s.lawyer);

    // The next dates: court dates (with where) and deadlines, in order
    let events = [];
    try { events = calendar().events(c, { now }); } catch { events = []; }
    let heard = [];
    try { heard = hearings().hearings(c, { today }); } catch { heard = []; }
    const where = new Map(heard.map(h => [`${h.date}|${clip(h.title, 200)}`, h.location]));
    const seen = new Set();
    const dates = [...events, ...heard.map(h => ({ date: h.date, time: h.time, title: h.title, location: h.location }))]
      .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)) && e.date >= today)
      .map(e => ({ date: e.date, time: clip(e.time, 20), title: clip(e.title, 200), place: clip(e.location || where.get(`${e.date}|${clip(e.title, 200)}`), 300) }))
      .filter(e => { const k = `${e.date}|${e.title.toLowerCase()}`; return !seen.has(k) && seen.add(k); })
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
      .slice(0, MAX_DATES);

    let folks = [];
    try { folks = people().kept(c); } catch { folks = []; }
    return {
      caseTitle: clip(calendar().caseTitle(c), 200),
      caseNumber: clip(info.caseNumber, 80),
      court: courtName(info),
      judge: clip(info.judge, 120),
      sides,
      dates,
      people: folks.map(p => ({ name: clip(p.name, 120), role: clip(p.role, 40), organization: clip(p.organization, 120), phone: clip(phoneIn(p.contact), 40), email: clip(emailIn(p.contact), 120) }))
        .filter(p => p.name).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)).slice(0, 80),
      sentAt: now.toISOString()
    };
  }

  return { build, courtName, phoneIn, emailIn, MAX_DATES };
});
