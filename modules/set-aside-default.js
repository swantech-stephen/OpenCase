// Set aside a default against us (#643). When our answer was not filed in time (or a default judgment was entered),
// the ways to open it, with the time left on each, and a draft motion with a sworn statement of why it was missed,
// the defense on the merits, and a proposed order. Rules entered from memory; each is shown with "check the rule".
//
//   caseData.defaultAgainstUs = { defaultOn, judgmentOn, why, defense, readyForTrial, costsPaid, filedOn }
//
//   SetAsideDefault.state(caseData) -> the record (created empty)
//   SetAsideDefault.detect(caseData, { today }) -> { inDefault, defaultOn, answerDue } from the answer deadline
//   SetAsideDefault.paths(caseData, { law, today }) -> [{ id, label, cite, text, due, daysLeft, open, needs: [] }]
//   SetAsideDefault.missing(caseData, pathId) -> what the motion still needs
//   SetAsideDefault.motionHtml / affidavitHtml / proposedOrderHtml(caseData, opts)
//   SetAsideDefault.deadlineEntries(caseData) -> the soonest open path's deadline
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SetAsideDefault = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const rules = () => (isNode ? require("./deadline-rules") : self.DeadlineRules);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const addYears = (d, n) => { const [y, m, day] = d.split("-"); return `${Number(y) + n}-${m}-${day}`; };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const fmt = d => { if (!iso(d)) return ""; const [y, m, day] = d.split("-").map(Number); return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${day}, ${y}`; };

  function state(caseData) {
    const s = caseData.defaultAgainstUs && typeof caseData.defaultAgainstUs === "object" ? caseData.defaultAgainstUs : {};
    ["defaultOn", "judgmentOn", "filedOn"].forEach(k => { s[k] = iso(s[k]); });
    ["why", "defense"].forEach(k => { s[k] = str(s[k]); });
    s.readyForTrial = !!s.readyForTrial; s.costsPaid = !!s.costsPaid;
    caseData.defaultAgainstUs = s;
    return s;
  }

  function set(caseData, fields = {}) {
    const s = state(caseData);
    ["defaultOn", "judgmentOn", "filedOn"].forEach(k => { if (k in fields) s[k] = iso(fields[k]); });
    ["why", "defense"].forEach(k => { if (k in fields) s[k] = str(fields[k]).trim().slice(0, 8000); });
    ["readyForTrial", "costsPaid"].forEach(k => { if (k in fields) s[k] = !!fields[k]; });
    return s;
  }

  /** Whether our answer deadline has passed with no answer on record */
  function detect(caseData, { today = todayIso() } = {}) {
    const ours = side().ourSide(caseData && caseData.partyRole) === side().DEFENDANT;
    const info = (caseData && caseData.caseInfo) || {};
    if (!ours || info.answerFiled) return { inDefault: false, defaultOn: "", answerDue: "" };
    let due = "";
    try { const e = rules().list(caseData, { now: today }).find(x => x.id === "answer"); due = e && e.due ? e.due : ""; } catch { /* no deadline engine */ }
    if (!due || due >= today) return { inDefault: false, defaultOn: "", answerDue: due };
    return { inDefault: true, defaultOn: addDays(due, 1), answerDue: due };
  }

  const lawOf = law => (str(law).toUpperCase() === "GA" ? "GA" : "US");

  /** The ways to open the default, given where the case stands */
  function paths(caseData, { law = "US", today = todayIso() } = {}) {
    const s = state(caseData);
    const L = lawOf(law);
    const defaultOn = s.defaultOn || detect(caseData, { today }).defaultOn;
    const out = [];
    const mk = (p) => ({ ...p, daysLeft: p.due ? daysBetween(today, p.due) : null, open: !p.due || daysBetween(today, p.due) >= 0 });
    if (L === "GA") {
      if (!s.judgmentOn) {
        if (defaultOn) out.push(mk({ id: "right", label: "Open it as a matter of right", cite: "O.C.G.A. § 9-11-55(a)", due: addDays(defaultOn, 14),
          text: "Within 15 days of the day of default, file your answer and pay the costs. No motion or reason is needed.", needs: ["answer", "costs"] }));
        out.push(mk({ id: "open", label: "Motion to open the default", cite: "O.C.G.A. § 9-11-55(b)", due: "",
          text: "Before final judgment, the court may open a default for providential cause preventing the filing, excusable neglect, or where it finds a proper case. The showing must be made under oath, you must offer to plead instanter (file the answer now), announce ready to proceed with trial, and set up a meritorious defense.",
          needs: ["why", "defense", "ready", "answer"] }));
      } else {
        out.push(mk({ id: "judgment", label: "Motion to set aside the judgment", cite: "O.C.G.A. § 9-11-60(d), (f)", due: addYears(s.judgmentOn, 3),
          text: "A judgment can be set aside only for lack of jurisdiction over the person or the subject matter; fraud, accident, or mistake (or the acts of the other side) unmixed with your own negligence or fault; or a nonamendable defect on the face of the record. Most grounds must be raised within three years of the judgment.",
          needs: ["why", "defense"] }));
      }
    } else if (!s.judgmentOn) {
      out.push(mk({ id: "good-cause", label: "Motion to set aside the entry of default", cite: "Fed. R. Civ. P. 55(c)", due: "",
        text: "The court may set aside an entry of default for good cause. Courts usually weigh whether the default was willful, whether setting it aside would prejudice the other side, and whether you have a meritorious defense. Move promptly.",
        needs: ["why", "defense", "answer"] }));
    } else {
      out.push(mk({ id: "rule60", label: "Motion for relief from the default judgment", cite: "Fed. R. Civ. P. 55(c), 60(b), 60(c)(1)", due: addYears(s.judgmentOn, 1),
        text: "Relief from a default judgment is under Rule 60(b): mistake, inadvertence, surprise or excusable neglect; newly discovered evidence; or fraud must be raised within a reasonable time and no more than one year after the judgment. A void judgment (for example, no valid service) can be challenged within a reasonable time.",
        needs: ["why", "defense"] }));
    }
    return out;
  }

  const NEEDS = {
    why: { done: s => s.why.trim().length > 20, text: "Say, under oath, why the answer wasn't filed on time." },
    defense: { done: s => s.defense.trim().length > 20, text: "Set out your defense on the merits: the facts that, if proved, would defeat the claim." },
    ready: { done: s => s.readyForTrial, text: "Confirm you're ready to proceed with trial (Georgia requires announcing this)." },
    answer: { done: () => true, text: "Attach the answer you'd file (offering to file it now)." },
    costs: { done: s => s.costsPaid, text: "Pay the court costs to the clerk." }
  };

  /** What the chosen path still needs, as sentences */
  function missing(caseData, pathId, opts = {}) {
    const s = state(caseData);
    const p = paths(caseData, opts).find(x => x.id === pathId) || paths(caseData, opts)[0];
    if (!p) return [];
    return p.needs.filter(n => NEEDS[n] && !NEEDS[n].done(s)).map(n => NEEDS[n].text);
  }

  const para = t => `<p style="text-indent: 36pt;">${t}</p>`;

  function motionHtml(caseData, { law = "US", role = "Defendant", other = "Plaintiff", path: pathId = "" } = {}) {
    const s = state(caseData);
    const ps = paths(caseData, { law });
    const p = ps.find(x => x.id === pathId) || ps.find(x => x.id !== "right") || ps[0];
    const L = lawOf(law);
    const judgment = !!s.judgmentOn;
    const out = [
      para(`${esc(role)} moves the Court${p ? ` under ${esc(p.cite)}` : ""} to ${judgment ? `set aside the default judgment entered ${esc(fmt(s.judgmentOn))}` : `open the default${s.defaultOn ? ` that arose on ${esc(fmt(s.defaultOn))}` : ""}`}, and to allow ${esc(role)}'s answer to be filed.`),
      `<h3 style="font-size: 12pt; text-align: center;">WHY THE ANSWER WAS NOT FILED IN TIME</h3>`,
      s.why.trim() ? s.why.trim().split(/\n{2,}/).map(t => para(esc(t))).join("") : para("[Explain, in your own words, what happened and why the answer was late. This is sworn in the attached statement.]"),
      `<h3 style="font-size: 12pt; text-align: center;">MERITORIOUS DEFENSE</h3>`,
      s.defense.trim() ? s.defense.trim().split(/\n{2,}/).map(t => para(esc(t))).join("") : para("[Set out the facts that, if proved at trial, would defeat the claim.]"),
      L === "GA" && !judgment ? para(`${esc(role)} offers to plead instanter, files the proposed answer with this motion, and announces ready to proceed with trial.`) : para(`${esc(role)}'s proposed answer is attached.`),
      L === "US" && !judgment ? para(`The default was not willful, setting it aside will not prejudice ${esc(other)} beyond the delay itself, and ${esc(role)} has a meritorious defense. Good cause therefore exists under Rule 55(c).`) : "",
      para(`For these reasons, ${esc(role)} asks the Court to grant this motion${judgment ? ", vacate the judgment," : ", open the default,"} and accept ${esc(role)}'s answer as filed.`)
    ];
    return out.filter(Boolean).join("");
  }

  /** The sworn statement of the facts: a notarized affidavit in Georgia, an unsworn declaration in federal court */
  function affidavitHtml(caseData, { law = "US", name = "[Your name]" } = {}) {
    const s = state(caseData);
    const L = lawOf(law);
    const body = [s.why, s.defense].map(t => str(t).trim()).filter(Boolean).flatMap(t => t.split(/\n{2,}/));
    return [
      para(`I, ${esc(name)}, ${L === "GA" ? "being duly sworn, state" : "state"} as follows:`),
      ...(body.length ? body : ["[State the facts: why the answer was late, and the facts of your defense.]"]).map((t, i) => para(`${i + 1}. ${esc(t)}`)),
      L === "GA"
        ? `${para("Sworn to and subscribed before me this ____ day of ____________, 20__.")}<p>______________________________<br>Notary Public</p><p>______________________________<br>${esc(name)}</p>`
        : `${para("I declare under penalty of perjury that the foregoing is true and correct (28 U.S.C. § 1746).")}<p>Executed on ____________.</p><p>______________________________<br>${esc(name)}</p>`
    ].join("");
  }

  function proposedOrderHtml(caseData, { role = "Defendant" } = {}) {
    const s = state(caseData);
    return [
      para(`Upon consideration of ${esc(role)}'s motion to ${s.judgmentOn ? "set aside the default judgment" : "open the default"}, the motion is GRANTED.`),
      para(s.judgmentOn ? `The judgment entered ${esc(fmt(s.judgmentOn))} is VACATED.` : "The default is OPENED."),
      para(`${esc(role)}'s answer is deemed filed as of the date of this order.`),
      para("SO ORDERED this ____ day of ____________, 20__.")
    ].join("");
  }

  /** The soonest dated path still open, for the deadline list */
  function deadlineEntries(caseData, { law = "US", today = todayIso() } = {}) {
    const s = state(caseData);
    if (s.filedOn) return [];
    if (!s.defaultOn && !s.judgmentOn) return [];
    const dated = paths(caseData, { law, today }).filter(p => p.due && p.open);
    if (!dated.length) return [];
    const p = dated.reduce((a, b) => (a.due <= b.due ? a : b));
    return [{ id: `set-aside-${p.id}`, type: "court", kind: "default", title: p.label, due: p.due, rule: p.cite, steps: [p.text, "Entered from memory; check the rule."], servedOn: s.defaultOn || s.judgmentOn, method: "", count: 1, done: false }];
  }

  return { state, set, detect, paths, missing, motionHtml, affidavitHtml, proposedOrderHtml, deadlineEntries };
});
