// Lease key terms (#1190): the parties, address, start and end, rent and due day, late fee, deposit, notice to end,
// repairs, entry, pets and renewal, read from the lease in the exhibits, each with the quote and page it came from.
// Shown next to the lease to fix and confirm; confirmed terms fill the renter tools that need them (Breaking a lease,
// Security deposit, Tenant repairs, Rent increase, Landlord entry) where they're empty, and the end and notice dates
// go on the calendar. It reads the lease; what a term means for someone is for them (or a lawyer) to decide.
// Pure: shared with Node tests.
//   caseData.leaseTerms = { exhibitUid, cite, readBy, confirmed, terms: { key: { value, quote, cite } } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LeaseTerms = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TERMS = [
    { key: "landlord", label: "Landlord", kind: "text" },
    { key: "tenant", label: "Tenant", kind: "text" },
    { key: "address", label: "Address", kind: "text" },
    { key: "start", label: "Starts", kind: "date" },
    { key: "end", label: "Ends", kind: "date" },
    { key: "rent", label: "Rent", kind: "money" },
    { key: "dueDay", label: "Rent due on day", kind: "day" },
    { key: "lateFee", label: "Late fee", kind: "text" },
    { key: "deposit", label: "Security deposit", kind: "money" },
    { key: "noticeToEnd", label: "Notice to end (days)", kind: "days" },
    { key: "repairs", label: "Repairs", kind: "text" },
    { key: "entry", label: "Landlord entry", kind: "text" },
    { key: "pets", label: "Pets", kind: "text" },
    { key: "renewal", label: "Renewal", kind: "text" }
  ];
  const BY = Object.fromEntries(TERMS.map(t => [t.key, t]));
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const DAY = 86400000;
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  function isoDate(raw) {
    const s = str(raw).replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
    if (ISO.test(s)) return s;
    let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
    if (m) {
      const y = m[3].length === 2 ? `20${m[3]}` : m[3], mo = +m[1], d = +m[2];
      return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
    }
    m = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
    if (m) {
      const mo = MONTHS.findIndex(x => x.startsWith(m[1].toLowerCase().slice(0, 3))) + 1;
      return mo ? `${m[3]}-${String(mo).padStart(2, "0")}-${String(+m[2]).padStart(2, "0")}` : "";
    }
    m = /^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/.exec(s);
    if (m) {
      const mo = MONTHS.findIndex(x => x.startsWith(m[2].toLowerCase().slice(0, 3))) + 1;
      return mo ? `${m[3]}-${String(mo).padStart(2, "0")}-${String(+m[1]).padStart(2, "0")}` : "";
    }
    return "";
  }
  function cents(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return Math.round(v * 100);
    const n = Number(String(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  }
  const money = c => `$${((c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /** A term's value cleaned for its kind; returns { value } or { error } */
  function clean(key, v) {
    const t = BY[key];
    if (!t) return { error: `No term ${key}.` };
    if (v == null || str(v) === "") return { value: t.kind === "text" ? "" : null };
    if (t.kind === "date") { const d = isoDate(v); return d ? { value: d } : { error: `${t.label} should be a date, like 2026-08-01.` }; }
    if (t.kind === "money") { const c = cents(v); return c != null ? { value: c } : { error: `${t.label} should be an amount, like 1200.` }; }
    if (t.kind === "day") { const n = Number(str(v).replace(/\D+$/, "").replace(/(st|nd|rd|th)$/i, "")); return Number.isInteger(n) && n >= 1 && n <= 31 ? { value: n } : { error: "The due day is a day of the month, 1 to 31." }; }
    if (t.kind === "days") { const n = Number(str(v)); return Number.isInteger(n) && n >= 0 && n <= 365 ? { value: n } : { error: "Notice is a number of days." }; }
    return { value: str(v).replace(/\s+/g, " ").slice(0, 600) };
  }
  function display(key, v) {
    const t = BY[key];
    if (v == null || v === "") return "";
    return t.kind === "money" ? money(v) : String(v);
  }

  // Reading the lease's text
  const DATE_RX = "((?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2})";
  const AMT_RX = "\\$\\s?([\\d,]+(?:\\.\\d{2})?)";
  const WORD_NUM = { one: 1, two: 2, three: 3, five: 5, seven: 7, ten: 10, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };

  /** Sentences with their page: [{ text, cite }] */
  function sentences(pages) {
    const out = [];
    (pages || []).forEach(p => {
      // Lines of one sentence are joined; a heading line (all capitals) or a new numbered clause starts fresh
      const lines = str(p && p.text).replace(/\r/g, "").split("\n");
      const joined = [];
      lines.forEach(line => {
        const prev = joined.length ? joined[joined.length - 1] : null, l = line.trim();
        const heading = x => x && !/[a-z]/.test(x) && /[A-Z]{3}/.test(x);
        if (prev == null || !l || !prev.trim() || heading(prev.trim()) || heading(l) || /^(\d+\.|•|-)\s/.test(l)) joined.push(line); else joined[joined.length - 1] = `${prev} ${l}`;
      });
      const t = joined.join("\n");
      t.split(/(?<=[.;!?])\s+(?=[A-Z0-9("])|\n+/).map(s => s.replace(/\s+/g, " ").trim()).filter(s => s.length > 3).forEach(s => out.push({ text: s.slice(0, 600), cite: str(p.cite) }));
    });
    return out;
  }

  function readText(pages) {
    const sents = sentences(pages), terms = {};
    const set = (key, value, s) => { if (terms[key] || value == null || value === "") return; const c = clean(key, value); if (!c.error && c.value != null && c.value !== "") terms[key] = { value: c.value, quote: s.text, cite: s.cite }; };
    const first = (rx, key, pick = m => m[1]) => { for (const s of sents) { const m = rx.exec(s.text); if (m) { set(key, pick(m), s); if (terms[key]) return; } } };
    const name = "([A-Z][A-Za-z0-9.&'’ -]{1,80}?)";
    first(new RegExp(`\\b(?:Landlord|Lessor|Owner)\\s*(?:\\(["“]?Landlord["”]?\\))?\\s*(?::|is|means)\\s*${name}(?=\\s*(?:\\(|,|;|\\.|$| and | of ))`), "landlord");
    first(new RegExp(`\\bbetween\\s+${name}\\s*\\(?["“]?(?:Landlord|Lessor)`, "i"), "landlord");
    first(new RegExp(`\\b(?:Tenants?|Lessees?|Residents?)\\s*(?::|is|are|means)\\s*${name}(?=\\s*(?:\\(|,|;|\\.|$))`), "tenant");
    first(new RegExp(`\\band\\s+${name}\\s*\\(?["“]?(?:Tenant|Lessee|Resident)`, "i"), "tenant");
    first(/\b(?:premises|property|unit|dwelling|residence)\b[^.]{0,40}?\b(?:located at|known as|address(?: is)?:?|at)\s+(\d+[^.;\n(]{4,100}?)(?=\s*(?:\(|;|\.(?:\s|$)|$| for | and |,\s*(?:for|including|together)))/i, "address");
    first(new RegExp(`\\b(?:commenc\\w*|begin\\w*|start\\w*|effective)\\b[^.;]{0,40}?\\b(?:on|from)?\\s*${DATE_RX}`, "i"), "start");
    first(new RegExp(`\\b(?:term|lease)\\b[^.;]{0,60}?\\bfrom\\s+${DATE_RX}`, "i"), "start");
    first(new RegExp(`\\b(?:end\\w*|terminat\\w*|expir\\w*|through|until)\\b[^.;]{0,40}?\\b(?:on)?\\s*${DATE_RX}`, "i"), "end");
    first(new RegExp(`\\bfrom\\s+${DATE_RX}\\s+(?:to|through|until)\\s+${DATE_RX}`, "i"), "end", m => m[2]);
    first(new RegExp(`\\b(?:monthly )?rent\\b[^.;$]{0,50}?${AMT_RX}`, "i"), "rent");
    first(/\bdue\b[^.;]{0,40}?\b(?:on|by)\s+(?:or before\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)?\s+(?:day\s+)?of\s+(?:each|every|the)\s+month/i, "dueDay");
    first(/\b(?:payable|due)\s+(?:in advance\s+)?on\s+the\s+(first)\b/i, "dueDay", () => 1);
    first(new RegExp(`\\b(?:security )?deposit\\b[^.;$]{0,50}?${AMT_RX}`, "i"), "deposit");
    for (const s of sents) {
      const t = s.text;
      if (t.length < 20 || !/[a-z]/.test(t)) continue;   // a heading like "4. LATE FEE."
      if (!terms.lateFee && /\blate (?:fee|charge)\b|\bif rent is (?:not paid|late)\b/i.test(t)) set("lateFee", t, s);
      if (!terms.noticeToEnd && /\b(terminat|vacat|end|move out|not renew|non-?renew)/i.test(t)) {
        const m = /\b(\d{1,3}|one|two|three|five|seven|ten|fourteen|fifteen|twenty|thirty|sixty|ninety)\s*(?:\(\d+\)\s*)?days?['’]?\s*(?:prior\s+|advance\s+)?(?:written\s+)?notice/i.exec(t)
          || /\bnotice\b[^.]{0,40}?\b(?:at least\s+)?(\d{1,3}|thirty|sixty|ninety)\s*(?:\(\d+\)\s*)?days/i.exec(t);
        if (m) set("noticeToEnd", WORD_NUM[m[1].toLowerCase()] || Number(m[1]), s);
      }
      if (!terms.repairs && /\b(repair|maintenance|maintain)\w*\b/i.test(t) && /\b(landlord|tenant|lessor|lessee|owner|resident)\b/i.test(t)) set("repairs", t, s);
      if (!terms.entry && /\b(enter|entry|access)\b/i.test(t) && /\b(notice|emergenc|hours?)\b/i.test(t)) set("entry", t, s);
      if (!terms.pets && /\b(pets?|animals?|dogs?|cats?)\b/i.test(t)) set("pets", t, s);
      if (!terms.renewal && /\b(renew\w*|month[- ]to[- ]month|holdover|hold over|automatically extend)/i.test(t)) set("renewal", t, s);
    }
    return terms;
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "lease_terms", strict: false, schema: { type: "object", properties: {
    terms: { type: "array", items: { type: "object", properties: {
      key: { type: "string", enum: TERMS.map(t => t.key) },
      value: { type: "string", description: "The term in a few words: a name, a date as printed, an amount, a number of days, or a short summary" },
      quote: { type: "string", description: "The lease's own words for it, copied exactly" },
      page: { type: "integer", description: "The page number in the [Page N] markers" } }, required: ["key", "value", "quote"] } } },
    required: ["terms"] } } };

  function messages(pages) {
    const text = (pages || []).map((p, i) => `[Page ${i + 1}]\n${str(p.text)}`).join("\n\n").slice(0, 24000);
    return [
      { role: "system", content: `You read residential leases. For each of these terms the lease states, give its value, the lease's exact words as the quote, and the page: ${TERMS.map(t => `${t.key} (${t.label})`).join(", ")}. For dueDay give the day of the month as a number; for noticeToEnd the number of days' notice to end or not renew. Leave out a term the lease doesn't state. Never make up a term or a quote. Reply with JSON only.` },
      { role: "user", content: text }
    ];
  }

  function fromModel(reply, pages = []) {
    const r = reply && typeof reply === "object" ? reply : {};
    const list = Array.isArray(r.terms) ? r.terms : [];
    const all = (pages || []).map(p => str(p.text).replace(/\s+/g, " ").toLowerCase());
    const terms = {};
    for (const x of list) {
      if (!x || !BY[x.key] || terms[x.key]) continue;
      const c = clean(x.key, x.value);
      if (c.error || c.value == null || c.value === "") continue;
      const quote = str(x.quote).replace(/\s+/g, " ").slice(0, 600);
      // The quote has to be in the lease; a page that holds it wins over the page the model named
      let page = Number.isInteger(x.page) && x.page >= 1 && x.page <= pages.length ? x.page : 0;
      if (quote && all.length) {
        const q = quote.toLowerCase().slice(0, 80);
        const found = all.findIndex(t => t.includes(q));
        if (found < 0) continue;
        page = found + 1;
      }
      terms[x.key] = { value: c.value, quote, cite: page && pages[page - 1] ? str(pages[page - 1].cite) : "" };
    }
    return terms;
  }

  // The kept lease
  function read(caseData) {
    const l = caseData && caseData.leaseTerms && typeof caseData.leaseTerms === "object" ? caseData.leaseTerms : null;
    if (!l) return null;
    const terms = {};
    for (const t of TERMS) {
      const x = l.terms && l.terms[t.key];
      if (x && x.value != null && x.value !== "") terms[t.key] = { value: x.value, quote: str(x.quote), cite: str(x.cite) };
    }
    return { exhibitUid: str(l.exhibitUid), cite: str(l.cite), readBy: str(l.readBy), confirmed: !!l.confirmed, confirmedOn: str(l.confirmedOn), terms };
  }

  /** Keeps a reading of the lease; a confirmed one is kept unless replace is set */
  function setReading(caseData, { exhibitUid = "", cite = "", readBy = "text", terms = {} } = {}, { replace = false } = {}) {
    const old = read(caseData);
    if (old && old.confirmed && !replace) return { lease: old, kept: true };
    const clean2 = {};
    for (const [k, x] of Object.entries(terms || {})) { if (!BY[k] || !x) continue; const c = BY[k].kind === "money" && typeof x.value === "number" ? { value: Math.max(0, Math.round(x.value)) } : clean(k, x.value); if (!c.error && c.value != null && c.value !== "") clean2[k] = { value: c.value, quote: str(x.quote), cite: str(x.cite) }; }
    caseData.leaseTerms = { exhibitUid: str(exhibitUid), cite: str(cite), readBy, confirmed: false, terms: clean2 };
    return { lease: read(caseData) };
  }

  function setTerm(caseData, key, { value, quote, cite } = {}) {
    const l = read(caseData);
    if (!l) return { error: "Read the lease first." };
    if (l.confirmed) return { error: "Undo the confirmation before changing a term." };
    const c = clean(key, value);
    if (c.error) return c;
    const raw = caseData.leaseTerms.terms = caseData.leaseTerms.terms || {};
    if (c.value == null || c.value === "") delete raw[key];
    else raw[key] = { value: c.value, quote: quote !== undefined ? str(quote) : str(raw[key] && raw[key].quote), cite: cite !== undefined ? str(cite) : str(raw[key] && raw[key].cite) };
    return { lease: read(caseData) };
  }

  function confirm(caseData, { today = todayIso() } = {}) {
    const l = read(caseData);
    if (!l) return { error: "Read the lease first." };
    if (!Object.keys(l.terms).length) return { error: "No terms to confirm." };
    if (l.terms.start && l.terms.end && l.terms.end.value < l.terms.start.value) return { error: "The lease ends before it starts. Check the dates." };
    caseData.leaseTerms.confirmed = true;
    caseData.leaseTerms.confirmedOn = today;
    return { lease: read(caseData) };
  }
  function unconfirm(caseData) {
    if (!read(caseData)) return { error: "Read the lease first." };
    caseData.leaseTerms.confirmed = false;
    delete caseData.leaseTerms.confirmedOn;
    return { lease: read(caseData) };
  }

  /** What confirmed terms would fill, by tool, only where that tool's field is empty: { tool: { field: value } } */
  function fills(caseData, mods = {}) {
    const l = read(caseData);
    if (!l || !l.confirmed) return {};
    const v = k => (l.terms[k] ? l.terms[k].value : undefined);
    const out = {};
    const plan = (tool, mod, current, want) => {
      if (!mod) return;
      const cur = current || {}, f = {};
      for (const [field, val] of Object.entries(want)) if (val != null && val !== "" && (cur[field] == null || cur[field] === "" || cur[field] === 0)) f[field] = val;
      if (Object.keys(f).length) out[tool] = f;
    };
    const dollars = c => (c == null ? undefined : (c / 100).toFixed(2));
    const notice = v("noticeToEnd");
    if (mods.LeaseBreak) { const cur = mods.LeaseBreak.read(caseData); plan("LeaseBreak", mods.LeaseBreak, { ...cur, rentDueDay: caseData.leaseBreak && caseData.leaseBreak.rentDueDay ? cur.rentDueDay : 0 }, { landlord: v("landlord"), address: v("address"), leaseEnd: v("end"), rent: dollars(v("rent")), deposit: dollars(v("deposit")), noticeDays: notice, rentDueDay: v("dueDay") <= 28 ? v("dueDay") : undefined }); }
    if (mods.SecurityDeposit) { const cur = mods.SecurityDeposit.read ? mods.SecurityDeposit.read(caseData) : {}; plan("SecurityDeposit", mods.SecurityDeposit, cur, { landlord: v("landlord"), amount: dollars(v("deposit")) }); }
    if (mods.TenantRepairs) { const cur = mods.TenantRepairs.read(caseData); plan("TenantRepairs", mods.TenantRepairs, cur, { landlord: v("landlord"), property: v("address") }); }
    if (mods.RentIncrease) { const cur = mods.RentIncrease.read(caseData); plan("RentIncrease", mods.RentIncrease, cur, { landlord: v("landlord"), address: v("address"), oldRent: dollars(v("rent")), leaseEnds: v("end") }); }
    if (mods.LandlordEntry) {
      const cur = mods.LandlordEntry.read(caseData), e = v("entry"), m = e && /\b(\d{1,3})\s*(?:\(\d+\)\s*)?hours?/i.exec(e);
      plan("LandlordEntry", mods.LandlordEntry, { ...cur, noticeHours: caseData.landlordEntry && caseData.landlordEntry.noticeHours != null ? cur.noticeHours : 0 }, { landlord: v("landlord"), address: v("address"), noticeHours: m ? Number(m[1]) : undefined });
    }
    return out;
  }
  /** Fills the tools; returns { filled: { tool: [fields] }, errors } */
  function apply(caseData, mods = {}) {
    const plan = fills(caseData, mods), filled = {}, errors = [];
    for (const [tool, f] of Object.entries(plan)) {
      const r = mods[tool].set(caseData, f);
      if (r && r.error) errors.push(`${tool}: ${r.error}`); else filled[tool] = Object.keys(f);
    }
    return { filled, errors };
  }

  /** The lease's end and the last day to give notice, for the calendar */
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const l = read(caseData);
    if (!l || !l.confirmed || !l.terms.end) return [];
    const end = l.terms.end.value, out = [];
    const n = l.terms.noticeToEnd ? l.terms.noticeToEnd.value : 0;
    const rule = t => `Lease${t.cite ? ` (${t.cite})` : ""}: "${t.quote.slice(0, 160)}${t.quote.length > 160 ? "…" : ""}"`;
    if (n) {
      const by = addDays(end, -n);
      if (by >= addDays(today, -30)) out.push({ id: "lease-notice", type: "deadline", kind: "lease", title: `Last day for ${n} days' notice to end or not renew the lease`, due: by, rule: rule(l.terms.noticeToEnd), steps: ["Check the lease's notice clause and how notice must be given (in writing, to whom).", "Keep a copy and proof of when it was sent."], servedOn: "", method: "", count: 1, done: false });
    }
    if (end >= addDays(today, -30)) out.push({ id: "lease-end", type: "deadline", kind: "lease", title: "The lease ends", due: end, rule: rule(l.terms.end), steps: [l.terms.renewal ? `What the lease says happens next: "${l.terms.renewal.quote.slice(0, 200)}"` : "Check what the lease says happens at the end (renewal, month-to-month or move out)."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  /** "What does my lease say about X": the kept terms and lease sentences that match, each with its quote and page */
  function ask(caseData, question, pages = []) {
    const q = str(question).toLowerCase();
    const words = q.split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^(the|what|does|lease|say|about|my|and|for|can|how|when|who|our|this|that|with|any|there)$/.test(w));
    const l = read(caseData), out = [];
    const SYN = { rent: ["rent", "pay", "payment", "money"], dueDay: ["due", "rent", "when"], lateFee: ["late", "fee", "penalty"], deposit: ["deposit", "security"], noticeToEnd: ["notice", "end", "terminate", "move", "leave", "vacate", "break"], repairs: ["repair", "fix", "broken", "maintenance", "mold", "leak"], entry: ["enter", "entry", "come", "inspect", "access", "visit"], pets: ["pet", "pets", "dog", "cat", "animal"], renewal: ["renew", "renewal", "month", "extend"], end: ["end", "ends", "expire", "over"], start: ["start", "begin"], landlord: ["landlord", "owner"], tenant: ["tenant"], address: ["address", "where"] };
    if (l) for (const t of TERMS) {
      const x = l.terms[t.key];
      if (!x) continue;
      if (words.some(w => (SYN[t.key] || []).some(s => w.startsWith(s) || s.startsWith(w)))) out.push({ term: t.label, value: display(t.key, x.value), quote: x.quote, cite: x.cite });
    }
    if (words.length) {
      const seen = new Set(out.map(o => o.quote));
      sentences(pages).map(s => ({ s, hits: words.filter(w => s.text.toLowerCase().includes(w)).length })).filter(x => x.hits).sort((a, b) => b.hits - a.hits).slice(0, 5)
        .forEach(({ s }) => { if (!seen.has(s.text)) { seen.add(s.text); out.push({ term: "", value: "", quote: s.text, cite: s.cite }); } });
    }
    return out;
  }

  return { TERMS, isoDate, clean, display, money, sentences, readText, SCHEMA, messages, fromModel, read, setReading, setTerm, confirm, unconfirm, fills, apply, deadlineEntries, ask };
});
