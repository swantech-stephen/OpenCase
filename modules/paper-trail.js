// Paper behind the money (#1403): which money lines have a paper behind them and which were typed in with nothing to show
// for them. For a line with no paper it looks through the documents already kept for a page that prints the same
// amount and either a date near the line's or a word from its description, and offers that page; a person (or the
// agent, when told to) links it. It only compares what is printed; it does not say what a paper proves.
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PaperTrail = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const DAY = 86400000;
  const NEAR_DAYS = 7;
  // Words too common to tie a paper to a line
  const COMMON = new Set(["invoice", "receipt", "payment", "check", "order", "service", "total", "paid", "bill", "from", "with", "that", "this", "farm", "county", "store", "company"]);
  const words = t => [...new Set(str(t).toLowerCase().split(/[^a-z0-9']+/).map(w => w.replace(/'s$|'/g, "")).filter(w => w.length > 3 && !/^\d+$/.test(w) && !COMMON.has(w)))];
  const pageText = p => str(p && (p.rawText || p.textExtract || p.extractedText));

  /** Every date printed on a page, as YYYY-MM-DD */
  function datesOn(text) {
    const P = mod("payments", "Payments"), out = new Set();
    const re = /\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2},? \d{4})/gi;
    for (const m of str(text).matchAll(re)) { const d = P ? P.isoDate(m[1]) : ""; if (d && !Number.isNaN(Date.parse(d))) out.add(d); }
    return [...out];
  }
  /** Whether a page prints an amount in cents: "186.40", "1,186.40", or "$75" for a whole number */
  function prints(text, cents) {
    const flat = str(text).replace(/,/g, ""), n = cents / 100;
    if (!(cents > 0)) return false;
    if (new RegExp(`(?<![\\d.])${n.toFixed(2).replace(".", "\\.")}(?!\\d)`).test(flat)) return true;
    return Number.isInteger(n) && new RegExp(`\\$\\s?${n}(?![\\d.])`).test(flat);
  }

  /** The pages kept in the matter: [{ cite, title, text, dates }] */
  function pages(caseData) {
    const out = [];
    // The matter's documents come from CaseDocs; a plain { exhibits } (tests, older saves) works too
    const CD = mod("case-documents", "CaseDocs");
    let docs = [];
    try { docs = CD && CD.exhibits ? arr(CD.exhibits(obj(caseData))) : []; } catch { docs = []; }
    if (!docs.length) docs = arr(obj(caseData).exhibits);
    docs.forEach(ex => arr(ex && ex.pages).forEach((p, i) => {
      const text = pageText(p);
      if (text.trim()) out.push({ cite: `${ex.id}, Pg ${i + 1}`, title: str(ex.description || ex.name).replace(/\s+/g, " ").trim().slice(0, 90), text, dates: datesOn(text) });
    }));
    return out;
  }

  /** The page that looks like the paper for a line, or null. One page must stand out: two equal candidates offer nothing. */
  function matchFor(line, kept) {
    const mine = words(line.description), when = Date.parse(str(line.date));
    const scored = [];
    for (const p of kept) {
      if (!prints(p.text, line.amount)) continue;
      const lower = p.text.toLowerCase();
      const shared = mine.filter(w => lower.includes(w));
      const near = !Number.isNaN(when) && p.dates.some(d => Math.abs(Date.parse(d) - when) <= NEAR_DAYS * DAY);
      const sameDay = !Number.isNaN(when) && p.dates.includes(str(line.date));
      if (!shared.length && !near) continue;
      scored.push({ cite: p.cite, title: p.title, score: shared.length * 2 + (sameDay ? 3 : near ? 2 : 0), shared: shared.slice(0, 3), near, sameDay });
    }
    scored.sort((a, b) => b.score - a.score);
    if (!scored.length || (scored[1] && scored[1].score === scored[0].score)) return null;
    const m = scored[0], why = ["prints the same amount"];
    if (m.sameDay) why.push("the same date"); else if (m.near) why.push("a date within a week");
    if (m.shared.length) why.push(`the word${m.shared.length === 1 ? "" : "s"} ${m.shared.map(w => `"${w}"`).join(", ")}`);
    return { cite: m.cite, title: m.title, why: why.join(", ") };
  }

  /**
   * { year, lines, backed, bare: [{ id, date, description, amount, kind, match }], amount, amountBacked, suggested, years }
   * for the money lines of a year ("" = every year). Money is in cents. A line is backed when it cites a page.
   */
  function build(caseData, { year = "" } = {}) {
    const c = obj(caseData), all = arr(obj(c.payments).lines).filter(l => l && Number(l.amount) > 0);
    const y = /^\d{4}$/.test(str(year)) ? str(year) : "";
    const lines = all.filter(l => !y || str(l.date).slice(0, 4) === y);
    const kept = pages(c);
    const used = new Set(all.map(l => str(l.cite)).filter(Boolean));
    const bare = lines.filter(l => !str(l.cite).trim()).sort((a, b) => str(a.date).localeCompare(str(b.date)))
      .map(l => ({ id: str(l.id), date: str(l.date), description: str(l.description), amount: Number(l.amount) || 0, kind: str(l.kind), match: matchFor(l, kept.filter(p => !used.has(p.cite))) }));
    // One page backs one line: when two lines want the same page, neither is offered it
    const wanted = {};
    bare.forEach(b => { if (b.match) wanted[b.match.cite] = (wanted[b.match.cite] || 0) + 1; });
    bare.forEach(b => { if (b.match && wanted[b.match.cite] > 1) b.match = null; });
    const sum = list => list.reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const years = [...new Set(all.map(l => str(l.date).slice(0, 4)).filter(v => /^\d{4}$/.test(v)))].sort().reverse();
    return { year: y, lines: lines.length, backed: lines.length - bare.length, bare, amount: sum(lines), amountBacked: sum(lines) - sum(bare), suggested: bare.filter(b => b.match).length, years };
  }

  /** Ties a line to a page. Returns the line, or { error }. Only a line with no paper yet, and only a page that is kept. */
  function link(caseData, id, cite) {
    const c = obj(caseData), line = arr(obj(c.payments).lines).find(l => l && str(l.id) === str(id));
    if (!line) return { error: "That money line isn't there any more." };
    if (str(line.cite).trim()) return { error: "That line already has a paper." };
    const page = pages(c).find(p => p.cite === str(cite).trim());
    if (!page) return { error: "That page isn't in the matter." };
    line.cite = page.cite;
    return line;
  }
  /** Links every suggested page (or the ones for `ids`). Returns the lines linked. */
  function linkSuggested(caseData, { year = "", ids = null } = {}) {
    const out = [];
    for (const b of build(caseData, { year }).bare) {
      if (!b.match || (ids && !ids.includes(b.id))) continue;
      const done = link(caseData, b.id, b.match.cite);
      if (!done.error) out.push(done);
    }
    return out;
  }

  /**
   * Costs on the equipment log that never made it into Money (#1406): [{ key, item, date, what, cost }]. A log entry
   * is in Money when a line has the same amount within a week of it (or no date). One money line answers one entry.
   */
  function unlogged(caseData, { year = "" } = {}) {
    const c = obj(caseData), y = /^\d{4}$/.test(str(year)) ? str(year) : "";
    const lines = arr(obj(c.payments).lines).filter(l => l && Number(l.amount) > 0), taken = new Set(), out = [];
    for (const item of arr(c.equipment)) for (const e of arr(item && item.log)) {
      const cost = Number(e && e.cost) || 0;
      if (!(cost > 0) || (y && str(e.date).slice(0, 4) !== y)) continue;
      const when = Date.parse(str(e.date));
      const hit = lines.find(l => !taken.has(l) && Number(l.amount) === cost && (!l.date || Number.isNaN(when) || Math.abs(Date.parse(str(l.date)) - when) <= NEAR_DAYS * DAY));
      if (hit) { taken.add(hit); continue; }
      out.push({ key: `${str(item.id)}:${str(e.id)}`, item: str(item.name), date: str(e.date), what: str(e.text || e.what).replace(/\s+/g, " ").trim().slice(0, 140), cost });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  /** The money line for a log entry (not yet added): what Payments.add takes */
  function lineFor(entry) {
    return { date: entry.date, description: `${entry.item}: ${entry.what}`.slice(0, 200), amount: entry.cost, kind: "payment", cite: "", source: "you" };
  }
  /** Adds the money lines for the unlogged costs (all, or those with `keys`). Returns the lines added. */
  function addUnlogged(caseData, { year = "", keys = null } = {}) {
    const P = mod("payments", "Payments"), want = unlogged(caseData, { year }).filter(e => !keys || keys.includes(e.key));
    return P && want.length ? P.add(caseData, want.map(lineFor)) : [];
  }

  /** Plain lines, for the agent and for copying */
  function text(r) {
    const M = mod("month-review", "MonthReview"), money = c => (M ? M.money(c) : `$${(c / 100).toFixed(2)}`), day = d => (M ? M.pretty(d) : d);
    if (!r.lines) return `No money lines${r.year ? ` for ${r.year}` : ""}.`;
    const out = [`${r.backed} of ${r.lines} money line${r.lines === 1 ? "" : "s"}${r.year ? ` for ${r.year}` : ""} have a paper behind them (${money(r.amountBacked)} of ${money(r.amount)}).`];
    if (r.bare.length) out.push("With no paper:", ...r.bare.map(b => `  - ${b.date ? `${day(b.date)}: ` : ""}${b.description}, ${money(b.amount)}${b.match ? `. Looks like ${b.match.cite} (${b.match.why}).` : ". No kept page stands out as its paper."}`));
    return out.join("\n");
  }

  /** The unlogged costs as plain lines */
  function unloggedText(list) {
    const M = mod("month-review", "MonthReview"), money = c => (M ? M.money(c) : `$${(c / 100).toFixed(2)}`), day = d => (M ? M.pretty(d) : d);
    if (!list.length) return "";
    return ["On the equipment log but not in Money:", ...list.map(e => `  - ${e.date ? `${day(e.date)}: ` : ""}${e.item}, ${e.what}, ${money(e.cost)}`)].join("\n");
  }

  return { build, link, linkSuggested, text, matchFor, pages, prints, datesOn, unlogged, lineFor, addUnlogged, unloggedText, NEAR_DAYS };
});
