// Emergency relief (#642): a motion for a temporary restraining order or a preliminary injunction when harm is
// happening now. Weighs the four things courts look at (likely to win, irreparable harm, balance of hardships,
// public interest) from the case itself: the proof chart for the first, facts showing ongoing harm for the second.
// Drafts the motion, a declaration of the facts, the certification for a request without notice, and a proposed
// order, and puts the hearing and the TRO's short life on the calendar. Pure logic, shared with the tests.
//
//   caseData.emergencyRelief = { kind: "tro" | "pi", stop, harm, harmFacts: [timeline index], withoutNotice,
//                                noticeEfforts, whyNoNotice, bond, balance, publicInterest, hearingOn, enteredOn, filedOn }
//
//   EmergencyRelief.state / set / harmCandidates / factors / missing / expiresOn / deadlineEntries
//   EmergencyRelief.motionHtml / declarationHtml / certificationHtml / proposedOrderHtml
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EmergencyRelief = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const fmt = d => { if (!iso(d)) return ""; const [y, m, day] = d.split("-").map(Number); return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${day}, ${y}`; };
  const clean = t => str(t).replace(/#\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  const isGA = law => str(law).toUpperCase() === "GA";

  const KINDS = { tro: "Temporary restraining order", pi: "Preliminary injunction" };
  const RULES = {
    US: { rule: "Fed. R. Civ. P. 65", notice: "Fed. R. Civ. P. 65(b)(1)", bond: "Fed. R. Civ. P. 65(c)", troDays: 14 },
    GA: { rule: "O.C.G.A. § 9-11-65", notice: "O.C.G.A. § 9-11-65(b)", bond: "O.C.G.A. § 9-11-65(c)", troDays: 30 }
  };
  const rulesFor = law => (isGA(law) ? RULES.GA : RULES.US);
  const FACTORS = [
    { id: "merits", label: "Likely to win on the merits", ask: "Which claim is strongest, and what proves each part of it?" },
    { id: "harm", label: "Irreparable harm if the court waits", ask: "What is happening now that money later can't fix?" },
    { id: "balance", label: "The balance of hardships", ask: "What would the order cost the other side, compared with the harm to you without it?" },
    { id: "public", label: "The public interest", ask: "Why would the order be good for the public, or at least not hurt it?" }
  ];

  // Words that usually mean harm is happening now and money won't fix it
  const ONGOING = /\b(?:continu\w*|ongoing|still|every day|daily|right now|irreparab\w*|destroy\w*|delet\w*|shred\w*|wip(?:e|ed|ing)|lock(?:ed|ing)? (?:me |us )?out|evict\w*|foreclos\w*|transferr?\w* (?:the )?(?:money|funds|assets)|mov(?:e|ed|ing) (?:the )?(?:money|funds|assets)|conceal\w*|hid(?:e|ing) (?:the )?(?:money|assets)|dissipat\w*|threat\w*|harass\w*|stalk\w*|post(?:ed|ing) (?:my|our) private|trade secrets?|customers? (?:are )?(?:leaving|lost))\b/i;

  function state(caseData) {
    const r = caseData && caseData.emergencyRelief && typeof caseData.emergencyRelief === "object" ? caseData.emergencyRelief : {};
    return {
      kind: KINDS[r.kind] ? r.kind : "tro", stop: str(r.stop), harm: str(r.harm),
      harmFacts: Array.isArray(r.harmFacts) ? r.harmFacts.filter(n => Number.isInteger(n) && n >= 0) : [],
      withoutNotice: !!r.withoutNotice, noticeEfforts: str(r.noticeEfforts), whyNoNotice: str(r.whyNoNotice), bond: str(r.bond),
      balance: str(r.balance), publicInterest: str(r.publicInterest),
      hearingOn: iso(r.hearingOn), enteredOn: iso(r.enteredOn), filedOn: iso(r.filedOn)
    };
  }

  function set(caseData, fields = {}) {
    const r = state(caseData);
    if ("kind" in fields) r.kind = KINDS[fields.kind] ? fields.kind : r.kind;
    ["stop", "harm", "noticeEfforts", "whyNoNotice", "bond", "balance", "publicInterest"].forEach(k => { if (k in fields) r[k] = str(fields[k]).trim().slice(0, 4000); });
    ["hearingOn", "enteredOn", "filedOn"].forEach(k => { if (k in fields) r[k] = iso(fields[k]); });
    if ("withoutNotice" in fields) r.withoutNotice = fields.withoutNotice === true || fields.withoutNotice === "true" || fields.withoutNotice === "on";
    if ("harmFacts" in fields) {
      const n = (caseData.timeline || []).length;
      r.harmFacts = [...new Set((Array.isArray(fields.harmFacts) ? fields.harmFacts : []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < n))].sort((a, b) => a - b);
    }
    caseData.emergencyRelief = r;
    return r;
  }

  /** Facts that read like harm happening now, or picked: [{ index, date, text, picked }] in chronology order */
  function harmCandidates(caseData) {
    const r = state(caseData);
    return (caseData.timeline || []).map((f, index) => ({ index, date: str(f && f.date), text: clean(f && f.event), picked: r.harmFacts.includes(index) }))
      .filter(f => f.text && (f.picked || ONGOING.test(f.text)))
      .sort((a, b) => a.index - b.index);
  }
  const pickedFacts = caseData => { const r = state(caseData); return r.harmFacts.map(i => (caseData.timeline || [])[i]).filter(Boolean).map(f => ({ date: str(f.date), text: clean(f.event) })).filter(f => f.text); };

  /** The four factors, each { id, label, level: "strong" | "some" | "missing", text, points: [] } */
  function factors(caseData) {
    const r = state(caseData);
    let chart = [];
    try { chart = board() ? board().proofChart(caseData) : []; } catch (e) { chart = []; }
    const proven = el => el.status !== "none" && el.status !== "disputed";
    const claims = chart.filter(c => c.elements.length).map(c => ({ label: c.label, title: c.title, total: c.elements.length, proven: c.elements.filter(proven).length, gaps: c.elements.filter(e => !proven(e)).map(e => e.text) }));
    claims.sort((a, b) => b.proven / b.total - a.proven / a.total);
    const best = claims[0];
    const admitted = (caseData.timeline || []).filter(f => /admit/i.test(str(f && f.status))).length;
    const merits = best
      ? { level: best.proven === best.total ? "strong" : best.proven ? "some" : "missing",
          text: `${best.label} (${best.title}): ${best.proven} of ${best.total} elements have proof.${best.gaps.length ? ` Still to prove: ${best.gaps.join("; ")}.` : ""}`,
          points: claims.map(c => `${c.label}: ${c.proven}/${c.total} elements proven`) }
      : { level: admitted ? "some" : "missing", text: admitted ? `${admitted} fact${admitted === 1 ? " is" : "s are"} admitted. Lay out the claim's elements on the case board to show each is proven.` : "Lay out the claim's elements on the case board and connect the proof to show you're likely to win.", points: [] };
    const facts = pickedFacts(caseData);
    const suggested = harmCandidates(caseData).filter(f => !f.picked).length;
    const harm = {
      level: facts.length && r.harm ? "strong" : facts.length || r.harm ? "some" : "missing",
      text: facts.length ? `${facts.length} fact${facts.length === 1 ? "" : "s"} showing harm now.${r.harm ? "" : " Say in your own words why money later won't fix it."}` : r.harm ? "Pick the facts that show the harm is happening now." : `Describe the harm happening now${suggested ? ` and pick from the ${suggested} fact${suggested === 1 ? "" : "s"} that look like it` : ""}.`,
      points: facts.map(f => `${f.date ? `${f.date}: ` : ""}${f.text}`)
    };
    const fromText = (v, missingText) => ({ level: v ? "some" : "missing", text: v ? clean(v) : missingText, points: [] });
    const out = { merits, harm, balance: fromText(r.balance, "Say what the order would cost the other side, compared with the harm to you without it."), public: fromText(r.publicInterest, "Say why the order is good for the public, or at least doesn't hurt it.") };
    return FACTORS.map(f => ({ id: f.id, label: f.label, ask: f.ask, ...out[f.id] }));
  }

  /** What's still needed before filing: [text] */
  function missing(caseData) {
    const r = state(caseData);
    const out = [];
    if (!r.stop) out.push("What exactly the court should order stopped (or done).");
    factors(caseData).filter(f => f.level === "missing").forEach(f => out.push(`${f.label}: ${f.text}`));
    if (r.kind === "tro" && r.withoutNotice) {
      if (!r.noticeEfforts) out.push("The efforts made to tell the other side (calls, emails, when), or why none were made.");
      if (!r.whyNoNotice) out.push("Why the court should act before the other side can be heard.");
    }
    return out;
  }

  /** The day a TRO ends on its own: entered + 14 days (federal) or 30 days (Georgia) */
  function expiresOn(caseData, { law = "US" } = {}) {
    const r = state(caseData);
    return r.kind === "tro" && r.enteredOn ? addDays(r.enteredOn, rulesFor(law).troDays) : "";
  }

  function deadlineEntries(caseData, { law = "US", today = todayIso() } = {}) {
    const r = state(caseData);
    const rules = rulesFor(law);
    const out = [];
    if (r.hearingOn && r.hearingOn >= today) out.push({ id: "emergency-hearing", type: "court", kind: "hearing", title: `Hearing on the ${KINDS[r.kind].toLowerCase()}`, due: r.hearingOn, rule: rules.rule, steps: ["Bring the declaration, the exhibits it cites and a proposed order.", "Entered from memory; check the rule."], servedOn: r.filedOn, method: "", count: 1, done: false });
    const ends = expiresOn(caseData, { law });
    if (ends && ends >= today) out.push({ id: "tro-expires", type: "court", kind: "order", title: "Temporary restraining order ends", due: ends, rule: `${rules.notice} (${rules.troDays} days unless extended)`, steps: ["Ask for a preliminary injunction hearing before it ends, or for an extension for good cause.", "Entered from memory; check the rule."], servedOn: r.enteredOn, method: "", count: 1, done: false });
    return out;
  }

  const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
  const h = t => `<p style="font-weight: bold; text-align: center;">${t}</p>`;

  function motionHtml(caseData, { law = "US", role = "Plaintiff", other = "Defendant" } = {}) {
    const r = state(caseData);
    const rules = rulesFor(law);
    const f = factors(caseData);
    const by = id => f.find(x => x.id === id);
    const what = r.kind === "tro" ? "a temporary restraining order" : "a preliminary injunction";
    const facts = pickedFacts(caseData);
    return [
      p(`${esc(role)} moves under ${esc(rules.rule)} for ${what}${r.kind === "tro" ? " and a preliminary injunction" : ""} ordering ${esc(other)} to ${esc(r.stop || "[say what the court should order stopped]")}. The facts are set out in the declaration filed with this motion.`),
      h("I. FACTS"),
      r.harm ? p(esc(r.harm)) : "",
      facts.length ? `<ol>${facts.map(x => `<li>${x.date ? `${esc(x.date)}: ` : ""}${esc(x.text)}</li>`).join("")}</ol>` : "",
      h("II. ARGUMENT"),
      p(`A court weighs four things: whether the movant is likely to win on the merits, whether the movant will suffer irreparable harm without relief, whether the balance of hardships favors relief, and whether relief serves the public interest.`),
      p(`<strong>A. Likelihood of success.</strong> ${esc(by("merits").text)}`),
      by("merits").points.length > 1 ? `<ul>${by("merits").points.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "",
      p(`<strong>B. Irreparable harm.</strong> ${esc(r.harm || "[Explain why the harm is happening now and why money later cannot fix it.]")}`),
      p(`<strong>C. Balance of hardships.</strong> ${esc(r.balance || "[Compare the cost of the order to the other side with the harm without it.]")}`),
      p(`<strong>D. Public interest.</strong> ${esc(r.publicInterest || "[Explain why the order serves, or does not harm, the public.]")}`),
      r.kind === "tro" && r.withoutNotice ? p(`<strong>E. Relief without notice.</strong> As set out in the certification filed with this motion under ${esc(rules.notice)}, immediate and irreparable injury will result before ${esc(other)} can be heard in opposition.`) : "",
      p(`<strong>Security.</strong> Under ${esc(rules.bond)}, ${esc(role)} asks the Court to set security in the amount of ${esc(r.bond || "[amount]")}${r.bond ? "" : ", or to waive or set nominal security"}.`),
      h("III. RELIEF REQUESTED"),
      p(`${esc(role)} asks the Court to enter the proposed order filed with this motion, ordering ${esc(other)} to ${esc(r.stop || "[relief]")}, and to set a hearing on a preliminary injunction.`)
    ].join("");
  }

  function declarationHtml(caseData, { law = "US", name = "" } = {}) {
    const r = state(caseData);
    const facts = pickedFacts(caseData);
    const items = [`I am ${esc(name || "[your name]")}, over 18 years old, and I have personal knowledge of the facts below.`];
    facts.forEach(x => items.push(`${x.date ? `On or about ${esc(x.date)}, ` : ""}${esc(x.text)}`));
    if (r.harm) items.push(esc(r.harm));
    const sworn = isGA(law)
      ? `<p>______________________________<br>${esc(name || "[Your name]")}</p><p>Sworn to and subscribed before me this ____ day of ____________, 20__.</p><p>______________________________<br>Notary Public</p>`
      : `<p>I declare under penalty of perjury that the foregoing is true and correct (28 U.S.C. § 1746). Executed on ____________.</p><p>______________________________<br>${esc(name || "[Your name]")}</p>`;
    return `<ol>${items.map(t => `<li style="margin-bottom: 8pt;">${t}</li>`).join("")}</ol>${sworn}`;
  }

  function certificationHtml(caseData, { law = "US", name = "", other = "Defendant" } = {}) {
    const r = state(caseData);
    const rules = rulesFor(law);
    return [
      p(`Under ${esc(rules.notice)}, I certify:`),
      `<ol><li>Efforts made to give notice to ${esc(other)}: ${esc(r.noticeEfforts || "[when and how you tried to reach them, or why you did not]")}</li>
        <li>Why notice should not be required before the Court acts: ${esc(r.whyNoNotice || "[what would happen before they could be heard]")}</li></ol>`,
      isGA(law) ? `<p>______________________________<br>${esc(name || "[Your name]")}</p><p>Sworn to and subscribed before me this ____ day of ____________, 20__.</p><p>______________________________<br>Notary Public</p>`
        : `<p>I declare under penalty of perjury that the foregoing is true and correct (28 U.S.C. § 1746). Executed on ____________.</p><p>______________________________<br>${esc(name || "[Your name]")}</p>`
    ].join("");
  }

  function proposedOrderHtml(caseData, { law = "US", role = "Plaintiff", other = "Defendant" } = {}) {
    const r = state(caseData);
    const rules = rulesFor(law);
    const tro = r.kind === "tro";
    return [
      p(`This matter came before the Court on ${esc(role)}'s motion for ${tro ? "a temporary restraining order" : "a preliminary injunction"}. Having considered the motion, the declaration and the record, the Court finds that ${esc(role)} is likely to succeed on the merits, is likely to suffer irreparable harm without relief, that the balance of hardships favors relief, and that relief is in the public interest.`),
      tro && r.withoutNotice ? p(`The Court further finds that immediate and irreparable injury will result before ${esc(other)} can be heard in opposition, because ____________________.`) : "",
      p(`It is ORDERED that ${esc(other)}, and those acting in concert with ${esc(other)} who receive actual notice of this Order, shall ${esc(r.stop || "________________")}.`),
      p(`Security is set at ${esc(r.bond || "$________")} under ${esc(rules.bond)}.`),
      tro ? p(`This Order was entered at ____ __.m. on ____________, 20__, and expires ${rules.troDays} days after entry unless extended for good cause or by consent. A hearing on a preliminary injunction is set for ____________, 20__, at ____ __.m.`) : "",
      p("SO ORDERED this ____ day of ____________, 20__.")
    ].join("");
  }

  return { KINDS, RULES, FACTORS, state, set, harmCandidates, factors, missing, expiresOn, deadlineEntries, motionHtml, declarationHtml, certificationHtml, proposedOrderHtml };
});
