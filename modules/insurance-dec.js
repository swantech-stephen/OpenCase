// Insurance declarations pages (#1192): read a policy's declarations page (the AI model if set up, else the text by
// pattern) into Insurance policies: the company, policy number, named insured, policy period, premium, deductible,
// each coverage with its limit and deductible, and the endorsements listed. Each item keeps the page's own words and
// the page it's on, so the person checks it next to the page before confirming. Confirming fills the policy (the
// end of the period becomes the renewal date on the calendar). "Which policy would this fall under" quotes the
// declarations that match; it never says whether a loss is covered. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InsuranceDec = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FIELDS = [
    { key: "carrier", label: "Insurance company", kind: "text" },
    { key: "number", label: "Policy number", kind: "text" },
    { key: "insured", label: "Named insured", kind: "text" },
    { key: "kind", label: "Kind of policy", kind: "kind" },
    { key: "start", label: "Policy period starts", kind: "date" },
    { key: "end", label: "Policy period ends", kind: "date" },
    { key: "premium", label: "Premium for the period", kind: "money" },
    { key: "deductible", label: "Deductible (all perils)", kind: "money" }
  ];
  const BY = Object.fromEntries(FIELDS.map(f => [f.key, f]));
  const KINDS = ["home", "renters", "auto", "health", "life", "disability", "farm", "crop", "business", "liability", "workers", "other"];
  const NOTE = "This quotes the declarations page. Whether a loss is covered depends on the whole policy (its exclusions and conditions) and on the company; ask the company or the agent.";
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const str = v => String(v == null ? "" : v);
  const one = (v, n = 200) => str(v).replace(/\s+/g, " ").trim().slice(0, n);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const cents = v => { if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0; const n = Number(str(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

  /** "03/15/2026", "3-15-26", "March 15, 2026" or "2026-03-15" → "2026-03-15" ("" if it isn't a date) */
  function isoDate(v) {
    const t = one(v, 40);
    let y, m, d, x;
    if ((x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [+x[1], +x[2], +x[3]];
    else if ((x = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) [m, d, y] = [+x[1], +x[2], +x[3] < 100 ? 2000 + +x[3] : +x[3]];
    else if ((x = t.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/)) && MONTHS[x[1].slice(0, 3).toLowerCase()]) [m, d, y] = [MONTHS[x[1].slice(0, 3).toLowerCase()], +x[2], +x[3]];
    else return "";
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : "";
  }
  const DATE = String.raw`(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]{2,8}\.? \d{1,2},? \d{4})`;

  /** A field's value cleaned: { value } or { error } */
  function cleanField(key, v) {
    const f = BY[key];
    if (!f) return { error: `No field ${key}.` };
    if (v == null || v === "") return { value: "" };
    if (f.kind === "date") { const d = isoDate(v); return d ? { value: d } : { error: `${f.label}: give a date.` }; }
    if (f.kind === "money") { const c = cents(v); return c ? { value: c } : { error: `${f.label}: give an amount.` }; }
    if (f.kind === "kind") { const k = one(v, 20).toLowerCase(); return KINDS.includes(k) ? { value: k } : { value: guessKind(k) || "other" }; }
    return { value: one(v, key === "insured" ? 240 : 140) };
  }
  /** The kind of policy a page's words suggest ("" if none) */
  function guessKind(text) {
    const t = str(text).toLowerCase();
    if (/\b(renters?|tenants?|ho[- ]?4|contents only)\b/.test(t)) return "renters";
    if (/\b(homeowners?|dwelling|ho[- ]?[2356]|condo unit owners?)\b/.test(t)) return "home";
    if (/\b(crop|multi-peril crop|rma)\b/.test(t)) return "crop";
    if (/\bfarm(owners?)?\b/.test(t)) return "farm";
    if (/\b(personal auto|automobile|vehicle|vin)\b/.test(t)) return "auto";
    if (/\bumbrella|excess liability\b/.test(t)) return "liability";
    if (/\b(businessowners?|commercial (general|property|package)|bop)\b/.test(t)) return "business";
    if (/\bworkers'? comp/.test(t)) return "workers";
    if (/\b(term life|whole life|life insurance|death benefit)\b/.test(t)) return "life";
    if (/\bdisability\b/.test(t)) return "disability";
    if (/\b(health|medical plan|hmo|ppo)\b/.test(t)) return "health";
    return "";
  }

  const NOT_COVERAGE = /\b(premium|total|fee|tax|surcharge|discount|credit|policy period|effective|expir|amount due|installment|payment|balance|billing|paid)\b/i;
  const FORM = /^((?:[A-Z]{2,4}[ -]?)\d{2}[ -]?\d{2}(?:[ -]?\(?\d{2}[ /-]\d{2}\)?)?|[A-Z]{1,4}-?\d{3,6}(?:[ -]\(?\d{2}[ /-]\d{2,4}\)?)?)\s*[-–:]?\s+(\S.{2,120})$/;

  /**
   * Reads a declarations page by pattern. pages: [{ text, cite }] → { fields: { key: { value, quote, cite } },
   * coverages: [{ name, limit, limitText, deductible, quote, cite }], endorsements: [{ code, name, quote, cite }] }
   */
  function readText(pages) {
    const fields = {}, coverages = [], endorsements = [];
    const all = (pages || []).map(p => str(p.text)).join("\n");
    const anyDeductibleHeader = /\bdeductible/i.test(all);
    const put = (key, raw, quote, cite) => { if (fields[key]) return; const c = cleanField(key, raw); if (!c.error && c.value !== "") fields[key] = { value: c.value, quote: one(quote, 300), cite }; };
    (pages || []).forEach(p => {
      const cite = one(p.cite, 80);
      const lines = str(p.text).split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
      let inForms = false;
      lines.forEach((line, i) => {
        let x;
        if (!fields.carrier && /\b(insurance (company|co\b\.?|exchange)|mutual|casualty|indemnity|assurance|underwriters|reciprocal)\b/i.test(line) && !/^(named|agent|producer|mail|send|pay)/i.test(line) && line.length <= 120)
          put("carrier", line.replace(/^(insurer|company|carrier|issued by|underwritten by)\s*[:-]\s*/i, ""), line, cite);
        if ((x = line.match(/\bpolicy\s*(?:number|no\.?|#)\s*[:#]?\s*([A-Z]{1,4} \d[\dA-Z-]{3,29}|[A-Z0-9][A-Z0-9-]{3,30})\b/i))) put("number", x[1], line, cite);
        if ((x = line.match(/\bnamed insured(?:\(s\)|s)?\s*[:-]?\s*(.*)$/i))) put("insured", x[1] && !/^(and|address)\b/i.test(x[1]) ? x[1] : lines[i + 1] || "", x[1] ? line : `${line} ${lines[i + 1] || ""}`, cite);
        if ((x = line.match(new RegExp(String.raw`(?:policy (?:period|term)|effective)\b[^0-9A-Z]*(?:from\s*)?${DATE}\s*(?:to|-|–|through|thru)\s*${DATE}`, "i")))) { put("start", x[1], line, cite); put("end", x[2], line, cite); }
        if ((x = line.match(new RegExp(String.raw`\beffective(?: date)?\s*[:-]?\s*${DATE}`, "i")))) put("start", x[1], line, cite);
        if ((x = line.match(new RegExp(String.raw`\bexpiration(?: date)?\s*[:-]?\s*${DATE}`, "i")))) put("end", x[1], line, cite);
        if ((x = line.match(/\btotal (?:annual |policy |term |6[- ]month |semi-annual )?premium\b[^$\d]*\$?\s*([\d,]+(?:\.\d{2})?)/i))) put("premium", x[1], line, cite);
        if ((x = line.match(/^(?:all (?:other )?perils?|aop|policy|section i)?\s*deductible\b[^$\d]*\$\s*([\d,]+)/i))) put("deductible", x[1], line, cite);
        if (/^(endorsements?|forms?(?: and endorsements?)?|forms? applicable|attached forms)\b/i.test(line)) { inForms = true; return; }
        if ((x = line.match(FORM)) && (inForms || /\b(endorsement|amendatory|replacement cost|coverage|exclusion|special provisions|water back-?up|ordinance)\b/i.test(x[2]))) {
          endorsements.push({ code: x[1].replace(/\s+/g, " "), name: one(x[2], 120), quote: line, cite });
          return;
        }
        if (inForms && !/\$/.test(line) && line.length < 140 && endorsements.length && !/:$/.test(line)) return;
        // A coverage: a name, then a dollar limit (or a split limit), maybe a deductible after it
        x = line.match(/^(.{3,80}?)\s*[:.–-]*\s*\$\s?([\d,]{1,12}(?:\.\d{2})?)((?:\s*\/\s*\$?\s?[\d,]{1,12}){0,2})(.*)$/);
        if (!x) return;
        const name = x[1].replace(/[\s.:–-]+$/, "").trim();
        if (!/[A-Za-z]{3}/.test(name) || NOT_COVERAGE.test(name) || /deductible/i.test(name)) return;
        let limit = cents(x[2]), deductible = 0, d;
        const rest = x[4] || "";
        // "Collision $500 deductible": the amount is the deductible, the limit isn't printed
        if (!x[3] && /^\s*ded/i.test(rest)) { deductible = limit; limit = 0; }
        else if ((d = rest.match(/\$?\s?([\d,]{2,9})\s*ded/i) || rest.match(/deductible\s*[:-]?\s*\$?\s?([\d,]{2,9})/i))) deductible = cents(d[1]);
        else if (anyDeductibleHeader && (d = rest.match(/^\s+\$\s?([\d,]{2,9})\b/))) deductible = cents(d[1]);
        const limitText = limit ? `$${x[2]}${x[3] ? x[3].replace(/\s+/g, "") : ""}` : "";
        if (!limit && !deductible) return;
        if (coverages.some(c => c.name.toLowerCase() === name.toLowerCase())) return;
        coverages.push({ name: one(name, 120), limit, limitText: limitText.slice(0, 60), deductible, quote: line, cite });
      });
    });
    if (!fields.kind) { const k = guessKind(all); if (k) fields.kind = { value: k, quote: "", cite: "" }; }
    return { fields, coverages: coverages.slice(0, 40), endorsements: endorsements.slice(0, 40) };
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "declarations", strict: true, schema: {
    type: "object", additionalProperties: false, required: ["fields", "coverages", "endorsements"],
    properties: {
      fields: { type: "array", items: { type: "object", additionalProperties: false, required: ["key", "value", "quote", "page"], properties: {
        key: { type: "string", enum: FIELDS.map(f => f.key) }, value: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } },
      coverages: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "limit", "deductible", "quote", "page"], properties: {
        name: { type: "string" }, limit: { type: "string" }, deductible: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } },
      endorsements: { type: "array", items: { type: "object", additionalProperties: false, required: ["code", "name", "quote", "page"], properties: {
        code: { type: "string" }, name: { type: "string" }, quote: { type: "string" }, page: { type: "integer" } } } }
    } } } };

  function messages(pages) {
    const body = (pages || []).map((p, i) => `--- Page ${i + 1} (${one(p.cite, 60)}) ---\n${str(p.text).slice(0, 12000)}`).join("\n\n").slice(0, 60000);
    return [
      { role: "system", content: "You read insurance declarations pages. Copy what the page states; do not judge coverage. For every item give quote: the page's exact words it comes from, and page: the page number. " +
        `Fields (key, value): ${FIELDS.map(f => `${f.key} (${f.kind === "date" ? "YYYY-MM-DD" : f.kind === "money" ? "dollars, digits only" : f.kind === "kind" ? KINDS.join("|") : "text"})`).join(", ")}. ` +
        "Coverages: each line of coverage with its name as printed (e.g. \"Coverage A - Dwelling\", \"Bodily injury liability\"), limit as printed (\"$300,000\" or \"$100,000/$300,000\"), and its deductible if one is printed for it (else \"\"). " +
        "Endorsements: each form or endorsement listed, with its form number (code) and title. Leave out anything the page does not state. Reply with JSON only." },
      { role: "user", content: body }
    ];
  }

  /** Keeps what the model read only where its quote is on the pages; the page holding the quote wins */
  function fromModel(reply, pages = []) {
    const r = reply && typeof reply === "object" ? reply : {};
    const all = (pages || []).map(p => str(p.text).replace(/\s+/g, " ").toLowerCase());
    const place = x => {
      const quote = one(x && x.quote, 400);
      let page = Number.isInteger(x && x.page) && x.page >= 1 && x.page <= pages.length ? x.page : 0;
      if (quote && all.length) { const at = all.findIndex(t => t.includes(quote.toLowerCase().slice(0, 80))); if (at < 0) return null; page = at + 1; }
      else if (all.length) return null;
      return { quote, cite: page && pages[page - 1] ? one(pages[page - 1].cite, 80) : "" };
    };
    const fields = {}, coverages = [], endorsements = [];
    for (const x of Array.isArray(r.fields) ? r.fields : []) {
      if (!x || !BY[x.key] || fields[x.key]) continue;
      const c = cleanField(x.key, BY[x.key].kind === "money" ? cents(x.value) / 100 : x.value);
      if (c.error || c.value === "") continue;
      const at = place(x); if (!at) continue;
      fields[x.key] = { value: c.value, ...at };
    }
    for (const x of Array.isArray(r.coverages) ? r.coverages : []) {
      const name = one(x && x.name, 120), limit = cents(str(x && x.limit).split("/")[0]);
      if (!name || !limit) continue;
      const at = place(x); if (!at) continue;
      coverages.push({ name, limit, limitText: one(x.limit, 60), deductible: cents(x.deductible), ...at });
    }
    for (const x of Array.isArray(r.endorsements) ? r.endorsements : []) {
      const code = one(x && x.code, 40), name = one(x && x.name, 120);
      if (!code && !name) continue;
      const at = place(x); if (!at) continue;
      endorsements.push({ code, name, ...at });
    }
    return { fields, coverages: coverages.slice(0, 40), endorsements: endorsements.slice(0, 40) };
  }

  // ---- The reading kept on a policy ----
  const policies = caseData => (caseData && Array.isArray(caseData.insurancePolicies) ? caseData.insurancePolicies : []).filter(p => p && p.id);
  const policyOf = (caseData, id) => policies(caseData).find(p => p.id === id) || null;
  function read(caseData, id) {
    const p = policyOf(caseData, id);
    return p && p.dec && typeof p.dec === "object" ? p.dec : null;
  }
  /** Keeps a reading on the policy: { exhibitUid, cite, readBy, fields, coverages, endorsements }; a confirmed one stays unless replace */
  function setReading(caseData, id, reading = {}, { replace = false, today = todayIso() } = {}) {
    const p = policyOf(caseData, id);
    if (!p) return { error: `No policy ${id}.` };
    if (p.dec && p.dec.confirmed && !replace) return { dec: p.dec, kept: true };
    const fields = {};
    for (const [k, x] of Object.entries(reading.fields || {})) {
      if (!BY[k] || !x) continue;
      const c = BY[k].kind === "money" && Number.isInteger(x.value) ? { value: x.value } : cleanField(k, x.value);
      if (!c.error && c.value !== "") fields[k] = { value: c.value, quote: one(x.quote, 400), cite: one(x.cite, 80) };
    }
    const cov = (Array.isArray(reading.coverages) ? reading.coverages : []).filter(c => c && one(c.name)).slice(0, 40).map(c => ({ name: one(c.name, 120), limit: Number.isInteger(c.limit) ? c.limit : cents(c.limit), limitText: one(c.limitText, 60), deductible: Number.isInteger(c.deductible) ? c.deductible : cents(c.deductible), quote: one(c.quote, 400), cite: one(c.cite, 80) }));
    const end = (Array.isArray(reading.endorsements) ? reading.endorsements : []).filter(x => x && (one(x.code) || one(x.name))).slice(0, 40).map(x => ({ code: one(x.code, 40), name: one(x.name, 120), quote: one(x.quote, 400), cite: one(x.cite, 80) }));
    p.dec = { exhibitUid: one(reading.exhibitUid, 80), cite: one(reading.cite, 80), readBy: reading.readBy === "model" ? "model" : reading.readBy === "person" ? "person" : "text", readOn: today, confirmed: false, confirmedOn: "", fields, coverages: cov, endorsements: end };
    return { dec: p.dec };
  }
  /** Changes one field before confirming ("" removes it) */
  function setField(caseData, id, key, value) {
    const d = read(caseData, id);
    if (!d) return { error: "Read the declarations page first." };
    if (d.confirmed) return { error: "Undo the confirmation to change it." };
    const c = cleanField(key, value);
    if (c.error) return c;
    if (c.value === "") delete d.fields[key];
    else d.fields[key] = { value: c.value, quote: d.fields[key] ? d.fields[key].quote : "", cite: d.fields[key] ? d.fields[key].cite : "" };
    return { dec: d };
  }
  /** Changes, adds (index -1) or removes ({ remove: true }) a coverage line */
  function setCoverage(caseData, id, index, patch = {}) {
    const d = read(caseData, id);
    if (!d) return { error: "Read the declarations page first." };
    if (d.confirmed) return { error: "Undo the confirmation to change it." };
    if (index === -1) { if (!one(patch.name)) return { error: "Name the coverage." }; d.coverages.push({ name: one(patch.name, 120), limit: cents(patch.limit), limitText: patch.limit ? `$${str(patch.limit).replace(/^\$/, "")}` : "", deductible: cents(patch.deductible), quote: "", cite: "" }); return { dec: d }; }
    const c = d.coverages[index];
    if (!c) return { error: "No such coverage line." };
    if (patch.remove) { d.coverages.splice(index, 1); return { dec: d }; }
    if ("name" in patch) { if (!one(patch.name)) return { error: "Name the coverage." }; c.name = one(patch.name, 120); }
    if ("limit" in patch) { c.limit = cents(str(patch.limit).split("/")[0]); c.limitText = one(patch.limit, 60) ? (str(patch.limit).trim().startsWith("$") ? one(patch.limit, 60) : `$${one(patch.limit, 59)}`) : ""; }
    if ("deductible" in patch) c.deductible = cents(patch.deductible);
    return { dec: d };
  }
  const monthsBetween = (a, b) => { const [y1, m1, d1] = a.split("-").map(Number), [y2, m2, d2] = b.split("-").map(Number); return (y2 - y1) * 12 + (m2 - m1) + (d2 >= d1 ? 0 : -1); };
  /** The limits as one block of text, for the policy's Limits box */
  const limitsText = d => d.coverages.map(c => `${c.name}: ${c.limitText || (c.limit ? money(c.limit) : "limit not printed")}${c.deductible ? ` (deductible ${money(c.deductible)})` : ""}`).join("\n");
  /** Confirms the reading and fills the policy with it: company, number, insured, kind, dates, premium, deductible, limits */
  function confirm(caseData, id, { today = todayIso() } = {}) {
    const p = policyOf(caseData, id), d = read(caseData, id);
    if (!d) return { error: "Read the declarations page first." };
    const f = k => (d.fields[k] ? d.fields[k].value : "");
    if (f("start") && f("end") && f("end") <= f("start")) return { error: "The policy period ends before it starts. Check the dates." };
    const filled = [];
    const set = (k, v, label) => { if (v === "" || v == null || v === 0) return; if (p[k] !== v) { p[k] = v; filled.push(label); } };
    set("carrier", f("carrier"), "company"); set("number", f("number"), "policy number"); set("insured", f("insured"), "named insured");
    if (f("kind") && f("kind") !== "other") set("kind", f("kind"), "kind");
    set("startedOn", f("start"), "start"); set("renewsOn", f("end"), "renewal date");
    if (f("start") && f("end")) { const m = monthsBetween(f("start"), f("end")); if ([1, 3, 6, 12, 24, 36].includes(m)) set("every", m, "term"); }
    set("premium", f("premium"), "premium"); set("deductible", f("deductible"), "deductible");
    if (d.coverages.length) set("limits", limitsText(d).slice(0, 1500), "limits");
    if (d.exhibitUid) set("decUid", d.exhibitUid, "declarations page");
    d.confirmed = true; d.confirmedOn = today;
    return { dec: d, policy: p, filled };
  }
  function unconfirm(caseData, id) {
    const d = read(caseData, id);
    if (!d) return { error: "Nothing to undo." };
    d.confirmed = false; d.confirmedOn = "";
    return { dec: d };
  }

  // ---- Which policy and coverage a loss might fall under ----
  const STOP = new Set("a an the my our is was were be been to of in on at for and or with by from that this it its i we me us do does did can could would will about under which what whose who how if any some have has had got".split(" "));
  const words = t => str(t).toLowerCase().match(/[a-z0-9]+/g) || [];
  const HINTS = [
    [/\b(house|home|roof|fire|smoke|wind|hail|storm|tree|pipe|burst|kitchen|basement|garage|fence|theft|stolen|burglar|break-?in|lightning)\b/, ["home", "renters", "farm"], /dwelling|other structures|personal property|contents|loss of use|additional living/],
    [/\b(water|flood|sewer|backup|back-up|sump|leak)\b/, ["home", "renters", "farm"], /water|sewer|back-?up|sump|dwelling|personal property|flood/],
    [/\b(car|truck|vehicle|crash|accident|collision|hit|rear-?ended|deer|windshield|glass|tow|rental car)\b/, ["auto"], /collision|comprehensive|other than collision|liability|uninsured|underinsured|medical payments|personal injury protection|pip|rental|towing|glass/],
    [/\b(sued|suing|lawsuit|injured|hurt|slipped|tripped|dog|bite|guest|visitor|liable|liability)\b/, ["home", "renters", "auto", "liability", "farm", "business"], /liability|medical payments|personal liability/],
    [/\b(crop|harvest|yield|drought|hail|field)\b/, ["crop", "farm"], /crop|yield|revenue|farm/],
    [/\b(died|death|funeral)\b/, ["life"], /death|life|benefit/],
    [/\b(sick|hospital|surgery|doctor|medical bill)\b/, ["health", "disability"], /medical|hospital|benefit/]
  ];
  /**
   * The coverages on file that a loss might fall under, each with the declarations' words and page:
   * { matches: [{ policyId, policy, coverage, limitText, deductible, quote, cite }], policies: [ids considered], note }
   */
  function ask(caseData, question, { kindsLabel = {} } = {}) {
    const q = words(question).filter(w => !STOP.has(w) && w.length > 2);
    const hinted = HINTS.filter(([re]) => re.test(str(question).toLowerCase()));
    const kinds = new Set(hinted.flatMap(h => h[1]));
    const out = [], considered = [];
    for (const p of policies(caseData).filter(p => !p.cancelledOn)) {
      const d = p.dec, cov = d && d.coverages && d.coverages.length ? d.coverages : String(p.limits || "").split("\n").filter(Boolean).map(l => ({ name: l.split(":")[0], limitText: l.split(":").slice(1).join(":").trim(), deductible: 0, quote: l, cite: "" }));
      const kindHit = kinds.has(p.kind);
      if (kinds.size && !kindHit && !q.some(w => words([p.covers, p.carrier].join(" ")).includes(w))) continue;
      considered.push(p.id);
      for (const c of cov) {
        const text = `${c.name} ${c.quote}`.toLowerCase(), flat = text.replace(/-/g, "");
        let score = q.filter(w => flat.includes(w)).length * 2;
        for (const [, ks, re] of hinted) if (ks.includes(p.kind) && re.test(text)) score += 3;
        if (kindHit) score += 1;
        if (score >= 2) out.push({ score, policyId: p.id, policy: `${kindsLabel[p.kind] || p.kind}: ${p.carrier}${p.number ? ` #${p.number}` : ""}`, coverage: c.name, limitText: c.limitText || (c.limit ? money(c.limit) : ""), deductible: c.deductible || p.deductible || 0, quote: c.quote, cite: c.cite });
      }
      for (const e of (d && d.endorsements) || []) {
        const text = `${e.code} ${e.name}`.toLowerCase(), flat = text.replace(/-/g, "");
        let score = q.filter(w => flat.includes(w)).length * 2;
        for (const [, ks, re] of hinted) if (ks.includes(p.kind) && re.test(text)) score += 3;
        if (score >= 2) out.push({ score, policyId: p.id, policy: `${kindsLabel[p.kind] || p.kind}: ${p.carrier}${p.number ? ` #${p.number}` : ""}`, coverage: `Endorsement ${e.code} ${e.name}`.trim(), limitText: "", deductible: 0, quote: e.quote, cite: e.cite });
      }
    }
    out.sort((a, b) => b.score - a.score);
    return { matches: out.slice(0, 10).map(({ score, ...m }) => m), policies: considered, note: NOTE };
  }

  return { FIELDS, KINDS, NOTE, isoDate, cleanField, guessKind, readText, SCHEMA, messages, fromModel, read, setReading, setField, setCoverage, confirm, unconfirm, limitsText, ask, money };
});
