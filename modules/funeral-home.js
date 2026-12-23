// Funeral home charges (#937). The FTC Funeral Rule (16 C.F.R. Part 453) requires a General Price List, lets people
// buy only the goods and services they want, and bars some required purchases. This keeps what was bought, what the
// price list said and what was charged, flags the practices the rule addresses, tracks a preneed (prepaid) contract,
// and drafts a request for the itemized statement and a refund, and complaint summaries for the state board and FTC.
//
//   caseData.funeralHome = { home, state, deceased, arrangedOn, gpl: "yes"|"late"|"no"|"", statement: "yes"|"no"|"",
//     flags: { key: true }, handlingFee (cents), preneed: { paidTo, amount (cents), paidOn, trust: "yes"|"no"|"" },
//     items: [{ id, label, quoted (cents), charged (cents), wanted: true|false, cashAdvance: true|false }],
//     demandOn, refundedOn, notes }
//
// Pure logic with no DOM code, shared by the browser (window.FuneralHome) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FuneralHome = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const bool = v => v === true || v === "true";
  const STATES = /^[A-Z]{2}$/;

  /** Practices the Funeral Rule addresses: what to tick and what the rule says */
  const FLAGS = {
    package: { label: "They said we had to buy a package (no picking items)", rule: "You may choose only the goods and services you want, except a basic services fee that the price list must show (16 C.F.R. 453.4(b))." },
    cremationCasket: { label: "They required a casket for a direct cremation", rule: "For a direct cremation they must offer an unfinished wood box or other alternative container and can't require a casket (453.7)." },
    embalming: { label: "Embalming was charged without our permission", rule: "They may not charge for embalming done without permission unless state law required it; most states don't for a prompt burial or cremation (453.5)." },
    embalmingRequired: { label: "They said embalming was required by law", rule: "Saying embalming is required when it isn't is a misrepresentation under the rule (453.3(a)); the price list must say embalming isn't required by law except in special cases." },
    outsideCasket: { label: "They refused a casket we bought elsewhere, or charged a fee for it", rule: "They can't refuse a casket or urn bought elsewhere or charge a handling fee for using one (453.4(b)(1))." },
    phone: { label: "They wouldn't give prices over the phone", rule: "They must give price information by phone when asked (453.2(b)(1))." },
    cashAdvance: { label: "Cash advance items (flowers, obituary, death certificates) were marked up without saying so", rule: "If they charge more than they paid for a cash advance item, they must say so in writing (453.2(b)(5))." },
    protective: { label: "They said a sealed or 'protective' casket would preserve the body", rule: "Claims that a casket or vault will preserve the body indefinitely are misrepresentations (453.3(c), (d))." }
  };
  const GPL = { yes: "Given at the start, before we discussed arrangements", late: "Given only later, or after asking", no: "Never given" };
  const STATEMENT = { yes: "Given", no: "Not given" };

  function read(caseData) {
    const t = caseData && caseData.funeralHome && typeof caseData.funeralHome === "object" ? caseData.funeralHome : {};
    const flags = t.flags && typeof t.flags === "object" ? t.flags : {};
    const pre = t.preneed && typeof t.preneed === "object" ? t.preneed : {};
    return {
      home: str(t.home), state: STATES.test(str(t.state).toUpperCase()) ? str(t.state).toUpperCase() : "", deceased: str(t.deceased), arrangedOn: date(t.arrangedOn),
      gpl: GPL[t.gpl] ? t.gpl : "", statement: STATEMENT[t.statement] ? t.statement : "",
      flags: Object.fromEntries(Object.keys(FLAGS).filter(k => bool(flags[k])).map(k => [k, true])),
      handlingFee: cents(t.handlingFee),
      preneed: { paidTo: str(pre.paidTo), amount: cents(pre.amount), paidOn: date(pre.paidOn), trust: ["yes", "no"].includes(pre.trust) ? pre.trust : "" },
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && str(x.id) && str(x.label)).map(x => ({ id: str(x.id), label: str(x.label), quoted: cents(x.quoted), charged: cents(x.charged), wanted: x.wanted !== false && x.wanted !== "false", cashAdvance: bool(x.cashAdvance) })),
      demandOn: date(t.demandOn), refundedOn: date(t.refundedOn), notes: str(t.notes)
    };
  }
  const save = (caseData, t) => { caseData.funeralHome = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("state" in f && str(f.state) && !STATES.test(str(f.state).toUpperCase())) return { error: "state is a two-letter code, like GA." };
    for (const k of ["arrangedOn", "demandOn", "refundedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("gpl" in f && str(f.gpl) && !GPL[f.gpl]) return { error: `gpl is one of ${Object.keys(GPL).join(", ")}.` };
    if ("statement" in f && str(f.statement) && !STATEMENT[f.statement]) return { error: "statement is yes or no." };
    for (const k of ["home", "deceased", "notes"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["arrangedOn", "demandOn", "refundedOn", "gpl", "statement"]) if (k in f) t[k] = str(f[k]);
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("handlingFee" in f) t.handlingFee = cents(f.handlingFee);
    if (f.flags && typeof f.flags === "object") {
      for (const [k, v] of Object.entries(f.flags)) { if (!FLAGS[k]) return { error: `flag is one of ${Object.keys(FLAGS).join(", ")}.` }; if (bool(v)) t.flags[k] = true; else delete t.flags[k]; }
    }
    if (f.preneed && typeof f.preneed === "object") {
      const p = f.preneed;
      if (str(p.paidOn) && !ISO.test(str(p.paidOn))) return { error: "preneed.paidOn should be YYYY-MM-DD." };
      if (str(p.trust) && !["yes", "no"].includes(p.trust)) return { error: "preneed.trust is yes or no." };
      if ("paidTo" in p) t.preneed.paidTo = str(p.paidTo);
      if ("amount" in p) t.preneed.amount = cents(p.amount);
      if ("paidOn" in p) t.preneed.paidOn = str(p.paidOn);
      if ("trust" in p) t.preneed.trust = str(p.trust);
    }
    return { record: save(caseData, t) };
  }

  function addItem(caseData, f = {}) {
    if (!str(f.label)) return { error: "What was the item or service?" };
    const t = read(caseData), x = { id: id(), label: str(f.label), quoted: cents(f.quoted), charged: cents(f.charged), wanted: f.wanted !== false && f.wanted !== "false", cashAdvance: bool(f.cashAdvance) };
    t.items.push(x); save(caseData, t);
    return { item: x };
  }
  function updateItem(caseData, iid, f = {}) {
    const t = read(caseData), x = t.items.find(i => i.id === iid);
    if (!x) return { error: `No item ${iid}.` };
    if ("label" in f) { if (!str(f.label)) return { error: "An item needs a name." }; x.label = str(f.label); }
    for (const k of ["quoted", "charged"]) if (k in f) x[k] = cents(f[k]);
    if ("wanted" in f) x.wanted = f.wanted !== false && f.wanted !== "false";
    if ("cashAdvance" in f) x.cashAdvance = bool(f.cashAdvance);
    save(caseData, t);
    return { item: x };
  }
  function removeItem(caseData, iid) {
    const t = read(caseData), n = t.items.length;
    t.items = t.items.filter(x => x.id !== iid);
    if (t.items.length === n) return { error: `No item ${iid}.` };
    save(caseData, t);
    return { removed: iid };
  }

  /** What was charged, the price list total, charges over the quoted price, and charges for things not wanted */
  function totals(caseData) {
    const t = read(caseData);
    const over = t.items.filter(x => x.quoted && x.charged > x.quoted);
    const unwanted = t.items.filter(x => !x.wanted && x.charged);
    return {
      charged: t.items.reduce((s, x) => s + x.charged, 0) + t.handlingFee,
      quoted: t.items.reduce((s, x) => s + x.quoted, 0),
      over: over.reduce((s, x) => s + x.charged - x.quoted, 0), overItems: over.map(x => x.label),
      unwanted: unwanted.reduce((s, x) => s + x.charged, 0), unwantedItems: unwanted.map(x => x.label),
      handlingFee: t.handlingFee
    };
  }
  /** Charges to ask back: over the quoted price, not wanted, and a handling fee for an outside casket */
  function refundItems(caseData) {
    const t = read(caseData), out = [];
    t.items.forEach(x => {
      if (!x.wanted && x.charged) out.push({ label: x.label, amount: x.charged, why: "We didn't choose this" + (/embalm/i.test(x.label) ? " and didn't give permission for embalming" : "") });
      else if (x.quoted && x.charged > x.quoted) out.push({ label: x.label, amount: x.charged - x.quoted, why: `Charged ${money(x.charged)}; the price list or quote said ${money(x.quoted)}` });
    });
    if (t.handlingFee) out.push({ label: "Fee for using a casket we bought elsewhere", amount: t.handlingFee, why: "The Funeral Rule doesn't allow this fee" });
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), T = totals(caseData), out = [];
    if (t.gpl === "no" || t.gpl === "late") out.push("The General Price List has to be given when you first discuss arrangements, prices or services in person, for you to keep (16 C.F.R. 453.2(b)(4)).");
    if (t.statement === "no") out.push("They must give a written, itemized statement of the goods and services you selected, with prices, at the end of the arrangements (453.2(b)(5)). Ask for it in writing.");
    Object.keys(t.flags).forEach(k => out.push(FLAGS[k].rule));
    if (t.handlingFee && !t.flags.outsideCasket) out.push("A fee for using a casket or urn bought elsewhere isn't allowed (453.4(b)(1)).");
    if (T.over) out.push(`Charged ${money(T.over)} more than quoted on: ${T.overItems.join(", ")}.`);
    if (T.unwanted) out.push(`Charged ${money(T.unwanted)} for things you didn't choose: ${T.unwantedItems.join(", ")}.`);
    if (t.items.some(x => x.cashAdvance)) out.push("For cash advance items, ask for the receipt from the florist, newspaper or county; any markup must have been disclosed in writing.");
    if (t.preneed.amount) out.push(`Preneed contract: ${money(t.preneed.amount)}${t.preneed.paidTo ? ` paid to ${t.preneed.paidTo}` : ""}. Most states require prepaid funeral money to be held in trust or insurance; ${t.preneed.trust === "no" ? "if it wasn't, " : ""}ask the state funeral board or preneed regulator, and check for a state guarantee fund if the home closed.`);
    if (t.demandOn && !t.refundedOn && today >= addDays(t.demandOn, 30)) out.push(`No refund 30 days after asking on ${t.demandOn}: file the complaint with the state funeral board (Licensing board complaint) and report to the FTC.`);
    out.push("The FTC takes reports but doesn't resolve individual disputes; the state funeral board can investigate the license. A small claims case can recover the money.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}`);
  const list = rows => `<ul>${rows.map(r => `<li>${r}</li>`).join("")}</ul>`;
  function requestHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), R = refundItems(caseData), sum = R.reduce((s, r) => s + r.amount, 0);
    return p(`To: ${esc(t.home) || "[funeral home]"}`)
      + p(`Re: Arrangements for ${esc(t.deceased) || "[name of the person who died]"}${t.arrangedOn ? `, made ${longDate(t.arrangedOn)}` : ""}`)
      + p("Please send me a copy of your General Price List and the written itemized statement of the goods and services selected, as the FTC Funeral Rule (16 C.F.R. Part 453) requires.")
      + (R.length ? p(`I also ask for a refund of ${money(sum)} for these charges:`) + list(R.map(r => `${esc(r.label)}: ${money(r.amount)}. ${esc(r.why)}.`)) : "")
      + p("Please reply in writing within 30 days.") + sign(name);
  }
  function complaintHtml(caseData, { name = "", to = "board" } = {}) {
    const t = read(caseData), R = refundItems(caseData);
    const facts = [
      t.gpl ? `General Price List: ${GPL[t.gpl].toLowerCase()}.` : "",
      t.statement ? `Itemized statement: ${STATEMENT[t.statement].toLowerCase()}.` : "",
      ...Object.keys(t.flags).map(k => FLAGS[k].label + "."),
      ...R.map(r => `${r.label}: ${money(r.amount)} (${r.why}).`),
      t.preneed.amount ? `Preneed contract of ${money(t.preneed.amount)}${t.preneed.paidTo ? ` paid to ${t.preneed.paidTo}` : ""}${t.preneed.paidOn ? ` on ${longDate(t.preneed.paidOn)}` : ""}${t.preneed.trust === "no" ? "; not held in trust" : ""}.` : "",
      t.demandOn ? `I asked them in writing on ${longDate(t.demandOn)}.` : ""
    ].filter(Boolean);
    return p(`To: ${to === "ftc" ? "Federal Trade Commission (ReportFraud.ftc.gov)" : `${t.state ? `${esc(t.state)} ` : ""}state funeral board`}`)
      + p(`About: ${esc(t.home) || "[funeral home]"}, arrangements for ${esc(t.deceased) || "[name]"}${t.arrangedOn ? ` on ${longDate(t.arrangedOn)}` : ""}`)
      + (facts.length ? list(facts.map(esc)) : p("[What happened]"))
      + p("Copies of the price list, statement, contract and receipts are attached.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    if (!t.demandOn || t.refundedOn) return [];
    return [{ id: "fnh-follow", type: "watch", kind: "funeral-home", title: `Check for a reply from ${t.home || "the funeral home"}`, due: addDays(t.demandOn, 30), rule: "30 days after the written request (a reminder, not a legal deadline)", steps: ["No refund? File with the state funeral board and report to the FTC."], servedOn: "", method: "", count: 1, done: false }];
  }

  return { FLAGS, GPL, STATEMENT, read, set, addItem, updateItem, removeItem, totals, refundItems, warnings, requestHtml, complaintHtml, deadlineEntries, money };
});
