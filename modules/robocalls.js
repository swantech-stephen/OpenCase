// Robocalls and junk texts (#880). Someone getting prerecorded or autodialed calls or texts they didn't agree to,
// telemarketing calls while on the National Do Not Call Registry, or calls after asking to stop. The Telephone
// Consumer Protection Act (47 U.S.C. § 227) lets a person sue for $500 per violation, up to $1,500 if willful or
// knowing. Keeps a call log, flags the calls that may count, totals what the law allows, and drafts a stop letter,
// a demand letter and a small claims statement. Kept as:
//
//   caseData.robocalls = { caller, myNumber, cell (true/false), consent: none|gave|unsure, dncOn, stopOn, notes,
//     calls: [{ id, on, time, from, kind: call|text, voice: prerecorded|live|unknown, purpose: sales|debt|info|political|unknown, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.Robocalls) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Robocalls = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const TIME = /^\d{2}:\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd, 12)); if (x.getUTCDate() !== dd) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = d => `$${Number(d).toLocaleString("en-US")}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const truthy = v => v === true || v === "true" || v === "on";

  const CONSENT = { none: "I never gave them my number or agreed", gave: "I gave consent at some point", unsure: "Not sure" };
  const KIND = { call: "Call", text: "Text" };
  const VOICE = { prerecorded: "Prerecorded or robot voice", live: "Live person", unknown: "Not sure" };
  const PURPOSE = { sales: "Selling something", debt: "Collecting a debt", info: "Information (school, pharmacy, alert)", political: "Political or charity", unknown: "Not sure" };
  const PER = 500, WILLFUL = 1500;
  const TEXT = ["caller", "myNumber", "notes"];
  const DATES = ["dncOn", "stopOn"];

  function readCall(x) {
    return { id: str(x.id), on: ISO.test(str(x.on)) ? str(x.on) : "", time: TIME.test(str(x.time)) ? str(x.time) : "", from: str(x.from),
      kind: KIND[x.kind] ? x.kind : "call", voice: VOICE[x.voice] ? x.voice : "unknown", purpose: PURPOSE[x.purpose] ? x.purpose : "unknown", said: str(x.said) };
  }
  function read(caseData) {
    const t = caseData && caseData.robocalls && typeof caseData.robocalls === "object" ? caseData.robocalls : {};
    const out = { cell: t.cell !== false, consent: CONSENT[t.consent] ? t.consent : "",
      calls: (Array.isArray(t.calls) ? t.calls : []).filter(x => x && typeof x === "object" && ISO.test(str(x.on))).map(readCall)
        .sort((a, b) => (a.on + a.time).localeCompare(b.on + b.time)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.robocalls = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("consent" in f && str(f.consent) && !CONSENT[f.consent]) return { error: `consent is one of: ${Object.keys(CONSENT).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("consent" in f) t.consent = str(f.consent);
    if ("cell" in f) t.cell = truthy(f.cell);
    save(caseData, t);
    return { record: t };
  }

  function check(f) {
    if (!ISO.test(str(f.on))) return "on (the date) should be YYYY-MM-DD.";
    if (str(f.time) && !TIME.test(str(f.time))) return "time should be HH:MM (24-hour).";
    for (const [k, m] of [["kind", KIND], ["voice", VOICE], ["purpose", PURPOSE]]) if (str(f[k]) && !m[f[k]]) return `${k} is one of: ${Object.keys(m).join(", ")}.`;
    return "";
  }
  function addCall(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = readCall({ ...f, id: id(), from: str(f.from).slice(0, 40), said: str(f.said).slice(0, 2000) });
    t.calls.push(x);
    save(caseData, t);
    return { call: x };
  }
  function removeCall(caseData, cid) {
    const t = read(caseData), n = t.calls.length;
    t.calls = t.calls.filter(x => x.id !== cid);
    if (t.calls.length === n) return { error: `No call ${cid}.` };
    save(caseData, t);
    return { removed: cid };
  }

  // A call log pasted from a phone export or typed: one call per line with a date and a phone number.
  const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
  function parseLine(line) {
    const s = str(line); if (!s) return null;
    let on = "", m;
    if ((m = s.match(/(\d{4})-(\d{2})-(\d{2})/))) on = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/))) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; on = `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
    if (!on || isNaN(ms(on))) return null;
    const rest = s.replace(m[0], " "), p = rest.match(PHONE);
    if (!p) return null;
    let time = "";
    const tm = rest.replace(p[0], " ").match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
    if (tm) { let h = Number(tm[1]); if (tm[3]) { const pm = /p/i.test(tm[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; } if (h < 24) time = `${String(h).padStart(2, "0")}:${tm[2]}`; }
    const kind = /\b(sms|text|mms|message)\b/i.test(s) ? "text" : "call";
    const voice = /prerecord|robot|recorded|automated/i.test(s) ? "prerecorded" : /live|person|agent/i.test(s) ? "live" : "unknown";
    return { on, time, from: p[0].trim(), kind, voice };
  }
  function importLog(caseData, text) {
    const rows = String(text || "").split(/\r?\n/).map(parseLine).filter(Boolean);
    if (!rows.length) return { error: "No lines with both a date and a phone number." };
    const t = read(caseData), seen = new Set(t.calls.map(x => `${x.on} ${x.time} ${x.from.replace(/\D/g, "").slice(-10)}`));
    let added = 0;
    for (const r of rows) { const k = `${r.on} ${r.time} ${r.from.replace(/\D/g, "").slice(-10)}`; if (seen.has(k)) continue; seen.add(k); t.calls.push(readCall({ ...r, id: id() })); added++; }
    save(caseData, t);
    return { added, skipped: rows.length - added };
  }

  /** Each call with the reasons it may count: prerecorded (§ 227(b)), dnc (§ 227(c)), afterStop */
  function flagged(caseData) {
    const t = read(caseData), noConsent = t.consent === "none" || t.consent === "unsure" || !t.consent;
    const dncFrom = t.dncOn ? addDays(t.dncOn, 31) : "";
    const sales = t.calls.filter(x => dncFrom && x.on >= dncFrom && x.purpose === "sales");
    return t.calls.map(x => {
      const afterStop = !!t.stopOn && x.on > t.stopOn;
      const consentGone = noConsent || afterStop;
      const reasons = [];
      if (t.cell && consentGone && x.kind === "call" && x.voice === "prerecorded") reasons.push("prerecorded");
      if (t.cell && consentGone && x.kind === "text" && x.purpose === "sales") reasons.push("text");
      if (dncFrom && x.on >= dncFrom && x.purpose === "sales" && sales.filter(y => y.on > addYears(x.on, -1) && y.on <= addYears(x.on, 1)).length > 1) reasons.push("dnc");
      if (afterStop && x.purpose === "sales" && !reasons.includes("dnc")) reasons.push("internal-dnc");
      return { ...x, afterStop, reasons };
    });
  }

  function totals(caseData) {
    const f = flagged(caseData), counted = f.filter(x => x.reasons.length);
    const b = counted.filter(x => x.reasons.includes("prerecorded") || x.reasons.includes("text")).length;
    const c = counted.filter(x => x.reasons.includes("dnc") || x.reasons.includes("internal-dnc")).length;
    const violations = b + c;
    return { calls: f.length, counted: counted.length, b, c, violations, low: violations * PER, high: violations * WILLFUL, afterStop: f.filter(x => x.afterStop).length };
  }

  function dates(caseData, { today = todayIso() } = {}) {
    const f = flagged(caseData).filter(x => x.reasons.length);
    const live = f.map(x => addYears(x.on, 4)).filter(d => d >= today).sort();
    const gone = f.filter(x => addYears(x.on, 4) < today).length;
    return { nextExpires: live[0] || "", expired: gone, dncEffective: read(caseData).dncOn ? addDays(read(caseData).dncOn, 31) : "" };
  }

  const LABEL = { prerecorded: "Prerecorded call to a cell phone without consent (§ 227(b))", text: "Marketing text to a cell phone without consent (§ 227(b), if sent by an autodialer)", dnc: "Sales call to a number on the Do Not Call Registry, more than one in 12 months (§ 227(c))", "internal-dnc": "Sales call after asking to stop (47 C.F.R. § 64.1200(d))" };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = totals(caseData), d = dates(caseData, { today }), out = [];
    if (!t.calls.length) out.push("Log every call and text: date, time, the number it came from, whether it was a recording, and what was said. Screenshots of the call log and voicemails are good evidence; keep the voicemails.");
    if (!t.stopOn) out.push("Tell them to stop, in a way you can prove: say it on a call (note the date and name) and send it in writing. Calls after that can count as willful, which can triple the amount.");
    if (!t.dncOn) out.push("Register the number at donotcall.gov (free). It takes effect 31 days later; keep the confirmation email, which shows the date.");
    if (t.consent === "gave") out.push("If you gave consent, you can take it back any reasonable way (saying stop, replying STOP to a text, a letter). Calls after that can count.");
    if (t.calls.some(x => x.purpose === "debt")) out.push("Calls about a debt are also covered by the Fair Debt Collection Practices Act (calling after being told to stop, calling at bad times). See Debt collector letters.");
    if (t.calls.some(x => x.kind === "text")) out.push("Texts count as calls under the TCPA only if sent by an autodialer, which courts read narrowly since Facebook v. Duguid (2021). Prerecorded voice calls and Do Not Call claims don't need an autodialer.");
    if (s.violations) out.push(`${s.counted} of ${s.calls} logged calls may count: ${s.violations} possible violation${s.violations === 1 ? "" : "s"}. The law allows ${money(PER)} each (${money(s.low)}), up to ${money(WILLFUL)} each if willful or knowing (${money(s.high)}). That's what the statute allows, not what a court will award.`);
    if (!t.caller) out.push("Find out who is calling: ask on a live call for the company name and phone number (telemarketers must tell you), look up the number, or ask the phone company. You need a company to sue.");
    if (d.nextExpires) out.push(`The time to sue over each call is four years from that call. The next one runs out ${d.nextExpires}.`);
    if (d.expired) out.push(`${d.expired} logged call${d.expired === 1 ? " is" : "s are"} more than four years old.`);
    out.push("Many people send a demand letter first and then file in small claims court, which takes TCPA claims in most states up to its dollar limit. Report the calls to the FTC (reportfraud.ftc.gov) and the FCC as well. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address, phone and email]`);
  const td = s => `<td style="border: 1px solid #000; padding: 4px;">${s}</td>`;
  function logTable(caseData) {
    const f = flagged(caseData).filter(x => x.reasons.length);
    if (!f.length) return p("[List each call: date, time, number, and why it counts.]");
    return `<table style="border-collapse: collapse; width: 100%; margin: 0 0 12pt;"><thead><tr>${["Date", "Time", "From", "Type", "Why it counts"].map(h => `<th style="border: 1px solid #000; padding: 4px; text-align: left;">${h}</th>`).join("")}</tr></thead><tbody>${f.map(x => `<tr>${td(esc(x.on))}${td(esc(x.time))}${td(esc(x.from))}${td(esc(x.kind === "text" ? "Text" : VOICE[x.voice]))}${td(esc(x.reasons.map(r => LABEL[r]).join("; ")))}</tr>`).join("")}</tbody></table>`;
  }

  function stopHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.caller || "[Company]")}<br>[Address]`) +
      p(`<strong>Re: Stop calling and texting ${esc(t.myNumber || "[my number]")}</strong>`) +
      p(`I do not consent to any calls or texts from you, or from anyone calling for you, to ${esc(t.myNumber || "[my number]")}. If I ever gave consent, I take it back now.`) +
      p("Put this number on your internal do-not-call list (47 C.F.R. § 64.1200(d)) and send me a copy of your do-not-call policy. I am keeping a record of every call.") + sign(name);
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), s = totals(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.caller || "[Company]")}<br>[Address]`) +
      p(`<strong>Re: Demand for payment under the Telephone Consumer Protection Act, 47 U.S.C. § 227</strong>`) +
      p(`You or someone acting for you called or texted my ${t.cell ? "cell phone" : "phone"}, ${esc(t.myNumber || "[number]")}, ${s.calls} time${s.calls === 1 ? "" : "s"}${t.consent === "none" ? " without my consent" : ""}${t.dncOn ? `, although the number has been on the National Do Not Call Registry since ${esc(longDate(t.dncOn))}` : ""}${t.stopOn ? `, including ${s.afterStop} time${s.afterStop === 1 ? "" : "s"} after I told you to stop on ${esc(longDate(t.stopOn))}` : ""}.`) +
      p("The calls that violate the Act:") + logTable(caseData) +
      p(`The Act allows $500 for each violation, and up to $1,500 for each willful or knowing violation (47 U.S.C. § 227(b)(3), (c)(5)). For the ${s.violations} violation${s.violations === 1 ? "" : "s"} above, that is ${money(s.low)} to ${money(s.high)}.`) +
      p(`I will settle this claim for ${money(s.violations > 0 ? s.low : 0)} [or the amount you choose] if paid within 30 days, and you stop calling. If not, I will file suit.`) + sign(name);
  }

  function smallClaimsHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData);
    return p("<strong>Statement of claim: Telephone Consumer Protection Act</strong>") +
      p(`${esc(name || "[Plaintiff]")} v. ${esc(t.caller || "[Defendant]")}`) +
      p(`1. Defendant made or caused ${s.calls} call${s.calls === 1 ? "" : "s"} or text${s.calls === 1 ? "" : "s"} to plaintiff's ${t.cell ? "cell phone" : "phone"} number ${esc(t.myNumber || "[number]")}.`) +
      p(`2. ${t.consent === "none" ? "Plaintiff never gave defendant consent to call." : "[Say whether you ever gave consent, and whether you took it back.]"}${t.dncOn ? ` The number has been registered on the National Do Not Call Registry since ${esc(longDate(t.dncOn))}.` : ""}${t.stopOn ? ` Plaintiff told defendant to stop on ${esc(longDate(t.stopOn))}.` : ""}`) +
      p("3. The calls that violate 47 U.S.C. § 227:") + logTable(caseData) +
      p(`4. Plaintiff asks for statutory damages of ${money(s.low)} (${s.violations} × $500), or up to ${money(s.high)} if the court finds the violations willful or knowing, plus court costs.`) +
      p("Attach: the call log, screenshots, voicemails, the Do Not Call confirmation and the stop letter.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const d = dates(caseData, { today });
    return d.nextExpires ? [{ id: "rbc-limit", type: "filing", kind: "robocalls", title: "Time to sue over the oldest logged robocall runs out", due: d.nextExpires, rule: "Four years from each call (28 U.S.C. § 1658)", steps: [], servedOn: "", method: "", count: 1, done: false }] : [];
  }

  return { CONSENT, KIND, VOICE, PURPOSE, LABEL, PER, WILLFUL, read, set, addCall, removeCall, parseLine, importLog, flagged, totals, dates, warnings, stopHtml, demandHtml, smallClaimsHtml, deadlineEntries, money };
});
