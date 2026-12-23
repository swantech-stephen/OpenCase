// Defamation (#899). Someone published a false statement of fact that hurt a person's reputation (a post, a review,
// an article, a letter to an employer): each statement with its exact words, where and when it was published and who
// saw it, why it's false, the harm, the state's short time limit (limitations.js, counted from each publication),
// states that want a retraction request first, and drafts. Kept as:
//
//   caseData.defamation = { state, speaker, speakerKind: person|business|media, harm, retractionSentOn, notes,
//     statements: [{ id, words, where, url, publishedOn, kind: written|spoken, seenBy, why, proof }] }
//
// Pure logic with no DOM code, shared by the browser (window.Defamation) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Defamation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);
  const lim = () => (typeof module === "object" && module.exports ? require("./limitations") : self.Limitations);

  const SPEAKER = { person: "A person", business: "A business", media: "A newspaper, broadcaster or news site" };
  const KIND = { written: "Written (libel)", spoken: "Spoken (slander)" };
  // Retraction requests. media: only for newspapers and broadcasters. days: how long to wait after the request.
  const RETRACTION = {
    FL: { cite: "Fla. Stat. § 770.01", media: true, days: 5, text: "Before suing a newspaper, broadcaster or other media defendant, give written notice at least 5 days ahead naming the false statements." },
    CA: { cite: "Cal. Civ. Code § 48a", media: true, days: 21, text: "Against a newspaper or broadcaster, demand a correction within 20 days of learning of it; without one, only special (money) damages can be recovered." },
    TX: { cite: "Tex. Civ. Prac. & Rem. Code § 73.055", media: false, days: 0, text: "Ask for a correction, clarification or retraction within the time limit (within 90 days of learning of it to keep exemplary damages)." },
    GA: { cite: "O.C.G.A. § 51-5-11", media: false, days: 7, text: "Ask for a correction or retraction at least 7 days before suing if you want punitive damages." },
    NC: { cite: "N.C. Gen. Stat. § 99-1", media: true, days: 10, text: "Before suing a newspaper or broadcaster, give written notice at least 10 days ahead naming the statements." }
  };
  // Anti-SLAPP laws: a suit over speech on a public issue can be dismissed early and the person who sued made to pay fees.
  const ANTI_SLAPP = { CA: "Cal. Civ. Proc. Code § 425.16", TX: "Tex. Civ. Prac. & Rem. Code ch. 27", GA: "O.C.G.A. § 9-11-11.1", FL: "Fla. Stat. § 768.295", NY: "N.Y. Civ. Rights Law §§ 70-a, 76-a",
    WA: "Wash. Rev. Code ch. 4.105", OR: "Or. Rev. Stat. § 31.150", NV: "Nev. Rev. Stat. § 41.660", CO: "Colo. Rev. Stat. § 13-20-1101", IL: "735 ILCS 110", VA: "Va. Code § 8.01-223.2" };

  function read(caseData) {
    const t = caseData && caseData.defamation && typeof caseData.defamation === "object" ? caseData.defamation : {};
    return {
      state: str(t.state).toUpperCase().slice(0, 2), speaker: str(t.speaker), speakerKind: SPEAKER[t.speakerKind] ? t.speakerKind : "", harm: str(t.harm), notes: str(t.notes),
      retractionSentOn: ISO.test(str(t.retractionSentOn)) ? str(t.retractionSentOn) : "",
      statements: (Array.isArray(t.statements) ? t.statements : []).filter(x => x && typeof x === "object" && str(x.words)).map(x => ({ id: str(x.id), words: str(x.words), where: str(x.where), url: str(x.url),
        publishedOn: ISO.test(str(x.publishedOn)) ? str(x.publishedOn) : "", kind: x.kind === "spoken" ? "spoken" : "written", seenBy: str(x.seenBy), why: str(x.why), proof: str(x.proof) }))
        .sort((a, b) => (a.publishedOn || "9999").localeCompare(b.publishedOn || "9999"))
    };
  }
  const save = (caseData, t) => { caseData.defamation = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("speakerKind" in f && str(f.speakerKind) && !SPEAKER[f.speakerKind]) return { error: `speakerKind is one of: ${Object.keys(SPEAKER).join(", ")}.` };
    if ("retractionSentOn" in f && str(f.retractionSentOn) && !ISO.test(str(f.retractionSentOn))) return { error: "retractionSentOn should be YYYY-MM-DD." };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    ["speaker", "speakerKind", "harm", "notes", "retractionSentOn"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    return { record: save(caseData, t) };
  }
  function addStatement(caseData, f = {}) {
    if (!str(f.words)) return { error: "Give the exact words of the statement." };
    if (str(f.publishedOn) && !ISO.test(str(f.publishedOn))) return { error: "publishedOn should be YYYY-MM-DD." };
    if (str(f.kind) && !KIND[f.kind]) return { error: "kind is written or spoken." };
    const t = read(caseData), x = { id: id(), words: str(f.words), where: str(f.where), url: str(f.url), publishedOn: str(f.publishedOn), kind: f.kind === "spoken" ? "spoken" : "written", seenBy: str(f.seenBy), why: str(f.why), proof: str(f.proof) };
    t.statements.push(x); save(caseData, t);
    return { statement: x };
  }
  function removeStatement(caseData, rid) {
    const t = read(caseData), n = t.statements.length;
    t.statements = t.statements.filter(x => x.id !== rid);
    if (t.statements.length === n) return { error: `No statement ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  const stateOf = (caseData, t) => t.state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase().slice(0, 2);
  function retractionRule(caseData) {
    const t = read(caseData), r = RETRACTION[stateOf(caseData, t)];
    if (!r || (r.media && t.speakerKind && t.speakerKind !== "media")) return null;
    return { state: stateOf(caseData, t), ...r };
  }
  /** Each statement's own time limit, counted from its publication. */
  function dates(caseData) {
    const t = read(caseData), Lim = lim(), p = Lim && Lim.periodFor(stateOf(caseData, t), "defamation"), r = retractionRule(caseData);
    const rows = t.statements.map(s => ({ id: s.id, publishedOn: s.publishedOn, limitBy: p && s.publishedOn ? Lim.addYears(s.publishedOn, p.years) : "" }));
    const open = rows.filter(x => x.limitBy).map(x => x.limitBy).sort();
    return { years: p ? p.years : null, cite: p ? p.cite : "", rows, firstLimit: open[0] || "", retractionWaitUntil: r && r.days && t.retractionSentOn ? addDays(t.retractionSentOn, r.days) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), r = retractionRule(caseData), st = stateOf(caseData, t), out = [];
    if (!t.statements.length) out.push("Add each statement with its exact words. Defamation is about specific words, not the general impression.");
    if (t.statements.some(s => !s.publishedOn)) out.push("Give each statement's publication date; the time limit runs from it.");
    if (t.statements.some(s => s.url) ) out.push("Capture each post or page now (Web capture) with the date and address showing; posts get edited and deleted.");
    if (!st) out.push("Pick your state to see its time limit and its rules on retraction requests.");
    else if (!d.cite) out.push(`No defamation time limit for ${st} is listed here; it is often 1 or 2 years from publication. Check your state's law.`);
    const past = d.rows.filter(x => x.limitBy && x.limitBy < today).length;
    if (past) out.push(`${past} statement${past === 1 ? "" : "s"} may be past the ${d.years}-year limit (${d.cite}).`);
    const soon = d.rows.filter(x => x.limitBy && x.limitBy >= today && x.limitBy <= addDays(today, 90)).length;
    if (soon) out.push(`${soon} statement${soon === 1 ? "" : "s"} reach the time limit within 90 days.`);
    if (r) out.push(`${r.state}: ${r.text} (${r.cite})`);
    out.push("Opinions (\"I think he's a jerk\"), exaggeration and true statements usually aren't defamation. The strongest claims are false statements of fact that can be checked, like a crime or a lie about your work.");
    out.push(`Anti-SLAPP: ${ANTI_SLAPP[st] ? `${st}'s law (${ANTI_SLAPP[st]})` : "many states have a law that"} lets a defendant ask to dismiss a suit over speech on a public issue early, and the person who sued may have to pay their fees.`);
    if (t.speakerKind === "media") out.push("If you are a public figure or the topic is a public matter, you may have to show the speaker knew it was false or recklessly ignored the truth.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Email or phone]`);
  const quote = s => `<li>&ldquo;${esc(s.words)}&rdquo;${s.where ? `, ${esc(s.where)}` : ""}${s.url ? ` (${esc(s.url)})` : ""}${s.publishedOn ? `, ${longDate(s.publishedOn)}` : ""}${s.why ? `<br><em>This is false because:</em> ${esc(s.why)}` : ""}</li>`;

  /** Retraction and removal demand to the speaker */
  function retractionHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), r = retractionRule(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.speaker) || "[Name]"}<br>[Address or email]`)}${p("Re: Request to retract and remove false statements")}`
      + p(`${t.speaker ? `${esc(t.speaker)}:` : "To whom it may concern:"}`)
      + p("You published the following statements about me. They are false statements of fact:")
      + `<ul>${t.statements.map(quote).join("") || "<li>[Quote each statement]</li>"}</ul>`
      + (t.harm ? p(`These statements have caused me harm: ${esc(t.harm)}.`) : "")
      + p("I ask that you, within 10 days: (1) remove the statements wherever you posted them; (2) publish a correction in the same place and manner; and (3) keep all records of the posts, messages and accounts involved.")
      + (r ? p(`This request is made under ${r.cite}.`) : "")
      + sign(name);
  }
  /** Preservation request to the platform or website that hosts the statements */
  function preserveHtml(caseData, { name = "", platform = "" } = {}) {
    const t = read(caseData), online = t.statements.filter(s => s.url || s.where);
    return `${p(longDate(todayIso()))}${p(`${esc(platform) || "[Platform or website]"}<br>Legal or trust and safety department`)}${p("Re: Request to preserve content and account records")}`
      + p("I am asking you to preserve, and not delete, the following content and the records of the account that posted it:")
      + `<ul>${online.map(s => `<li>${s.url ? esc(s.url) : esc(s.where)}${s.publishedOn ? `, posted ${longDate(s.publishedOn)}` : ""}</li>`).join("") || "<li>[Link to each post]</li>"}</ul>`
      + p(`Please keep the posts and any edits, the account${t.speaker ? ` (${esc(t.speaker)})` : ""} registration details, IP and login records, and messages related to the posts, until I tell you the matter is resolved or a court orders otherwise. I may seek this information by subpoena.`)
      + sign(name);
  }
  /** A timeline of the statements */
  function timelineHtml(caseData) {
    const t = read(caseData), d = dates(caseData);
    return p(`<strong>Statements by ${esc(t.speaker) || "[speaker]"}</strong>`)
      + `<table style="border-collapse: collapse; width: 100%;"><tr>${["Date", "Words", "Where", "Seen by", "Why false", "Time limit"].map(h => `<th style="text-align:left; border-bottom: 1px solid #000; padding: 4px;">${h}</th>`).join("")}</tr>`
      + t.statements.map(s => `<tr><td style="padding: 4px;">${longDate(s.publishedOn) || "?"}</td><td style="padding: 4px;">&ldquo;${esc(s.words)}&rdquo;</td><td style="padding: 4px;">${esc(s.where)}${s.url ? `<br>${esc(s.url)}` : ""}</td><td style="padding: 4px;">${esc(s.seenBy)}</td><td style="padding: 4px;">${esc(s.why)}${s.proof ? `<br>Proof: ${esc(s.proof)}` : ""}</td><td style="padding: 4px;">${longDate((d.rows.find(x => x.id === s.id) || {}).limitBy) || "—"}</td></tr>`).join("")
      + "</table>" + (t.harm ? p(`Harm: ${esc(t.harm)}`) : "");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.defamation) return [];
    const t = read(caseData), d = dates(caseData), r = retractionRule(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "defamation", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    d.rows.forEach(x => { const s = t.statements.find(y => y.id === x.id); push(`dfm-limit-${x.id}`, `Time limit for "${s.words.slice(0, 40)}${s.words.length > 40 ? "…" : ""}"`, x.limitBy, `${d.years} year${d.years === 1 ? "" : "s"} from publication (${d.cite})`, ["File before this date or lose the claim for this statement."]); });
    if (r && d.retractionWaitUntil) push("dfm-retraction", "Retraction request: earliest day to file", d.retractionWaitUntil, `${r.days} days after the request (${r.cite})`, ["Check whether a correction was published."]);
    return out;
  }

  return { SPEAKER, KIND, RETRACTION, ANTI_SLAPP, read, set, addStatement, removeStatement, retractionRule, dates, warnings, retractionHtml, preserveHtml, timelineHtml, deadlineEntries };
});
