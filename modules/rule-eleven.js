// Rule 11 (#522): a self-check of our draft before filing (each fact cites evidence or says it is on information and
// belief, case citations were checked, each request names a rule), and the safe-harbor letter for a filing of
// theirs with no basis (21 days under Fed. R. Civ. P. 11(c)(2); Georgia uses O.C.G.A. § 9-15-14, with no safe harbor).
//   caseData.rule11 = [{ id: "S1", filing, filedOn, reasons: [], servedOn, method, law, withdrawn, motionDraft }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RuleEleven = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const clerkDates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const citations = () => (isNode ? require("./citation-check") : self.CitationCheck);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const LAWS = {
    US: { cite: "Fed. R. Civ. P. 11", days: 21, source: "https://www.law.cornell.edu/rules/frcp/rule_11",
      safeHarbor: "The motion must be served on the other side first and can be filed only if the filing isn't withdrawn or fixed within 21 days after service (Rule 11(c)(2)).",
      duty: "By signing, you certify that the facts have evidentiary support (or are marked as likely to after discovery), the legal arguments are warranted, and the filing isn't for an improper purpose such as harassment or delay (Rule 11(b))." },
    GA: { cite: "O.C.G.A. § 9-15-14", days: 0, source: "https://law.justia.com/codes/georgia/title-9/chapter-15/section-9-15-14/",
      safeHarbor: "Georgia has no 21-day safe harbor for this motion; it can be made during the case or within 45 days after it ends. Asking them to withdraw first is still a sensible step and shows good faith.",
      duty: "Georgia allows fees against a party who asserts a claim or defense with no justiciable issue of law or fact, or acts to delay or harass (§ 9-15-14). Federal Rule 11's standards are a good guide for every filing." }
  };
  const lawOf = id => LAWS[id] || LAWS.US;

  const REASONS = {
    facts: "The factual statements have no evidentiary support.",
    law: "The legal arguments are not warranted by existing law or a nonfrivolous argument to change it.",
    purpose: "It was filed for an improper purpose, such as to harass, cause delay or increase the cost of the case.",
    denials: "Its denials of fact are not warranted on the evidence."
  };

  // --- Self-check ----------------------------------------------------------------------------------------
  const MONTH = "(January|February|March|April|May|June|July|August|September|October|November|December|Jan\\.|Feb\\.|Mar\\.|Apr\\.|Jun\\.|Jul\\.|Aug\\.|Sept?\\.|Oct\\.|Nov\\.|Dec\\.)";
  const FACT = new RegExp([
    `\\b${MONTH}\\s+\\d{1,2}`, "\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b", "\\$\\s?\\d",
    "\\b((?:[Tt]he\\s+)?[Pp]laintiff|(?:[Tt]he\\s+)?[Dd]efendant|[A-Z][a-z]+)\\s+(never\\s+|did\\s+not\\s+|then\\s+|also\\s+)?(\\w+ed|said|told|sent|wrote|paid|took|went|saw|knew|made|gave|left|came|hit|refused|signed|promised|threatened|admitted|ignored|lost|broke|kept)\\b"
  ].join("|"));
  const CITE = /#\[[^\]]+\]|\b(Ex(h(ibit)?)?\.?\s*\d+|Exhibit\s+[A-Z0-9]+)\b|\bDep\.\s*\d+:\d+|\bTr\.\s*\d+:\d+|\bR\.\s*\d+\b|\bDecl\.\s*¶|\bAff\.\s*¶|\b(Compl|Answer|Ans)\.?\s*¶|\bRFA\s*(No\.?\s*)?\d+|\bInterrog(atory)?\.?\s*(No\.?\s*)?\d+|\(\s*see\s+/i;
  const BELIEF = /\b(up)?on information and belief\b|\blikely (to )?have evidentiary support\b/i;
  const REQUEST = /\b(moves?|asks?|requests?|prays?)\s+(the\s+)?Court\b|\bwherefore\b/i;
  const RULE = /\bRule\s+\d+|§|O\.C\.G\.A\.|U\.S\.C\.|Fed\.\s*R\./i;
  const LEGAL = /\b(court|courts|law|rule|statute|standard|held|holds|requires?|must show|burden|element)\b/i;

  const textOf = html => str(html)
    .replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

  /** The body's sentences, without the caption and the signature block */
  function sentences(html) {
    let t = textOf(html);
    const sig = t.search(/\n\s*(Respectfully submitted|CERTIFICATE OF SERVICE|_{6,})/i);
    if (sig > 0) t = t.slice(0, sig);
    return t.split(/\n+/).map(s => s.replace(/\s+/g, " ").replace(/^\s*\d{1,3}\.\s+/, "").trim()).filter(s => s.length > 20)
      .flatMap(splitSentences)
      .filter(s => s.length > 20 && !/^(IN THE|CIVIL ACTION|Case No|v\.$)/i.test(s));
  }

  // Abbreviations a sentence doesn't end on ("v.", "Ga. App.", "O.C.G.A.", "No.", "Ex.")
  const ABBR = /(^|\s|\()(?:[A-Za-z]|v|vs|Ga|App|No|Nos|Ex|Exh|Dep|Tr|Fed|Civ|Evid|Crim|Proc|Inc|Co|Corp|Ltd|Mr|Mrs|Ms|Dr|St|Jr|Sr|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Supp|Cir|Ct|Dist|Pa|al|Compl|Ans|Interrog|Decl|Aff|Pg|pp?|para|R|U\.S|S\.E|S\.Ct|L\.Ed|F|(?:[A-Z]\.){2,}[A-Z]?)\.$/;
  function splitSentences(p) {
    const out = [];
    let start = 0;
    const re = /[.!?]+(?:["'”’)\]]*)\s+(?=[A-Z(“"])/g;
    let m;
    while ((m = re.exec(p))) {
      const end = m.index + m[0].trimEnd().length;
      const piece = p.slice(start, end);
      if (ABBR.test(piece.replace(/["'”’)\]]+$/, "").trimEnd())) continue;
      out.push(piece.trim());
      start = m.index + m[0].length;
    }
    out.push(p.slice(start).trim());
    // A citation standing alone ("(Ex. 3.)", "See Ex. 4.", "Id.") belongs to the sentence before it
    return out.filter(Boolean).reduce((acc, piece) => {
      if (acc.length && piece.length < 80 && /^(\(|see\b|see also\b|cf\.|id\.)/i.test(piece) && (CITE.test(piece) || /^id\./i.test(piece))) acc[acc.length - 1] += ` ${piece}`;
      else acc.push(piece);
      return acc;
    }, []);
  }

  /**
   * Each sentence that needs support: [{ text, kind: "fact" | "request" | "law", ok, fix }] and a summary.
   * citationCheck is the draft's saved citation check ({ hash, flagged }) if any.
   */
  function selfCheck(html, { citationCheck = null, law = "US" } = {}) {
    const out = [];
    for (const s of sentences(html)) {
      if (REQUEST.test(s)) {
        const ok = RULE.test(s);
        out.push({ text: s, kind: "request", ok, fix: ok ? "" : "Name the rule or statute that lets the court do this." });
      } else if (citations().hasCitations(s)) {
        out.push({ text: s, kind: "law", ok: true, fix: "" });
      } else if (FACT.test(s) && !(LEGAL.test(s) && !/\b(plaintiff|defendant)\b/i.test(s))) {
        const ok = CITE.test(s) || BELIEF.test(s);
        out.push({ text: s, kind: "fact", ok, fix: ok ? "" : "Cite the evidence (an exhibit, testimony or a response), or say it is on information and belief if you expect discovery to support it." });
      }
    }
    const hasCases = out.some(x => x.kind === "law");
    const text = textOf(html);
    const checked = citationCheck && citationCheck.hash === citations().hashText(text);
    const cases = !hasCases ? { ok: true, text: "No case citations." }
      : !citationCheck ? { ok: false, text: "Run Check citations so every case cited is confirmed to exist and say what it is cited for." }
      : citationCheck.flagged ? { ok: false, text: `Check citations flagged ${citationCheck.flagged} citation${citationCheck.flagged === 1 ? "" : "s"}. Fix them before filing.` }
      : { ok: true, text: checked ? "Case citations checked." : "Case citations were checked before the last edit; check again." };
    const facts = out.filter(x => x.kind === "fact");
    return { items: out, cases, duty: lawOf(law).duty,
      summary: { facts: facts.length, uncited: facts.filter(x => !x.ok).length, requests: out.filter(x => x.kind === "request" && !x.ok).length } };
  }

  // --- Safe-harbor notices -------------------------------------------------------------------------------
  function list(caseData) {
    if (!Array.isArray(caseData.rule11)) caseData.rule11 = [];
    return caseData.rule11;
  }
  const find = (caseData, id) => list(caseData).find(x => x.id === str(id).toUpperCase());

  function add(caseData, fields = {}) {
    const filing = str(fields.filing).trim();
    if (!filing) return { error: "Name their filing." };
    const reasons = (fields.reasons || []).filter(r => REASONS[r]);
    if (!reasons.length) return { error: "Pick at least one reason it has no basis." };
    const n = list(caseData).reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1;
    const e = { id: `S${n}`, filing, filedOn: ISO.test(str(fields.filedOn)) ? fields.filedOn : "", reasons, details: str(fields.details).trim(),
      law: LAWS[fields.law] ? fields.law : "US", servedOn: "", method: "", withdrawn: false };
    list(caseData).push(e);
    return { notice: e };
  }

  /** The day the motion can be filed: 21 days after service in federal court, moved off a weekend or holiday */
  function fileAfter(e) {
    const law = lawOf(e.law);
    if (!e.servedOn || !law.days) return "";
    const D = clerkDates();
    return D.rollToCourtDay(D.addDays(e.servedOn, law.days)).date;
  }

  /** Records service of the letter: logs it in Correspondence and calendars the safe-harbor date */
  function markServed(caseData, id, { date, method = "Email", correspondence } = {}) {
    const e = find(caseData, id);
    if (!e) return { error: `No notice ${id}.` };
    if (!ISO.test(str(date))) return { error: "Give the date it was served (YYYY-MM-DD)." };
    e.servedOn = date;
    e.method = method;
    if (correspondence && !e.logged) {
      correspondence.add(caseData, { date, type: "sent", method, with: "The other side", topic: `Rule 11 safe-harbor notice ${e.id}`, summary: `Asked them to withdraw or correct ${e.filing}. ${e.reasons.map(r => REASONS[r]).join(" ")}` });
      e.logged = true;
    }
    syncCalendar(caseData);
    return { notice: e, fileAfter: fileAfter(e) };
  }

  function setWithdrawn(caseData, id, withdrawn = true) {
    const e = find(caseData, id);
    if (!e) return { error: `No notice ${id}.` };
    e.withdrawn = !!withdrawn;
    syncCalendar(caseData);
    return { notice: e };
  }

  function syncCalendar(caseData) {
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    caseData.clerkCalendarEvents = caseData.clerkCalendarEvents.filter(x => !x.rule11);
    for (const e of list(caseData)) {
      const d = fileAfter(e);
      if (d && !e.withdrawn) caseData.clerkCalendarEvents.push({ type: "Deadline", date: d, time: "", title: `Safe harbor ends for ${e.filing}: the Rule 11 motion can be filed if it isn't withdrawn`, location: "", notes: e.id, rule11: e.id });
    }
  }

  function letterHtml(e, { to = "", from = "", today = "", caseName = "", caseNumber = "" } = {}) {
    const law = lawOf(e.law);
    return `<p>${esc(today)}</p><p>${esc(to || "Counsel for the other side")}</p>
      <p><strong>Re: ${esc(caseName)}${caseNumber ? `, No. ${esc(caseNumber)}` : ""}: request to withdraw ${esc(e.filing)}</strong></p>
      <p>I am writing about ${esc(e.filing)}${e.filedOn ? `, filed ${esc(e.filedOn)}` : ""}. I believe it violates ${esc(law.cite)} because:</p>
      <ul>${e.reasons.map(r => `<li>${esc(REASONS[r])}</li>`).join("")}</ul>
      ${e.details ? `<p>${esc(e.details)}</p>` : ""}
      <p>${e.law === "GA" ? "Please withdraw or correct it. If you do not, I intend to ask the Court for relief under O.C.G.A. § 9-15-14." : `The motion I intend to file is enclosed. Under Rule 11(c)(2), I will not file it if the filing is withdrawn or appropriately corrected within ${law.days} days after you receive this letter.`}</p>
      <p>Sincerely,</p><p>${esc(from)}</p>`;
  }

  function motionBody(e, { filer = "The undersigned", other = "the other party" } = {}) {
    const law = lawOf(e.law);
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    return p(`${esc(filer)} moves the Court under ${esc(law.cite)} for sanctions against ${esc(other)} for filing ${esc(e.filing)}${e.filedOn ? ` on ${esc(e.filedOn)}` : ""}.`)
      + p(`The filing violates ${esc(law.cite)} because: ${e.reasons.map(r => esc(REASONS[r].replace(/\.$/, "").replace(/^./, c => c.toLowerCase()))).join("; ")}.`)
      + (e.details ? p(esc(e.details)) : "")
      + (e.law === "GA" ? "" : p(`This motion was served on ${esc(other)} on ${esc(e.servedOn || "[date served]")}, more than ${law.days} days before it was filed, and the filing was not withdrawn or corrected.`))
      + p(`${esc(filer)} asks the Court to strike the filing and award the reasonable expenses caused by it, or other relief the Court considers appropriate.`);
  }

  return { LAWS, lawOf, REASONS, sentences, selfCheck, list, find, add, fileAfter, markServed, setWithdrawn, syncCalendar, letterHtml, motionBody };
});
