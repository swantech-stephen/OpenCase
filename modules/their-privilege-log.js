// Their privilege log (issue #615): the other side's log of documents withheld as privileged, read from a pasted
// table, a CSV or text file, or a document in the case (a PDF's text), and each entry checked: no author or
// recipients, a third party on it (possible waiver), a description that only says "legal advice", a date before
// their lawyer was involved, ordinary business records claimed as work product, no privilege stated. The flagged
// entries go into a deficiency letter by log number, and the letter's reply is tracked. A model can read a log the
// table reader can't (long logs in chunks through the shared pool); its rows are kept only when their description
// is really in the log. Pure logic shared by the browser and the tests; the screen is open-their-privilege-log.js.
//
//   caseData.theirPrivilegeLog = { source, readAt, counselFrom, entries: [{ n, date, author, recipients, type,
//     description, privilege, resolved }], letter: { sentAt, dueAt, correspondenceId } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TheirPrivilegeLog = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => { try { return isNode ? require(file) : self[name]; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const squash = v => str(v).replace(/\s+/g, " ").trim();
  const FIELDS = ["n", "date", "author", "recipients", "type", "description", "privilege"];

  // Header words for each column, most specific first
  const HEADERS = [
    ["recipients", /^(?:recipients?|to|cc|bcc|addressees?|to\s*\/\s*cc|recipients?\s*\/\s*cc|copyees?|other recipients)$/i],
    ["privilege", /^(?:privilege(?:s)?(?:\s+(?:asserted|claimed|type|basis))?|basis(?:\s+for\s+(?:withholding|privilege|claim))?|claim(?:ed)?|privilege\s*\/\s*protection|protection(?:\s+claimed)?|nature of privilege)$/i],
    ["description", /^(?:(?:general\s+|document\s+)?description(?:\s+of\s+(?:document|subject matter|contents))?|subject(?:\s+matter)?|summary|re)$/i],
    ["type", /^(?:(?:doc(?:ument)?\.?\s*)?type|kind|format|doc\s*type)$/i],
    ["author", /^(?:authors?|from|sender|prepared by|written by|author\s*\/\s*from)$/i],
    ["date", /^(?:date|doc(?:ument)?\.?\s*date|date sent|sent)$/i],
    ["n", /^(?:no\.?|#|entry(?:\s*(?:no\.?|#|number))?|log\s*(?:no\.?|#|number|id)|priv(?:ilege)?\s*(?:log\s*)?(?:no\.?|#|id)|(?:doc(?:ument)?|control|bates)(?:\s*(?:no\.?|#|number|id|range))?|id|item)$/i]
  ];
  const fieldOf = cell => { const c = squash(cell).replace(/[:*]+$/, ""); const hit = HEADERS.find(([, re]) => re.test(c)); return hit ? hit[0] : ""; };

  /** One CSV line into cells, quotes allowed */
  function csvCells(line) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }
  const SPLITTERS = {
    tab: l => l.split("\t"),
    pipe: l => l.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|"),
    csv: csvCells,
    spaces: l => l.trim().split(/\s{2,}/)
  };

  /** Finds the header row and how its cells are split: { index, split, fields } or null */
  function findHeader(lines) {
    for (let i = 0; i < Math.min(lines.length, 60); i++) {
      for (const [name, split] of Object.entries(SPLITTERS)) {
        const cells = split(lines[i]);
        if (cells.length < 3) continue;
        const fields = cells.map(fieldOf);
        const known = new Set(fields.filter(Boolean));
        if (known.size >= 3 && (known.has("description") || known.has("privilege"))) return { index: i, split, fields, name };
      }
    }
    return null;
  }

  /**
   * Reads a log laid out as a table (tab, comma, pipe or wide-space columns, with a header row). A line with too
   * few cells after a row continues that row's description (a wrapped cell in a PDF's text).
   * { entries, header: true|false }
   */
  function parseTable(text) {
    const lines = str(text).replace(/\r/g, "").split("\n").filter(l => l.trim() && !/^\s*\|?\s*[-:| ]+\|?\s*$/.test(l));
    const h = findHeader(lines);
    if (!h) return { entries: [], header: false };
    const entries = [];
    for (const line of lines.slice(h.index + 1)) {
      const cells = h.split(line).map(squash);
      if (cells.filter(Boolean).length < Math.min(3, h.fields.filter(Boolean).length)) {
        const last = entries[entries.length - 1];
        if (last) last.description = squash(`${last.description} ${cells.join(" ")}`);
        continue;
      }
      // Extra cells (an unquoted comma) join the description
      const row = {};
      const descAt = h.fields.indexOf("description");
      let k = 0;
      h.fields.forEach((f, i) => {
        let v = cells[k++] || "";
        if (i === descAt && cells.length > h.fields.length) { const extra = cells.length - h.fields.length; v = [v, ...cells.slice(k, k + extra)].join(", "); k += extra; }
        if (f) row[f] = row[f] ? `${row[f]}; ${v}` : v;
      });
      entries.push(clean(row, entries.length));
    }
    return { entries: entries.filter(e => e.description || e.privilege || e.author), header: true };
  }

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const pad = n => String(n).padStart(2, "0");
  /** "3/4/2024", "March 4, 2024", "2024-03-04" -> "2024-03-04"; "" when it can't tell */
  function isoDate(v) {
    const s = squash(v);
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
    if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${pad(m[1])}-${pad(m[2])}`; }
    m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/);
    const month = m && (MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()]);
    if (month) return `${m[3]}-${pad(month)}-${pad(m[2])}`;
    return "";
  }

  function clean(row, i) {
    const e = {};
    FIELDS.forEach(f => { e[f] = squash(row && row[f]); });
    if (!e.n) e.n = String(i + 1);
    e.resolved = Boolean(row && row.resolved);
    return e;
  }

  // --- The checks ---------------------------------------------------------------------------------------------

  const COMMS = /\b(e-?mails?|letters?|memos?|memoranda|messages?|texts?|correspondence|communications?|notes? of (?:call|conversation|meeting))\b/i;
  const PRIV_WORDS = /\b(attorney|client|privileged?|privilege|work|product|legal|advice|counsel|confidential|communications?|re|regarding|concerning|seeking|providing|reflecting|containing|requesting|requested|rendering|email|e-mail|letter|memo|document|documents|and|or|the|a|an|of|to|from|for|with|in|on|by|re:)\b/gi;
  const THIRD = /\b(adjusters?|insurers?|insurance|accountants?|cpas?|consultants?|vendors?|brokers?|realtors?|contractors?|friends?|neighbou?rs?|investigators?|public relations|pr firm|appraisers?|bank(?:er)?s?|lenders?|customers?|clients? of)\b/i;
  const BUSINESS = /\b(invoices?|ledgers?|receipts?|statements?|spreadsheets?|minutes|policies|policy|procedures?|manuals?|schedules?|purchase orders?|contracts?|agreements?|leases?|work orders?|inspection reports?|maintenance|payroll|timesheets?|budgets?|financials?|sales|marketing|routine|ordinary course|business records?)\b/i;
  const LITIGATION = /\b(litigation|lawsuit|suit|claim|dispute|anticipation|counsel|attorney|lawyer|legal|trial|demand)\b/i;

  const FLAG_TEXT = {
    noAuthor: "No author listed, so it can't be told whether a lawyer or client wrote it.",
    noRecipients: "No recipients listed for a communication, so it can't be told who saw it.",
    thirdParty: "Someone outside the lawyer-client relationship is on it, which can waive the privilege.",
    boilerplate: "The description only repeats the privilege (\"legal advice\") and doesn't say what the document is about, so the claim can't be assessed.",
    beforeCounsel: "Dated before their lawyer was involved, so attorney-client privilege may not apply.",
    businessWorkProduct: "Looks like an ordinary business record, which usually isn't work product unless prepared because of litigation.",
    noPrivilege: "No privilege or protection is stated.",
    noDescription: "No description at all.",
    noDate: "No date."
  };
  const FLAG_ORDER = Object.keys(FLAG_TEXT);

  /** Names of people in the case outside any lawyer-client relationship (witnesses, organizations, others) */
  function outsiders(caseData) {
    const list = Array.isArray(caseData && caseData.people) ? caseData.people : [];
    return list.filter(p => p && !p.proposed && /^(Witness|Expert|Organization|Other)$/.test(str(p.role)))
      .flatMap(p => [p.name, ...(Array.isArray(p.aliases) ? p.aliases : [])].map(squash).filter(n => n.length >= 4).map(name => ({ name, who: squash(p.name) })));
  }

  /** The flags on one entry: [{ id, text }] */
  function flagsOf(entry, { counselFrom = "", people = [] } = {}) {
    const out = [];
    const add = (id, extra = "") => out.push({ id, text: `${FLAG_TEXT[id]}${extra}` });
    const priv = str(entry.privilege);
    const desc = str(entry.description);
    const comm = COMMS.test(`${entry.type} ${desc}`);
    const ac = /attorney|client|a\/?c\b|acp/i.test(priv) || !priv;
    if (!desc) add("noDescription");
    if (!priv) add("noPrivilege");
    if (!entry.author) add("noAuthor");
    if (comm && !entry.recipients) add("noRecipients");
    const onIt = `${entry.author} ; ${entry.recipients}`;
    const named = people.find(p => new RegExp(`\\b${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(onIt));
    const word = !named && str(entry.recipients).split(/[;\n]+/).map(squash).find(r => THIRD.test(r));
    if (ac && (named || word)) add("thirdParty", named ? ` (${named.who})` : ` ("${word}")`);
    const rest = desc.replace(PRIV_WORDS, " ").replace(/[^A-Za-z]+/g, " ").trim().split(/\s+/).filter(w => w.length > 2);
    if (desc && rest.length < 2 && /legal|advice|privilege|attorney|counsel/i.test(desc)) add("boilerplate");
    const date = isoDate(entry.date);
    if (!entry.date) add("noDate");
    if (counselFrom && date && date < counselFrom && /attorney|client/i.test(priv)) add("beforeCounsel", ` (${date}, before ${counselFrom})`);
    if (/work\s*product|wp\b|anticipation/i.test(priv) && BUSINESS.test(`${entry.type} ${desc}`) && !LITIGATION.test(desc)) add("businessWorkProduct");
    return out.sort((a, b) => FLAG_ORDER.indexOf(a.id) - FLAG_ORDER.indexOf(b.id));
  }

  function state(caseData) {
    if (!caseData.theirPrivilegeLog || typeof caseData.theirPrivilegeLog !== "object") caseData.theirPrivilegeLog = { entries: [] };
    const s = caseData.theirPrivilegeLog;
    if (!Array.isArray(s.entries)) s.entries = [];
    return s;
  }

  /** Saves the entries read from a log: { entries } */
  function save(caseData, entries, { source = "", now = new Date() } = {}) {
    const s = state(caseData);
    s.entries = (entries || []).map((e, i) => clean(e, i));
    s.source = squash(source);
    s.readAt = now.toISOString();
    return s;
  }

  /** The saved entries, each with its flags: [{ ...entry, index, flags }] */
  function review(caseData) {
    const s = state(caseData);
    const opts = { counselFrom: isoDate(s.counselFrom) || "", people: outsiders(caseData) };
    return s.entries.map((e, index) => ({ ...e, index, flags: flagsOf(e, opts) }));
  }

  const flagged = caseData => review(caseData).filter(e => e.flags.length && !e.resolved);

  // --- Reading a log with a model -----------------------------------------------------------------------------

  const SCHEMA = {
    type: "object", additionalProperties: false, required: ["entries"],
    properties: { entries: { type: "array", items: {
      type: "object", additionalProperties: false, required: FIELDS,
      properties: {
        n: { type: "string", description: "The entry's number or document ID as the log shows it." },
        date: { type: "string" }, author: { type: "string" },
        recipients: { type: "string", description: "Everyone it went to, including cc and bcc, separated by semicolons." },
        type: { type: "string", description: "Email, letter, memo…" },
        description: { type: "string", description: "The description, copied exactly from the log." },
        privilege: { type: "string", description: "The privilege or protection claimed, as written." }
      } } } }
  };

  /** A long log in pieces that fit a small model, cut at line breaks */
  function chunks(text, size = 6000) {
    const lines = str(text).replace(/\r/g, "").split("\n");
    const out = []; let cur = "";
    for (const l of lines) {
      if (cur && cur.length + l.length + 1 > size) { out.push(cur); cur = ""; }
      cur += `${cur ? "\n" : ""}${l}`;
    }
    if (cur.trim()) out.push(cur);
    return out;
  }

  function buildMessages(chunk) {
    return [
      { role: "system", content: "You read a privilege log: a table the other side in a lawsuit served listing documents they withheld as privileged. Return every entry in this part of the log, one object per row, copying each cell exactly as written. Use \"\" for a cell the row leaves blank. Don't judge the entries and don't add entries that aren't there. Reply with JSON only." },
      { role: "user", content: `Part of the privilege log:\n"""\n${chunk}\n"""` }
    ];
  }

  /** The model's rows, kept only when their description (or, with none, author) is really in the text */
  function normalize(reply, chunk) {
    const hay = squash(chunk).toLowerCase();
    const list = reply && Array.isArray(reply.entries) ? reply.entries : [];
    return list.map(r => clean(r, 0)).filter(e => {
      const probe = (e.description || e.author || "").toLowerCase();
      return probe && hay.includes(probe.slice(0, 80));
    });
  }

  // --- The deficiency letter ------------------------------------------------------------------------------------

  const RULE = { US: "Fed. R. Civ. P. 26(b)(5)(A)", GA: "O.C.G.A. § 9-11-26(b)(5)" };

  /** The body of a letter listing the flagged entries by log number (HTML) */
  function letterHtml(caseData, { law = "US", respondBy = "", entries = null } = {}) {
    const list = entries || flagged(caseData);
    const rule = RULE[law] || RULE.US;
    const items = list.map(e => `<li><strong>Entry ${esc(e.n)}</strong>${e.date ? ` (${esc(e.date)})` : ""}${e.description ? `, described as “${esc(e.description.length > 160 ? `${e.description.slice(0, 159)}…` : e.description)}”` : ""}: ${e.flags.map(f => esc(f.text)).join(" ")}</li>`).join("");
    return `<p>I write about your privilege log. ${esc(rule)} requires a party withholding documents as privileged to describe each one in a way that, without revealing the privileged information itself, lets the other parties assess the claim. The entries below don't do that, or raise questions about whether the privilege applies:</p>
      <ol>${items || "<li>[List the entries.]</li>"}</ol>
      <p>Please serve an amended privilege log that cures these entries, or produce the documents, ${respondBy ? `by ${esc(respondBy)}` : "within 14 days"}. If you believe an entry is sufficient as written, please explain why, and let me know when you are available to confer about any we can't resolve.</p>`;
  }

  /** Records that the letter was sent, with the reply due date, and logs it in Correspondence: the letter */
  function recordLetter(caseData, { sentAt, dueAt, with: to = "" } = {}) {
    const s = state(caseData);
    s.letter = { sentAt: isoDate(sentAt), dueAt: isoDate(dueAt) };
    const C = need("Correspondence", "./correspondence");
    if (C) {
      const e = C.add(caseData, { date: s.letter.sentAt, type: "sent", method: "Letter", with: to, topic: "Privilege log deficiencies", summary: `Asked for an amended privilege log curing ${flagged(caseData).length} entries.`, followUp: s.letter.dueAt });
      s.letter.correspondenceId = e.id;
    }
    return s.letter;
  }

  /** Where the letter stands: { state: "none" | "waiting" | "overdue", dueAt } */
  function letterStatus(caseData, { today = "" } = {}) {
    const l = state(caseData).letter;
    if (!l || !l.sentAt) return { state: "none", dueAt: "" };
    return { state: today && l.dueAt && today > l.dueAt ? "overdue" : "waiting", sentAt: l.sentAt, dueAt: l.dueAt || "" };
  }

  return { FIELDS, FLAG_TEXT, fieldOf, csvCells, parseTable, isoDate, flagsOf, outsiders, state, save, review, flagged, SCHEMA, chunks, buildMessages, normalize, RULE, letterHtml, recordLetter, letterStatus };
});
