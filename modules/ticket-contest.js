// Parking or traffic ticket contest (#1031): parking, camera and minor traffic tickets can usually be contested by
// mail, online or at a hearing, but the windows are short and late fees, boots and registration holds follow. Keeps
// each ticket T1.. (number, kind, agency, date, place, violation, amount, due date, the contest deadline printed on it,
// the defenses that fit, the date the car was sold or stolen, the stage, contest, hearing and decision dates and the
// result) and documents (exhibits). Flags a contest window closing or passed, a late fee coming, a ticket for a car
// no longer owned, no defense chosen, a hearing date and the appeal window after a loss. Drafts a written contest, a
// hearing request and an appeal.
//
//   caseData.ticketContest = { tickets: [{ id, number, kind, agency, issuedOn, place, violation, amount, dueOn,
//     contestBy, defenses: [key], soldOn, stage, contestedOn, hearingOn, decidedOn, result }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.TicketContest) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TicketContest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { parking: "Parking", camera: "Red light or speed camera", traffic: "Traffic (officer)" };
  const DEFENSES = { signs: "Signs missing, unclear or blocked", meter: "Meter or pay station broken", sold: "Car sold or stolen before the ticket",
    plate: "Wrong plate, make or color on the ticket", permit: "Valid permit or payment displayed", emergency: "Medical or other emergency",
    camera: "Camera photo unclear or not my car or driver", other: "Other" };
  const STAGES = { unpaid: "Not paid or contested", contested: "Contested in writing", hearing: "Hearing requested", appeal: "Appealed", paid: "Paid", closed: "Closed" };
  const RESULTS = { "": "No decision", dismissed: "Dismissed", reduced: "Reduced", upheld: "Upheld" };
  // Typical windows when the ticket doesn't print its own: contest about 21 days from the ticket, appeal about 30 days from a decision.
  const CONTEST_DAYS = 21, APPEAL_DAYS = 30, NEAR = 7;
  const TAG = "ticket";
  const DATES = ["issuedOn", "dueOn", "contestBy", "soldOn", "contestedOn", "hearingOn", "decidedOn"];
  const TEXT = ["number", "agency", "place", "violation"];

  function read(caseData) {
    const t = caseData && caseData.ticketContest && typeof caseData.ticketContest === "object" ? caseData.ticketContest : {};
    return { tickets: (Array.isArray(t.tickets) ? t.tickets : []).filter(x => x && x.id).map(x => {
      const o = { id: str(x.id), kind: KINDS[x.kind] ? x.kind : "parking", amount: stored(x.amount), defenses: [...new Set((Array.isArray(x.defenses) ? x.defenses : []).filter(d => DEFENSES[d]))],
        stage: STAGES[x.stage] ? x.stage : "unpaid", result: RESULTS[x.result] ? x.result : "" };
      for (const k of TEXT) o[k] = str(x[k]);
      for (const k of DATES) o[k] = date(x[k]);
      return o;
    }), docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.ticketContest = t; return t; };

  function check(f) {
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    for (const [k, map] of [["kind", KINDS], ["stage", STAGES], ["result", RESULTS]]) if (k in f && str(f[k]) && !(str(f[k]) in map)) return `${k} is one of ${Object.keys(map).filter(Boolean).join(", ")}.`;
    if ("defenses" in f) for (const d of [].concat(f.defenses || [])) if (!DEFENSES[d]) return `defenses are from ${Object.keys(DEFENSES).join(", ")}.`;
    return "";
  }
  function apply(x, f) {
    for (const k of [...TEXT, ...DATES]) if (k in f) x[k] = str(f[k]);
    if ("kind" in f) x.kind = str(f.kind) || "parking";
    if ("stage" in f) x.stage = str(f.stage) || "unpaid";
    if ("result" in f) x.result = str(f.result);
    if ("amount" in f) x.amount = dollars(f.amount);
    if ("defenses" in f) x.defenses = [...new Set([].concat(f.defenses || []))];
    if ("defense" in f && DEFENSES[f.defense]) x.defenses = f.on === false ? x.defenses.filter(d => d !== f.defense) : [...new Set([...x.defenses, f.defense])];
    if (x.contestedOn && x.stage === "unpaid") x.stage = "contested";
  }
  function addTicket(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!str(f.number) && !str(f.issuedOn)) return { error: "Enter the ticket number or the date it was written." };
    const t = read(caseData), x = { id: `T${t.tickets.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, kind: "parking", amount: 0, defenses: [], stage: "unpaid", result: "" };
    for (const k of [...TEXT, ...DATES]) x[k] = "";
    apply(x, f); t.tickets.push(x); save(caseData, t); return { item: x };
  }
  function updateTicket(caseData, id, f = {}) {
    if ("defense" in f && !DEFENSES[f.defense]) return { error: `defense is one of ${Object.keys(DEFENSES).join(", ")}.` };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.tickets.find(y => y.id === id);
    if (!x) return { error: `No ticket ${id}.` };
    apply(x, f); save(caseData, t); return { item: x };
  }
  function removeTicket(caseData, id) {
    const t = read(caseData), n = t.tickets.length;
    t.tickets = t.tickets.filter(y => y.id !== id);
    if (t.tickets.length === n) return { error: `No ticket ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.tickets.map(x => {
      const contestBy = x.contestBy || (x.issuedOn ? addDays(x.issuedOn, CONTEST_DAYS) : ""), open = x.stage === "unpaid";
      const appealBy = x.result === "upheld" && x.decidedOn && x.stage !== "appeal" && x.stage !== "paid" && x.stage !== "closed" ? addDays(x.decidedOn, APPEAL_DAYS) : "";
      return { id: x.id, contestBy, guessed: !x.contestBy && !!contestBy, near: open && !!contestBy && today <= contestBy && addDays(today, NEAR) >= contestBy,
        missed: open && !!contestBy && today > contestBy, late: open && !!x.dueOn && today > x.dueOn, notMine: !!x.soldOn && !!x.issuedOn && x.issuedOn > x.soldOn,
        noDefense: open && !x.defenses.length, hearing: x.hearingOn && today <= x.hearingOn ? x.hearingOn : "", appealBy, appealNear: !!appealBy && today <= appealBy };
    });
    return { rows, open: rows.filter(r => t.tickets.find(x => x.id === r.id).stage === "unpaid").map(r => r.id), owed: t.tickets.filter(x => !["paid", "closed"].includes(x.stage) && x.result !== "dismissed").reduce((s, x) => s + x.amount, 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    const ids = k => A.rows.filter(r => r[k]).map(r => r.id);
    if (!t.tickets.length) out.push("Add each ticket with its number, the date it was written and the amount. The deadline to contest is usually printed on it.");
    if (ids("missed").length) out.push(`${ids("missed").join(", ")}: the window to contest has passed. Some places still accept a late contest for good cause; ask the agency right away.`);
    for (const r of A.rows.filter(r => r.near)) out.push(`${r.id}: contest by ${longDate(r.contestBy)}${r.guessed ? ` (about ${CONTEST_DAYS} days from the ticket; check the ticket for the real date)` : ""}.`);
    if (ids("late").length) out.push(`${ids("late").join(", ")}: past the due date. Late fees, a boot or a registration hold can follow; contesting may pause them, so ask.`);
    if (ids("notMine").length) out.push(`${ids("notMine").join(", ")}: written after the car was sold or stolen. Send the bill of sale, title transfer or police report with the contest.`);
    if (ids("noDefense").length) out.push(`${ids("noDefense").join(", ")}: pick the reasons that fit and add photos (signs, meter, where the car was), receipts or permits as documents.`);
    for (const r of A.rows.filter(r => r.hearing)) out.push(`${r.id}: hearing on ${longDate(r.hearing)}. Bring the ticket, photos, any receipts or permits, and copies for the hearing officer.`);
    for (const r of A.rows.filter(r => r.appealNear)) out.push(`${r.id}: upheld. An appeal is usually due within about ${APPEAL_DAYS} days of the decision (${longDate(r.appealBy)}); check the decision notice.`);
    out.push("Paying a ticket usually ends the right to contest it. Many places let you contest by mail or online.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email, plate number]")}`);
  const pick = (t, id) => (id ? t.tickets.filter(x => x.id === id) : t.tickets.filter(x => !["paid", "closed"].includes(x.stage)));
  const line = x => `Ticket ${esc(x.number) || "[number]"}${x.issuedOn ? `, written ${longDate(x.issuedOn)}` : ""}${x.place ? ` at ${esc(x.place)}` : ""}${x.violation ? ` for ${esc(x.violation)}` : ""}${x.amount ? ` (${money(x.amount)})` : ""}`;
  const reasons = x => x.defenses.length ? ul(x.defenses.map(d => esc(DEFENSES[d]) + (d === "sold" && x.soldOn ? `: the car was ${"sold or stolen"} on ${longDate(x.soldOn)}` : ""))) : p("[why the ticket should be dismissed]");
  const to = list => esc(list[0]?.agency) || "[agency], parking or traffic violations";

  function contestHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, id);
    return p(longDate(today)) + p(`To: ${to(list)}`) + p("Re: Written contest")
      + list.map(x => p(line(x)) + p("I contest this ticket because:") + reasons(x)).join("")
      + p("The enclosed photos and documents support this. Please dismiss the ticket and send me the decision in writing.") + sign(name);
  }
  function hearingHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, id);
    return p(longDate(today)) + p(`To: ${to(list)}`) + p("Re: Request for a hearing") + ul(list.length ? list.map(line) : ["[ticket]"])
      + p("I request a hearing to contest the ticket(s) above. Please send me the date, time and place, and any interpreter or accessibility forms. Please hold late fees while it is pending.") + sign(name);
  }
  function appealHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, id).filter(x => !id ? x.result === "upheld" : true);
    return p(longDate(today)) + p(`To: ${to(list)}, appeals`) + p("Re: Appeal of a decision")
      + list.map(x => p(`${line(x)}${x.decidedOn ? `; decided ${longDate(x.decidedOn)}` : ""}.`) + p("The decision should be reversed because:") + reasons(x)).join("")
      + p("Please tell me if there is a fee or a form for this appeal, and hold collection while it is pending.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    for (const x of t.tickets) {
      const r = A.rows.find(y => y.id === x.id), d = (s, title, due, rule, steps, servedOn) => out.push({ id: `tkt-${x.id}-${s}`, type: "deadline", kind: "ticket-contest", title, due, rule, steps, servedOn, method: "", count: 1, done: false });
      if (x.stage === "unpaid" && r.contestBy) d("contest", `Contest ticket ${x.number || x.id}`, r.contestBy, r.guessed ? `About ${CONTEST_DAYS} days from the ticket (check the ticket)` : "Printed on the ticket", ["Send the written contest with photos, or pay."], x.issuedOn);
      if (r.hearing) d("hearing", `Ticket hearing: ${x.number || x.id}`, r.hearing, "Hearing date", ["Bring the ticket, photos, receipts and copies."], x.contestedOn || x.issuedOn);
      if (r.appealBy) d("appeal", `Appeal ticket ${x.number || x.id}`, r.appealBy, `About ${APPEAL_DAYS} days from the decision (check the notice)`, ["File the appeal or pay."], x.decidedOn);
    }
    return out;
  }

  return { KINDS, DEFENSES, STAGES, RESULTS, TAG, read, addTicket, updateTicket, removeTicket, attachDocs, analysis, warnings, contestHtml, hearingHtml, appealHtml, deadlineEntries, money };
});
