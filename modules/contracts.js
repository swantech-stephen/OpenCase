// Contracts and what each side promised (#1091). For a business, a farm or a person: customer and vendor agreements,
// leases, service contracts. Dates and renewals keeps when an agreement renews; this keeps what each side has to do and
// by when (deliver, pay net 30, maintain, insure), whether it was done, and changes agreed later. Shows who is behind,
// what is owed to us, finds promise-like sentences in an attached contract for the user to accept, and drafts a
// friendly reminder and a notice of breach with a time to fix it.
//
//   caseData.contracts = [{ id: K1, title, party, side, signedOn, endsOn, exhibitUid, cureDays, noticeOn, changes,
//     obligations: [{ id: O1, who: us|them, what, due, amount (cents), done, doneOn }] }]
//
// Pure logic with no DOM code, shared by the browser (window.Contracts) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Contracts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const seq = (all, p) => `${p}${all.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;

  const SIDES = { customer: "Customer", vendor: "Vendor or supplier", landlord: "Landlord or tenant", partner: "Partner", employee: "Worker or contractor", other: "Other" };
  const WHO = { us: "We", them: "They" };
  const DEFAULT_CURE = 10;

  const readOb = x => ({ id: str(x.id), who: WHO[x.who] ? x.who : "them", what: str(x.what), due: date(x.due), amount: stored(x.amount), done: !!x.done, doneOn: date(x.doneOn) });
  const readOne = x => ({ id: str(x.id), title: str(x.title), party: str(x.party), side: SIDES[x.side] ? x.side : "customer", signedOn: date(x.signedOn), endsOn: date(x.endsOn),
    exhibitUid: str(x.exhibitUid), cureDays: Number.isInteger(x.cureDays) && x.cureDays > 0 ? x.cureDays : DEFAULT_CURE, noticeOn: date(x.noticeOn), changes: str(x.changes),
    obligations: (Array.isArray(x.obligations) ? x.obligations : []).filter(o => o && o.id).map(readOb).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")) });
  function read(caseData) { return (caseData && Array.isArray(caseData.contracts) ? caseData.contracts : []).filter(x => x && x.id).map(readOne); }
  const save = (caseData, list) => { caseData.contracts = list; return list; };
  const allObs = list => list.flatMap(k => k.obligations);
  const badDate = (f, keys) => keys.find(k => k in f && str(f[k]) && !ISO.test(str(f[k])));

  function add(caseData, f = {}) {
    const bd = badDate(f, ["signedOn", "endsOn", "noticeOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    if (!str(f.title) && !str(f.party)) return { error: "Name the agreement or the other party." };
    if ("side" in f && !SIDES[f.side]) return { error: `side is one of ${Object.keys(SIDES).join(", ")}.` };
    const list = read(caseData), x = readOne({ ...f, id: seq(list, "K"), obligations: [] }); list.push(x); save(caseData, list); return { contract: x };
  }
  function update(caseData, id, f = {}) {
    const list = read(caseData), x = list.find(k => k.id === id); if (!x) return { error: `No contract ${id}.` };
    const bd = badDate(f, ["signedOn", "endsOn", "noticeOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    if ("side" in f && !SIDES[f.side]) return { error: `side is one of ${Object.keys(SIDES).join(", ")}.` };
    if ("cureDays" in f) { const n = Number(f.cureDays); if (!Number.isInteger(n) || n < 1 || n > 120) return { error: "cureDays is a whole number from 1 to 120." }; x.cureDays = n; }
    for (const k of ["title", "party", "side", "exhibitUid", "changes"]) if (k in f) x[k] = str(f[k]);
    for (const k of ["signedOn", "endsOn", "noticeOn"]) if (k in f) x[k] = date(f[k]);
    save(caseData, list); return { contract: x };
  }
  function addObligation(caseData, id, f = {}) {
    const list = read(caseData), x = list.find(k => k.id === id); if (!x) return { error: `No contract ${id}.` };
    if (!str(f.what)) return { error: "Say what has to be done." };
    if ("who" in f && !WHO[f.who]) return { error: "who is us or them." };
    if (badDate(f, ["due", "doneOn"])) return { error: "Dates should be YYYY-MM-DD." };
    const o = readOb({ ...f, id: seq(allObs(list), "O"), amount: dollars(f.amount) }); x.obligations.push(o); save(caseData, list); return { obligation: o };
  }
  function updateObligation(caseData, oid, f = {}) {
    const list = read(caseData), o = allObs(list).find(y => y.id === oid); if (!o) return { error: `No obligation ${oid}.` };
    if ("who" in f && !WHO[f.who]) return { error: "who is us or them." };
    if (badDate(f, ["due", "doneOn"])) return { error: "Dates should be YYYY-MM-DD." };
    if ("what" in f) o.what = str(f.what); if ("who" in f) o.who = f.who; if ("due" in f) o.due = date(f.due); if ("amount" in f) o.amount = dollars(f.amount);
    if ("done" in f) { o.done = !!f.done && f.done !== "false"; o.doneOn = o.done ? date(f.doneOn) || o.doneOn || todayIso() : ""; }
    save(caseData, list); return { obligation: o };
  }
  function remove(caseData, id) {
    const list = read(caseData);
    if (list.some(k => k.id === id)) { save(caseData, list.filter(k => k.id !== id)); return { removed: id }; }
    for (const k of list) { const n = k.obligations.length; k.obligations = k.obligations.filter(o => o.id !== id); if (k.obligations.length < n) { save(caseData, list); return { removed: id }; } }
    return { error: `No contract or obligation ${id}.` };
  }

  // Promise-like sentences: a party "shall / will / must / agrees to" do something, often "by / within / no later than"
  const PROMISE = /\b(shall|will|must|agrees? to|is required to|is responsible for)\b/i;
  const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
  /** Sentences in a contract's text that look like a promise, with any date, amount or "within N days" found in them */
  function findObligations(text, { us = "", them = "" } = {}) {
    const sentences = str(text).replace(/\s+/g, " ").split(/(?<=[.;])\s+(?=[A-Z0-9(])/).map(s => s.trim()).filter(s => s.length > 20 && s.length < 600 && PROMISE.test(s));
    const words = n => str(n).toLowerCase().split(/[\s,]+/).filter(w => w.length > 2);
    const mentions = (s, n) => words(n).some(w => s.toLowerCase().includes(w));
    return sentences.slice(0, 40).map(s => {
      const iso = s.match(/\b(\d{4}-\d{2}-\d{2})\b/), us_ = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/), long = s.match(new RegExp(`\\b(${MONTHS})\\s+(\\d{1,2}),?\\s+(\\d{4})`, "i"));
      let due = iso ? iso[1] : us_ ? `${us_[3]}-${us_[1].padStart(2, "0")}-${us_[2].padStart(2, "0")}` : long ? new Date(`${long[1]} ${long[2]}, ${long[3]} 12:00 UTC`).toISOString().slice(0, 10) : "";
      if (due && !ISO.test(due)) due = "";
      const amt = s.match(/\$\s?([\d,]+(?:\.\d{2})?)/), within = s.match(/\bwithin\s+(\w+)\s*(?:\(\d+\)\s*)?(business\s+)?days\b/i), net = s.match(/\bnet\s*(\d{1,3})\b/i);
      const who = them && mentions(s, them) && !(us && mentions(s, us)) ? "them" : us && mentions(s, us) && !(them && mentions(s, them)) ? "us" : "";
      return { what: s, due, amount: amt ? Math.round(Number(amt[1].replace(/,/g, "")) * 100) : 0, within: within ? `${within[1]} ${within[2] ? "business " : ""}days` : net ? `net ${net[1]}` : "", who };
    });
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const list = read(caseData), obs = list.flatMap(k => k.obligations.map(o => ({ ...o, contract: k.id })));
    const late = o => !o.done && o.due && o.due < today;
    return { contracts: list.length, theyLate: obs.filter(o => o.who === "them" && late(o)).map(o => o.id), weLate: obs.filter(o => o.who === "us" && late(o)).map(o => o.id),
      owedToUs: obs.filter(o => o.who === "them" && late(o)).reduce((s, o) => s + o.amount, 0), weOwe: obs.filter(o => o.who === "us" && !o.done).reduce((s, o) => s + o.amount, 0),
      dueSoon: obs.filter(o => !o.done && o.due && o.due >= today && o.due <= addDays(today, 14)).map(o => o.id),
      cureBy: Object.fromEntries(list.filter(k => k.noticeOn).map(k => [k.id, addDays(k.noticeOn, k.cureDays)])) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const list = read(caseData), A = analysis(caseData, { today }), out = [];
    const ob = id => { for (const k of list) { const o = k.obligations.find(y => y.id === id); if (o) return [k, o]; } return []; };
    if (!list.length) out.push("Add an agreement, attach the signed copy, then list what each side promised and by when.");
    for (const k of list) if (!k.exhibitUid) out.push(`${k.title || k.party}: attach the signed copy so the exact words are at hand.`);
    for (const id of A.weLate) { const [k, o] = ob(id); out.push(`We're behind on ${k.title || k.party}: "${o.what}" was due ${o.due}. Fix it or get a written extension before asking them to perform.`); }
    for (const id of A.theyLate) { const [k, o] = ob(id); out.push(`${k.party || "They"} ${k.party ? "is" : "are"} behind: "${o.what}" was due ${o.due}${o.amount ? ` (${money(o.amount)})` : ""}. Start with a friendly reminder; a notice of breach comes after.`); }
    for (const k of list) if (A.cureBy[k.id] && A.cureBy[k.id] < today && k.obligations.some(o => o.who === "them" && !o.done && o.due && o.due < today)) out.push(`${k.title || k.party}: the ${k.cureDays}-day time to fix in your notice ended ${A.cureBy[k.id]}. Check what the contract says happens next (ending it, a late fee, a demand, small claims).`);
    if (list.some(k => k.changes)) out.push("Changes agreed by email or phone are easier to prove when they're confirmed in writing by both sides.");
    out.push("Read the contract's own notice clause: it may say how notice must be sent (certified mail, email) and how long they have to fix things. Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[business, address, phone, email]`);
  const theirLate = (k, today) => k.obligations.filter(o => o.who === "them" && !o.done && o.due && o.due < today);
  function reminderHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const k = read(caseData).find(x => x.id === id); if (!k) return "";
    const late = theirLate(k, today);
    return p(longDate(today)) + p(`To: ${esc(k.party) || "[name]"}`) + p(`Re: ${esc(k.title) || "Our agreement"}${k.signedOn ? ` dated ${longDate(k.signedOn)}` : ""}`)
      + p(`I hope things are going well. I'm writing about ${late.length === 1 ? "an item" : "a few items"} under our agreement that I haven't seen yet:`)
      + `<ul>${late.map(o => `<li>${esc(o.what)}: due ${longDate(o.due)}${o.amount ? ` (${money(o.amount)})` : ""}</li>`).join("") || "<li>[what is late]</li>"}</ul>`
      + p(`Could you let me know by ${longDate(addDays(today, 7))} when I can expect ${late.length === 1 ? "it" : "them"}? If something has changed on your end, I'm glad to talk it through.`) + sign(name);
  }
  function breachNoticeHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const k = read(caseData).find(x => x.id === id); if (!k) return "";
    const late = theirLate(k, today), total = late.reduce((s, o) => s + o.amount, 0);
    return p(longDate(today)) + p(`To: ${esc(k.party) || "[name]"}`) + p(`<strong>Notice of breach</strong>: ${esc(k.title) || "our agreement"}${k.signedOn ? ` dated ${longDate(k.signedOn)}` : ""}`)
      + p("Under our agreement, these were due and have not been done:")
      + `<ul>${late.map(o => `<li>${esc(o.what)}: due ${longDate(o.due)}${o.amount ? ` (${money(o.amount)})` : ""}</li>`).join("") || "<li>[what is late, with the section of the agreement]</li>"}</ul>`
      + (total ? p(`Amount past due: ${money(total)}.`) : "")
      + p(`Please fix this within ${k.cureDays} days, by ${longDate(addDays(today, k.cureDays))}. If it isn't fixed by then, I will use the remedies the agreement and the law allow${k.exhibitUid ? "" : ""}.`)
      + p("[Check the agreement's notice section and send this the way it requires.]") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const list = read(caseData), A = analysis(caseData, { today }), out = [], base = { type: "deadline", kind: "contract", servedOn: "", method: "", count: 1, done: false };
    for (const k of list) {
      for (const o of k.obligations) if (!o.done && o.due && o.due >= today) out.push({ ...base, id: `ct-${o.id}`, title: `${o.who === "us" ? "We owe" : `${k.party || "They"} owe${k.party ? "s" : ""}`}: ${o.what.slice(0, 80)}`, due: o.due, rule: `Under ${k.title || "the agreement"}${k.party ? ` with ${k.party}` : ""}`, steps: [o.who === "us" ? "Do it, or ask for a written extension before the date." : "If it doesn't come, send a reminder."] });
      if (A.cureBy[k.id] && A.cureBy[k.id] >= today && theirLate(k, today).length) out.push({ ...base, id: `ct-cure-${k.id}`, title: `Time to fix ends: ${k.title || k.party}`, due: A.cureBy[k.id], servedOn: k.noticeOn, rule: `${k.cureDays} days after your notice of breach`, steps: ["Check whether they fixed it; if not, follow the agreement's remedies section."] });
    }
    return out;
  }

  return { SIDES, WHO, read, add, update, addObligation, updateObligation, remove, findObligations, analysis, warnings, reminderHtml, breachNoticeHtml, deadlineEntries, money };
});
