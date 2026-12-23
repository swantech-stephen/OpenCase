// Procedural history (issue #458): the case's history in date order, built only from what the case holds about its
// filings: docket watch entries, filings recorded through e-filing, dated court events read from clerk documents,
// and the service log. Each step cites what it came from; a step with nothing filed behind it is kept but marked
// for the person to fill in, never written up as if it were cited.
//
//   ProceduralHistory.steps(caseData, { today })  ->  [{ date, text, cite, source, missing }]
//   ProceduralHistory.text(caseData, { today, numbered, includeMissing })  ->  plain text, one paragraph per step
//   ProceduralHistory.html(caseData, { esc, ... })  ->  paragraphs for a court document
//
// Pure logic with no DOM code, shared by the browser (window.ProceduralHistory) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProceduralHistory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const serviceLog = () => (isNode ? require("./service-log") : self.ServiceLog);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const day = v => { const m = str(v).match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ""; };
  const MISSING = "[add the filing this comes from]";
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const longDate = iso => { const [y, m, d] = iso.split("-").map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  const PAST_TYPES = ["Filing Date", "Service Date", "Hearing", "Trial", "Conference", "Order"];

  const sentence = t => {
    const s = str(t).replace(/\s+/g, " ").replace(/[.;:,\s]+$/, "");
    return s ? s[0].toUpperCase() + s.slice(1) : "";
  };
  const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : t);
  const pageCite = (name, page) => [str(name), page ? `Pg ${page}` : ""].filter(Boolean).join(", ");

  function fromDocket(caseData) {
    const entries = (caseData.docketWatch && Array.isArray(caseData.docketWatch.entries)) ? caseData.docketWatch.entries : [];
    return entries.filter(e => e && ISO.test(day(e.date))).map(e => ({
      date: day(e.date),
      text: clip(sentence(e.text.replace(/^([A-Z][A-Z ]{2,}?)(?=\s+[a-z(]|$)/, m => m[0] + m.slice(1).toLowerCase())), 240),
      quoted: true,
      cite: e.number ? `Doc. ${str(e.number)}` : `Docket entry of ${longDate(day(e.date))}`,
      source: "docket", key: str(e.key), missing: false
    }));
  }

  function fromFilings(caseData) {
    return (Array.isArray(caseData.filings) ? caseData.filings : []).filter(f => f && ISO.test(day(f.filedAt))).map(f => ({
      date: day(f.filedAt),
      text: sentence(f.title) ? `the ${sentence(f.title).replace(/^the\s+/i, "")} was filed` : "a paper was filed",
      cite: [`Filed ${longDate(day(f.filedAt))}`, f.envelope ? `Envelope ${str(f.envelope)}` : ""].filter(Boolean).join(", "),
      source: "filing", missing: false
    }));
  }

  function fromClerkEvents(caseData, today) {
    const docketKeys = new Set(((caseData.docketWatch && caseData.docketWatch.entries) || []).map(e => e && e.key).filter(Boolean));
    return (Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [])
      .filter(e => e && ISO.test(day(e.date)) && day(e.date) <= today && PAST_TYPES.includes(str(e.type)))
      .filter(e => !(e.docketKey && docketKeys.has(e.docketKey)))   // the docket entry itself is the better source
      .map(e => {
        const cite = str(e.sourceDocName) ? pageCite(e.sourceDocName, e.sourcePage) : "";
        const kind = str(e.type);
        const title = sentence(e.title) || kind;
        const held = kind === "Hearing" || kind === "Trial" || kind === "Conference";
        const low = title[0].toLowerCase() + title.slice(1);
        const text = kind === "Order" ? (/^order\b/i.test(title) ? `the court entered the ${low}` : `the court entered an order (${title})`)
          : kind === "Filing Date" && !/\bfiled\b/i.test(title) ? `the ${title.replace(/^the\s+/i, "")} was filed`
          : !held ? title
          : /\b(hearing|trial|conference)\b/i.test(title) ? `the court held the ${title[0].toLowerCase()}${title.slice(1)}`
          : `the court held a ${kind.toLowerCase()} (${title})`;
        return { date: day(e.date), text, cite, source: "clerk", missing: !cite };
      });
  }

  function fromService(caseData, labelOf) {
    const S = serviceLog();
    return (Array.isArray(caseData.service) ? caseData.service : []).filter(s => s && ISO.test(day(s.on))).map(s => {
      const paper = str(s.paper) || S.kindOf(s.kind).label.toLowerCase();
      const method = S.methodOf(s.method);
      const info = caseData.caseInfo || {};
      const ourRole = str(caseData.partyRole).toUpperCase() === "DEFENDANT" ? "defendant" : "plaintiff";
      const theirRole = ourRole === "plaintiff" ? "defendant" : "plaintiff";
      const who = str(s.party) || (s.direction === "on-us" ? (str(info[ourRole]) || ourRole[0].toUpperCase() + ourRole.slice(1))
        : (str(info[theirRole]) || theirRole[0].toUpperCase() + theirRole.slice(1)));
      const proof = s.proof ? str(labelOf(s.proof)) : "";
      return {
        date: day(s.on),
        text: `${who} was served with the ${paper.replace(/^the\s+/i, "")}${method ? ` ${method.text}` : ""}`,
        cite: proof ? `Return of service, ${proof}` : "",
        source: "service", missing: !proof, need: "[attach the return of service]"
      };
    });
  }

  const words = t => new Set(str(t).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length > 3));
  function similar(a, b) {
    const A = words(a), B = words(b);
    if (!A.size || !B.size) return false;
    let n = 0; A.forEach(w => { if (B.has(w)) n++; });
    return n / Math.min(A.size, B.size) >= 0.6;
  }
  const RANK = { docket: 0, filing: 1, clerk: 2, service: 3 };

  /** Every step, oldest first. Same-day steps that say the same thing are kept once, with the best citation. */
  function steps(caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), labelOf = () => "" } = {}) {
    const all = [...fromDocket(caseData), ...fromFilings(caseData), ...fromClerkEvents(caseData, today), ...fromService(caseData, labelOf)]
      .filter(s => s.text && s.date <= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.missing - b.missing) || RANK[a.source] - RANK[b.source]);
    const out = [];
    for (const s of all) {
      const same = out.find(o => o.date === s.date && similar(o.text, s.text));
      if (!same) { out.push({ ...s }); continue; }
      if (same.missing && !s.missing) Object.assign(same, { cite: s.cite, missing: false, source: s.source });
      else if (s.cite && !same.cite.includes(s.cite)) same.cite = `${same.cite}; ${s.cite}`;
    }
    return out;
  }

  // Keep a proper name's capital ("Jane Doe was served…") but lower an ordinary opening word ("Motion to compel…")
  const keepCase = t => /^[A-Z][a-z]+ [A-Z]/.test(t) || /^[A-Z]{2,}/.test(t);
  const lower = t => (keepCase(t) ? t : t[0].toLowerCase() + t.slice(1));
  // A docket entry is the clerk's own words, so it's set after a colon as written; the rest read as a sentence
  const line = s => `On ${longDate(s.date)}${s.quoted ? `: ${s.text}` : `, ${lower(s.text)}`}. ${s.missing ? (s.need || MISSING) : `(${s.cite}.)`}`;

  /** The history as plain text: one paragraph per step. Steps with nothing filed behind them are marked, or left out. */
  function text(caseData, { numbered = false, includeMissing = true, ...opts } = {}) {
    const list = steps(caseData, opts).filter(s => includeMissing || !s.missing);
    return list.map((s, i) => `${numbered ? `${i + 1}. ` : ""}${line(s)}`).join("\n\n");
  }

  /** The history as court-document paragraphs, with a centered heading unless `heading` is false. */
  function html(caseData, { esc = s => str(s), heading = "PROCEDURAL HISTORY", includeMissing = true, ...opts } = {}) {
    const list = steps(caseData, opts).filter(s => includeMissing || !s.missing);
    if (!list.length) return "";
    const mark = t => `<span style="background: #fff3bf;">${esc(t)}</span>`;
    const para = s => {
      const l = line(s);
      const need = s.need || MISSING;
      return `<p style="text-indent: 0.5in;">${s.missing ? `${esc(l.slice(0, -need.length))} ${mark(need)}` : esc(l)}</p>`;
    };
    return `${heading ? `<h3 style="text-align: center;">${esc(heading)}</h3>` : ""}${list.map(para).join("")}`;
  }

  return { MISSING, steps, text, html, similar, lineOf: s => line(s) };
});
