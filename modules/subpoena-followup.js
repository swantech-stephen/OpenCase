// Subpoena follow-up (#759): when a person outside the case ignores a subpoena, objects to it, or produces only part
// of it. Next steps by where it stands, a letter listing what's missing, and a motion to compel compliance; contempt
// only comes up after a court order. Kept on the subpoena (Subpoenas) as:
//
//   subpoena.followup = { objectedOn, missing: [text], letterOn, conferredOn, theirAnswer, motionOn, orderOn, orderText }
//
// Pure logic with no DOM code, shared by the browser (window.SubpoenaFollowup) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SubpoenaFollowup = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const sp = () => (isNode ? require("./subpoenas") : self.Subpoenas);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const isGA = law => str(law).toUpperCase() === "GA";
  const DATES = ["objectedOn", "letterOn", "conferredOn", "motionOn", "orderOn"];
  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const long = iso => (isDate(iso) ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "____________");

  const rule = law => (isGA(law) ? "O.C.G.A. §§ 9-11-45 and 9-11-37" : "Fed. R. Civ. P. 45(d)(2)(B)(i)");

  function followup(s) {
    const f = s.followup && typeof s.followup === "object" ? s.followup : {};
    f.missing = Array.isArray(f.missing) ? f.missing.map(str).filter(Boolean) : [];
    s.followup = f;
    return f;
  }

  function set(caseData, id, fields = {}) {
    const s = sp().find(caseData, id);
    if (!s) return { error: `No subpoena ${id}.` };
    const f = followup(s);
    for (const k of DATES) if (k in fields) { const v = str(fields[k]); if (v && !isDate(v)) return { error: "Dates are YYYY-MM-DD." }; f[k] = v; }
    ["theirAnswer", "orderText"].forEach(k => { if (k in fields) f[k] = str(fields[k]).slice(0, 4000); });
    if ("missing" in fields) f.missing = (Array.isArray(fields.missing) ? fields.missing : str(fields.missing).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "")).filter(Boolean).slice(0, 60);
    return { subpoena: s, followup: f };
  }

  const servedOn = (caseData, s) => { const e = s.serviceId ? (caseData.service || []).find(x => x.id === s.serviceId) : null; return e && isDate(e.on) ? e.on : ""; };

  /** What's still owed: the items marked missing, or every item when nothing came in */
  function missing(caseData, s) {
    const f = followup(s);
    if (f.missing.length) return f.missing;
    return (s.produced || []).length ? [] : s.items.slice();
  }

  /**
   * Where the follow-up stands and the next steps, in order. Each step: { id, text, done }.
   * state: "none" (nothing to follow up), "waiting", "ignored", "objected", "partial", "motion", "ordered".
   */
  function plan(caseData, id, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), law = "US" } = {}) {
    const s = sp().find(caseData, id);
    if (!s) return { error: `No subpoena ${id}.` };
    const f = followup(s), st = sp().status(caseData, s, today).state, served = servedOn(caseData, s);
    const owed = missing(caseData, s);
    let state = "none";
    if (f.orderOn) state = "ordered";
    else if (f.motionOn) state = "motion";
    else if (st === "objected" || f.objectedOn) state = "objected";
    else if (st === "overdue") state = "ignored";
    else if (st === "produced" && f.missing.length) state = "partial";
    else if (st === "served") state = "waiting";
    const warnings = [];
    if (state === "objected" && !isGA(law) && f.objectedOn && served && s.dueOn) {
      const limit = [s.dueOn, addDays(served, 14)].sort()[0];
      if (f.objectedOn > limit) warnings.push(`Their objections came ${f.objectedOn}, after ${limit} (the earlier of the response date and 14 days after service). Late objections can be treated as waived; say so in your letter and motion.`);
    }
    if (state === "objected" && !isGA(law)) warnings.push("Once a person outside the case objects, they don't have to produce until a court orders it. The motion goes to the court where compliance is required, and the order must protect them from significant expense (Fed. R. Civ. P. 45(d)(2)(B)).");
    if (state === "ignored" && !s.noticeId) warnings.push("No notice to the other parties is logged. Courts expect that notice before a document subpoena is served; check it was given before asking the court for help.");
    if (state === "ordered") warnings.push(isGA(law) ? "If they still don't comply with the court's order, the court can hold them in contempt (O.C.G.A. § 9-11-37(b)(1))." : "If they still don't comply with the court's order, the court can hold them in contempt (Fed. R. Civ. P. 45(g)).");
    if (state !== "none" && state !== "waiting") warnings.push(isGA(law) ? "Georgia also lets you ask a person outside the case for documents by a request under O.C.G.A. § 9-11-34(c); a motion to compel follows the same rules." : "Ask the person outside the case first, in writing; courts want to see a real attempt to work it out.");
    warnings.push("This is information, not legal advice.");
    const steps = state === "none" || state === "waiting" ? [] : [
      { id: "letter", text: `Send a letter listing what's missing${owed.length ? ` (${owed.length} item${owed.length === 1 ? "" : "s"})` : ""} and a date to comply`, done: !!f.letterOn },
      { id: "confer", text: state === "objected" ? "Talk with them about the objections: narrow the request, more time, cost, a protective order" : "Call or email to confirm they got the letter", done: !!f.conferredOn },
      { id: "motion", text: `File a motion to compel compliance (${rule(law)}) and serve it on them and the parties`, done: !!f.motionOn },
      { id: "order", text: "Log the court's order and the date to comply", done: !!f.orderOn }
    ];
    return { id: s.id, recipient: s.recipient, state, served, dueOn: s.dueOn, missing: owed, steps, warnings, followup: f };
  }

  /** Subpoenas that need follow-up, for the overview and the agent */
  const needing = (caseData, opts) => sp().list(caseData).filter(s => !s.closed).map(s => plan(caseData, s.id, opts)).filter(p => !["none", "waiting"].includes(p.state));

  /** The letter to the person outside the case */
  function letterHtml(caseData, id, { sender = "", law = "US", by = "" } = {}) {
    const s = sp().find(caseData, id), p = plan(caseData, id, { law });
    if (!s) return "";
    const info = caseData.caseInfo || {}, f = p.followup;
    return [
      `<p>${esc(long(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)))}</p>`,
      `<p>${esc(s.recipient)}${s.address ? `<br>${esc(s.address).replace(/\n/g, "<br>")}` : ""}</p>`,
      `<p>Re: Subpoena served ${esc(long(p.served))}${info.caseNumber ? `, ${esc(info.plaintiff || "")} v. ${esc(info.defendant || "")}, Case No. ${esc(info.caseNumber)}` : ""}</p>`,
      `<p>Dear ${esc(s.recipient)}:</p>`,
      p.state === "objected"
        ? `<p>I received your objections${f.objectedOn ? ` dated ${esc(long(f.objectedOn))}` : ""} to the subpoena. I'd like to work this out without asking the court for help. I'm willing to discuss narrowing the request, more time, or the cost of producing the records.</p>`
        : `<p>The subpoena asked you to ${s.kind === "testimony" ? "appear and testify" : "produce records"} by ${esc(long(s.dueOn))}. ${p.state === "partial" ? "Thank you for what you sent. The following is still outstanding:" : "I haven't received a response. The subpoena asked for:"}</p>`,
      p.missing.length ? `<ol>${p.missing.map(t => `<li>${esc(t)}</li>`).join("")}</ol>` : "",
      `<p>Please ${p.state === "objected" ? "contact me" : "provide these"} by ${esc(long(by || addDays(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), 10)))}. If we can't resolve this, I may ask the court to order compliance (${esc(rule(law))}).</p>`,
      `<p>Sincerely,<br><br>${esc(sender || "____________________")}</p>`
    ].join("\n");
  }

  /** The body of the motion to compel compliance */
  function motionHtml(caseData, id, { law = "US", party = "Plaintiff" } = {}) {
    const s = sp().find(caseData, id), p = plan(caseData, id, { law });
    if (!s) return "";
    const f = p.followup;
    const P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    let n = 1;
    return [
      P(`${esc(party)} moves the Court for an order compelling ${esc(s.recipient)}, who is not a party to this action, to comply with the subpoena served on ${esc(long(p.served))}, under ${esc(rule(law))}.`),
      P(`${n++}. The subpoena required ${esc(s.recipient)} to ${s.kind === "testimony" ? "appear and testify" : s.kind === "both" ? "appear, testify and produce documents" : "produce documents"} by ${esc(long(s.dueOn))}.${s.noticeId ? " Notice of the subpoena was given to all parties." : ""}`),
      p.state === "objected"
        ? P(`${n++}. ${esc(s.recipient)} served objections${f.objectedOn ? ` on ${esc(long(f.objectedOn))}` : ""}${f.theirAnswer ? `, stating: “${esc(f.theirAnswer.slice(0, 600))}”` : ""}. The records sought are relevant to the claims and defenses in this case and are not available from a party.`)
        : P(`${n++}. ${esc(s.recipient)} ${p.state === "partial" ? "produced only part of what was requested" : "has not responded"}.`),
      p.missing.length ? `${P(`${n++}. The following remains outstanding:`)}<ol>${p.missing.map(t => `<li>${esc(t)}</li>`).join("")}</ol>` : "",
      P(`${n++}. ${esc(party)} tried in good faith to resolve this without the Court's involvement${f.letterOn ? `, including by letter dated ${esc(long(f.letterOn))}` : ""}${f.conferredOn ? ` and by conferring on ${esc(long(f.conferredOn))}` : ""}.`),
      !isGA(law) ? P(`${n++}. ${esc(party)} is willing to bear reasonable copying costs so that compliance does not impose significant expense on ${esc(s.recipient)}.`) : "",
      P(`WHEREFORE, ${esc(party)} asks the Court to order ${esc(s.recipient)} to comply with the subpoena within fourteen days, and to grant any other relief the Court finds just.`),
      `<p style="margin-top: 12pt;"><em>This motion and any order will be served on ${esc(s.recipient)} as well as the parties.</em></p>`
    ].filter(Boolean).join("\n");
  }

  return { rule, set, missing, plan, needing, letterHtml, motionHtml };
});
