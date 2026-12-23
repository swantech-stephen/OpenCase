// Data broker removal (#959). People-search and data broker sites publish home addresses, phone numbers, relatives
// and ages. Most have an opt-out, several states give a right to delete, and listings often come back. This keeps
// each site with what it showed, how and when removal was asked, confirmation, before-and-after screenshots
// (exhibits), and a re-check date, and drafts a deletion request and a removal log (useful when the listing is part
// of harassment or stalking). It never opens or scrapes the sites; the person does.
//
//   caseData.dataBrokers = { name, state, sites: [{ id, site, url, shows: [..], foundOn, method, askedOn,
//     confirmedOn, removedOn, relistedOn, notListed, before: [uid], after: [uid], notes }] }
//
// Pure logic with no DOM code, shared by the browser (window.DataBrokers) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DataBrokers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const FOLLOW_UP_DAYS = 45;   // many state privacy laws give a business 45 days to answer a deletion request
  const RECHECK_DAYS = 90;     // listings often come back; look again
  const SHOWS = { address: "Home address", phone: "Phone", email: "Email", relatives: "Relatives", age: "Age or birth date", photo: "Photo", work: "Workplace", past: "Past addresses" };
  const METHODS = { form: "Opt-out form on the site", email: "Email", privacy: "State privacy deletion request", mail: "Mail" };
  // Well-known people-search sites to look through; the person searches each one themselves
  const COMMON = ["Spokeo", "Whitepages", "BeenVerified", "Intelius", "TruePeopleSearch", "FastPeopleSearch", "Radaris", "MyLife", "PeopleFinders", "Instant Checkmate", "TruthFinder", "Nuwber", "ThatsThem", "ClustrMaps", "USPhoneBook"];
  // States with a general consumer privacy law that includes a right to delete (check the law's current coverage)
  const PRIVACY_STATES = ["CA", "VA", "CO", "CT", "UT", "TX", "OR", "MT", "IA", "DE", "NH", "NJ", "TN", "MN", "MD", "IN", "KY", "RI", "NE"];

  function readSite(x) {
    return { id: str(x.id), site: str(x.site), url: str(x.url), shows: [...new Set((Array.isArray(x.shows) ? x.shows : []).filter(k => SHOWS[k]))],
      foundOn: date(x.foundOn), method: METHODS[x.method] ? x.method : "", askedOn: date(x.askedOn), confirmedOn: date(x.confirmedOn), removedOn: date(x.removedOn),
      relistedOn: date(x.relistedOn), notListed: !!x.notListed, before: uids(x.before), after: uids(x.after), notes: str(x.notes) };
  }
  function read(caseData) {
    const t = caseData && caseData.dataBrokers && typeof caseData.dataBrokers === "object" ? caseData.dataBrokers : {};
    return { name: str(t.name), state: str(t.state).toUpperCase().slice(0, 2), sites: (Array.isArray(t.sites) ? t.sites : []).filter(x => x && str(x.id) && str(x.site)).map(readSite) };
  }
  const save = (caseData, t) => { caseData.dataBrokers = t; return t; };
  const nextId = t => `B${t.sites.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;
  const DATE_KEYS = ["foundOn", "askedOn", "confirmedOn", "removedOn", "relistedOn"];

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("name" in f) t.name = str(f.name);
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code, like CA." }; t.state = s; }
    return { record: save(caseData, t) };
  }
  function check(f) {
    for (const k of DATE_KEYS) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("method" in f && str(f.method) && !METHODS[f.method]) return `method is one of ${Object.keys(METHODS).join(", ")}.`;
    if ("shows" in f && (!Array.isArray(f.shows) || f.shows.some(k => !SHOWS[k]))) return `shows lists any of ${Object.keys(SHOWS).join(", ")}.`;
    return "";
  }
  function addSite(caseData, f = {}) {
    if (!str(f.site)) return { error: "Which site?" };
    const err = check(f); if (err) return { error: err };
    const t = read(caseData);
    if (t.sites.some(x => x.site.toLowerCase() === str(f.site).toLowerCase())) return { error: `${str(f.site)} is already on the list.` };
    const x = readSite({ ...f, id: nextId(t), before: [], after: [] });
    t.sites.push(x); save(caseData, t);
    return { site: x };
  }
  /** Adds the well-known people-search sites not on the list yet, to search one by one */
  function addCommon(caseData) {
    const have = new Set(read(caseData).sites.map(x => x.site.toLowerCase()));
    const added = COMMON.filter(s => !have.has(s.toLowerCase())).map(s => addSite(caseData, { site: s }).site);
    return { added };
  }
  function updateSite(caseData, id, f = {}) {
    const t = read(caseData), i = t.sites.findIndex(x => x.id === id);
    if (i < 0) return { error: `No site ${id}.` };
    if ("site" in f && !str(f.site)) return { error: "A site needs a name." };
    const err = check(f); if (err) return { error: err };
    const x = { ...t.sites[i] };
    for (const k of ["site", "url", "method", "notes", ...DATE_KEYS]) if (k in f) x[k] = str(f[k]);
    if ("shows" in f) x.shows = f.shows;
    if ("notListed" in f) x.notListed = !!f.notListed;
    t.sites[i] = readSite(x); save(caseData, t);
    return { site: t.sites[i] };
  }
  function removeSite(caseData, id) {
    const t = read(caseData), n = t.sites.length;
    t.sites = t.sites.filter(x => x.id !== id);
    if (t.sites.length === n) return { error: `No site ${id}.` };
    save(caseData, t); return { removed: id };
  }
  function attachShots(caseData, id, which, list = []) {
    if (!["before", "after"].includes(which)) return { error: "Screenshots are before or after." };
    const t = read(caseData), x = t.sites.find(s => s.id === id);
    if (!x) return { error: `No site ${id}.` };
    x[which] = uids([...x[which], ...list]); save(caseData, t);
    return { site: x };
  }
  const tagOf = x => `broker-${x.id}`;

  /** Where a site stands: unchecked, clear, listed, asked, removed, back (listed again) — with the next date to act */
  function status(x, today = todayIso()) {
    if (x.relistedOn && (!x.removedOn || x.relistedOn >= x.removedOn) && (!x.askedOn || x.relistedOn >= x.askedOn)) return { kind: "back", label: "Listed again", next: "" };
    if (x.removedOn) { const next = addDays(x.removedOn, RECHECK_DAYS); return { kind: "removed", label: "Removed", next, nextWhat: "Look again" }; }
    if (x.askedOn) { const next = addDays(x.askedOn, FOLLOW_UP_DAYS); return { kind: "asked", label: "Removal asked", next, nextWhat: "Follow up if still listed", overdue: today > next }; }
    if (x.notListed) return { kind: "clear", label: "Not listed", next: "" };
    if (x.foundOn || x.shows.length || x.url) return { kind: "listed", label: "Listed: ask to remove", next: "" };
    return { kind: "unchecked", label: "Not checked yet", next: "" };
  }
  function counts(caseData, today = todayIso()) {
    const out = { unchecked: 0, clear: 0, listed: 0, asked: 0, removed: 0, back: 0 };
    read(caseData).sites.forEach(x => { out[status(x, today).kind]++; });
    return out;
  }
  const privacyState = t => PRIVACY_STATES.includes(t.state);

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [], C = counts(caseData, today);
    if (!t.sites.length) out.push("Add the sites you found yourself on, or add the common people-search sites and search each one for your name.");
    if (!t.state) out.push("Add your state: several states give a legal right to have a business delete your data.");
    else if (privacyState(t)) out.push(`${t.state} has a consumer privacy law with a right to delete; the deletion request cites it. Check whether it covers the site (size and exemptions vary).`);
    if (t.state === "CA") out.push("California residents can also ask every registered data broker to delete their data in one request through the state's Delete Act system.");
    if (C.listed) out.push(`${C.listed} site${C.listed === 1 ? "" : "s"} list you with no removal asked yet.`);
    t.sites.forEach(x => {
      const s = status(x, today);
      if (s.kind === "asked" && s.overdue) out.push(`${x.site}: removal asked ${x.askedOn}; more than ${FOLLOW_UP_DAYS} days with no removal. Look again and follow up.`);
      if (s.kind === "removed" && today >= s.next) out.push(`${x.site}: removed ${x.removedOn}; time to look again, listings often come back.`);
      if (s.kind === "back") out.push(`${x.site}: listed again ${x.relistedOn}. Ask again and keep the screenshots; repeat listings matter if this is part of harassment.`);
      if (["listed", "asked"].includes(s.kind) && !x.before.length) out.push(`${x.site}: save a dated screenshot of the listing before it's removed.`);
    });
    if (t.sites.some(x => x.shows.includes("address"))) out.push("If you are hiding from someone, ask about your state's address confidentiality program; it gives a substitute address for public records.");
    out.push("Opt-out pages sometimes ask for more personal information; give only what is needed to find the listing.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  /** A deletion request for one site: cites the state privacy law where the person's state has one */
  function requestHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), x = t.sites.find(s => s.id === id);
    if (!x) return "";
    const who = esc(name || t.name) || "[your name]";
    return p(longDate(today)) + p(`To: ${esc(x.site)} privacy / opt-out team`) + p(`Re: ${privacyState(t) ? "Consumer request to delete personal information" : "Request to remove my personal information"}`)
      + p(`My name is ${who}. Your site${x.url ? ` (${esc(x.url)})` : ""} publishes information about me${x.shows.length ? `: ${x.shows.map(k => SHOWS[k].toLowerCase()).join(", ")}` : ""}.`)
      + p(privacyState(t) ? `As a resident of ${esc(t.state)}, I ask you under my state's consumer privacy law to delete all personal information you hold about me, to stop selling or sharing it, and to confirm in writing when this is done.`
        : "I ask you to remove every listing and record about me, to stop selling or sharing my information, and to confirm in writing when this is done.")
      + p("Please also make sure the listing does not reappear from a new data source. Use the information in this request only to find and remove my records.")
      + p(`${who}<br>[email for the confirmation]`);
  }
  /** A dated log of every site: what it showed, when removal was asked and done, listed again (for a police report or protective order) */
  function logHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), rows = t.sites.filter(x => status(x, today).kind !== "unchecked");
    return `<h2 style="text-align:center">Record of people-search listings and removal requests</h2>` + p(`${esc(name || t.name) || "[name]"}, prepared ${longDate(today)}`)
      + `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Site</th><th>Showed</th><th>Found</th><th>Removal asked</th><th>Removed</th><th>Listed again</th><th>Screenshots</th></tr>`
      + (rows.map(x => `<tr><td>${esc(x.site)}</td><td>${x.notListed ? "Not listed" : x.shows.map(k => SHOWS[k]).join(", ")}</td><td>${x.foundOn}</td><td>${x.askedOn}${x.method ? ` (${METHODS[x.method]})` : ""}</td><td>${x.removedOn}</td><td>${x.relistedOn}</td><td>${[...x.before, ...x.after].map(u => esc(label(u))).join(", ")}</td></tr>`).join("") || `<tr><td colspan="7">[no sites checked yet]</td></tr>`)
      + "</table>";
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    read(caseData).sites.forEach(x => {
      const s = status(x, today);
      if (s.kind === "asked") out.push({ id: `dbr-follow-${x.id}`, type: "deadline", kind: "data-brokers", title: `Check ${x.site}: is the listing gone?`, due: s.next, rule: `${FOLLOW_UP_DAYS} days after asking (many state privacy laws give 45 days to answer)`, steps: ["Search the site again; mark it removed or follow up."], servedOn: x.askedOn, method: "", count: 1, done: false });
      if (s.kind === "removed") out.push({ id: `dbr-recheck-${x.id}`, type: "deadline", kind: "data-brokers", title: `Look again on ${x.site}`, due: s.next, rule: `${RECHECK_DAYS} days after removal; listings often come back`, steps: ["Search the site again; if you're back, mark it listed again and ask again."], servedOn: x.removedOn, method: "", count: 1, done: false });
    });
    return out;
  }

  return { SHOWS, METHODS, COMMON, PRIVACY_STATES, FOLLOW_UP_DAYS, RECHECK_DAYS, read, set, addSite, addCommon, updateSite, removeSite, attachShots, tagOf, status, counts, warnings, requestHtml, logHtml, deadlineEntries };
});
