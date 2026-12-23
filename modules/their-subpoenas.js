// Their subpoenas (issue #656): when the other side subpoenas our bank, employer, doctor or phone company.
// Keeps each one with when notice reached us and the compliance date, flags requests that reach beyond the case
// (years before anything happened, every account, other people), privileged or medical records and a short time
// to comply, works out the deadline to object, and drafts a written objection, a motion to quash or modify and a
// proposed order. Pure logic shared by the browser and the tests.
//
//   caseData.theirSubpoenas = [{ id: "TS1", recipient, items: [text], noticedOn, complyOn, decisions: { flagKey: true }, produced: [uid], notes }]
//   TheirSubpoenas.list / find / add / edit / flags / objectBy / missing / objectionHtml / motionHtml / proposedOrderHtml / deadlineEntries
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TheirSubpoenas = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const medical = () => (isNode ? require("./medical-records") : self.MedicalRecords);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const RULES = {
    US: { quash: "Fed. R. Civ. P. 45(d)(3)", object: "Fed. R. Civ. P. 45(d)(2)(B)", notice: "Fed. R. Civ. P. 45(a)(4)", objectDays: 14 },
    GA: { quash: "O.C.G.A. § 9-11-45", object: "O.C.G.A. § 9-11-45", notice: "O.C.G.A. § 9-11-45", objectDays: 14 }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.US;

  const list = caseData => (Array.isArray(caseData.theirSubpoenas) ? caseData.theirSubpoenas : (caseData.theirSubpoenas = []));
  const find = (caseData, id) => list(caseData).find(s => str(s.id).toLowerCase() === str(id).trim().toLowerCase()) || null;

  function clean(f) {
    const items = (Array.isArray(f.items) ? f.items : str(f.items).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter(Boolean).slice(0, 60);
    return { recipient: str(f.recipient).trim().slice(0, 200), items, noticedOn: iso(f.noticedOn), complyOn: iso(f.complyOn), notes: str(f.notes).trim().slice(0, 2000) };
  }
  function add(caseData, fields) {
    const c = clean(fields);
    if (!c.recipient) return { error: "Name who they subpoenaed." };
    if (!c.items.length) return { error: "List what the subpoena asks for, one item per line." };
    const n = list(caseData).reduce((m, s) => Math.max(m, Number(str(s.id).replace(/\D/g, "")) || 0), 0) + 1;
    const s = { id: `TS${n}`, ...c, decisions: {}, produced: [] };
    list(caseData).push(s);
    return { subpoena: s };
  }
  function edit(caseData, id, fields) {
    const s = find(caseData, id);
    if (!s) return { error: `No subpoena ${id}.` };
    const c = clean({ ...s, ...fields });
    if (!c.recipient) return { error: "Name who they subpoenaed." };
    Object.assign(s, c);
    if (fields.decisions && typeof fields.decisions === "object") s.decisions = { ...(s.decisions || {}), ...fields.decisions };
    return { subpoena: s };
  }

  /** The earliest dated event in the chronology, to judge how far back a request reaches */
  function caseStart(caseData) {
    const years = (caseData.timeline || []).map(t => str(t.date).match(/\b(19|20)\d{2}\b/)).filter(Boolean).map(m => Number(m[0]));
    return years.length ? Math.min(...years) : null;
  }

  const ALL = /\b(any and all|all (documents|records|statements|communications|accounts|files)|every (account|record|document))\b/i;
  const NO_DATES = /\b(19|20)\d{2}\b|\bfrom\b.*\bto\b|\bthrough\b|\bbetween\b|\bsince\b|\bperiod\b/i;
  const PRIVILEGE = /\b(attorney|lawyer|counsel|legal advice|privileged|work product)\b/i;
  const MED = /\b(medical|health|diagnos\w*|treatment|prescription\w*|pharmacy|mental|psychiatr\w*|therap\w*|counseling|HIPAA|hospital)\b/i;
  const OTHERS = /\b(spouse|wife|husband|children|child|family|household|joint|co-?signer|roommate|third part(y|ies))\b/i;
  const PERSONAL = /\b(social security|SSN|tax returns?|passwords?|location|GPS|browsing|text messages|call logs?)\b/i;

  /**
   * What may be wrong with it, each with the ground a court would weigh. Each flag has a key, so the user can
   * keep or drop it; a party usually may challenge a subpoena to someone else only for its own privilege or
   * privacy interest in the records, so every flag says what interest of ours it touches.
   */
  function flags(caseData, s) {
    const out = [];
    const start = caseStart(caseData);
    const add = (key, item, ground, why) => out.push({ key, item, ground, why });
    if (s.noticedOn && s.complyOn) {
      const days = daysBetween(s.noticedOn, s.complyOn);
      if (days < 14) add("time", -1, "reasonable time", `Only ${days} day${days === 1 ? "" : "s"} between notice to us and the compliance date, which may not be a reasonable time to comply or to object.`);
    }
    if (s.complyOn && s.noticedOn && s.complyOn <= s.noticedOn) add("notice", -1, "notice", "The compliance date was on or before the day we got notice; notice must come before the subpoena is served.");
    const health = medical() && medical().isHealthProvider(s.recipient);
    (s.items || []).forEach((t, i) => {
      if (ALL.test(t) && !NO_DATES.test(t)) add(`broad-${i}`, i, "overbreadth", "Asks for everything with no dates; it may reach far beyond the events of the case.");
      const years = (t.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
      if (start && years.length && Math.min(...years) < start - 2) add(`early-${i}`, i, "relevance", `Reaches back to ${Math.min(...years)}, years before the first event in the chronology (${start}).`);
      if (PRIVILEGE.test(t)) add(`privilege-${i}`, i, "privilege", "May reach communications with a lawyer or other privileged material.");
      if (MED.test(t) || health) add(`medical-${i}`, i, "medical privacy", "Medical or mental-health records: these need HIPAA protections (a signed authorization, notice to the patient or a qualified protective order).");
      if (OTHERS.test(t)) add(`others-${i}`, i, "third-party privacy", "Reaches other people's records (family, joint accounts), not only the parties'.");
      if (PERSONAL.test(t)) add(`personal-${i}`, i, "privacy", "Asks for sensitive personal information; ask for redaction or a protective order if it must be produced.");
    });
    const seen = new Set();
    return out.filter(f => (seen.has(f.key) ? false : seen.add(f.key)));
  }

  /** The flags the user kept (all of them until the user drops one) */
  const kept = (caseData, s) => flags(caseData, s).filter(f => (s.decisions || {})[f.key] !== false);

  /** Object before the earlier of the compliance date and 14 days after service (Rule 45(d)(2)(B)); ask to quash before compliance */
  function objectBy(s, l = "US") {
    const r = law(l);
    const fourteen = s.noticedOn ? addDays(s.noticedOn, r.objectDays) : "";
    const cands = [fourteen, s.complyOn].filter(Boolean).sort();
    return { objectBy: cands[0] || "", quashBy: s.complyOn || "" };
  }

  function missing(caseData, s) {
    const out = [];
    if (!s.noticedOn) out.push("Enter the day notice of the subpoena reached you; the time to object runs from service.");
    if (!s.complyOn) out.push("Enter the compliance date on the subpoena; a motion to quash must be filed before it.");
    if (!kept(caseData, s).length) out.push("No grounds kept. A party usually needs a personal interest in the records (privilege, privacy) to challenge a subpoena to someone else.");
    return out;
  }

  const groundsList = (caseData, s) => {
    const ks = kept(caseData, s);
    return ks.length ? `<ol>${ks.map(f => `<li>${f.item >= 0 ? `Request ${f.item + 1} (“${esc((s.items || [])[f.item])}”): ` : ""}${esc(f.why)}</li>`).join("")}</ol>` : "<p>[State the grounds.]</p>";
  };

  /** A letter to the issuing party with written objections */
  function objectionHtml(caseData, s, { law: l = "US", sender = "", to = "", caseName = "" } = {}) {
    const r = law(l);
    return `<div data-template="subpoena-objection">
      <p>${esc(to || "Counsel for the issuing party")}</p>
      <p>Re: ${esc(caseName)}: subpoena to ${esc(s.recipient)}</p>
      <p>Under ${esc(r.object)}, I object to the subpoena served on ${esc(s.recipient)}${s.complyOn ? `, with a compliance date of ${esc(s.complyOn)}` : ""}, on these grounds:</p>
      ${groundsList(caseData, s)}
      <p>Please withdraw or narrow the subpoena and tell ${esc(s.recipient)} not to produce records until these objections are resolved. I am willing to confer about narrowing it.</p>
      <p>Sincerely,<br>${esc(sender)}</p>
    </div>`;
  }

  /** The body of a motion to quash or modify */
  function motionHtml(caseData, s, { law: l = "US", role = "Plaintiff", other = "Defendant", modify = false } = {}) {
    const r = law(l);
    const items = (s.items || []).map((t, i) => `<li>${esc(t)}</li>`).join("");
    return `<p>${esc(role)} moves under ${esc(r.quash)} to ${modify ? "modify" : "quash"} the subpoena ${esc(other)} served on ${esc(s.recipient)}${s.complyOn ? `, with a compliance date of ${esc(s.complyOn)}` : ""}.</p>
      <p><strong>What the subpoena asks for.</strong></p><ol>${items}</ol>
      <p><strong>${esc(role)}'s interest.</strong> The records concern ${esc(role)} personally. ${esc(role)} has a personal right or privilege in them and so may challenge the subpoena though it is directed to ${esc(s.recipient)}.</p>
      <p><strong>Grounds.</strong> A court must quash or modify a subpoena that fails to allow a reasonable time to comply, requires disclosure of privileged or other protected matter, or subjects a person to undue burden.</p>
      ${groundsList(caseData, s)}
      ${s.noticedOn ? `<p>${esc(role)} received notice of the subpoena on ${esc(s.noticedOn)} and files this motion before the compliance date.</p>` : ""}
      <p>${esc(role)} asks the Court to ${modify ? "modify the subpoena by limiting it to the parties, the events at issue and the dates of those events, and by ordering that any medical or personal records be produced only under a protective order" : "quash the subpoena"}, and to order ${esc(s.recipient)} not to produce records until the Court rules.</p>`;
  }

  function proposedOrderHtml(caseData, s, { role = "Plaintiff", modify = false } = {}) {
    return `<p>Having considered ${esc(role)}'s motion to ${modify ? "modify" : "quash"} the subpoena served on ${esc(s.recipient)}, the Court ORDERS:</p>
      <p>The motion is GRANTED. ${modify ? "The subpoena is MODIFIED and limited to the parties, the events at issue and the dates of those events; any medical or personal records shall be produced only under a protective order." : "The subpoena is QUASHED."}</p>
      <p>SO ORDERED this ____ day of __________, 20__.</p>
      <p>______________________________<br>Judge</p>`;
  }

  /** The time to object, on the deadline list until a production or the compliance date passes */
  function deadlineEntries(caseData, { today = todayIso(), law: l = "US" } = {}) {
    return list(caseData).filter(s => !(s.produced || []).length).map(s => ({ s, d: objectBy(s, l) })).filter(x => x.d.objectBy && x.d.objectBy >= today)
      .map(({ s, d }) => ({ id: `their-subpoena-${s.id}`, type: "discovery", kind: "subpoena-objection", title: `Object to their subpoena to ${s.recipient}`, due: d.objectBy,
        rule: `Written objections before the earlier of the compliance date and 14 days after service (${law(l).object}); a motion to quash before the compliance date. Check your court's rules.`,
        steps: ["Review the flagged requests.", "Send written objections or file a motion to quash or modify.", "Ask the recipient to hold the records until it's resolved."], servedOn: s.noticedOn, method: "", count: 1, done: false }));
  }

  return { RULES, list, find, add, edit, flags, kept, objectBy, missing, objectionHtml, motionHtml, proposedOrderHtml, deadlineEntries, caseStart };
});
