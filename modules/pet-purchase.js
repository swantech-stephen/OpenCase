// Sick pet from a breeder or store (#1041): about twenty states have pet purchase protection laws that let a buyer
// recover the price, get a replacement or be paid vet costs when a vet finds an illness within a short time (often
// 14 days) or a congenital or hereditary defect within a longer one (often a year), usually with the vet's written
// certification and notice to the seller within a few days of it. Keeps the seller (breeder, store, online), the
// pet, the purchase (date, price, papers promised and received), the state's windows the user enters, vet visits
// V1.. (date, diagnosis, congenital, cost, certified), contacts and documents (exhibits). Flags a vet finding inside
// or outside the window, a missing certification, papers not delivered and the total vet costs. Drafts a demand to
// the seller, a complaint to the state agency and a small claims outline.
//
//   caseData.petPurchase = { seller, sellerKind, pet, boughtOn, price, papersPromised, papersReceived, illnessDays,
//     congenitalDays, noticeDays, notifiedOn, visits: [{ id, date, diagnosis, congenital, cost, certified }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.PetPurchase) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PetPurchase = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };

  const SELLERS = { breeder: "Breeder", store: "Pet store", online: "Online seller", rescue: "Rescue or shelter" };
  const TAG = "pet-purchase";
  const DEFAULTS = { illnessDays: 14, congenitalDays: 365 };

  function read(caseData) {
    const p = caseData && caseData.petPurchase && typeof caseData.petPurchase === "object" ? caseData.petPurchase : {};
    return { seller: str(p.seller), sellerKind: SELLERS[p.sellerKind] ? p.sellerKind : "breeder", pet: str(p.pet), boughtOn: date(p.boughtOn), price: stored(p.price),
      papersPromised: p.papersPromised === true, papersReceived: p.papersReceived === true, illnessDays: whole(p.illnessDays), congenitalDays: whole(p.congenitalDays),
      noticeDays: whole(p.noticeDays), notifiedOn: date(p.notifiedOn),
      visits: (Array.isArray(p.visits) ? p.visits : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), diagnosis: str(x.diagnosis), congenital: x.congenital === true, cost: stored(x.cost), certified: x.certified === true })),
      docs: uids(p.docs) };
  }
  const save = (caseData, p) => { caseData.petPurchase = p; return p; };

  function set(caseData, f = {}) {
    const p = read(caseData);
    for (const k of ["boughtOn", "notifiedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("sellerKind" in f && str(f.sellerKind) && !SELLERS[f.sellerKind]) return { error: `sellerKind is one of ${Object.keys(SELLERS).join(", ")}.` };
    for (const k of ["seller", "pet", "boughtOn", "notifiedOn"]) if (k in f) p[k] = str(f[k]);
    if ("sellerKind" in f) p.sellerKind = str(f.sellerKind) || "breeder";
    if ("price" in f) p.price = dollars(f.price);
    for (const k of ["papersPromised", "papersReceived"]) if (k in f) p[k] = yes(f[k]);
    for (const k of ["illnessDays", "congenitalDays", "noticeDays"]) if (k in f) p[k] = whole(f[k]);
    return { record: save(caseData, p) };
  }
  function addVisit(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (!str(f.diagnosis)) return { error: "diagnosis is required." };
    const p = read(caseData), x = { id: `V${p.visits.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, date: str(f.date), diagnosis: str(f.diagnosis), congenital: yes(f.congenital), cost: dollars(f.cost), certified: yes(f.certified) };
    p.visits.push(x); save(caseData, p); return { item: x };
  }
  function updateVisit(caseData, id, f = {}) {
    const p = read(caseData), x = p.visits.find(y => y.id === id);
    if (!x) return { error: `No visit ${id}.` };
    for (const k of ["congenital", "certified"]) if (k in f) x[k] = yes(f[k]);
    if ("diagnosis" in f && str(f.diagnosis)) x.diagnosis = str(f.diagnosis);
    if ("cost" in f) x.cost = dollars(f.cost);
    save(caseData, p); return { item: x };
  }
  function removeVisit(caseData, id) {
    const p = read(caseData), n = p.visits.length;
    p.visits = p.visits.filter(y => y.id !== id);
    if (p.visits.length === n) return { error: `No visit ${id}.` };
    save(caseData, p); return { ok: true };
  }
  function attachDocs(caseData, list) { const p = read(caseData); p.docs = uids([...p.docs, ...(list || [])]); save(caseData, p); return p.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const p = read(caseData), illnessDays = p.illnessDays || DEFAULTS.illnessDays, congenitalDays = p.congenitalDays || DEFAULTS.congenitalDays;
    const visits = p.visits.map(v => { const after = p.boughtOn && v.date ? days(p.boughtOn, v.date) : null; const limit = v.congenital ? congenitalDays : illnessDays;
      return { ...v, after, inWindow: after != null && after >= 0 && after <= limit }; });
    const first = visits.filter(v => v.certified && v.inWindow).map(v => v.date).sort()[0] || "";
    const noticeBy = first && p.noticeDays && !p.notifiedOn ? addDays(first, p.noticeDays) : "";
    return { illnessDays, congenitalDays, illnessEnds: p.boughtOn ? addDays(p.boughtOn, illnessDays) : "", congenitalEnds: p.boughtOn ? addDays(p.boughtOn, congenitalDays) : "",
      visits, qualifying: visits.filter(v => v.inWindow).length, uncertified: visits.filter(v => v.inWindow && !v.certified).length, outside: visits.filter(v => v.after != null && !v.inWindow).length,
      vetTotal: p.visits.reduce((s, v) => s + v.cost, 0), papersMissing: p.papersPromised && !p.papersReceived, noticeBy, noticeLate: !!noticeBy && today > noticeBy, usedDefaults: !p.illnessDays || !p.congenitalDays };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const p = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!p.seller || !p.boughtOn) out.push("Enter the seller and the date you got the pet.");
    if (A.usedDefaults) out.push(`Using ${A.illnessDays} days for illness and ${A.congenitalDays} days for congenital or hereditary problems, common numbers in state pet purchase laws. Look up your state's law (often called a puppy lemon law) and enter its numbers; not every state has one.`);
    if (A.qualifying) out.push(`${A.qualifying} vet finding${A.qualifying === 1 ? "" : "s"} fall inside the windows${A.uncertified ? `; ${A.uncertified} without a written vet certification yet. Ask the vet to put the diagnosis and that it existed at the time of sale in writing` : ""}.`);
    if (A.outside) out.push(`${A.outside} vet finding${A.outside === 1 ? " falls" : "s fall"} outside the windows you entered. A contract warranty or a general consumer law may still apply.`);
    if (A.noticeLate) out.push(`Your state rule gives ${p.noticeDays} days from the vet's certification to tell the seller; that was ${longDate(A.noticeBy)}. Tell them in writing now anyway.`);
    else if (A.noticeBy) out.push(`Tell the seller in writing by ${longDate(A.noticeBy)}, with a copy of the vet's certification.`);
    if (A.papersMissing) out.push("Registration papers were promised and not delivered. Many state laws allow a refund or part of the price for that too.");
    if (A.vetTotal) out.push(`Vet costs so far: ${money(A.vetTotal)}. State laws often cap vet costs at the purchase price; keep every bill.`);
    if (p.sellerKind === "online") out.push("An online seller may be in another state; the law of your state or theirs may apply, and the payment company may take a dispute.");
    out.push("Information, not legal advice.");
    return out;
  }

  const P = s => `<p>${s}</p>`;
  const sign = name => P(`${esc(name) || "[your name]"}<br>${esc("[address, phone]")}`);
  const visitList = (p, A) => `<ul>${(A.visits.length ? A.visits : [{ diagnosis: "[diagnosis]" }]).map(v => `<li>${v.date ? `${longDate(v.date)}: ` : ""}${esc(v.diagnosis)}${v.congenital ? " (congenital or hereditary)" : ""}${v.cost ? `, ${money(v.cost)}` : ""}${v.certified ? ", certified in writing by the vet" : ""}${v.after != null ? ` (${v.after} days after purchase)` : ""}</li>`).join("")}</ul>`;

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const p = read(caseData), A = analysis(caseData, { today });
    return P(longDate(today)) + P(`To: ${esc(p.seller) || "[seller]"}`) + P(`Re: ${esc(p.pet) || "[pet]"}${p.boughtOn ? `, bought ${longDate(p.boughtOn)}` : ""}${p.price ? ` for ${money(p.price)}` : ""}`)
      + P("A veterinarian found the following:") + visitList(p, A)
      + (A.papersMissing ? P("The registration papers you promised have not been delivered.") : "")
      + P(`Under my state's pet purchase protection law and our sale, I ask that you ${A.vetTotal ? `reimburse the vet costs of ${money(A.vetTotal)}` : "reimburse the vet costs"}, or refund the purchase price, within 14 days. Copies of the vet records are enclosed.`) + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const p = read(caseData), A = analysis(caseData, { today });
    return P(longDate(today)) + P("To: State department of agriculture or consumer protection office") + P(`Re: ${esc(SELLERS[p.sellerKind])} ${esc(p.seller) || "[seller]"}`)
      + P(`I bought ${esc(p.pet) || "a pet"}${p.boughtOn ? ` on ${longDate(p.boughtOn)}` : ""}${p.price ? ` for ${money(p.price)}` : ""}. Vet findings:`) + visitList(p, A)
      + P(`${p.notifiedOn ? `I told the seller on ${longDate(p.notifiedOn)}.` : "[When you told the seller.]"} ${A.papersMissing ? "Promised papers were not delivered." : ""}`)
      + P("I ask the agency to look into this seller.") + sign(name);
  }
  function smallClaimsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const p = read(caseData), A = analysis(caseData, { today });
    return P(`Small claims outline, prepared ${longDate(today)}`) + P(`Plaintiff: ${esc(name) || "[your name]"}. Defendant: ${esc(p.seller) || "[seller]"}.`)
      + P(`Amount: ${money(Math.max(A.vetTotal, p.price))} [vet costs or the purchase price, as the state law allows].`)
      + P(`Facts: bought ${esc(p.pet) || "the pet"}${p.boughtOn ? ` on ${longDate(p.boughtOn)}` : ""}${p.price ? ` for ${money(p.price)}` : ""}; vet findings:`) + visitList(p, A)
      + P(`Notice to the seller: ${p.notifiedOn ? longDate(p.notifiedOn) : "[date and how]"}. Evidence: bill of sale, vet records and certification, messages with the seller.`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const p = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.illnessEnds && today <= A.illnessEnds) out.push({ id: "pup-illness", type: "deadline", kind: "pet-purchase", title: "Vet exam window for illness ends", due: A.illnessEnds,
      rule: `${A.illnessDays} days from purchase${p.illnessDays ? " (state rule entered)" : " (common number; check your state)"}`, steps: ["Get the pet examined and the findings in writing before then."], servedOn: p.boughtOn, method: "", count: 1, done: false });
    if (A.noticeBy) out.push({ id: "pup-notice", type: "deadline", kind: "pet-purchase", title: "Tell the seller about the vet finding", due: A.noticeBy,
      rule: `${p.noticeDays} days from the vet's certification (state rule entered)`, steps: ["Send the demand with the vet certification."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { SELLERS, TAG, DEFAULTS, read, set, addVisit, updateVisit, removeVisit, attachDocs, analysis, warnings, demandHtml, complaintHtml, smallClaimsHtml, deadlineEntries, money };
});
