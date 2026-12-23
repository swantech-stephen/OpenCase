// Roommate or co-tenant dispute (#1010): roommates split rent, utilities and a deposit; one leaves early, stops paying,
// keeps the deposit refund or damages things. Keeps the place, each roommate P1.. (share, on the lease, move dates),
// each cost C1.. (rent, utility, internet, damage or other; who paid; split by shares or charged to one person),
// payments between roommates Y1.. (Venmo, Zelle, cash), the deposit and who got the refund, documents (exhibits), and
// works out what each roommate owes. "me" is the user. Drafts a demand for the balance, a roommate agreement and a
// notice to the landlord that a roommate is leaving.
//
//   caseData.roommateDispute = { address, landlord, myName, deposit, depositBack, depositTo, demandOn, replyDays,
//     people: [{ id, name, share, onLease, inOn, outOn }], costs: [{ id, month, kind, what, amount, paidBy, chargeTo }],
//     payments: [{ id, date, from, to, amount, note }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.RoommateDispute) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RoommateDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;

  const KINDS = { rent: "Rent", utility: "Utility", internet: "Internet", damage: "Damage or cleaning", other: "Other shared cost" };
  const ME = "me";
  const TEXT = ["address", "landlord", "myName"];
  const TAG = "roommate-dispute";

  function read(caseData) {
    const t = caseData && caseData.roommateDispute && typeof caseData.roommateDispute === "object" ? caseData.roommateDispute : {};
    const people = (Array.isArray(t.people) ? t.people : []).filter(x => x && x.id).map(x => ({ id: str(x.id), name: str(x.name), share: Number.isInteger(x.share) && x.share >= 0 && x.share <= 100 ? x.share : 0, onLease: x.onLease !== false, inOn: date(x.inOn), outOn: date(x.outOn) }));
    const who = v => (v === ME || people.some(p => p.id === v) ? v : "");
    const out = { deposit: stored(t.deposit), depositBack: stored(t.depositBack), depositTo: who(t.depositTo), demandOn: date(t.demandOn), replyDays: Number.isInteger(t.replyDays) && t.replyDays > 0 ? t.replyDays : 14, people,
      costs: (Array.isArray(t.costs) ? t.costs : []).filter(x => x && x.id).map(x => ({ id: str(x.id), month: MONTH.test(str(x.month)) ? str(x.month) : "", kind: KINDS[x.kind] ? x.kind : "other", what: str(x.what), amount: stored(x.amount), paidBy: who(x.paidBy) || ME, chargeTo: who(x.chargeTo) }))
        .sort((a, b) => (a.month || "9999").localeCompare(b.month || "9999") || a.id.localeCompare(b.id, undefined, { numeric: true })),
      payments: (Array.isArray(t.payments) ? t.payments : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), from: who(x.from), to: who(x.to), amount: stored(x.amount), note: str(x.note) }))
        .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999")),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.roommateDispute = t; return t; };
  const myShare = t => Math.max(0, 100 - t.people.reduce((s, p) => s + p.share, 0));
  const shareOf = (t, id) => (id === ME ? myShare(t) : (t.people.find(p => p.id === id) || {}).share || 0);
  const nameOf = (t, id) => (id === ME ? t.myName || "You" : (t.people.find(p => p.id === id) || {}).name || id);
  const isWho = (t, v) => v === ME || t.people.some(p => p.id === v);

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("demandOn" in f && str(f.demandOn) && !ISO.test(str(f.demandOn))) return { error: "demandOn should be YYYY-MM-DD." };
    if ("depositTo" in f && str(f.depositTo) && !isWho(t, str(f.depositTo))) return { error: "depositTo is me or a roommate id like P1." };
    if ("replyDays" in f) { const n = Number(str(f.replyDays) || 14); if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "replyDays is a whole number of days." }; t.replyDays = n; }
    for (const k of TEXT) if (k in f) t[k] = str(f[k]);
    for (const k of ["deposit", "depositBack"]) if (k in f) t[k] = dollars(f[k]);
    if ("depositTo" in f) t.depositTo = str(f.depositTo);
    if ("demandOn" in f) t.demandOn = str(f.demandOn);
    return { record: save(caseData, t) };
  }

  function addPerson(caseData, f = {}) {
    if (!str(f.name)) return { error: "Enter the roommate's name." };
    const t = read(caseData), x = { id: nextId(t.people, "P"), name: "", share: 0, onLease: true, inOn: "", outOn: "" };
    const r = applyPerson(t, x, f); if (r) return { error: r };
    t.people.push(x); save(caseData, t); return { item: x };
  }
  function applyPerson(t, x, f) {
    for (const k of ["inOn", "outOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("share" in f) { const n = Number(str(f.share).replace("%", "") || 0); if (!Number.isInteger(n) || n < 0 || n > 100) return "share is a whole percent from 0 to 100."; const others = t.people.filter(p => p.id !== x.id).reduce((s, p) => s + p.share, 0); if (others + n > 100) return `Shares add up to more than 100 percent (others already have ${others}).`; x.share = n; }
    if ("name" in f) x.name = str(f.name);
    if ("onLease" in f) x.onLease = !(f.onLease === false || f.onLease === "no" || f.onLease === "false");
    for (const k of ["inOn", "outOn"]) if (k in f) x[k] = str(f[k]);
    return "";
  }
  function updatePerson(caseData, id, f = {}) {
    const t = read(caseData), x = t.people.find(p => p.id === id); if (!x) return { error: `No roommate ${id}.` };
    const r = applyPerson(t, x, f); if (r) return { error: r };
    save(caseData, t); return { item: x };
  }

  function addCost(caseData, f = {}) {
    const t = read(caseData);
    if (str(f.month) && !MONTH.test(str(f.month))) return { error: "month should be YYYY-MM." };
    if ("kind" in f && str(f.kind) && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if (!dollars(f.amount)) return { error: "Enter the amount." };
    if (str(f.paidBy) && !isWho(t, str(f.paidBy))) return { error: "paidBy is me or a roommate id like P1." };
    if (str(f.chargeTo) && !isWho(t, str(f.chargeTo))) return { error: "chargeTo is empty (split by shares), me or a roommate id." };
    const x = { id: nextId(t.costs, "C"), month: str(f.month), kind: str(f.kind) || "rent", what: str(f.what), amount: dollars(f.amount), paidBy: str(f.paidBy) || ME, chargeTo: str(f.chargeTo) };
    t.costs.push(x); save(caseData, t); return { item: x };
  }
  function addPayment(caseData, f = {}) {
    const t = read(caseData);
    if (str(f.date) && !ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (!isWho(t, str(f.from)) || !isWho(t, str(f.to)) || str(f.from) === str(f.to)) return { error: "from and to are two different people: me or a roommate id like P1." };
    if (!dollars(f.amount)) return { error: "Enter the amount." };
    const x = { id: nextId(t.payments, "Y"), date: str(f.date), from: str(f.from), to: str(f.to), amount: dollars(f.amount), note: str(f.note) };
    t.payments.push(x); save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), key = { P: "people", C: "costs", Y: "payments" }[String(id)[0]];
    if (!key || !t[key].some(x => x.id === id)) return { error: `No item ${id}.` };
    if (key === "people" && (t.costs.some(c => c.paidBy === id || c.chargeTo === id) || t.payments.some(y => y.from === id || y.to === id))) return { error: `${id} has costs or payments; remove those first.` };
    t[key] = t[key].filter(x => x.id !== id); save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** Each person's share of costs, what they paid, and the net (positive: others owe them) */
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), ids = [ME, ...t.people.map(p => p.id)];
    const row = Object.fromEntries(ids.map(id => [id, { id, name: nameOf(t, id), share: shareOf(t, id), owes: 0, paid: 0, net: 0 }]));
    const charge = (amount, paidBy, chargeTo) => {
      row[paidBy].paid += amount;
      if (chargeTo) row[chargeTo].owes += amount;
      else for (const id of ids) row[id].owes += amount * row[id].share / 100;
    };
    for (const c of t.costs) charge(c.amount, c.paidBy, c.chargeTo);
    if (t.depositBack && t.depositTo) charge(-t.depositBack, t.depositTo, "");
    for (const y of t.payments) { row[y.from].paid += y.amount; row[y.to].paid -= y.amount; }
    for (const id of ids) { row[id].owes = Math.round(row[id].owes); row[id].net = Math.round(row[id].paid - row[id].owes); }
    const rows = ids.map(id => row[id]);
    const owing = rows.filter(r => r.id !== ME && r.net < 0).map(r => ({ id: r.id, amount: -r.net }));
    const unshared = t.people.length > 0 && t.people.every(x => x.share === 0);
    return { rows, me: row[ME], owing, total: t.costs.reduce((s, c) => s + c.amount, 0), unshared,
      replyBy: t.demandOn ? addDays(t.demandOn, t.replyDays) : "", overdue: !!t.demandOn && today > addDays(t.demandOn, t.replyDays) && owing.length > 0,
      depositOneSided: !!(t.depositBack && t.depositTo && t.depositTo !== ME && myShare(t) > 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.people.length) out.push("Add each roommate with their share of the rent and bills (in percent); your share is what's left.");
    if (A.unshared) out.push("Every roommate's share is 0 percent, so you carry all costs. Enter the agreed shares.");
    if (A.owing.length) out.push(`By these numbers ${A.owing.map(o => `${nameOf(t, o.id)} owes ${money(o.amount)}`).join("; ")}. Keep the receipts and payment-app screenshots that back each cost.`);
    if (A.depositOneSided) out.push(`The deposit refund (${money(t.depositBack)}) went to ${nameOf(t, t.depositTo)}; your share of it is counted in the balance.`);
    const gone = t.people.filter(p => p.outOn && p.onLease);
    if (gone.length) out.push(`${gone.map(p => p.name).join(", ")} moved out but ${gone.length === 1 ? "is" : "are"} still on the lease. Everyone on the lease is usually responsible to the landlord for the full rent; tell the landlord in writing and ask about a lease change.`);
    const offLease = t.people.filter(p => !p.onLease);
    if (offLease.length) out.push(`${offLease.map(p => p.name).join(", ")} ${offLease.length === 1 ? "isn't" : "aren't"} on the lease, so the landlord can look only to the people on it; a written roommate agreement helps you collect their share.`);
    if (A.overdue) out.push(`Your demand was due for a reply by ${A.replyBy}. Small claims court is the usual next step for a roommate balance; see Small claims.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (t, name) => p(`${esc(name || t.myName) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  function demandHtml(caseData, { to = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), o = A.owing.find(x => x.id === to) || A.owing[0], who = o ? nameOf(t, o.id) : "[roommate]";
    const mine = o ? t.costs.filter(c => c.chargeTo === o.id || !c.chargeTo) : [];
    return p(longDate(today)) + p(`To: ${esc(who)}`) + p(`Re: Your share of costs at ${esc(t.address) || "[address]"}`)
      + p(`We agreed to split rent and bills${o ? ` (your share ${shareOf(t, o.id)} percent)` : ""}. By my records you owe <strong>${o ? money(o.amount) : "[amount]"}</strong>, after counting what you paid and any payments between us. The costs:`)
      + ul(mine.length ? mine.map(c => `${esc(c.month) || ""} ${esc(KINDS[c.kind])}${c.what ? `, ${esc(c.what)}` : ""}: ${money(c.amount)}, paid by ${esc(nameOf(t, c.paidBy))}${c.chargeTo ? ` (charged to ${esc(nameOf(t, c.chargeTo))})` : ""}`) : ["[cost, amount, who paid]"])
      + p(`Please pay within ${t.replyDays} days. If we can't settle it, I will file in small claims court.`) + sign(t, name);
  }
  function agreementHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), all = [ME, ...t.people.map(x => x.id)];
    return p(`<strong>Roommate agreement: ${esc(t.address) || "[address]"}</strong>`) + p(`Date: ${longDate(today)}`)
      + p("Shares of rent, utilities and other shared costs:") + ul(all.map(id => `${esc(nameOf(t, id))}: ${shareOf(t, id)} percent`))
      + p(`Deposit${t.deposit ? ` of ${money(t.deposit)}` : ""}: paid and refunded by the same shares, less damage caused by one person.`)
      + p("Each person pays their share by the rent due date. Whoever pays a shared bill posts the bill and is repaid within 7 days. Damage one person causes is theirs. Anyone moving out gives 30 days' written notice and stays responsible for their share until a replacement the others accept moves in or the lease ends.")
      + all.map(id => p(`${esc(nameOf(t, id))} ____________________ Date ________`)).join("");
  }
  function landlordHtml(caseData, { person = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), x = t.people.find(y => y.id === person) || t.people.find(y => y.outOn) || null;
    return p(longDate(today)) + p(`To: ${esc(t.landlord) || "[landlord]"}`) + p(`Re: Roommate leaving, ${esc(t.address) || "[address]"}`)
      + p(`I am writing to tell you that ${esc(x ? x.name : "[roommate]")} ${x && x.outOn ? `moved out on ${longDate(x.outOn)}` : "is moving out"}.${x && x.onLease ? " They are on the lease." : ""} I want to keep renting the unit.`)
      + p("Please tell me in writing how you want to handle the lease (removing them, adding a replacement, or keeping it as is) and how their part of the deposit will be treated. Please send notices about the unit to me.") + sign(t, name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.replyBy && A.owing.length) out.push({ id: "rmd-demand", type: "deadline", kind: "roommate-dispute", title: "Roommate payment due (your demand)", due: A.replyBy, rule: `${t.replyDays} days after the demand`, steps: ["If not paid, consider small claims."], servedOn: t.demandOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, ME, TAG, read, set, addPerson, updatePerson, addCost, addPayment, remove, attachDocs, analysis, warnings, demandHtml, agreementHtml, landlordHtml, deadlineEntries, money, nameOf: (caseData, id) => nameOf(read(caseData), id) };
});
