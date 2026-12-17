// Notes from the jury during deliberations (#739). The jury may send a question on the law, ask to see an exhibit or
// rehear testimony, or say it's deadlocked. The court usually reads each note to both sides and asks for a proposed
// answer; an objection to the court's answer must be made on the record before it goes to the jury. This logs each
// note with our proposed answer, the court's answer and our objection, suggests answers (refer to the charge, send
// only admitted exhibits, read back both direct and cross), and warns about a deadlock charge.
// Pure logic shared with the tests; the window is open-jury-notes.js.
//   caseData.juryNotes = [{ id "JN1", day, time, text, kind, ours, court, objection, objectedOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JuryNotes = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const live = () => (isNode ? require("./live-trial") : self.LiveTrial);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const hhmm = v => (/^\d{2}:\d{2}$/.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clause = v => str(v).replace(/[.\s]+$/, "");

  const KINDS = { question: "A question about the law", evidence: "Asks to see an exhibit", testimony: "Asks to rehear testimony", deadlock: "Says they can't agree", other: "Other" };
  const STATUS = { "needs-answer": "Propose an answer", waiting: "Waiting for the court", check: "Court answered: object if you disagree", objected: "Objected on the record", "not-on-record": "Put the objection on the record" };

  /** Guesses the kind of a note from its words, for a new note. */
  function guessKind(text) {
    const t = str(text).toLowerCase();
    if (/\b(can'?t|cannot|unable to) (agree|reach)|deadlock|hung|split \d+|stuck|impasse/.test(t)) return "deadlock";
    if (/\b(read ?back|transcript|testimony|testif|what did .* say|hear .* again)/.test(t)) return "testimony";
    if (/\b(exhibit|see the|look at|photo|picture|document|contract|video|copy of)\b/.test(t)) return "evidence";
    if (/\b(what does|define|definition|mean|meaning|law|instruction|charge|burden|allowed to|can we|do we have to|must we)\b/.test(t)) return "question";
    return "other";
  }

  const list = c => (Array.isArray(c && c.juryNotes) ? c.juryNotes : []);
  const clean = n => ({ id: str(n.id), day: iso(n.day), time: hhmm(n.time), text: str(n.text).slice(0, 4000), kind: KINDS[n.kind] ? n.kind : "other",
    ours: str(n.ours).slice(0, 4000), court: str(n.court).slice(0, 4000), objection: str(n.objection).slice(0, 4000), objectedOn: iso(n.objectedOn) });

  /** Read-only list of notes, oldest first. */
  function state(caseData) { return list(caseData).filter(n => n && n.id).map(clean).sort((a, b) => (a.day + a.time < b.day + b.time ? -1 : a.day + a.time > b.day + b.time ? 1 : 0)); }
  function find(caseData, id) { return state(caseData).find(n => n.id === id) || null; }
  function add(caseData, fields = {}) {
    if (!str(fields.text)) return { error: "Copy the jury's note word for word." };
    const all = list(caseData).filter(n => n && n.id).map(clean);
    const num = all.reduce((m, n) => Math.max(m, Number(n.id.replace(/\D/g, "")) || 0), 0) + 1;
    const note = clean({ kind: guessKind(fields.text), ...fields, id: `JN${num}` });
    caseData.juryNotes = [...all, note];
    return { note };
  }
  function edit(caseData, id, fields = {}) {
    const all = list(caseData).filter(n => n && n.id).map(clean), i = all.findIndex(n => n.id === id);
    if (i < 0) return { error: `No jury note ${id}.` };
    all[i] = clean({ ...all[i], ...fields, id });
    caseData.juryNotes = all;
    return { note: all[i] };
  }
  function remove(caseData, id) { caseData.juryNotes = list(caseData).filter(n => n && n.id !== id); return state(caseData); }

  function admitted(caseData) {
    const L = live();
    return (L ? L.exhibits(caseData) : []).filter(x => x.status === "admitted").map(x => ({ label: str(x.label), about: str(x.ex && (x.ex.title || x.ex.description || x.ex.name)) }));
  }
  const words = t => str(t).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 3);

  /** Suggestions for answering one note. */
  function suggestions(caseData, id) {
    const n = find(caseData, id);
    if (!n) return [];
    const out = [];
    if (n.kind === "question") {
      out.push("Ask the court to refer the jury back to the instruction it already gave on this point, rather than adding new law.");
      out.push("If the charge didn't cover it, propose a short, neutral answer that tracks the pattern instruction; avoid commenting on the evidence.");
    } else if (n.kind === "evidence") {
      const ex = admitted(caseData), want = new Set(words(n.text));
      const hits = ex.filter(x => words(`${x.label} ${x.about}`).some(w => want.has(w)) || new RegExp(`\\b${x.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(n.text));
      out.push(hits.length ? `Admitted exhibits that may be what they want: ${hits.map(x => x.label + (x.about ? ` (${x.about})` : "")).join("; ")}.` : "Check which exhibit they mean; only admitted exhibits can go to the jury.");
      out.push("Object if anything not admitted (or admitted only for a limited purpose without its instruction) would go back with them.");
    } else if (n.kind === "testimony") {
      out.push("Ask that the read-back cover both the direct and the cross on that point, so it isn't one-sided.");
      out.push("Read-backs are up to the court; you can propose telling the jury to rely on its own memory if a full read-back isn't practical.");
    } else if (n.kind === "deadlock") {
      const before = state(caseData).filter(x => x.kind === "deadlock" && x.day + x.time <= n.day + n.time).length;
      out.push("The court may give a deadlock (Allen) charge urging them to keep deliberating. Ask that it remind jurors not to give up honest convictions just to reach a verdict, and object to wording that pressures the minority.");
      out.push("Don't ask about or reveal the numerical split beyond what the note says.");
      if (before > 1) out.push(`This is deadlock note number ${before}. Repeated deadlock charges can become coercive; consider objecting or asking for a mistrial.`);
    } else out.push("Propose that the court answer only what was asked, in writing, with both sides' input on the record.");
    return out;
  }

  function status(n) {
    if (!n.ours) return "needs-answer";
    if (!n.court) return "waiting";
    if (!n.objection) return "check";
    return n.objectedOn ? "objected" : "not-on-record";
  }
  function review(caseData) { return state(caseData).map(n => ({ id: n.id, status: status(n), label: STATUS[status(n)] })); }

  function warnings(caseData) {
    const st = state(caseData), out = [];
    out.push("Ask the court to read each note to both sides, on the record, before answering it, and to give its answer in writing or in open court.");
    out.push("Object to an answer before it goes to the jury; otherwise it may be reviewable only for plain error.");
    if (st.some(n => n.kind === "evidence") && !admitted(caseData).length) out.push("No exhibits are marked admitted in Live trial; record the rulings there so the list of what can go back is right.");
    out.push("This is information, not legal advice.");
    return out;
  }

  function scriptText(caseData, id) {
    const n = find(caseData, id);
    if (!n) return "";
    const lines = [`Your Honor, as to the jury's note${n.time ? ` received at ${n.time}` : ""}, "${clause(n.text)}":`];
    lines.push(n.ours ? `We propose the Court answer: ${clause(n.ours)}.` : "We propose the Court answer: [our proposed answer].");
    if (n.objection) lines.push(`We object to the Court's proposed answer${n.court ? `, "${clause(n.court)}"` : ""}, because ${clause(n.objection)}.`);
    lines.push("We ask that the note and the answer be made part of the record.");
    return lines.join("\n");
  }
  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  function recordHtml(caseData, { party = "Plaintiff", name = "[Name]" } = {}) {
    const st = state(caseData);
    const parts = [para(`${esc(party)} submits its proposed responses to the jury's notes during deliberations, and its objections to the Court's answers, for the record.`)];
    st.forEach((n, i) => {
      parts.push(`<p><strong>Note ${i + 1}${n.day ? ` (${esc(n.day)}${n.time ? ` ${esc(n.time)}` : ""})` : ""}</strong>: "${esc(clause(n.text))}."</p>`);
      parts.push(para(`Proposed response: ${esc(clause(n.ours) || "[none proposed]")}.`));
      if (n.court) parts.push(para(`The Court's answer: ${esc(clause(n.court))}.`));
      if (n.objection) parts.push(para(`Objection: ${esc(clause(n.objection))}.${n.objectedOn ? ` Stated on the record on ${esc(n.objectedOn)}.` : ""}`));
    });
    parts.push(`<p>${esc(name)}<br>${esc(party)}</p>`);
    return parts.join("");
  }

  return { KINDS, STATUS, guessKind, state, find, add, edit, remove, admitted, suggestions, status, review, warnings, scriptText, recordHtml };
});
