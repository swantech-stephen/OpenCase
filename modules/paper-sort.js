// Start with your papers (#1370): what a pile of documents holds, worked out from their words alone. Each document
// gets a kind (a reader's kind from DocKinds, a court paper, or a plain one: receipt, invoice, contract, letter,
// photo), the date on it, and any date still ahead that reads like something due (a renewal, a payment, a hearing).
// It only sorts and suggests; the person confirms what is added. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("./doc-kinds"));
  else root.PaperSort = factory(() => root.DocKinds);
})(typeof self !== "undefined" ? self : this, function (docKinds) {
  "use strict";
  const str = v => (v == null ? "" : String(v));
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const two = n => String(n).padStart(2, "0");
  const iso = (y, m, d) => {
    const t = new Date(Date.UTC(y, m - 1, d));
    return y >= 1990 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${two(m)}-${two(d)}` : "";
  };

  // The plain kinds, for papers no reader is made for. First match wins, so the order matters.
  const PLAIN = [
    { kind: "invoice", label: "Invoices and bills", re: /\b(invoice|bill\s+to|statement\s+of\s+account)\b/i },
    { kind: "receipt", label: "Receipts", re: /\b(receipt|paid\s+by|change\s+due|thank\s+you\s+for\s+your\s+(purchase|business)|sold\s+to)\b/i, need: /\$\s?\d|\btotal\b/i },
    { kind: "invoice", label: "Invoices and bills", re: /\b(amount\s+due|balance\s+due|total\s+due|past\s+due)\b/i },
    { kind: "insurance", label: "Insurance", re: /\b(policy|insured|premium|coverage)\b/i, need: /\binsur\w+/i },
    { kind: "contract", label: "Contracts and leases", re: /\b(agreement|contract|lease)\b/i, need: /\b(signed|signature|parties|agrees?\s+to|term)\b/i },
    { kind: "permit", label: "Licenses, permits and registrations", re: /\b(permit|license|licence|certificate|registration)\b/i, need: /\b(issued|expires?|valid|good\s+for|holder|no\.?|number)\b/i },
    { kind: "letter", label: "Letters", re: /\b(dear\s+\w+|sincerely|regards|to\s+whom\s+it\s+may\s+concern)\b/i }
  ];
  const GROUPS = [
    { kind: "court", label: "Court papers" },
    ...PLAIN.filter((p, i) => PLAIN.findIndex(x => x.kind === p.kind) === i).map(p => ({ kind: p.kind, label: p.label })),
    { kind: "reader", label: "Papers a reader can fill in for you" },
    { kind: "photo", label: "Photos and pictures" },
    { kind: "other", label: "Everything else" }
  ];

  /** Every date written in a text: [{ date: "YYYY-MM-DD", at: index }], in the order written */
  function datesIn(text) {
    const t = str(text), out = [];
    const long = new RegExp(`\\b(${MONTHS.map(m => `${m}|${m.slice(0, 3)}`).join("|")})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi");
    for (const m of t.matchAll(long)) { const d = iso(+m[3], MONTHS.findIndex(x => x.startsWith(m[1].slice(0, 3).toLowerCase())) + 1, +m[2]); if (d) out.push({ date: d, at: m.index }); }
    for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) { const d = iso(+m[1], +m[2], +m[3]); if (d) out.push({ date: d, at: m.index }); }
    for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/g)) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; const d = iso(y, +m[1], +m[2]); if (d) out.push({ date: d, at: m.index }); }
    return out.sort((a, b) => a.at - b.at);
  }

  // Words near a date that make it something to keep track of
  const DUE = /\b(due|renew\w*|expir\w+|ends?|deadline|no\s+later\s+than|must\s+be\s+received|by|before|until|hearing|appear|pay(?:ment)?|valid\s+(?:through|until)|good\s+(?:through|until))\b/i;

  /** Dates after `today` that read like something due: [{ date, why }] where `why` is the words around the date */
  function upcoming(text, today) {
    const t = str(text).replace(/\s+/g, " ");
    const seen = new Set(), out = [];
    for (const { date, at } of datesIn(t)) {
      if (date <= today || seen.has(date)) continue;
      // Only the words of the date's own sentence count
      const back = t.slice(Math.max(0, at - 90), at);
      const cut = Math.max(back.lastIndexOf(". "), back.lastIndexOf("; "), back.lastIndexOf("! "), back.lastIndexOf("? "));
      const before = cut < 0 ? back : back.slice(cut + 2);
      if (!DUE.test(before)) continue;
      seen.add(date);
      const why = (before + t.slice(at, at + 24).split(/[.;]/)[0]).trim().slice(-110);
      out.push({ date, why });
    }
    return out.slice(0, 4);
  }

  // What to call a document in the list: its description, or the file it came from when nothing better is known
  function titleOf(doc) {
    const file = str(doc.pages && doc.pages[0] && doc.pages[0].sourceFile);
    const said = str(doc.userDescription || doc.description).replace(/^Imported document:\s*/i, "");
    return (said || file || str(doc.id)).slice(0, 140);
  }

  /** One document sorted: { kind, group, label, reader, date, upcoming } */
  function sortOne(doc, today) {
    const DocKinds = docKinds(); // looked up when used: this file may load before doc-kinds.js
    const text = DocKinds.textOf(doc);
    const pages = (doc && doc.pages) || [];
    const dates = datesIn(text);
    const date = dates.length ? dates[0].date : "";
    const base = { date, upcoming: upcoming(text, today), reader: null };
    if (DocKinds.isFiling(text)) return { ...base, kind: "court", group: "court" };
    const guess = doc && doc.readerDone ? null : DocKinds.guess(text)[0];
    if (guess) return { ...base, kind: guess.kind, group: guess.kind === "order" ? "court" : "reader", reader: { kind: guess.kind, label: guess.label, area: guess.area, read: guess.read, open: guess.open } };
    // A picture: every page is an image file (what the AI wrote about it is not the paper's own words)
    const picture = pages.length > 0 && pages.every(p => p && /\.(jpe?g|png|heic|heif|gif|webp|svg|bmp|tiff?)$/i.test(str(p.sourceFile)));
    if (picture) return { ...base, kind: "photo", group: "photo" };
    if (text.trim().length < 40) return { ...base, kind: "other", group: "other" };
    const plain = PLAIN.find(p => p.re.test(text) && (!p.need || p.need.test(text)));
    return { ...base, kind: plain ? plain.kind : "other", group: plain ? plain.kind : "other" };
  }

  /**
   * The matter's documents, sorted: { total, groups: [{ kind, label, items: [{ index, id, uid, title, kind, date,
   * upcoming, reader }] }], court, dates } where `court` counts court papers and `dates` the dates ahead.
   * `only` limits it to those exhibit indexes (the batch just added).
   */
  function sort(exhibits, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), only = null } = {}) {
    const list = Array.isArray(exhibits) ? exhibits : [];
    const keep = only ? new Set(only) : null;
    const by = new Map(GROUPS.map(g => [g.kind, { kind: g.kind, label: g.label, items: [] }]));
    let total = 0, dates = 0;
    list.forEach((doc, index) => {
      if (!doc || (keep && !keep.has(index))) return;
      const s = sortOne(doc, today);
      total++;
      dates += s.upcoming.length;
      by.get(s.group).items.push({
        index, id: str(doc.id), uid: str(doc.uid), title: titleOf(doc),
        kind: s.kind, date: s.date, upcoming: s.upcoming, reader: s.reader
      });
    });
    const groups = [...by.values()].filter(g => g.items.length);
    groups.forEach(g => g.items.sort((a, b) => (b.date || "").localeCompare(a.date || "")));
    return { total, groups, court: (by.get("court").items || []).length, dates };
  }

  /** What a date found on a paper becomes in Dates and renewals */
  function renewalFor(item, found) {
    const kind = item.kind === "insurance" ? "insurance" : item.kind === "lease" ? "lease" : item.kind === "contract" ? "contract" : item.kind === "permit" ? "permit" : "other";
    return { title: `${item.title.replace(/[.\s]+$/, "")}: ${found.why}`.slice(0, 140), kind, due: found.date, every: 0, exhibitUid: item.uid, notes: `From ${item.id}. Check the date against the paper.` };
  }

  return { GROUPS, datesIn, upcoming, sortOne, sort, renewalFor };
});
