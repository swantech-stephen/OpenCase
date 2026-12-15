// Their production (issue #120): the documents the other side produces in answer to our requests for production.
// Each production received is logged (date, label, the exhibits it held); each of our requests lists the documents
// received for it, with their Bates numbers; and requests that got nothing, only objections or no response at all
// are flagged for a deficiency letter. Pure logic shared by the browser and the tests.
//   caseData.theirProductions = [{ id, date, label, keys: [exhibit key] }]
//   our request item.receivedDocs = [{ key, bates }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TheirProduction = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const sides = () => (isNode ? require("./party-side") : self.PartySide);
  const responses = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const production = () => (isNode ? require("./production-export") : self.ProductionExport);
  const str = v => (v == null ? "" : String(v));
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v).trim()) ? str(v).trim() : "");
  const newId = () => `prod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const productions = caseData => {
    if (!Array.isArray(caseData.theirProductions)) caseData.theirProductions = [];
    return caseData.theirProductions;
  };

  /** Bates numbers in a text ("DEF000123", "DEF-000123", "SMITH_0042"): [{ prefix, number, digits }], in order */
  function batesIn(text) {
    const out = [];
    const re = /\b([A-Z]{2,12})([-_ ]?)(\d{4,9})\b/g;
    let m;
    while ((m = re.exec(str(text)))) {
      if (/^(?:RFP|NO|NUMBER|PAGE|PG|EXHIBIT|EX|CASE|CV|CIV|SUITE|ZIP|PO|BOX)$/.test(m[1])) continue;
      if (m[2] === " ") {
        // "GA 30303" is a ZIP code; "INVOICE 1042" is a word and a number. A Bates number written with a space
        // is zero-padded ("DEF 000123") or long.
        if (STATES.has(m[1]) && /^\d{5}$/.test(m[3])) continue;
        if (!/^0/.test(m[3]) && m[3].length < 6) continue;
      }
      m = [m[0], m[1], m[3]];
      out.push({ prefix: m[1], number: Number(m[2]), digits: m[2].length });
    }
    return out;
  }

  const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI".split(" "));
  const fmt = b => `${b.prefix}${String(b.number).padStart(b.digits, "0")}`;

  /** The Bates range a document's pages carry ("DEF000001 – DEF000004"), from the commonest prefix; "" when none */
  function batesOf(ex) {
    const found = (ex && Array.isArray(ex.pages) ? ex.pages : []).flatMap(p => batesIn(p && p.rawText));
    if (!found.length) return "";
    const counts = {};
    found.forEach(b => { counts[b.prefix] = (counts[b.prefix] || 0) + 1; });
    const prefix = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const mine = found.filter(b => b.prefix === prefix).sort((a, b) => a.number - b.number);
    const first = mine[0], last = mine[mine.length - 1];
    return first.number === last.number ? fmt(first) : `${fmt(first)} – ${fmt(last)}`;
  }

  /** Our request numbers a file or folder name points to ("RFP 3", "Request No. 12", "Req 4-5") */
  function requestsInName(name) {
    const out = new Set();
    // "RFP Nos. 1, 2 and 5-7": the numbers and ranges listed after the word
    const NUM = "\\d{1,3}(?:\\s*(?:-|–|to|through)\\s*\\d{1,3})?";
    const re = new RegExp(`\\b(?:RFPs?|Requests?(?:\\s+for\\s+Production)?|Req\\.?)\\s*(?:Nos?\\.?\\s*)?(${NUM}(?:\\s*(?:,|&|\\band\\b)\\s*${NUM})*)`, "gi");
    let m;
    while ((m = re.exec(str(name)))) {
      for (const part of m[1].split(/\s*(?:,|&|\band\b)\s*/i)) {
        const [a, b = a] = part.split(/\s*(?:-|–|to|through)\s*/i).map(Number);
        if (!(a > 0)) continue;
        if (Math.abs(b - a) > 150) { out.add(a); continue; } // "1-999" is a typo, not 999 requests
        for (let n = Math.min(a, b); n <= Math.max(a, b); n++) out.add(n);
      }
    }
    return [...out].sort((x, y) => x - y);
  }

  const exhibitName = ex => {
    const pages = Array.isArray(ex && ex.pages) ? ex.pages : [];
    return [ex && ex.userDescription, ex && ex.description, ...pages.map(p => p && p.sourceFile)].map(str).join(" ");
  };

  /** Our requests for production, numbered as served: [{ number, index, item, text }] */
  function ourRequests(caseData) {
    const role = caseData && caseData.partyRole;
    const list = (caseData && Array.isArray(caseData.documentRequests) ? caseData.documentRequests : []).filter(i => i && typeof i === "object");
    const numbers = responses().servedNumbers(list, role);
    return list.map((item, i) => ({ item, number: numbers[i], text: str(item.text).trim() }))
      .filter(r => sides().isOurs(r.item, role) && r.text)
      .map(r => ({ ...r, index: caseData.documentRequests.indexOf(r.item) }));
  }

  const receivedOf = item => (Array.isArray(item.receivedDocs) ? item.receivedDocs : []);

  /** Links received documents to one of our requests (by number); `remove` unlinks */
  function link(caseData, number, keys, { remove = [] } = {}) {
    const req = ourRequests(caseData).find(r => r.number === Number(number));
    if (!req) return null;
    const exhibits = docs().exhibits(caseData);
    const list = receivedOf(req.item).filter(d => !remove.includes(d.key));
    for (const key of keys || []) {
      if (list.some(d => d.key === key)) continue;
      const ex = exhibits.find(e => e.uid === key);
      if (ex) list.push({ key, bates: batesOf(ex) });
    }
    req.item.receivedDocs = list;
    return list;
  }

  /**
   * Logs a production received: { date, label, keys }. Each document's Bates range is read from its text, and it is
   * linked to the requests its name points to ("RFP 3 - invoices.pdf"). Returns { production, linked: { n: [keys] } }.
   */
  function addProduction(caseData, { date, label, keys }) {
    const exhibits = docs().exhibits(caseData);
    const picked = (keys || []).filter(k => exhibits.some(e => e.uid === k));
    const p = { id: newId(), date: iso(date), label: str(label).trim() || `Production ${productions(caseData).length + 1}`, keys: picked };
    productions(caseData).push(p);
    const numbers = new Set(ourRequests(caseData).map(r => r.number));
    const linked = {};
    for (const key of picked) {
      const ex = exhibits.find(e => e.uid === key);
      for (const n of requestsInName(exhibitName(ex))) {
        if (!numbers.has(n)) continue;
        link(caseData, n, [key]);
        (linked[n] = linked[n] || []).push(key);
      }
    }
    return { production: p, linked };
  }

  function removeProduction(caseData, id) {
    const list = productions(caseData);
    const i = list.findIndex(p => p.id === id);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }

  /** Keys of exhibits logged in any production (what they produced) */
  const producedKeys = caseData => new Set(productions(caseData).flatMap(p => p.keys));

  /**
   * Where each of our requests stands: [{ number, text, status, response, deadline, received: [{ key, label, bates }],
   * issue }]. issue is null, or { code, text } for a deficiency: "overdue" (no response, past due), "objection"
   * (objected, nothing produced), "nothing" (said produced, nothing received), "partial" (objected and produced some).
   */
  function status(caseData, { today } = {}) {
    const R = responses();
    const exhibits = docs().exhibits(caseData);
    const days = R.responseDays((caseData && caseData.caseInfo) || {});
    return ourRequests(caseData).map(r => {
      const st = R.statusOf("documentRequests", r.item);
      const deadline = R.deadline({ servedOn: r.item.servedOn, days, responded: st !== "Pending", today, extendedTo: r.item.extendedTo });
      const received = receivedOf(r.item).map(d => {
        const ex = exhibits.find(e => e.uid === d.key);
        return ex ? { key: d.key, label: ex.id || "Exhibit", bates: d.bates } : null;
      }).filter(Boolean);
      let issue = null;
      if (st === "Pending" && deadline.state === "overdue") issue = { code: "overdue", text: `No response; it was due ${R.formatDate(deadline.due)}.` };
      else if (st === "Objection" && !received.length) issue = { code: "objection", text: "Objected, and no documents were produced." };
      else if (st === "Produced" && !received.length) issue = { code: "nothing", text: "The response says documents are produced, but none have been received for this request." };
      else if (st === "Objection") issue = { code: "partial", text: "Objected, with only some documents produced. Ask them to say whether anything is being withheld because of the objection." };
      return { number: r.number, index: r.index, text: r.text, status: st, response: str(r.item.response).trim(), deadline, received, issue };
    });
  }

  const deficiencies = (caseData, opts) => status(caseData, opts).filter(s => s.issue);

  return { batesIn, batesOf, requestsInName, ourRequests, link, addProduction, removeProduction, productions, producedKeys, status, deficiencies };
});
