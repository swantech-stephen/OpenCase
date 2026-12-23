// Crop or livestock insurance losses (#1089). After hail, drought, flood, disease or a price drop, a policy usually
// requires prompt notice of the damage, leaving the crop (or the animals' records) for the adjuster to see, and
// production records. Keeps the policy, each loss (crop or herd, unit, fields, cause, when it was found, when notice was
// given), the adjuster's appraisals, the production records from Fields and animals, the claim decision and payment;
// flags late or missing notice and a crop destroyed before appraisal; drafts a notice of loss, a request for the
// adjuster's worksheets and a written disagreement with the decision. Notice and disagreement periods come from the
// user's own policy; none are assumed.
//
//   caseData.cropInsurance = { insurer, policy, agent, agentContact, losses: [{ id: L1, crop, unit, fieldIds, cause, lossOn,
//     discoveredOn, noticeOn, noticeHow, noticeHours, appraisals: [{ id: A1, on, adjuster, expected, appraised, notes }],
//     destroyedOn, decision, decisionOn, paid (cents), disagreeDays, disagreedOn, notes }] }
//
// Pure logic with no DOM code, shared by the browser (window.CropInsurance) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CropInsurance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const farmLogs = () => (isNode ? require("./farm-logs") : self.FarmLogs);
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
  const whole = (v, max) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= max ? n : 0; };
  const seq = (all, p) => `${p}${all.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;

  const CAUSES = { hail: "Hail", drought: "Drought", "excess-moisture": "Too much rain or flooding", freeze: "Freeze", wind: "Wind", fire: "Fire", disease: "Disease or insects", wildlife: "Wildlife", price: "Price drop (revenue)", death: "Animal deaths", other: "Other" };
  const DECISIONS = { pending: "Waiting", paid: "Paid in full", partial: "Paid in part", denied: "Denied" };
  const HOW = { phone: "Phone", email: "Email", letter: "Letter", "in-person": "In person", portal: "Online" };
  const TAG = "crop-insurance";

  const readAp = x => ({ id: str(x.id), on: date(x.on), adjuster: str(x.adjuster), expected: str(x.expected), appraised: str(x.appraised), notes: str(x.notes) });
  const readLoss = x => ({ id: str(x.id), crop: str(x.crop), unit: str(x.unit), fieldIds: [...new Set((Array.isArray(x.fieldIds) ? x.fieldIds : []).map(str).filter(Boolean))],
    cause: CAUSES[x.cause] ? x.cause : "other", lossOn: date(x.lossOn), discoveredOn: date(x.discoveredOn), noticeOn: date(x.noticeOn), noticeHow: HOW[x.noticeHow] ? x.noticeHow : "phone",
    noticeHours: whole(x.noticeHours, 24 * 60), appraisals: (Array.isArray(x.appraisals) ? x.appraisals : []).filter(a => a && a.id).map(readAp), destroyedOn: date(x.destroyedOn),
    decision: DECISIONS[x.decision] ? x.decision : "pending", decisionOn: date(x.decisionOn), paid: stored(x.paid), disagreeDays: whole(x.disagreeDays, 365), disagreedOn: date(x.disagreedOn), notes: str(x.notes) });
  function read(caseData) {
    const t = caseData && caseData.cropInsurance && typeof caseData.cropInsurance === "object" ? caseData.cropInsurance : {};
    return { insurer: str(t.insurer), policy: str(t.policy), agent: str(t.agent), agentContact: str(t.agentContact), losses: (Array.isArray(t.losses) ? t.losses : []).filter(x => x && x.id).map(readLoss) };
  }
  const save = (caseData, t) => { caseData.cropInsurance = t; return t; };
  const DATES = ["lossOn", "discoveredOn", "noticeOn", "destroyedOn", "decisionOn", "disagreedOn"];
  const check = f => {
    const bd = DATES.find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    if ("cause" in f && !CAUSES[f.cause]) return `cause is one of ${Object.keys(CAUSES).join(", ")}.`;
    if ("decision" in f && !DECISIONS[f.decision]) return `decision is one of ${Object.keys(DECISIONS).join(", ")}.`;
    if ("noticeHow" in f && !HOW[f.noticeHow]) return `noticeHow is one of ${Object.keys(HOW).join(", ")}.`;
    if ("noticeHours" in f && str(f.noticeHours) && !whole(f.noticeHours, 24 * 60)) return "noticeHours is a whole number of hours from your policy (for example 72).";
    if ("disagreeDays" in f && str(f.disagreeDays) && !whole(f.disagreeDays, 365)) return "disagreeDays is a whole number of days from your policy or the decision letter.";
    return "";
  };

  function set(caseData, f = {}) { const t = read(caseData); for (const k of ["insurer", "policy", "agent", "agentContact"]) if (k in f) t[k] = str(f[k]); return { record: save(caseData, t) }; }
  function addLoss(caseData, f = {}) {
    const e = check(f); if (e) return { error: e };
    if (!str(f.crop)) return { error: "Say which crop or herd was hurt." };
    const t = read(caseData), x = readLoss({ ...f, id: seq(t.losses, "L"), appraisals: [], paid: dollars(f.paid) }); t.losses.push(x); save(caseData, t); return { loss: x };
  }
  function updateLoss(caseData, id, f = {}) {
    const t = read(caseData), x = t.losses.find(y => y.id === id); if (!x) return { error: `No loss ${id}.` };
    const e = check(f); if (e) return { error: e };
    for (const k of ["crop", "unit", "notes", "cause", "noticeHow", "decision"]) if (k in f) x[k] = str(f[k]);
    for (const k of DATES) if (k in f) x[k] = date(f[k]);
    if ("noticeHours" in f) x.noticeHours = whole(f.noticeHours, 24 * 60); if ("disagreeDays" in f) x.disagreeDays = whole(f.disagreeDays, 365);
    if ("paid" in f) x.paid = dollars(f.paid); if ("fieldIds" in f) x.fieldIds = readLoss({ fieldIds: f.fieldIds }).fieldIds;
    save(caseData, t); return { loss: x };
  }
  function addAppraisal(caseData, id, f = {}) {
    const t = read(caseData), x = t.losses.find(y => y.id === id); if (!x) return { error: `No loss ${id}.` };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    if (!str(f.on) && !str(f.appraised)) return { error: "Enter the date or what the adjuster found." };
    const a = readAp({ ...f, id: seq(t.losses.flatMap(l => l.appraisals), "A") }); x.appraisals.push(a); save(caseData, t); return { appraisal: a };
  }
  function remove(caseData, id) {
    const t = read(caseData);
    if (t.losses.some(x => x.id === id)) { t.losses = t.losses.filter(x => x.id !== id); save(caseData, t); return { removed: id }; }
    for (const x of t.losses) { const n = x.appraisals.length; x.appraisals = x.appraisals.filter(a => a.id !== id); if (n > x.appraisals.length) { save(caseData, t); return { removed: id }; } }
    return { error: `No loss or appraisal ${id}.` };
  }

  /** Planted and harvested entries from Fields and animals for the loss's fields */
  function production(caseData, id) {
    const x = read(caseData).losses.find(y => y.id === id), F = farmLogs(); if (!x || !F || !caseData.farm) return [];
    const fields = F.state(caseData).fields, name = fid => (fields.find(f => f.id === fid) || {}).name || "";
    return F.state(caseData).fieldLog.filter(e => x.fieldIds.includes(e.fieldId) && ["planted", "harvested"].includes(e.what))
      .map(e => ({ date: e.date, field: name(e.fieldId), what: e.what, crop: e.crop, yieldText: e.yieldText, acres: e.area })).sort((a, b) => a.date.localeCompare(b.date));
  }

  // Notice is late when it came more than noticeHours after discovery (whole days; same-day notice is never late)
  const noticeDue = x => (x.discoveredOn && x.noticeHours ? addDays(x.discoveredOn, Math.ceil(x.noticeHours / 24)) : "");
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    return { losses: t.losses.length, paid: t.losses.reduce((s, x) => s + x.paid, 0),
      noNotice: t.losses.filter(x => !x.noticeOn).map(x => x.id), lateNotice: t.losses.filter(x => x.noticeOn && noticeDue(x) && x.noticeOn > noticeDue(x)).map(x => x.id),
      destroyedFirst: t.losses.filter(x => x.destroyedOn && !x.appraisals.some(a => a.on && a.on <= x.destroyedOn)).map(x => x.id),
      disagreeBy: Object.fromEntries(t.losses.filter(x => x.decisionOn && x.disagreeDays && (x.decision === "denied" || x.decision === "partial")).map(x => [x.id, addDays(x.decisionOn, x.disagreeDays)])),
      noticeDue: Object.fromEntries(t.losses.map(x => [x.id, noticeDue(x)])) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], name = x => `${x.crop}${x.unit ? ` (unit ${x.unit})` : ""}`;
    if (!t.policy) out.push("Add the policy number and your crop insurance agent's contact; every letter needs them.");
    for (const x of t.losses) {
      if (!x.noticeOn) out.push(`${name(x)}: give notice of the damage to your agent now${A.noticeDue[x.id] ? `; your policy's ${x.noticeHours}-hour window from ${x.discoveredOn} ends ${A.noticeDue[x.id]}` : ", and enter how many hours your policy allows"}. Follow a phone call with something in writing.`);
      else if (A.lateNotice.includes(x.id)) out.push(`${name(x)}: notice on ${x.noticeOn} came after the ${x.noticeHours}-hour window. Write down why (when you found the damage, who you called first) while you remember.`);
      if (!x.noticeHours) out.push(`${name(x)}: look up the notice of damage requirement in your policy and enter it.`);
      if (A.destroyedFirst.includes(x.id)) out.push(`${name(x)}: the crop was destroyed, replanted or put to other use before an appraisal is recorded. Policies usually require the insurer's consent first; keep proof of when the adjuster released it.`);
      else if (!x.appraisals.length && !x.destroyedOn) out.push(`${name(x)}: don't destroy, replant or harvest the damaged area until the adjuster has seen it or released it in writing. Leave check strips if they ask.`);
      if (x.fieldIds.length && !production(caseData, x.id).some(e => e.what === "harvested")) out.push(`${name(x)}: no harvest record yet for its fields. Keep scale tickets, settlement sheets and bin measurements; they prove production.`);
      if (A.disagreeBy[x.id]) out.push(`${name(x)}: you said the policy or decision letter allows ${x.disagreeDays} days to disagree in writing, until ${A.disagreeBy[x.id]}. Ask for the adjuster's worksheets first.`);
      else if ((x.decision === "denied" || x.decision === "partial") && !x.disagreeDays) out.push(`${name(x)}: the decision letter should say how and by when to disagree (reconsideration, mediation or arbitration). Enter the days it gives.`);
    }
    out.push("Keep photos with dates, weather reports, and every note of calls with your agent and adjuster. Information, not legal or insurance advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[farm, address, phone]`);
  const head = (t, today) => p(longDate(today)) + p(`To: ${esc(t.agent) || "[crop insurance agent]"}${t.insurer ? `, for ${esc(t.insurer)}` : ""}`) + p(`Policy: ${esc(t.policy) || "[policy number]"}`);
  function noticeHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), x = t.losses.find(y => y.id === id); if (!x) return "";
    return head(t, today) + p(`<strong>Notice of loss</strong>: ${esc(x.crop)}${x.unit ? `, unit ${esc(x.unit)}` : ""}`)
      + p(`${esc(CAUSES[x.cause])} damaged this crop${x.lossOn ? ` on ${longDate(x.lossOn)}` : ""}. I found the damage ${x.discoveredOn ? `on ${longDate(x.discoveredOn)}` : "[date]"}.${x.notes ? ` ${esc(x.notes)}` : ""}`)
      + p("Please send an adjuster to inspect it. I will not destroy, replant or put the damaged acreage to other use until you have inspected it or given written consent. Please confirm you received this notice and tell me the claim number.")
      + sign(name);
  }
  function worksheetRequestHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), x = t.losses.find(y => y.id === id); if (!x) return "";
    return head(t, today) + p(`Re: ${esc(x.crop)}${x.unit ? `, unit ${esc(x.unit)}` : ""} claim`)
      + p("Please send me copies of the adjuster's worksheets, appraisal and production calculations, photos, and any documents used to decide this claim, including how my approved yield and the production to count were figured.")
      + (x.appraisals.length ? p(`Appraisals I have a record of: ${x.appraisals.map(a => `${a.on || "[date]"}${a.adjuster ? ` by ${esc(a.adjuster)}` : ""}${a.appraised ? `: ${esc(a.appraised)}` : ""}`).join("; ")}.`) : "")
      + sign(name);
  }
  function disagreementHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), x = t.losses.find(y => y.id === id); if (!x) return "";
    const prod = production(caseData, id);
    return head(t, today) + p(`<strong>Written disagreement with the claim decision</strong>: ${esc(x.crop)}${x.unit ? `, unit ${esc(x.unit)}` : ""}`)
      + p(`On ${x.decisionOn ? longDate(x.decisionOn) : "[date]"} the claim was ${esc(DECISIONS[x.decision].toLowerCase())}${x.paid ? ` (${money(x.paid)} paid)` : ""}. I disagree with this decision because: [the facts, in your words: what the adjuster missed or got wrong].`)
      + (x.appraisals.length ? p(`Appraisals: ${x.appraisals.map(a => `${a.on || "[date]"}${a.expected ? ` expected ${esc(a.expected)}` : ""}${a.appraised ? `, appraised ${esc(a.appraised)}` : ""}`).join("; ")}.`) : "")
      + (prod.length ? `<p>My production records:</p><ul>${prod.map(e => `<li>${e.date} ${esc(e.field)}: ${e.what}${e.crop ? ` ${esc(e.crop)}` : ""}${e.yieldText ? `, ${esc(e.yieldText)}` : ""}</li>`).join("")}</ul>` : "")
      + p("Please reconsider the decision, or tell me how to request mediation or arbitration under the policy. Enclosed: [photos, scale tickets, weather reports].") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], base = { type: "deadline", kind: "crop-insurance", servedOn: "", method: "", count: 1, done: false };
    for (const x of t.losses) {
      if (!x.noticeOn && A.noticeDue[x.id] && A.noticeDue[x.id] >= today) out.push({ ...base, id: `cropins-notice-${x.id}`, title: `Notice of loss: ${x.crop}`, due: A.noticeDue[x.id], servedOn: x.discoveredOn, rule: `${x.noticeHours} hours after finding the damage (from your policy)`, steps: ["Call your agent, then send the notice in writing."] });
      if (A.disagreeBy[x.id] && !x.disagreedOn && A.disagreeBy[x.id] >= today) out.push({ ...base, id: `cropins-disagree-${x.id}`, title: `Disagree with the claim decision: ${x.crop}`, due: A.disagreeBy[x.id], servedOn: x.decisionOn, rule: `${x.disagreeDays} days after the decision (as you entered from the letter)`, steps: ["Ask for the worksheets, then send the written disagreement."] });
    }
    return out;
  }

  return { CAUSES, DECISIONS, HOW, TAG, read, set, addLoss, updateLoss, addAppraisal, remove, production, analysis, warnings, noticeHtml, worksheetRequestHtml, disagreementHtml, deadlineEntries, money };
});
