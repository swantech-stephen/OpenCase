// Spoliation (#521): when evidence the other side was asked to keep (preservation letters, #500) is never produced
// or is reported lost, this lists each item with the dates that matter and drafts a motion for spoliation
// sanctions or a proposed adverse-inference instruction. Every statement cites the letter, their reply or what the
// person recorded about the loss.
//
//   caseData.spoliation = { items: { "PL1#0": { state, lostOn, how, source, prejudice, esi } }, remedies: [] }
//   state: "missing" (asked for, never produced), "lost" (reported destroyed), "produced", "kept" (they confirmed)
//
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Spoliation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const PL = () => (isNode ? require("./preservation-letters") : self.PreservationLetters);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const pretty = d => (ISO.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

  const STATES = {
    missing: "Asked for, never produced",
    lost: "They say it was deleted or lost",
    produced: "Produced",
    kept: "They confirmed they kept it"
  };
  const REMEDIES = {
    inference: "An instruction that the jury may presume the lost evidence was unfavorable to them",
    exclude: "Barring them from offering evidence or argument about what the lost evidence showed",
    fees: "The fees and costs of this motion and of the extra discovery the loss caused",
    default: "Striking their pleadings, default judgment or dismissal"
  };
  const LAWS = {
    US: {
      cite: "Fed. R. Civ. P. 37(e)",
      explain: "For electronically stored information (texts, emails, video, data), Rule 37(e) applies if it should have been kept once a lawsuit was reasonably expected, it was lost because reasonable steps weren't taken, and it can't be restored or replaced through more discovery. If the loss hurt your case, the court may order measures no greater than needed to cure that harm (Rule 37(e)(1)). The strongest remedies, an adverse-inference instruction, dismissal or default, require a finding that they acted with intent to deprive you of the information (Rule 37(e)(2)). For physical evidence, courts use their inherent power, which usually also requires bad faith for the strongest remedies.",
      duty: "A party must preserve relevant evidence once litigation is pending or reasonably anticipated.",
      strong: "Under Rule 37(e)(2), an adverse inference, dismissal or default requires a finding that the party acted with the intent to deprive another party of the information's use in the litigation."
    },
    GA: {
      cite: "Georgia's spoliation doctrine (Phillips v. Harmon, 297 Ga. 386 (2015)) and O.C.G.A. § 24-14-22",
      explain: "In Georgia, the duty to keep evidence begins when the party reasonably anticipated litigation; a preservation letter is strong proof of that. The court weighs the prejudice to you, whether it can be cured, how important the evidence was, whether they acted in good or bad faith, and the potential for abuse, and can then choose a remedy: an instruction that the jury may presume the evidence would have hurt them (O.C.G.A. § 24-14-22), excluding evidence, fees, or in serious cases striking pleadings.",
      duty: "A party has a duty to preserve relevant evidence once it actually or reasonably should have anticipated litigation, including on receipt of notice that litigation is contemplated.",
      strong: "The court considers prejudice, whether it can be cured, the evidence's practical importance, good or bad faith, and the potential for abuse in choosing a remedy."
    }
  };
  const lawOf = id => LAWS[id === "GA" ? "GA" : "US"];

  function state(caseData) {
    const s = caseData.spoliation && typeof caseData.spoliation === "object" && !Array.isArray(caseData.spoliation) ? caseData.spoliation : {};
    if (!s.items || typeof s.items !== "object" || Array.isArray(s.items)) s.items = {};
    if (!Array.isArray(s.remedies)) s.remedies = [];
    caseData.spoliation = s;
    return s;
  }

  /** Each item asked for in a letter that was sent, with what happened to it */
  function items(caseData) {
    const s = state(caseData);
    const out = [];
    for (const l of PL().list(caseData)) {
      if (!l.sentOn) continue;
      (l.items || []).forEach((text, i) => {
        const key = `${l.id}#${i}`;
        const m = s.items[key] || {};
        out.push({ key, letter: l.id, recipient: l.recipient, role: l.role, item: text, sentOn: l.sentOn, method: l.method || "",
          replyOn: l.replyOn || "", reply: l.reply || "", state: STATES[m.state] ? m.state : "missing",
          lostOn: str(m.lostOn), how: str(m.how), source: str(m.source), prejudice: str(m.prejudice),
          esi: m.esi == null ? /electronic|video|text|email|message|data|post|record|camera|footage|log|gps|location/i.test(text) : !!m.esi });
      });
    }
    return out;
  }

  /** Items that support a motion: asked for and missing or lost */
  const gone = caseData => items(caseData).filter(i => i.state === "missing" || i.state === "lost");

  function mark(caseData, key, fields = {}) {
    if (!items(caseData).some(i => i.key === key)) return { error: `No item ${key}. Items come from preservation letters that were sent.` };
    const s = state(caseData);
    const m = { ...(s.items[key] || {}) };
    if ("state" in fields) { if (!STATES[fields.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` }; m.state = fields.state; }
    if ("lostOn" in fields) { const d = str(fields.lostOn); if (d && !ISO.test(d)) return { error: "The date it was lost is YYYY-MM-DD." }; m.lostOn = d; }
    for (const k of ["how", "source", "prejudice"]) if (k in fields) m[k] = str(fields[k]);
    if ("esi" in fields) m.esi = !!fields.esi;
    s.items[key] = m;
    return { item: items(caseData).find(i => i.key === key) };
  }

  // With none ticked: the remedies that don't need proof of intent
  const DEFAULT_REMEDIES = ["exclude", "fees"];
  const chosen = caseData => (state(caseData).remedies.length ? state(caseData).remedies : DEFAULT_REMEDIES.slice());

  function setRemedies(caseData, list) {
    const s = state(caseData);
    s.remedies = (Array.isArray(list) ? list : []).filter(r => REMEDIES[r]);
    return s.remedies;
  }

  /** The order of events for one item: notice, reply, loss */
  function timeline(i) {
    const ev = [{ date: i.sentOn, what: `Preservation letter ${i.letter} sent to ${i.recipient}${i.method ? ` by ${i.method.toLowerCase()}` : ""}` }];
    if (i.replyOn) ev.push({ date: i.replyOn, what: `Reply received${i.reply ? `: ${i.reply}` : ""}` });
    if (i.state === "lost") ev.push({ date: i.lostOn, what: `Reported lost${i.how ? `: ${i.how}` : ""}` });
    if (i.state === "missing") ev.push({ date: "", what: "Never produced" });
    return ev.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  }

  /** Warnings before drafting: things the motion would need that aren't recorded */
  function gaps(caseData, law = "US") {
    const out = [];
    const g = gone(caseData);
    if (!g.length) out.push("No item is marked as never produced or lost. Mark what happened to each item asked for.");
    for (const i of g) {
      if (!i.prejudice) out.push(`${i.item}: say how losing it hurts your case (what it would have shown).`);
      if (i.state === "lost" && i.lostOn && i.lostOn < i.sentOn) out.push(`${i.item}: it was lost on ${i.lostOn}, before the letter (${i.sentOn}). Show they expected a lawsuit before then, or the duty may not have started yet.`);
      if (i.state === "missing" && !i.source) out.push(`${i.item}: cite the request or response showing you asked for it in discovery and it wasn't produced.`);
    }
    if (law !== "GA" && chosen(caseData).some(r => r === "inference" || r === "default") && g.some(i => i.esi))
      out.push("An adverse inference or default for lost electronic information needs proof they meant to deprive you of it (Rule 37(e)(2)). Say what shows intent, or ask only for measures to cure the harm.");
    return out;
  }

  const cite = i => `(Preservation Letter ${esc(i.letter)}, dated ${esc(pretty(i.sentOn))})`;

  /** The motion body (between the caption and the signature) */
  function motionBody(caseData, { law = "US", filer = "The movant", other = "the opposing party", intent = "" } = {}) {
    const L = lawOf(law);
    const g = gone(caseData);
    const remedies = chosen(caseData);
    const p = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    const h = t => `<p style="text-align:center;"><strong>${esc(t)}</strong></p>`;
    const byLetter = {};
    for (const i of g) (byLetter[i.letter] = byLetter[i.letter] || []).push(i);
    let out = p(`${esc(filer)} moves the Court for sanctions against ${esc(other)} for failing to preserve evidence after being asked in writing to keep it, under ${esc(L.cite)}.`);
    out += h("FACTS");
    for (const [id, list] of Object.entries(byLetter)) {
      const f = list[0];
      out += p(`On ${esc(pretty(f.sentOn))}, ${esc(filer)} sent ${esc(f.recipient)} a written request to preserve evidence${f.method ? `, by ${esc(f.method.toLowerCase())}` : ""}. ${cite(f)}. The request specifically asked them to keep the following: ${list.map(i => esc(i.item)).join("; ")}. ${cite(f)}.`);
      if (f.replyOn) out += p(`On ${esc(pretty(f.replyOn))}, ${esc(f.recipient)} replied${f.reply ? `: "${esc(f.reply)}"` : ""}. (Reply dated ${esc(pretty(f.replyOn))}.)`);
    }
    for (const i of g) {
      if (i.state === "lost") out += p(`${esc(i.item)} was later ${i.how ? esc(i.how.replace(/\.$/, "")) : "lost or destroyed"}${i.lostOn ? `, on or about ${esc(pretty(i.lostOn))}` : ""}${i.lostOn && i.lostOn >= i.sentOn ? ", after the request to preserve it" : ""}.${i.source ? ` (${esc(i.source)}.)` : ""}`);
      else out += p(`${esc(i.item)} has never been produced.${i.source ? ` (${esc(i.source)}.)` : ""}`);
      if (i.prejudice) out += p(`This evidence mattered: ${esc(i.prejudice.replace(/\.$/, ""))}. It cannot be replaced from another source.`);
    }
    out += h("ARGUMENT");
    out += p(`${esc(L.duty)} ${esc(other)} was on notice no later than ${esc(pretty(g.map(i => i.sentOn).sort()[0] || ""))}, when it received the preservation request. ${g[0] ? cite(g[0]) + "." : ""}`);
    out += p(`Despite that notice, the evidence described above was not preserved, and ${esc(filer)} has been prejudiced because it cannot use that evidence to prove its case.`);
    out += p(esc(L.strong) + (intent ? ` Here, the record shows intent: ${esc(intent.replace(/\.$/, ""))}.` : ""));
    out += h("RELIEF REQUESTED");
    out += `<p style="text-indent: 0.5in;">${esc(filer)} respectfully asks the Court to order:</p><ol>${remedies.map(r => `<li>${esc(REMEDIES[r])};</li>`).join("")}<li>Any other relief the Court finds just.</li></ol>`;
    return out;
  }

  /** A proposed adverse-inference instruction for the jury */
  function instructionHtml(caseData, { law = "US", party = "the defendant" } = {}) {
    const g = gone(caseData);
    const what = g.map(i => esc(i.item)).join("; ") || "[the evidence]";
    return `<p><strong>PROPOSED JURY INSTRUCTION: FAILURE TO PRESERVE EVIDENCE</strong></p>
      <p>You have heard that ${esc(party)} was asked in writing to preserve the following evidence: ${what}, and did not do so.</p>
      <p>${law === "GA"
        ? `If you find that ${esc(party)} failed to preserve evidence it had a duty to preserve, you may presume that the evidence would have been harmful to ${esc(party)}. That presumption may be rebutted by other evidence.`
        : `If you find that ${esc(party)} failed to preserve this evidence with the intent to keep it from being used in this case, you may presume that the evidence would have been unfavorable to ${esc(party)}. You are not required to make that presumption.`}</p>
      <p>Source: ${esc(lawOf(law).cite)}.</p>`;
  }

  return { STATES, REMEDIES, chosen, LAWS, lawOf, state, items, gone, mark, setRemedies, timeline, gaps, motionBody, instructionHtml };
});
