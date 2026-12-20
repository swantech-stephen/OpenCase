// Import from other tools (issue #320): a court portal or PACER docket download, CSV exports from case management
// tools (contacts, events, documents) and a folder of files whose sub-folders become tags. Everything is read into a
// plan first, shown as a preview, and only the rows the user keeps change the case. Rows already in the case are
// marked as duplicates and start unticked; files are matched by SHA-256 in the browser part (open-case-import.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseImport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).replace(/\s+/g, " ").trim();
  const norm = v => str(v).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const clip = (v, n) => str(v).slice(0, n);
  const decode = s => String(s || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

  // --- CSV ---------------------------------------------------------------------------------------

  function parseCsv(text) {
    const s = String(text || "").replace(/^﻿/, "");
    const firstLine = s.split(/\r?\n/, 1)[0] || "";
    const sep = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? "\t"
      : (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"' && !cell) q = true;
      else if (c === sep) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim()));
  }

  // Header names other tools use, by field
  const HEADERS = {
    name: ["name", "full name", "contact", "contact name", "display name", "person"],
    first: ["first name", "first", "given name"],
    last: ["last name", "last", "surname", "family name"],
    role: ["role", "type", "contact type", "relationship", "category", "party type"],
    organization: ["organization", "company", "firm", "employer", "organisation"],
    email: ["email", "e mail", "email address", "e mail address"],
    phone: ["phone", "phone number", "mobile", "cell", "telephone", "work phone", "home phone"],
    address: ["address", "street", "mailing address"],
    notes: ["notes", "note", "comments", "memo"],
    date: ["date", "event date", "start", "start date", "due date", "date filed", "filed", "filing date", "entered", "date entered", "document date", "created"],
    title: ["title", "event", "subject", "summary", "description", "activity", "name of event"],
    details: ["details", "description", "notes", "body", "location"],
    number: ["number", "no", "entry", "entry number", "doc", "doc no", "docket number", "document number", "#"],
    text: ["docket text", "text", "entry text", "description", "docket entry", "proceedings"],
    file: ["file", "file name", "filename", "document", "document name", "path"]
  };
  function columns(header) {
    const h = header.map(norm);
    const pick = keys => h.findIndex(x => keys.includes(x));
    const out = {};
    for (const [field, keys] of Object.entries(HEADERS)) out[field] = pick(keys);
    // "#" normalises to "", so look for it directly
    if (out.number < 0) out.number = header.findIndex(x => str(x) === "#");
    return out;
  }

  /** What a CSV holds: "docket" | "people" | "events" | "documents" | "" (unknown) */
  function detectCsv(rows) {
    if (!rows.length) return "";
    const c = columns(rows[0]);
    const has = k => c[k] >= 0;
    const header = rows[0].map(norm).join(" ");
    if (has("date") && has("text") && (has("number") || /docket/.test(header))) return "docket";
    if ((has("name") || has("first") || has("last")) && (has("email") || has("phone") || has("role") || has("organization") || has("address"))) return "people";
    if (has("file") && (has("date") || has("title"))) return "documents";
    if (has("date") && (has("title") || has("details"))) return "events";
    if (has("name") || has("first")) return "people";
    return "";
  }

  // --- Dates -------------------------------------------------------------------------------------

  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const pad = n => String(n).padStart(2, "0");
  /** "2024-01-05", "1/5/2024", "01/05/24", "Jan 5, 2024", "5 January 2024" → "2024-01-05", else "" */
  function isoDate(v) {
    const s = str(v);
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return valid(Number(m[1]), Number(m[2]), Number(m[3]));
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(s);
    if (m) return valid(Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[1]), Number(m[2]));
    m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
    if (m && MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0) return valid(Number(m[3]), MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2]));
    m = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/.exec(s);
    if (m && MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0) return valid(Number(m[3]), MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1]));
    return "";
  }
  function valid(y, mo, d) {
    if (!(y > 1800 && y < 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return "";
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCMonth() === mo - 1 ? `${y}-${pad(mo)}-${pad(d)}` : "";
  }

  // --- Dockets -----------------------------------------------------------------------------------

  /**
   * Docket entries from a saved docket page: PACER's Docket Report (and most state portals) is a table whose rows
   * start with the filing date, then the entry number, then the docket text. Also reads a docket CSV.
   * Returns [{ key, number, date, text }].
   */
  function parseDocket(text, fileName = "") {
    const s = String(text || "");
    if (/<t[dr]\b/i.test(s)) return docketFromHtml(s);
    const rows = parseCsv(s);
    if (detectCsv(rows) === "docket") return docketFromCsv(rows);
    return docketFromLines(s);
  }
  const entry = (date, number, text) => ({ key: `import-${date}-${number || norm(text).slice(0, 60)}`, number: str(number), date, text: clip(text, 4000) || "(no description)" });

  function docketFromHtml(html) {
    const out = [];
    const rows = html.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
    for (const row of rows) {
      const cells = (row.match(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(c => str(decode(c)));
      if (cells.length < 2) continue;
      const di = cells.findIndex(c => isoDate(c) && c.length <= 24);
      if (di < 0) continue;
      const date = isoDate(cells[di]);
      const rest = cells.slice(di + 1);
      let number = "";
      if (rest.length > 1 && /^\d{1,5}(?:\s*\(\d+ pgs?\))?$|^$/.test(rest[0])) number = (/^\d+/.exec(rest.shift()) || [""])[0];
      const body = rest.filter(Boolean).sort((a, b) => b.length - a.length)[0] || "";
      if (!body || /^docket text$/i.test(body)) continue;
      out.push(entry(date, number, body));
    }
    return dedupeEntries(out);
  }
  function docketFromCsv(rows) {
    const c = columns(rows[0]);
    return dedupeEntries(rows.slice(1).map(r => entry(isoDate(r[c.date]), c.number >= 0 ? (/\d+/.exec(r[c.number] || "") || [""])[0] : "", r[c.text])).filter(e => e.date));
  }
  /** Plain text pasted from a docket: "01/05/2024  1  COMPLAINT against …" per line */
  function docketFromLines(text) {
    const out = [];
    for (const line of String(text || "").split(/\r?\n/)) {
      const m = /^\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})\s+(?:(\d{1,5})\s+)?(.+)$/.exec(line);
      if (m && isoDate(m[1])) out.push(entry(isoDate(m[1]), m[2] || "", m[3]));
      else if (out.length && line.trim() && !/^\s*(date filed|#)/i.test(line)) out[out.length - 1].text = clip(`${out[out.length - 1].text} ${line}`, 4000);
    }
    return dedupeEntries(out);
  }
  function dedupeEntries(list) {
    const seen = new Set();
    return list.filter(e => e.date && !seen.has(e.key) && seen.add(e.key));
  }

  // --- CSV rows to case items ----------------------------------------------------------------------

  const ROLE_WORDS = [
    ["Witness", /witness/], ["Expert", /expert/], ["Counsel", /counsel|attorney|lawyer|paralegal/],
    ["Party", /party|plaintiff|defendant|client|petitioner|respondent/], ["Organization", /organi[sz]ation|company|business|agency|court/]
  ];
  function roleOf(v, roles) {
    const s = norm(v);
    if (!s) return "Other";
    const exact = (roles || []).find(r => norm(r) === s);
    if (exact) return exact;
    for (const [role, re] of ROLE_WORDS) if (re.test(s) && (!roles || roles.includes(role))) return role;
    return "Other";
  }
  function peopleFromCsv(rows, roles) {
    const c = columns(rows[0]);
    const get = (r, k) => (c[k] >= 0 ? str(r[c[k]]) : "");
    return rows.slice(1).map(r => {
      const name = get(r, "name") || [get(r, "first"), get(r, "last")].filter(Boolean).join(" ");
      const contact = [get(r, "email"), get(r, "phone"), get(r, "address")].filter(Boolean).join("; ");
      return { name: clip(name, 120), role: roleOf(get(r, "role"), roles), organization: clip(get(r, "organization"), 120), contact: clip(contact, 300), notes: clip(get(r, "notes"), 500) };
    }).filter(p => p.name);
  }
  function eventsFromCsv(rows) {
    const c = columns(rows[0]);
    const get = (r, k) => (c[k] >= 0 ? str(r[c[k]]) : "");
    return rows.slice(1).map(r => {
      const title = get(r, "title"), details = c.details !== c.title ? get(r, "details") : "";
      return { date: isoDate(get(r, "date")), event: clip([title, details].filter(Boolean).join(" — "), 2000) };
    }).filter(e => e.date && e.event);
  }
  /** A document index (file name, date, description): each row a chronology entry naming the document */
  function documentsFromCsv(rows) {
    const c = columns(rows[0]);
    const get = (r, k) => (c[k] >= 0 ? str(r[c[k]]) : "");
    return rows.slice(1).map(r => {
      const file = get(r, "file"), title = c.title !== c.file ? get(r, "title") : "";
      return { date: isoDate(get(r, "date")), event: clip(`Document: ${file}${title ? ` — ${title}` : ""}`, 2000), file };
    }).filter(e => e.date && e.file);
  }

  // --- Folders ------------------------------------------------------------------------------------

  /** Tags from a file's place in the folder: "Case/Medical/2024 bills/x.pdf" → ["Medical", "2024 bills"] */
  function folderTags(relativePath) {
    const parts = String(relativePath || "").split(/[\\/]+/).filter(Boolean);
    return parts.slice(1, -1).map(p => p.replace(/[#\[\]]/g, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)).filter(Boolean);
  }
  const SKIP_FILE = /(^|[\\/])(\.[^\\/]*|thumbs\.db|desktop\.ini|__macosx)([\\/]|$)/i;
  const skipFile = path => SKIP_FILE.test(String(path || ""));

  // --- The plan -------------------------------------------------------------------------------------

  const eventKey = e => `${e.date}|${norm(e.event).slice(0, 120)}`;
  const docketKeyOf = e => `${e.date}|${e.number || norm(e.text).slice(0, 80)}`;

  /**
   * What reading one file gives: { kind, items, error } — items get `duplicate: true` when the case already has
   * them. kind is "docket" | "people" | "events" | "documents".
   */
  function readFile(caseData, { name = "", text = "" } = {}, { roles } = {}) {
    const isHtml = /\.html?$/i.test(name) || /<t[dr]\b/i.test(text);
    let kind = "", items = [];
    if (isHtml) { kind = "docket"; items = docketFromHtml(String(text)); }
    else {
      const rows = parseCsv(text);
      kind = detectCsv(rows);
      if (kind === "docket") items = docketFromCsv(rows);
      else if (kind === "people") items = peopleFromCsv(rows, roles);
      else if (kind === "events") items = eventsFromCsv(rows);
      else if (kind === "documents") items = documentsFromCsv(rows);
      else { items = docketFromLines(text); kind = items.length ? "docket" : ""; }
    }
    if (!kind || !items.length) return { kind: "", items: [], error: `Nothing SuperSuit can import was found in ${name || "the file"}. It reads a saved docket page (.html), a docket or contacts/events/documents export (.csv), or docket text with one dated entry per line.` };
    markDuplicates(caseData, kind, items);
    return { kind, items };
  }

  function markDuplicates(caseData, kind, items) {
    if (kind === "people") {
      const names = new Set();
      (caseData.people || []).forEach(p => [p.name, ...(p.aliases || [])].forEach(n => names.add(norm(n))));
      items.forEach(p => { p.duplicate = names.has(norm(p.name)); names.add(norm(p.name)); });
    } else if (kind === "docket") {
      const have = new Set([
        ...((caseData.docketWatch && caseData.docketWatch.entries) || []).map(docketKeyOf),
        ...(caseData.clerkCalendarEvents || []).filter(e => e.docketKey).map(e => e.importKey || "")
      ]);
      items.forEach(e => { const k = docketKeyOf(e); e.duplicate = have.has(k); have.add(k); });
    } else {
      const have = new Set((caseData.timeline || []).map(t => eventKey({ date: t.date, event: t.event })));
      items.forEach(e => { const k = eventKey(e); e.duplicate = have.has(k); have.add(k); });
    }
    return items;
  }

  /**
   * Adds the kept items: { added, skipped }. Docket entries go to the docket list (as already reviewed, so the
   * docket watch doesn't flag them as new) and to the clerk calendar; events and document rows to the chronology;
   * contacts to People. `side` is the chronology's "served by" for new events.
   */
  function apply(caseData, kind, items, { side = "", people = null, now = new Date() } = {}) {
    let added = 0, skipped = 0;
    const keep = items.filter(i => i && i.keep !== false);
    if (kind === "people") {
      for (const p of keep) {
        const r = people ? people.add(caseData, p) : null;
        if (r && r.added) added++; else skipped++;
      }
    } else if (kind === "docket") {
      if (!caseData.docketWatch || typeof caseData.docketWatch !== "object") caseData.docketWatch = { url: "", kind: "", entries: [] };
      if (!Array.isArray(caseData.docketWatch.entries)) caseData.docketWatch.entries = [];
      if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
      const have = new Set(caseData.docketWatch.entries.map(docketKeyOf));
      for (const e of keep) {
        const k = docketKeyOf(e);
        if (have.has(k)) { skipped++; continue; }
        have.add(k);
        const kindWord = /\border\b|\bjudgment\b|\bruling\b/i.test(e.text) && !/\bproposed order\b/i.test(e.text) ? "order"
          : /\bmotion\b/i.test(e.text) ? "motion" : /\bnotice of hearing\b|\bhearing (?:set|scheduled)\b/i.test(e.text) ? "hearing" : "other";
        caseData.docketWatch.entries.push({ key: e.key, number: e.number, date: e.date, text: e.text, kind: kindWord, found: now.toISOString(), reviewed: true, imported: true });
        const label = `Docket${e.number ? ` ${e.number}` : ""}: ${e.text.length > 90 ? `${e.text.slice(0, 89)}…` : e.text}`;
        caseData.clerkCalendarEvents.push({ title: label, date: e.date, type: kindWord === "order" ? "Order" : "Filing Date", notes: "Imported from a docket.", docketKey: e.key, importKey: k });
        added++;
      }
      caseData.docketWatch.entries.sort((a, b) => (b.date + String(b.number || "").padStart(6, "0")).localeCompare(a.date + String(a.number || "").padStart(6, "0")));
    } else if (kind === "events" || kind === "documents") {
      if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
      const have = new Set(caseData.timeline.map(t => eventKey({ date: t.date, event: t.event })));
      for (const e of keep) {
        const k = eventKey(e);
        if (have.has(k)) { skipped++; continue; }
        have.add(k);
        caseData.timeline.push({ date: e.date, event: e.event, status: "", response: "", servedBy: side, servedOn: "", imported: true });
        added++;
      }
    }
    return { added, skipped };
  }

  const KIND_LABEL = { docket: "docket entries", people: "contacts", events: "events", documents: "document index rows" };

  return { parseCsv, columns, detectCsv, isoDate, parseDocket, docketFromHtml, docketFromCsv, docketFromLines, peopleFromCsv, eventsFromCsv, documentsFromCsv, folderTags, skipFile, readFile, markDuplicates, apply, KIND_LABEL };
});
