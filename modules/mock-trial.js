// Mock trial (issue #247): practice trying the case against an AI jury, an AI opposing counsel and an AI judge,
// all working from the case file. Pure logic shared by the browser and the tests: juror personas, the case
// brief each role reads, the prompts and reply schemas, the tally and the debrief. The courtroom itself is
// open-mock-trial.js.
//
//   caseData.mockTrials = [{ id, at, mode: "full" (older runs: "stress" | "trial"), panel, rule, closings: { ours, theirs },
//                            transcript, admitted, excluded, ballots, verdicts, debrief }]   (newest first, 10 kept)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MockTrial = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, global) => (isNode ? require(`./${name}`) : self[global]);
  const board = () => need("case-board", "CaseBoard");
  const jury = () => need("jury-instructions", "JuryInstructions");
  const people = () => need("people", "People");
  const depos = () => need("depositions", "Depositions");
  const docs = () => need("case-documents", "CaseDocs");
  const damages = () => need("damages", "Damages");
  const custody = () => need("custody", "Custody");
  const jurisdictions = () => need("jurisdictions", "Jurisdictions");

  const str = v => (v == null ? "" : String(v));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const clean = t => str(t).replace(/\s*#\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").trim();
  const KEEP = 10;
  const DISCLAIMER = "Practice only. AI jurors, judges and lawyers are not a prediction of what a real court or jury will do.";

  // --- Juror personas -----------------------------------------------------------------------------------------
  // Attitudes and life experience only. There are deliberately no fields for race, religion or other protected
  // characteristics: they invite stereotyped output, and picking jurors by them is unlawful.

  const ATTITUDES = {
    institutions: { label: "Trust in companies and institutions", values: { "-2": "very distrustful", "-1": "somewhat distrustful", "0": "neutral", "1": "somewhat trusting", "2": "very trusting" } },
    lawsuits: { label: "View of lawsuits", values: { "-2": "thinks most lawsuits are greedy", "-1": "a bit skeptical of people who sue", "0": "neutral", "1": "believes courts are where wrongs get righted", "2": "strongly sympathetic to people who sue" } },
    proof: { label: "Proof they need", values: { "1": "decides on gut feeling", "2": "fairly easy to convince", "3": "wants solid evidence", "4": "needs documents, not just testimony", "5": "very hard to convince" } }
  };
  const NAMES = ["Alex", "Jordan", "Casey", "Morgan", "Riley", "Taylor", "Jamie", "Avery", "Quinn", "Drew", "Reese", "Rowan", "Sam", "Parker", "Hayden", "Emerson", "Blake", "Kendall", "Logan", "Skyler", "Dana", "Robin", "Shawn", "Terry"];
  const JOBS = ["retired schoolteacher", "nurse", "small-business owner", "truck driver", "accountant", "warehouse supervisor", "software developer", "hair stylist", "electrician", "bank teller", "insurance adjuster", "restaurant manager", "college student", "pastor's assistant", "real-estate agent", "machinist", "paralegal", "retired police officer", "stay-at-home parent", "HR manager", "mechanic", "pharmacist", "farmer", "customer-service rep"];
  const LIVES = ["has rented for years and once fought a landlord over a deposit", "owns a home and rents out a second property", "was once sued over a car accident", "has never been to court", "served on a jury before", "runs payroll and reads contracts for a living", "has a relative who is a lawyer", "had an insurance claim denied", "was a witness in a small-claims case", "works with the public all day and has heard every excuse", "grew up in a family business", "has been through a hard divorce"];

  /** A seeded random function (mulberry32), so a panel can be regenerated the same way in tests */
  function seeded(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function normalizeJuror(j, i = 0) {
    const n = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
    return {
      id: str(j && j.id) || `j${i + 1}`,
      name: clip(j && j.name, 40) || `Juror ${i + 1}`,
      age: n(j && j.age, 18, 99, 40),
      occupation: clip(j && j.occupation, 60),
      background: clip(j && j.background, 240),
      institutions: n(j && j.institutions, -2, 2, 0),
      lawsuits: n(j && j.lawsuits, -2, 2, 0),
      proof: n(j && j.proof, 1, 5, 3)
    };
  }

  /** A varied panel of `size` jurors */
  function randomPanel(size = 6, rand = Math.random) {
    const pick = (list, used) => { let v; let tries = 0; do { v = list[Math.floor(rand() * list.length)]; tries++; } while (used.has(v) && tries < 30); used.add(v); return v; };
    const used = { n: new Set(), j: new Set(), l: new Set() };
    return Array.from({ length: Math.max(1, Math.min(12, Number(size) || 6)) }, (_, i) => normalizeJuror({
      id: `j${i + 1}`,
      name: pick(NAMES, used.n),
      age: 21 + Math.floor(rand() * 55),
      occupation: pick(JOBS, used.j),
      background: pick(LIVES, used.l),
      institutions: Math.floor(rand() * 5) - 2,
      lawsuits: Math.floor(rand() * 5) - 2,
      proof: 1 + Math.floor(rand() * 5)
    }, i));
  }

  const attitudeText = j => Object.keys(ATTITUDES).map(k => `${ATTITUDES[k].label}: ${ATTITUDES[k].values[String(j[k])]}`).join("; ");
  const personaText = j => `${j.name}, ${j.age}, ${j.occupation || "no occupation given"}. ${j.background ? `${j.background[0].toUpperCase()}${j.background.slice(1)}.` : ""} ${attitudeText(j)}.`.replace(/\s+/g, " ").trim();

  // --- What each role reads -----------------------------------------------------------------------------------

  const ROLE_WORD = { PLAINTIFF: "Plaintiff", DEFENDANT: "Defendant" };
  const ourSide = caseData => (str(caseData && caseData.partyRole).toUpperCase() === "DEFENDANT" ? "DEFENDANT" : "PLAINTIFF");
  const otherSide = side => (side === "DEFENDANT" ? "PLAINTIFF" : "DEFENDANT");
  const partyName = (caseData, side) => {
    const info = (caseData && caseData.caseInfo) || {};
    const raw = clean(side === "PLAINTIFF" ? info.plaintiff || info.plaintiffName : info.defendant || info.defendantName);
    // The parties' names without their a/k/a monikers, so prompts say "Bob Ray", not "Bob Ray, a/k/a ..."
    const names = raw ? parseParties(raw).map(p => p.name).filter(Boolean) : [];
    return (names.length ? names.join(", ") : raw) || ROLE_WORD[side];
  };

  /**
   * Who is who, for every AI role: a civil case has no prosecutor, and the case file is written from the user's side,
   * so an "I" in a fact is that party, never the lawyer or witness reading it.
   */
  function whoIsWho(caseData) {
    const us = ourSide(caseData);
    return `This is a civil case, not a criminal one: there is no prosecutor and no prosecution. The plaintiff is ${partyName(caseData, "PLAINTIFF")}; the defendant is ${partyName(caseData, "DEFENDANT")}. The case file was put together by the ${ROLE_WORD[us].toLowerCase()}'s side, so "I", "me", "my" and "we" in its facts and notes mean the ${ROLE_WORD[us].toLowerCase()}, ${partyName(caseData, us)}.`;
  }

  /** "PLAINTIFF" or "DEFENDANT" when this person is a party (by side, name, a/k/a or role), else "" */
  function partyOf(caseData, person) {
    if (!person) return "";
    if (person.side === "PLAINTIFF" || person.side === "DEFENDANT") return person.side;
    const names = [person.name, ...(person.aliases || [])].map(n => str(n).toLowerCase().trim()).filter(Boolean);
    for (const side of ["PLAINTIFF", "DEFENDANT"]) {
      const raw = side === "PLAINTIFF" ? ((caseData.caseInfo || {}).plaintiff || "") : ((caseData.caseInfo || {}).defendant || "");
      if (parseParties(raw).some(p => [p.name, ...p.aliases].some(n => names.includes(str(n).toLowerCase().trim())))) return side;
    }
    const role = str(person.role);
    return /\bplaintiff\b/i.test(role) ? "PLAINTIFF" : /\bdefendant\b/i.test(role) ? "DEFENDANT" : "";
  }

  /** The claims the jury decides: [{ label, title, side, elements }] */
  function claims(caseData, dismissed = null) {
    const out = jury().claims(caseData).map(c => ({ label: c.label, title: c.title, side: c.side, elements: c.elements }));
    return dismissed && dismissed.length ? out.filter(c => !dismissed.includes(c.label)) : out;
  }

  /** Rules of evidence for the court: "the Georgia Evidence Code (O.C.G.A. Title 24)" style text */
  function evidenceRules(caseData) {
    const J = jurisdictions();
    const j = J && J.isSet && J.isSet(caseData) ? J.forCase(caseData) : null;
    if (!j) return "the Federal Rules of Evidence (no court is set for this case, so use them as the model)";
    if (j.id === "US") return "the Federal Rules of Evidence";
    if (j.id === "GA") return "the Georgia Evidence Code (O.C.G.A. Title 24), which follows the Federal Rules of Evidence closely";
    return `the ${j.name} rules of evidence`;
  }

  /** The instructions the judge gives: the burden of proof and each claim's elements */
  function instructions(caseData, dismissed = null) {
    const lines = [
      "Burden of proof: the party bringing a claim must prove each element by a preponderance of the evidence, which means more likely true than not. If any element is not proven, the claim fails.",
      "Decide only on the evidence: testimony, admitted exhibits and facts the other side admitted. What the lawyers say is not evidence. Ignore any exhibit that was not admitted and any answer that was struck."
    ];
    claims(caseData, dismissed).forEach(c => {
      lines.push(`${c.label} (${ROLE_WORD[c.side]}'s claim): ${c.title}.${c.elements.length ? ` Elements: ${c.elements.map((e, i) => `(${i + 1}) ${e}`).join(" ")}` : " Elements: not listed; use the ordinary elements of this claim."}`);
    });
    return lines.join("\n");
  }

  /** The case file as each side would present it: claims with their proof, the facts, exhibits and damages */
  function brief(caseData, { maxChars = 14000, admitted = null, admittedPages = null, full = false } = {}) {
    const out = [];
    const us = ourSide(caseData);
    out.push(`CASE: ${partyName(caseData, "PLAINTIFF")} v. ${partyName(caseData, "DEFENDANT")}. ${whoIsWho(caseData)}`);
    const chart = board().proofChart(caseData);
    if (chart.length) {
      out.push("", "CLAIMS AND THE PROOF FOR EACH ELEMENT:");
      chart.forEach(c => {
        out.push(`${c.label}: ${clean(c.title)}`);
        c.elements.forEach(e => {
          const proof = [...e.admissions.map(a => `ADMITTED ${a}`), ...e.exhibits, ...e.facts, ...e.discovery].map(p => clean(p)).slice(0, full ? 50 : 6);
          out.push(`  - ${clean(e.text)} [${e.status}]${proof.length ? ` Proof: ${proof.join("; ")}` : " No proof connected."}${e.against.length ? ` Against: ${e.against.map(clean).slice(0, 4).join("; ")}` : ""}`);
        });
      });
    }
    const facts = (caseData.timeline || []).filter(t => t && typeof t === "object" && (t.event || t.description));
    if (facts.length) {
      out.push("", `FACTS (with the ${ROLE_WORD[otherSide(us)].toLowerCase()}'s response where there is one):`);
      facts.slice(0, full ? facts.length : 60).forEach((t, i) => out.push(`${i + 1}. ${t.date ? `${t.date}: ` : ""}${clip(clean(t.event || t.description), full ? 1000 : 220)}${t.status && t.status !== "Pending" ? ` [${t.status}${t.response ? `: ${clip(t.response, full ? 600 : 120)}` : ""}]` : ""}`));
    }
    const exhibits = docs().exhibits(caseData).filter(ex => !admitted || admitted.includes(ex.id));
    if (exhibits.length) {
      out.push("", admitted ? "EXHIBITS ADMITTED INTO EVIDENCE:" : "EXHIBITS:");
      exhibits.slice(0, full ? exhibits.length : 40).forEach(ex => {
        const part = admitted && admittedPages && Array.isArray(admittedPages[ex.id]) && admittedPages[ex.id].length ? admittedPages[ex.id] : null;
        out.push(`${ex.id}${part ? ` (only page${part.length === 1 ? "" : "s"} ${pagesLabel(part)} admitted; the rest is not evidence)` : ""}: ${clip(clean(ex.userDescription || ex.description || ex.name || ""), 200)}`);
        if (part) out.push(exhibitPagesText(ex, { only: part, maxPages: 12, words: 220 }));
      });
    }
    const t = damages().totals(caseData);
    if (t && t.byCategory && t.byCategory.length) {
      out.push("", `DAMAGES CLAIMED: ${t.byCategory.map(c => `${c.category} ${damages().money(c.amount)}`).join("; ")}`);
    }
    const text = out.join("\n");
    return text.length > maxChars ? `${text.slice(0, maxChars - 30)}\n[case file shortened]` : text;
  }

  // --- Reply schemas ------------------------------------------------------------------------------------------

  const schema = (name, properties, required) => ({ type: "json_schema", json_schema: { name, strict: true, schema: { type: "object", additionalProperties: false, properties, required } } });
  const SCHEMAS = {
    speech: schema("mock_trial_speech", { speech: { type: "string" } }, ["speech"]),
    ballot: schema("mock_trial_ballot", {
      votes: { type: "array", items: { type: "object", additionalProperties: false, properties: {
        claim: { type: "string" },
        elements: { type: "array", items: { type: "object", additionalProperties: false, properties: { element: { type: "string" }, met: { type: "boolean" } }, required: ["element", "met"] } },
        finding: { type: "string", enum: ["proven", "not_proven"] }, confidence: { type: "integer" }, reason: { type: "string" }
      }, required: ["claim", "elements", "finding", "confidence", "reason"] } },
      persuasive: { type: "array", items: { type: "string" } },
      weak: { type: "array", items: { type: "string" } },
      thoughts: { type: "string" }
    }, ["votes", "persuasive", "weak", "thoughts"]),
    examine: schema("mock_trial_examine", {
      objection: { type: "boolean" }, ground: { type: "string" }, sustained: { type: "boolean" }, ruling: { type: "string" }, answer: { type: "string" }
    }, ["objection", "ground", "sustained", "ruling", "answer"]),
    question: schema("mock_trial_question", { question: { type: "string" }, answer: { type: "string" }, done: { type: "boolean" } }, ["question", "answer", "done"]),
    ruling: schema("mock_trial_ruling", { granted: { type: "boolean" }, ruling: { type: "string" } }, ["granted", "ruling"])
  };

  // --- Prompts ------------------------------------------------------------------------------------------------

  const practice = "This is a practice mock trial for someone preparing their own case. Stay strictly within the case file and the trial record: never invent facts, documents or testimony.";

  /** Opening or closing for a side. `side` "ours" or "theirs". `draft` is our own speech, when we wrote it. */
  function speechMessages(caseData, { side, kind = "closing", record = "", admitted = null, admittedPages = null, thorough = false, trial = null } = {}) {
    const us = ourSide(caseData);
    const who = side === "ours" ? us : otherSide(us);
    const adv = advocate(caseData, trial, who);
    return [
      { role: "system", content: `You are ${adv.who}. ${adv.style} ${practice} Write the ${kind === "opening" ? "opening statement: tell the jury what the evidence will show" : "closing argument: argue from the evidence, element by element, and answer the other side's best points"}. Be persuasive and honest, in plain words a jury follows, ${thorough ? `covering every claim, element and piece of evidence that matters, however long that takes (${kind === "opening" ? "up to about 1,200" : "up to about 2,500"} words)` : `under ${kind === "opening" ? 250 : 400} words`}. Reply as JSON with "speech".` },
      { role: "user", content: `JURY INSTRUCTIONS:\n${instructions(caseData)}\n\n${brief(caseData, thorough ? { admitted, admittedPages, full: true, maxChars: 60000 } : { admitted, admittedPages })}${record ? `\n\nTRIAL RECORD:\n${record}` : ""}` }
    ];
  }

  /**
   * Cuts the middle out of a long text to `max` characters, keeping its start and end, and says so. A whole
   * thorough trial's transcript can be far bigger than a self-hosted model's context.
   */
  function squeeze(text, max) {
    const s = str(text);
    if (!(max > 0) || s.length <= max) return s;
    const note = "\n[… the middle of this was left out to fit the AI model; the start and the end are kept …]\n";
    const keep = Math.max(0, max - note.length);
    const head = Math.floor(keep * 0.4);
    return s.slice(0, head) + note + s.slice(s.length - (keep - head));
  }

  /**
   * Fits labelled parts into `budget` characters: parts marked `fixed` are kept whole; the others are shortened,
   * largest first, until the total fits. Returns the parts joined.
   */
  function fitParts(parts, budget) {
    const list = parts.filter(p => p && p.text);
    const total = () => list.reduce((n, p) => n + p.text.length, 0);
    if (!(budget > 0) || total() <= budget) return list.map(p => p.text).join("\n\n");
    const fixed = list.filter(p => p.fixed).reduce((n, p) => n + p.text.length, 0);
    const flex = list.filter(p => !p.fixed);
    let room = Math.max(flex.length * 600, budget - fixed);
    // Even shares, with any share a small part doesn't use passed on to the bigger ones
    const sorted = flex.slice().sort((a, b) => a.text.length - b.text.length);
    sorted.forEach((p, i) => {
      const share = Math.floor(room / (sorted.length - i));
      if (p.text.length > share) p.text = squeeze(p.text, share);
      room -= p.text.length;
    });
    return list.map(p => p.text).join("\n\n");
  }

  /**
   * One juror's ballot. Round 2 sees the others' first-round votes and reasons. budget: characters the request
   * may take (from the model's context), so the record is shortened to fit. only: vote on just these claims (a
   * small model that runs out of room on nine claims votes on a few at a time).
   */
  function ballotMessages(caseData, juror, { closings = {}, record = "", admitted = null, admittedPages = null, others = null, dismissed = null, budget = 0, only = null } = {}) {
    const all = claims(caseData, dismissed);
    const cl = Array.isArray(only) && only.length ? all.filter(c => only.includes(c.label)) : all;
    const us = ourSide(caseData);
    const system = `You are a juror in a practice mock trial. You are ${personaText(juror)} Think like this person: your experience and attitudes shape how you weigh witnesses and documents, but you follow the judge's instructions and decide only on the evidence. ${practice} Vote on ${cl.length === all.length ? "every claim" : "these claims"} (${cl.map(c => c.label).join(", ") || "the claim"}): "proven" only if every element is proven by a preponderance of the evidence. ${cl.length > 1 ? "Decide each claim on its own, from its own elements and the evidence on them: juries often find some claims proven and others not, so don't vote the same way on every claim because you favor one side. " : ""}For each claim, first go through its elements in "elements", one entry per element with "met" true or false, then give the finding: any element not met means "not_proven". Confidence is 1 (a coin flip) to 5 (certain). Keep each reason to two sentences. In "persuasive" list up to three pieces of evidence that moved you most; in "weak" list up to three elements or points you found weakest, naming them as they appear in the case file. "thoughts" is two or three sentences. Reply as JSON.`;
    const user = fitParts([
      { text: `JURY INSTRUCTIONS:\n${instructions(caseData, dismissed)}`, fixed: true },
      { text: `EVIDENCE:\n${brief(caseData, { admitted, admittedPages })}` },
      record ? { text: `TRIAL RECORD:\n${record}` } : null,
      closings.ours ? { text: `CLOSING FOR THE ${ROLE_WORD[us].toUpperCase()}:\n${closings.ours}` } : null,
      closings.theirs ? { text: `CLOSING FOR THE ${ROLE_WORD[otherSide(us)].toUpperCase()}:\n${closings.theirs}` } : null,
      others && others.length ? { text: `DELIBERATION: the other jurors' first votes and reasons. Weigh them, then give your final vote (you may change it or hold firm):\n${others.map(o => `${o.name}: ${o.votes.filter(v => cl.some(c => c.label === v.claim)).map(v => `${v.claim} ${v.finding === "proven" ? "proven" : "not proven"} (${v.confidence}/5): ${clip(v.reason, 220)}`).join(" | ")}`).join("\n")}`, fixed: true } : null
    ], budget ? Math.max(4000, budget - system.length) : 0);
    return [{ role: "system", content: system }, { role: "user", content: user }];
  }

  /**
   * The jury room's lookups: what a real jury can ask for (the testimony read back, an admitted exhibit), nothing
   * else from the case file. A juror whose request was shortened to fit the model reads what it needs here instead
   * of voting without it. Returns { tools, run(name, args), describe(name, args) } for DocBrowser.browse.
   */
  function jurorTools(caseData, trial) {
    const lines = (trial && Array.isArray(trial.transcript) ? trial.transcript : []).map((e, i) => ({
      n: i + 1, who: str(e.speaker || e.role), text: e.stricken ? "[answer struck; the jury must disregard it]" : str(e.text)
    }));
    const admitted = trial && Array.isArray(trial.admitted) ? trial.admitted : [];
    const exhibits = (docs().exhibits(caseData) || []).filter(ex => admitted.includes(str(ex.id)));
    const words = q => str(q).toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length > 2);
    const fnTool = (name, description, properties, required = []) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
    const tools = [
      fnTool("search_testimony", "Search the trial transcript for words (a name, a date, a thing). Returns the matching lines with their line numbers.", { query: { type: "string" } }, ["query"]),
      fnTool("read_testimony", "Read the trial transcript from one line number to another (at most 40 lines at a time).", { from: { type: "integer" }, to: { type: "integer" } }, ["from"]),
      fnTool("read_exhibit", "Read an exhibit that was admitted into evidence. Give pages to read only those.", { exhibit: { type: "string", description: `One of: ${exhibits.map(e => e.id).join(", ") || "(none admitted)"}` }, pages: { type: "array", items: { type: "integer" } } }, ["exhibit"])
    ];
    const line = l => `${l.n}. ${l.who}: ${clip(l.text, 500)}`;
    function run(name, a = {}) {
      if (name === "search_testimony") {
        const want = words(a.query);
        if (!want.length) return { error: "Give a word or two to search for." };
        const hits = lines.map(l => ({ l, score: want.filter(w => l.text.toLowerCase().includes(w) || l.who.toLowerCase().includes(w)).length }))
          .filter(h => h.score).sort((x, y) => y.score - x.score || x.l.n - y.l.n).slice(0, 10);
        return hits.length ? { lines: hits.map(h => line(h.l)), note: "read_testimony around a line number to see what came before and after." } : { lines: [], note: `Nothing in the transcript mentions “${str(a.query)}”.` };
      }
      if (name === "read_testimony") {
        const from = Math.max(1, Math.round(Number(a.from)) || 1);
        const to = Math.min(lines.length, Math.max(from, Math.round(Number(a.to)) || from + 19), from + 39);
        if (from > lines.length) return { error: `The transcript has ${lines.length} lines.` };
        return { lines: lines.slice(from - 1, to).map(line), of: lines.length };
      }
      if (name === "read_exhibit") {
        const key = str(a.exhibit).toLowerCase().replace(/\s+/g, "");
        const ex = exhibits.find(e => str(e.id).toLowerCase().replace(/\s+/g, "") === key);
        if (!ex) return { error: `${str(a.exhibit) || "That"} wasn't admitted into evidence. Admitted: ${exhibits.map(e => e.id).join(", ") || "none"}.` };
        const inEv = admittedPagesOf(trial, ex.id);
        const n = pageCountOf(ex);
        let pages = Array.isArray(a.pages) && a.pages.length ? a.pages.map(Number).filter(p => p >= 1 && p <= Math.max(1, n)) : null;
        if (inEv) pages = (pages || inEv).filter(p => inEv.includes(p));
        if (!pages || !pages.length) pages = Array.from({ length: Math.min(Math.max(n, 1), 8) }, (_, i) => i + 1);
        pages = pages.slice(0, 8);
        const text = pages.map(p => `Pg ${p}: ${clip(pageText(ex.pages && ex.pages[p - 1]) || "(no text)", 1500)}`).join("\n");
        return { exhibit: ex.id, description: clip(ex.userDescription || ex.description || "", 200), pages: n, admittedPages: inEv || "all", text };
      }
      return { error: `No tool called ${name}.` };
    }
    const describe = (name, a = {}) => name === "search_testimony" ? `searching the testimony for “${clip(a.query, 40)}”`
      : name === "read_testimony" ? `rereading testimony from line ${a.from}` : name === "read_exhibit" ? `reading ${str(a.exhibit)}` : name;
    return { tools, run, describe, lines: lines.length, exhibits: exhibits.map(e => e.id) };
  }

  /**
   * Any request of the trial, fitted to `budget` characters: the longest messages (the case file, the testimony so
   * far) are shortened, keeping their start and end, until the whole fits. Short instructions are left whole.
   * Returns new messages; the same ones when they fit or there's no budget.
   */
  function fitMessages(messages, budget) {
    const list = (messages || []).map(m => ({ ...m, content: str(m.content) }));
    const total = () => list.reduce((n, m) => n + m.content.length, 0);
    if (!(budget > 0) || total() <= budget) return messages;
    for (let guard = 0; guard < 8 && total() > budget; guard++) {
      const longest = list.reduce((a, m) => (m.content.length > a.content.length ? m : a), list[0]);
      const over = total() - budget;
      const target = Math.max(3000, longest.content.length - over);
      if (target >= longest.content.length) break;
      longest.content = squeeze(longest.content, target);
    }
    return list;
  }

  /** The claims in groups of `size`, for voting a few at a time */
  function claimGroups(caseData, dismissed = null, size = 3) {
    const labels = claims(caseData, dismissed).map(c => c.label);
    const out = [];
    for (let i = 0; i < labels.length; i += size) out.push(labels.slice(i, i + size));
    return out;
  }

  /** Ballots on groups of claims, normalized, made into one ballot */
  function mergeBallots(parts) {
    const ok = (parts || []).filter(Boolean);
    const votes = [];
    ok.forEach(b => b.votes.forEach(v => { const at = votes.findIndex(x => x.claim === v.claim); if (at < 0) votes.push(v); else if (!votes[at].finding && v.finding) votes[at] = v; }));
    const uniq = list => [...new Set(list)].slice(0, 6);
    return { votes, persuasive: uniq(ok.flatMap(b => b.persuasive)), weak: uniq(ok.flatMap(b => b.weak)), thoughts: ok.map(b => b.thoughts).filter(Boolean).join(" ").slice(0, 600) };
  }

  /** A yes/no a model may give as true, "true", "yes", "Sustained", "granted"…; "false", "no", "overruled", "denied" are no. */
  function yes(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    return /^\s*(?:true|yes|y|sustained|granted|admitted|received)\b/i.test(str(value));
  }

  /** Whether an objection was sustained: the judge's own words when they say ("Overruled."), else the flag */
  function sustainedBy(flag, ruling) {
    const m = /^\s*(sustained|overruled|granted|denied)\b/i.exec(str(ruling));
    return m ? /^(sustained|granted)$/i.test(m[1]) : yes(flag);
  }

  /** "proven", "Proven", "Not proven", "not_proven", "Not Proved", "unproven" → "proven" | "not_proven" | null */
  function findingOf(value) {
    const v = str(value).toLowerCase().replace(/[\s_-]+/g, " ").trim();
    if (/^(?:not|un|no\b|failed)/.test(v) && /prov|met|establish/.test(v)) return "not_proven";
    if (/^(?:proven|proved|established|met)\b/.test(v)) return "proven";
    return null;
  }

  /** The exhibit a model named, matched loosely: "Exhibit 10", "exhibit 10", "Ex. 10", "10" */
  function exhibitNamed(ids, value) {
    const want = str(value).trim().toLowerCase();
    const exact = ids.find(x => x.toLowerCase() === want);
    if (exact) return exact;
    const norm = t => str(t).toLowerCase().replace(/^ex(?:hibit|h)?\.?\s*(?:#|no\.?)?\s*/, "").replace(/\s+/g, " ").trim();
    const w = norm(want);
    return w ? ids.find(x => norm(x) === w) : undefined;
  }

  /** The claim a vote names: "Count 3", "count 3: Fraud", "3", or the claim's title */
  function voteFor(votes, c, only) {
    const key = t => str(t).toLowerCase().replace(/\s+/g, "");
    const num = (c.label.match(/\d+$/) || [])[0];
    return votes.find(v => v && new RegExp(`^${key(c.label)}(?!\\d)`).test(key(v.claim)))
      || votes.find(v => v && num && key(v.claim) === num)
      || votes.find(v => v && c.title && key(v.claim) && key(v.claim) === key(c.title))
      || (only === 1 && votes.length === 1 ? votes[0] : null);
  }

  /**
   * A ballot from the model, cleaned: every claim gets a vote or null. `only`: the claims this request asked about
   * (one claim asked about takes the one vote given, however it's labelled). When the juror went through the
   * elements, the finding follows them: an element not met means not proven.
   */
  function normalizeBallot(caseData, reply, dismissed = null, only = null) {
    const cl = claims(caseData, dismissed);
    const votes = Array.isArray(reply && reply.votes) ? reply.votes : [];
    const asked = Array.isArray(only) && only.length ? only.length : cl.length;
    const find = label => voteFor(votes, cl.find(c => c.label === label), asked);
    const list = arr => (Array.isArray(arr) ? arr.map(x => clip(x, 200)).filter(Boolean).slice(0, 6) : []);
    return {
      votes: cl.map(c => {
        const v = Array.isArray(only) && only.length && !only.includes(c.label) ? null : find(c.label);
        const finding = v && findingOf(v.finding);
        if (!finding) return { claim: c.label, finding: null, confidence: 0, reason: "" };
        const conf = Math.min(5, Math.max(1, Math.round(Number(v.confidence)) || 3));
        const elements = (Array.isArray(v.elements) ? v.elements : []).filter(e => e && str(e.element).trim()).slice(0, 12)
          .map(e => ({ element: clip(e.element, 200), met: yes(e.met) }));
        const unmet = elements.filter(e => !e.met);
        const out = { claim: c.label, finding: elements.length && unmet.length ? "not_proven" : finding, confidence: conf, reason: clip(v.reason, 400) };
        if (elements.length) out.elements = elements;
        if (finding === "proven" && unmet.length) out.reason = clip(`${out.reason} (Not met: ${unmet.map(e => e.element).join("; ")}.)`.trim(), 500);
        return out;
      }),
      persuasive: list(reply && reply.persuasive),
      weak: list(reply && reply.weak),
      thoughts: clip(reply && reply.thoughts, 600)
    };
  }

  /**
   * The verdict on each claim from the final ballots. rule "unanimous" (a split is a hung jury) or "majority".
   * [{ claim, title, side, proven, notProven, result: "proven" | "not_proven" | "hung" }]
   */
  function tally(caseData, ballots, rule = "unanimous", dismissed = null) {
    return claims(caseData).map(c => {
      // Taken from the jury by a directed verdict: the claim fails without a vote
      if (dismissed && dismissed.includes(c.label)) return { claim: c.label, title: c.title, side: c.side, proven: 0, notProven: 0, result: "not_proven", directed: true };
      const votes = (ballots || []).map(b => (b.final || b.first || { votes: [] }).votes.find(v => v.claim === c.label)).filter(v => v && v.finding);
      const proven = votes.filter(v => v.finding === "proven").length;
      const notProven = votes.length - proven;
      let result = "hung";
      if (votes.length && (rule === "majority" ? proven !== notProven : proven === 0 || notProven === 0)) result = proven > notProven ? "proven" : "not_proven";
      return { claim: c.label, title: c.title, side: c.side, proven, notProven, result };
    });
  }

  /** Did a verdict go our way? */
  function ourWin(caseData, v) {
    if (v.result === "hung") return null;
    return (v.result === "proven") === (v.side === ourSide(caseData));
  }

  /**
   * What to take from the run, strongest lesson first: claims lost or hung, the points jurors found weak (most
   * often named first), what persuaded them, jurors who switched or were unsure, and the proof chart's gaps.
   */
  function debrief(caseData, ballots, verdicts) {
    const count = list => {
      const m = new Map();
      list.forEach(t => { const k = t.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim(); if (!k) return; const e = m.get(k) || { text: t, n: 0 }; e.n++; m.set(k, e); });
      return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 8);
    };
    const finals = (ballots || []).map(b => ({ name: b.name, ballot: b.final || b.first })).filter(b => b.ballot);
    const switched = (ballots || []).filter(b => b.first && b.final).flatMap(b => b.final.votes
      .filter(v => { const f = b.first.votes.find(x => x.claim === v.claim); return f && f.finding && v.finding && f.finding !== v.finding; })
      .map(v => ({ name: b.name, claim: v.claim, to: v.finding, reason: v.reason })));
    const unsure = finals.flatMap(b => b.ballot.votes.filter(v => v.finding && v.confidence <= 2).map(v => ({ name: b.name, claim: v.claim, finding: v.finding, reason: v.reason })));
    const gaps = board().proofChart(caseData).flatMap(c => c.elements
      .filter(e => e.status === "none" || e.status === "disputed")
      .map(e => ({ claim: c.label, element: clean(e.text), status: e.status, advice: board().gapAdvice(e) })));
    return {
      lost: (verdicts || []).filter(v => ourWin(caseData, v) === false).map(v => v.claim),
      hung: (verdicts || []).filter(v => v.result === "hung").map(v => v.claim),
      weak: count(finals.flatMap(b => b.ballot.weak)),
      persuasive: count(finals.flatMap(b => b.ballot.persuasive)),
      switched, unsure, gaps
    };
  }

  // --- The courtroom (stage 2) --------------------------------------------------------------------------------

  const GROUNDS = ["Leading", "Hearsay", "Relevance", "Speculation", "Lack of foundation", "Asked and answered", "Argumentative", "Compound question", "Calls for a narrative", "Lack of personal knowledge",
    "Beyond the scope", "Assumes facts not in evidence", "Misstates the evidence", "Best evidence", "Privilege", "Improper character evidence", "Vague", "Nonresponsive"];
  // How a model may word each ground, and the rule numbers it may give instead
  const GROUND_WORDS = [
    [/\blead/i, "Leading"], [/hearsay|\b80[1-7]\b/i, "Hearsay"], [/relevan|\b40[1-3]\b|prejudic/i, "Relevance"], [/specula|guess/i, "Speculation"],
    [/foundation|authentic|\b90[1-2]\b/i, "Lack of foundation"], [/asked and answered|already answered/i, "Asked and answered"], [/argument|badger/i, "Argumentative"],
    [/compound/i, "Compound question"], [/narrative/i, "Calls for a narrative"], [/personal knowledge|\b602\b/i, "Lack of personal knowledge"],
    [/scope/i, "Beyond the scope"], [/assumes? facts/i, "Assumes facts not in evidence"], [/misstat|mischaracteri/i, "Misstates the evidence"],
    [/best evidence|original writing|\b100[1-4]\b/i, "Best evidence"], [/privilege/i, "Privilege"], [/character|\b404\b/i, "Improper character evidence"],
    [/vague|ambiguous/i, "Vague"], [/non-?responsive/i, "Nonresponsive"]
  ];

  /**
   * The ground of an objection as a lawyer would state it, from whatever the model wrote ("hearsay, 801(c)", "leading
   * question"), else from the judge's ruling. "" when neither names one, so the record never says "Objection: Objection."
   */
  function groundOf(text, ruling = "") {
    const t = str(text).trim();
    const exact = GROUNDS.find(g => g.toLowerCase() === t.toLowerCase());
    if (exact) return exact;
    for (const src of [t, str(ruling)]) {
      const hit = GROUND_WORDS.find(([re]) => re.test(src));
      if (hit) return hit[1];
    }
    const words = t.replace(/^objection[\s:,.-]*/i, "").replace(/[.!]+$/, "").trim();
    if (words.length < 3 || words.length > 60 || /^(true|false|yes|no|none|n\/a|objection|sustained|overruled)$/i.test(words)) return "";
    return words[0].toUpperCase() + words.slice(1);
  }

  // --- Exhibits offered page by page ---------------------------------------------------------------------------
  // A long exhibit (24 text messages) can come in only in part. trial.admitted lists exhibits at least partly in
  // evidence; trial.admittedPages[id] lists the pages, when only some came in (no entry = the whole exhibit).
  // trial.excluded lists exhibits kept out entirely; trial.excludedPages[id] the pages kept out of a partly admitted one.

  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text)).replace(/\s+/g, " ").trim();
  const pageCountOf = ex => (ex && Array.isArray(ex.pages) ? ex.pages.length : 0);

  /** "2–5, 9" */
  function pagesLabel(pages) {
    const p = [...new Set(pages || [])].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < p.length; i++) {
      let j = i;
      while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++;
      out.push(j > i ? `${p[i]}–${p[j]}` : String(p[i]));
      i = j;
    }
    return out.join(", ");
  }

  /** Pages from a model or a person ("3-5, 9" or [3, 4]): real page numbers, sorted; [] means the whole exhibit */
  function parsePages(value, count) {
    const nums = [];
    const add = n => { n = Math.trunc(Number(n)); if (n >= 1 && (!count || n <= count) && !nums.includes(n)) nums.push(n); };
    if (Array.isArray(value)) value.forEach(add);
    else str(value).replace(/\s*[-–—]\s*/g, "-").split(/[,;\s]+/).forEach(part => {
      const m = part.match(/^(\d+)-(\d+)$/);
      if (m) {
        const lo = Math.min(Number(m[1]), Number(m[2])), hi = Math.max(Number(m[1]), Number(m[2]));
        for (let n = lo; n <= Math.min(hi, lo + 500); n++) add(n);
      } else if (part) add(part);
    });
    nums.sort((a, b) => a - b);
    return count && nums.length >= count ? [] : nums;
  }

  /** The pages of `id` in evidence: null when the whole exhibit is, [] when none */
  function admittedPagesOf(trial, id) {
    if (!(trial.admitted || []).includes(id)) return [];
    const p = trial.admittedPages && trial.admittedPages[id];
    return Array.isArray(p) && p.length ? p : null;
  }

  /** Whether any of `id` is still left to offer */
  function offerable(trial, ex) {
    if ((trial.excluded || []).includes(ex.id)) return false;
    const inEv = admittedPagesOf(trial, ex.id);
    if (inEv === null) return false;
    const out = (trial.excludedPages && trial.excludedPages[ex.id]) || [];
    const n = pageCountOf(ex);
    return !n || inEv.length + out.length < n;
  }

  /** Records a ruling on an offer of `id` (`pages` [] = the whole exhibit). Returns how the court names it. */
  function recordOffer(trial, { exhibit: id, pages = [], admitted }, count = 0) {
    trial.admitted = trial.admitted || []; trial.excluded = trial.excluded || [];
    trial.admittedPages = trial.admittedPages || {}; trial.excludedPages = trial.excludedPages || {};
    const whole = !pages.length || (count && pages.length >= count);
    const union = (a, b) => [...new Set([...(a || []), ...b])].sort((x, y) => x - y);
    if (admitted) {
      trial.excluded = trial.excluded.filter(x => x !== id);
      const had = admittedPagesOf(trial, id);
      if (whole || had === null) { if (!trial.admitted.includes(id)) trial.admitted.push(id); if (whole) { delete trial.admittedPages[id]; delete trial.excludedPages[id]; } }
      else {
        const now = union(had, pages);
        if (!trial.admitted.includes(id)) trial.admitted.push(id);
        if (count && now.length >= count) delete trial.admittedPages[id]; else trial.admittedPages[id] = now;
        if (trial.excludedPages[id]) trial.excludedPages[id] = trial.excludedPages[id].filter(n => !pages.includes(n));
      }
    } else if (whole) {
      if (!trial.admitted.includes(id) && !trial.excluded.includes(id)) trial.excluded.push(id);
    } else {
      const had = admittedPagesOf(trial, id);
      if (had !== null) trial.excludedPages[id] = union(trial.excludedPages[id], pages.filter(n => !had.includes(n)));
    }
    return whole ? id : `${id}, page${pages.length === 1 ? "" : "s"} ${pagesLabel(pages)},`;
  }

  /** "EX3, EX10 (pages 2–5, 9)" */
  function admittedLabel(trial) {
    return (trial.admitted || []).map(id => { const p = admittedPagesOf(trial, id); return p ? `${id} (page${p.length === 1 ? "" : "s"} ${pagesLabel(p)})` : id; }).join(", ");
  }
  function excludedLabel(trial) {
    const whole = [...(trial.excluded || [])];
    Object.entries(trial.excludedPages || {}).forEach(([id, p]) => { if (p && p.length) whole.push(`${id} (page${p.length === 1 ? "" : "s"} ${pagesLabel(p)})`); });
    return whole.join(", ");
  }

  /** An exhibit for an offer list: its description, and for a long one the opening words of each page */
  function exhibitPagesText(ex, { maxPages = 30, words = 90, only = null } = {}) {
    const n = pageCountOf(ex);
    if (n < 2) return "";
    const list = (only || Array.from({ length: n }, (_, i) => i + 1)).slice(0, maxPages);
    const rows = list.map(k => { const t = pageText(ex.pages[k - 1]); return `   p${k}: ${t ? clip(t, words) : "(no text)"}`; });
    return rows.join("\n") + (list.length < (only || []).length || (!only && n > maxPages) ? `\n   … ${n} pages in all` : "");
  }

  /** People who can be called as witnesses: everyone in People except counsel, plus the parties from the case details */
  const ALIAS = /^(?:a\.?\s*\/?\s*k\.?\s*\/?\s*a\.?|aka|also known as|f\.?\s*\/?\s*k\.?\s*\/?\s*a\.?|fka|formerly known as|d\.?\s*\/?\s*b\.?\s*\/?\s*a\.?|dba|doing business as|n\.?\s*\/?\s*k\.?\s*\/?\s*a\.?|nka|now known as)\b\.?[\s:]*/i;
  const BUSINESS = /^(?:inc|llc|l\.l\.c|llp|lp|l\.p|ltd|co|corp|corporation|company|pc|p\.c|pllc|n\.a)\.?$/i;
  const SUFFIX = /^(?:jr|sr|ii|iii|iv|v|esq|inc|llc|l\.l\.c|llp|lp|l\.p|ltd|co|corp|corporation|company|pc|p\.c|pllc|n\.a|md|m\.d|phd)\.?$/i;

  /**
   * The parties named in a caption field, each once with their other names: "John Smith, AKA Moniker 1, Moniker 2"
   * is one person with two aliases, not three people. "Acme, LLC" and "Smith, Jr." stay whole. Parties are separated
   * by ";", or by "," / "and" before any a/k/a; once an a/k/a starts, the names after it are aliases until a ";".
   */
  function parseParties(raw) {
    const parties = [];
    str(raw).split(/\s*;\s*/).forEach(group => {
      let current = null, aliasing = false;
      // Tokens with the separator before each: "," keeps listing aliases after an a/k/a; "and" / "&" starts a new party
      const parts = group.split(/(\s*,\s*|\s+and\s+|\s*&\s*)/i);
      const toks = [];
      for (let i = 0; i < parts.length; i += 2) {
        const tok = clean(parts[i]).replace(/\.$/, (m, at, w) => SUFFIX.test(w.split(/\s+/).pop()) ? m : "");
        if (!tok) continue;
        const sep = i ? (/,/.test(parts[i - 1]) ? "," : "and") : "";
        // "Smith & Wesson Inc." and "Johnson and Johnson, Inc." are one company: join when a business suffix follows
        const prev = toks[toks.length - 1];
        const next = clean(parts[i + 2] || "");
        if (prev && sep === "and" && !prev.alias && (BUSINESS.test(tok.split(/\s+/).pop()) || (/,/.test(parts[i + 1] || "") && BUSINESS.test(next)))) {
          prev.text += ` ${/&/.test(parts[i - 1]) ? "&" : "and"} ${tok}`;
          continue;
        }
        toks.push({ text: tok, sep, alias: ALIAS.test(tok) });
      }
      toks.forEach(({ text, sep }) => {
        if (sep === "and") aliasing = false;
        // "John Smith a/k/a Moniker" with no comma: split it
        const inline = text.match(/^(.*?)\s+((?:a\.?\s*\/?\s*k\.?\s*\/?\s*a|aka|also known as|f\.?\s*\/?\s*k\.?\s*\/?\s*a|fka|d\.?\s*\/?\s*b\.?\s*\/?\s*a|dba|n\.?\s*\/?\s*k\.?\s*\/?\s*a|nka)\b\.?.*)$/i);
        if (inline && inline[1]) { handle(inline[1]); handle(inline[2]); } else handle(text);
      });
      function handle(tok) {
        if (ALIAS.test(tok)) {
          aliasing = true;
          const name = tok.replace(ALIAS, "").replace(/^["'“”]+|["'“”]+$/g, "").trim();
          if (name && current) current.aliases.push(name);
          return;
        }
        if (current && SUFFIX.test(tok)) { current.name += `, ${tok}`; return; }
        const name = tok.replace(/^["'“”]+|["'“”]+$/g, "").trim();
        if (aliasing && current) { current.aliases.push(name); return; }
        current = { name, aliases: [] };
        parties.push(current);
      }
    });
    return parties.filter(p => p.name && p.name.length < 80);
  }

  function witnesses(caseData) {
    const out = people().kept(caseData).filter(p => p.role !== "Counsel" && p.role !== "Organization").map(p => ({ ...p }));
    const names = p => [p.name, ...(p.aliases || [])].map(n => str(n).toLowerCase().trim()).filter(Boolean);
    ["PLAINTIFF", "DEFENDANT"].forEach(side => {
      const raw = side === "PLAINTIFF" ? ((caseData.caseInfo || {}).plaintiff || "") : ((caseData.caseInfo || {}).defendant || "");
      parseParties(raw).forEach((party, i) => {
        // Already in People under this name or any alias: that person is the party
        const known = out.find(p => names(p).some(n => names(party).includes(n)));
        if (known) { if (!known.side) known.side = side; return; }
        const aka = party.aliases.length ? ` Also known as ${party.aliases.join(", ")}.` : "";
        out.push({ id: `party-${side}-${i}`, name: party.name, role: "Party", organization: "", notes: `The ${ROLE_WORD[side].toLowerCase()}.${aka}`, aliases: party.aliases, side });
      });
    });
    return out;
  }

  /** What a witness knows: their notes, the facts and exhibits that mention them, and their deposition */
  function witnessFile(caseData, person, maxChars = 6000) {
    const aka = (person.aliases || []).length && !/also known as/i.test(person.notes || "") ? ` Also known as ${person.aliases.join(", ")}: these are all the same person.` : "";
    const party = partyOf(caseData, person);
    const out = [`WITNESS: ${person.name} (${person.role || "Witness"}${person.organization ? `, ${person.organization}` : ""}).${party ? ` This witness is the ${ROLE_WORD[party].toLowerCase()}.` : ""}${aka}${person.notes ? ` Notes: ${clip(person.notes, 400)}` : ""}`];
    const m = people().mentions(caseData, person);
    if (m.events.length) out.push("Facts that mention them:", ...m.events.slice(0, 20).map(e => `- ${e.date ? `${e.date}: ` : ""}${e.text}`));
    if (m.exhibits.length) out.push(`Exhibits that mention them: ${m.exhibits.slice(0, 12).map(e => `${e.label}${e.pages.length ? ` (Pg ${e.pages.slice(0, 4).join(", ")})` : ""}`).join("; ")}`);
    const lastName = str(person.name).split(/\s+/).pop().toLowerCase();
    const depo = depos().transcripts(caseData).find(ex => str(ex.deposition.witness).toLowerCase().includes(lastName));
    if (depo) {
      const lines = depos().lines(depo).map(l => `${l.page}:${l.line} ${l.text}`).join("\n");
      out.push(`Their deposition (${depo.id}), which the answers must stay consistent with unless the witness is caught in a contradiction:`, clip(lines, Math.max(500, maxChars - out.join("\n").length)));
    }
    const text = out.join("\n");
    return text.length > maxChars ? text.slice(0, maxChars) : text;
  }

  /** The trial record as text for the AI roles and the jury. Struck answers are marked and excluded exhibits named. */
  function recordText(trial, { last = 0, from = -1 } = {}) {
    const lines = (trial.transcript || []).map(e => {
      const who = e.speaker || e.role;
      if (e.stricken) return `${who}: [answer struck; the jury must disregard it]`;
      return `${who}: ${e.text}`;
    });
    const out = from >= 0 ? lines.slice(Math.max(0, from)) : last ? lines.slice(-last) : lines;
    return out.join("\n");
  }

  // --- Who argues each side: a made-up attorney, or our party representing themselves (pro se) -----------------

  const LAWYER_FIRST = ["Jordan", "Morgan", "Avery", "Casey", "Riley", "Quinn", "Reese", "Cameron", "Drew", "Harper", "Elliot", "Rowan"];
  const LAWYER_LAST = ["Hale", "Whitaker", "Brennan", "Calloway", "Okafor", "Lindqvist", "Navarro", "Pemberton", "Ashford", "Delgado", "Stanton", "Vance"];

  /** Two made-up attorney names, one per side, never the same; repeatable for a case unless `rand` is given */
  function counselNames(caseData, rand) {
    const key = `${partyName(caseData, "PLAINTIFF")}|${partyName(caseData, "DEFENDANT")}`;
    let h = 7; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = rand || seeded(h);
    const pick = list => list[Math.floor(r() * list.length) % list.length];
    const a = `${pick(LAWYER_FIRST)} ${pick(LAWYER_LAST)}`;
    let b = a;
    for (let i = 0; b.split(" ")[0] === a.split(" ")[0] || b.split(" ")[1] === a.split(" ")[1]; i++) b = `${LAWYER_FIRST[(LAWYER_FIRST.indexOf(a.split(" ")[0]) + 1 + i) % LAWYER_FIRST.length]} ${LAWYER_LAST[(LAWYER_LAST.indexOf(a.split(" ")[1]) + 1 + i) % LAWYER_LAST.length]}`;
    return { PLAINTIFF: a, DEFENDANT: b };
  }

  /** Who argues `side` in this trial. Our side is pro se when trial.full.proSe; everyone else has a named attorney. */
  function advocate(caseData, trial, side) {
    const f = (trial && trial.full) || {};
    const word = ROLE_WORD[side].toLowerCase();
    const party = partyName(caseData, side);
    if (f.proSe && side === ourSide(caseData)) {
      return { proSe: true, name: party, label: `${party} (pro se)`, who: `${party}, the ${word}, who represents themselves (pro se)`, we: "I",
        style: `${party} is not a lawyer and represents themselves: they speak in the first person as the ${word}, in plain everyday words, without legal jargon, while still following the court's rules.` };
    }
    const name = (f.counsel && f.counsel[side]) || counselNames(caseData)[side];
    return { proSe: false, name, label: `${name}, counsel for the ${ROLE_WORD[side]}`, who: `${name}, counsel for the ${word} (who represents ${party})`, we: "We",
      style: `${name} is a lawyer and speaks as one, never as a party.` };
  }

  /** One line naming who argues each side, for any prompt in a trial */
  function counselLine(caseData, trial) {
    return ["PLAINTIFF", "DEFENDANT"].map(s => { const a = advocate(caseData, trial, s); return a.proSe ? `${a.name} represents themselves (pro se).` : `${a.name} represents the ${ROLE_WORD[s].toLowerCase()}.`; }).join(" ");
  }

  const witnessSystem = (caseData, person, side, trial) => {
    const party = partyOf(caseData, person);
    const other = party ? otherSide(party) : "";
    const who = party
      ? ` ${person.name} is the ${ROLE_WORD[party].toLowerCase()} in this case. They answer only as themselves, in the first person about their own acts and knowledge; what the case file says the ${ROLE_WORD[other].toLowerCase()} (${partyName(caseData, other)}) did was done by the ${ROLE_WORD[other].toLowerCase()}, not by ${person.name}, who never admits it as their own.`
      : ` ${person.name} is not a party; they answer only about what they saw, heard or did.`;
    const proSe = trial && trial.full && trial.full.proSe;
    return `${whoIsWho(caseData)}${trial && trial.full ? ` ${counselLine(caseData, trial)}` : ""} ${proSe ? `A lawyer speaks as a lawyer, never as a party. ${partyName(caseData, ourSide(caseData))}, representing themselves, asks questions as themselves; they are still not the witness.` : "The lawyers speak as lawyers, never as a party"}: they ask about the parties by name or as "the plaintiff" and "the defendant".
Play ${person.name}, a witness called by the ${side === "ours" ? ROLE_WORD[ourSide(caseData)].toLowerCase() : ROLE_WORD[otherSide(ourSide(caseData))].toLowerCase()}, answering in character: short, natural, only what this person would know from the witness file below.${who} If the file doesn't say, the witness says they don't know or don't remember. Witnesses called by the other side are not eager to help.`;
  };

  /** We ask a question: opposing counsel may object, the judge rules, and the witness answers unless sustained */
  function examineMessages(caseData, trial, person, question) {
    const us = ourSide(caseData);
    const direct = trial.witnessSide === "ours";   // we question our own witness: direct; theirs: cross
    return [
      { role: "system", content: `You run three roles in a practice mock trial, applying ${evidenceRules(caseData)}. ${practice}
1) Opposing counsel, ${advocate(caseData, trial, otherSide(us)).who}, objects only when a competent lawyer would (for example a leading question on ${direct ? "direct, which this is" : "direct (this is cross, so leading is allowed)"}, hearsay, speculation, relevance). Set "objection" and give the "ground" (one of: ${GROUNDS.join(", ")}), else objection false and ground "".
2) The judge rules: "sustained" true or false, and "ruling" in one or two sentences citing the rule.
3) ${witnessSystem(caseData, person, trial.witnessSide, trial)} Give the witness's "answer" unless the objection was sustained (then "").
Reply as JSON.` },
      { role: "user", content: `${witnessFile(caseData, person)}\n\nCASE FILE:\n${brief(caseData, { maxChars: 5000 })}\n\nRECENT RECORD:\n${recordText(trial, { last: 16 }) || "(nothing yet)"}\n\nQUESTION FROM THE ${ROLE_WORD[us].toUpperCase()}: ${question}` }
    ];
  }

  /** Opposing counsel asks the next question and the witness answers. done true when they have no more. */
  function questionMessages(caseData, trial, person) {
    const us = ourSide(caseData);
    const direct = trial.witnessSide === "theirs";
    return [
      { role: "system", content: `You run two roles in a practice mock trial. ${practice}
1) ${advocate(caseData, trial, otherSide(us)).who}, conducting ${direct ? "direct examination of their own witness: open questions that build their case" : "cross-examination: short leading questions that pin down the witness and expose weak points in the other side's case"}. Ask one "question". Set "done" true when a good lawyer would stop (after about ${direct ? 8 : 6} questions), and then the question is "".
2) ${witnessSystem(caseData, person, trial.witnessSide, trial)} Give the "answer".
Reply as JSON.` },
      { role: "user", content: `${witnessFile(caseData, person)}\n\nCASE FILE:\n${brief(caseData, { maxChars: 6000 })}\n\nRECENT RECORD:\n${recordText(trial, { last: 16 }) || "(nothing yet)"}` }
    ];
  }

  /** We object to their last question: the judge rules */
  function objectionMessages(caseData, trial, ground) {
    return [
      { role: "system", content: `You are the trial judge in a practice mock trial, applying ${evidenceRules(caseData)}. ${practice} The ${ROLE_WORD[ourSide(caseData)].toLowerCase()} objects to the last question. Rule fairly: "granted" true if the objection is sustained. In "ruling", one or two sentences citing the rule, as a judge would say it from the bench. Reply as JSON.` },
      { role: "user", content: `RECENT RECORD:\n${recordText(trial, { last: 10 })}\n\nOBJECTION: ${ground}` }
    ];
  }

  /** We offer an exhibit: the judge rules on whether it comes in, using the custody record and the foundation laid */
  function offerMessages(caseData, trial, ex, pages = []) {
    const C = custody();
    const events = C ? C.events(caseData, ex).slice(0, 12).map(e => `- ${e.at ? `${str(e.at).slice(0, 10)}: ` : ""}${e.what}${e.detail ? ` (${e.detail})` : ""}${e.sha256 ? ` SHA-256 ${e.sha256.slice(0, 12)}…` : ""}`).join("\n") : "";
    return [
      { role: "system", content: `You are the trial judge in a practice mock trial, applying ${evidenceRules(caseData)}. ${practice} The ${ROLE_WORD[ourSide(caseData)].toLowerCase()} offers ${pages.length ? "part of an exhibit (the pages listed)" : "an exhibit"} into evidence. Opposing counsel objects if there is a fair objection (authentication, hearsay, foundation, relevance). Decide whether ${pages.length ? "those pages are" : "it is"} admitted: "granted" true if admitted. In "ruling", say any objection and your ruling in two or three sentences, citing the rule, and if excluded say what foundation would get it in.` },
      { role: "user", content: `EXHIBIT ${ex.id}: ${clip(clean(ex.userDescription || ex.description || ex.name), 400)}${pages.length ? `\nOFFERED: page${pages.length === 1 ? "" : "s"} ${pagesLabel(pages)} of ${pageCountOf(ex)}\n${exhibitPagesText(ex, { only: pages, maxPages: 15, words: 300 })}` : pageCountOf(ex) > 1 ? `\nOFFERED: the whole exhibit (${pageCountOf(ex)} pages)\n${exhibitPagesText(ex)}` : ""}\nCustody and authentication record:\n${events || "(none recorded)"}\n\nRECENT RECORD (the foundation laid so far):\n${recordText(trial, { last: 14 }) || "(nothing yet)"}` }
    ];
  }

  // --- The full trial: every stage from jury selection to the verdict, the AI playing both sides ---------------

  /** The stages in order. Each runs in its own step, so a run can pause between them or resume after Stop. */
  const FULL_STAGES = [
    { id: "voir_dire", label: "Jury selection" },
    { id: "preliminary", label: "Preliminary instructions" },
    { id: "openings", label: "Opening statements" },
    { id: "plaintiff_case", label: "Plaintiff's case" },
    { id: "directed", label: "Motion for directed verdict" },
    { id: "defense_case", label: "Defendant's case" },
    { id: "closings", label: "Closing arguments" },
    { id: "charge", label: "Charge to the jury" },
    { id: "deliberation", label: "Deliberation and verdict" }
  ];
  const STRIKES = 2;

  SCHEMAS.strikes = schema("mock_trial_strikes", {
    strikes: { type: "array", items: { type: "object", additionalProperties: false, properties: { juror: { type: "string" }, reason: { type: "string" } }, required: ["juror", "reason"] } }
  }, ["strikes"]);
  SCHEMAS.examination = schema("mock_trial_examination", {
    exchanges: { type: "array", items: { type: "object", additionalProperties: false, properties: {
      question: { type: "string" }, objection: { type: "string" }, sustained: { type: "boolean" }, ruling: { type: "string" }, answer: { type: "string" }
    }, required: ["question", "objection", "sustained", "ruling", "answer"] } },
    offers: { type: "array", items: { type: "object", additionalProperties: false, properties: {
      exhibit: { type: "string" }, pages: { type: "array", items: { type: "integer" } }, admitted: { type: "boolean" }, ruling: { type: "string" }
    }, required: ["exhibit", "pages", "admitted", "ruling"] } },
    done: { type: "boolean" }, remaining: { type: "array", items: { type: "string" } }
  }, ["exchanges", "offers", "done", "remaining"]);
  SCHEMAS.directed = schema("mock_trial_directed", {
    rulings: { type: "array", items: { type: "object", additionalProperties: false, properties: { claim: { type: "string" }, granted: { type: "boolean" }, reason: { type: "string" } }, required: ["claim", "granted", "reason"] } }
  }, ["rulings"]);

  /** Who each side calls, by default: each party by their own side, then up to `max` other people for the side that brings the case */
  function defaultWitnessPlan(caseData, max = 2) {
    const all = witnesses(caseData);
    const plan = [];
    all.filter(p => p.side).forEach(p => plan.push({ id: p.id, side: p.side }));
    all.filter(p => !p.side).slice(0, max).forEach(p => plan.push({ id: p.id, side: "PLAINTIFF" }));
    return plan;
  }

  /** The panel to pick from: the seats plus room for each side's strikes */
  function venire(size = 6, rand = Math.random) { return randomPanel(Math.min(24, size + STRIKES * 2), rand); }

  /** Counsel for `side` strikes jurors from the venire, giving a lawful reason for each */
  function strikeMessages(caseData, side, pool, seats, trial = null) {
    const adv = advocate(caseData, trial, side);
    return [
      { role: "system", content: `You are ${adv.who} in a practice mock trial, picking a jury of ${seats}. ${practice} Strike up to ${STRIKES} jurors you think would be least fair to ${adv.proSe ? "you" : "your client"}, judging only by their life experience and attitudes. Never strike anyone for race, sex, religion or national origin. Name each juror exactly as listed and give a one-sentence reason. Reply as JSON.` },
      { role: "user", content: `CASE: ${partyName(caseData, "PLAINTIFF")} v. ${partyName(caseData, "DEFENDANT")}. Claims: ${claims(caseData).map(c => `${c.label} ${c.title}`).join("; ") || "(none listed)"}.\n\nVENIRE:\n${pool.map(j => `${j.name}: ${personaText(j)}`).join("\n")}` }
    ];
  }

  /** Applies strikes (by name, at most STRIKES each, never a juror already struck), then seats the first `seats` left */
  function applyStrikes(pool, strikesBySide, seats) {
    const struck = [];
    Object.entries(strikesBySide || {}).forEach(([side, list]) => {
      let used = 0;  // a name that matches nobody, or a juror already struck, doesn't use up a strike
      (Array.isArray(list) ? list : []).forEach(s => {
        if (used >= STRIKES) return;
        const name = str(s && s.juror).trim().toLowerCase();
        const j = name && pool.find(x => x.name.toLowerCase() === name || name.startsWith(x.name.toLowerCase()));
        if (j && !struck.some(x => x.id === j.id)) { struck.push({ id: j.id, name: j.name, side, reason: clip(s.reason, 240) }); used++; }
      });
    });
    const panel = pool.filter(j => !struck.some(x => x.id === j.id)).slice(0, seats);
    return { panel, struck };
  }

  /**
   * One whole examination in one call: `by` ("PLAINTIFF"/"DEFENDANT") questions the witness called by `calledBy`.
   * Direct when they are the same side, cross otherwise. The other side objects where a lawyer would, the judge rules,
   * and the examining side may offer exhibits through the witness.
   */
  const EXAM_STAGES = {
    direct: "direct examination of their own witness: open, non-leading questions that build their case",
    cross: "cross-examination: short leading questions that pin the witness down and expose weak points",
    redirect: "redirect examination of their own witness: non-leading questions that repair what the cross-examination damaged, limited to subjects raised on cross",
    recross: "recross-examination: short leading questions limited to subjects raised on redirect"
  };

  /**
   * One examination, or in thorough mode one round of it. `stage` direct, cross, redirect or recross.
   * Thorough: the lawyer asks in batches until they say "done", seeing the whole examination so far (`from`, its
   * first line in the transcript), with the full case file and every exhibit.
   */
  function examinationMessages(caseData, trial, person, { by, calledBy, exhibits = [], stage = "", thorough = false, round = 1, from = -1 } = {}) {
    const step = EXAM_STAGES[stage] ? stage : by === calledBy ? "direct" : "cross";
    const direct = step === "direct";
    const own = step === "direct" || step === "redirect";
    const C = custody();
    let budget = thorough ? 40000 : 7000;
    const offerable = exhibits.slice(0, thorough ? exhibits.length : 25).map(ex => {
      const n = C ? C.events(caseData, ex).length : 0;
      const pc = pageCountOf(ex);
      const inEv = admittedPagesOf(trial, ex.id) || [];
      const out = (trial.excludedPages && trial.excludedPages[ex.id]) || [];
      const left = pc > 1 ? Array.from({ length: pc }, (_, i) => i + 1).filter(k => !inEv.includes(k) && !out.includes(k)) : null;
      let line = `${ex.id}: ${clip(clean(ex.userDescription || ex.description || ex.name || ""), 140)}${pc > 1 ? ` (${pc} pages${inEv.length ? `; pages ${pagesLabel(inEv)} already admitted` : ""}${out.length ? `; pages ${pagesLabel(out)} excluded` : ""})` : ""}${n ? ` (custody record: ${n} entries)` : " (no custody record)"}`;
      const pagesText = left && budget > 0 ? exhibitPagesText(ex, { only: left, words: thorough ? 160 : 80, maxPages: thorough ? 200 : 30 }) : "";
      if (pagesText) { line += `\n${pagesText}`; budget -= pagesText.length; }
      return line;
    });
    const sideWord = s => ROLE_WORD[s].toLowerCase();
    const narrative = own && advocate(caseData, trial, by).proSe && partyOf(caseData, person) === by;
    return [
      { role: "system", content: `You run a practice mock trial, applying ${evidenceRules(caseData)}. ${practice}
${narrative ? `${person.name}, the ${sideWord(by)}, represents themselves and takes the stand in their own case.` : `${advocate(caseData, trial, by).who} questions ${person.name}${partyOf(caseData, person) ? `, the ${sideWord(partyOf(caseData, person))}` : ""}. ${advocate(caseData, trial, by).style}`}${narrative ? ` On ${step} they testify in narrative form. Each "question" is a short lead-in where they name the next topic (for example "Next I'll tell you about the payments."), and each "answer" is their testimony on it, in the first person.` : ""} The examiner conducts the ${EXAM_STAGES[step]}, ${thorough ? `asking every question it takes to get out everything this witness can say that matters${own ? "" : " for their side"}: go topic by topic through the claims, the facts and the exhibits this witness knows about${direct ? ", and lay the foundation for and offer every exhibit they can authenticate" : ""}. Ask up to 10 questions in this reply. ${round > 1 ? `This is round ${round}: the questions already asked are in the record below, so do not repeat them; carry on where it left off. ` : ""}Set "done" true only when nothing that matters is left to ask (a lawyer who has nothing for ${step === "redirect" || step === "recross" ? "this stage" : "this witness"} asks no questions and says done); list in "remaining" the topics still to cover` : `about ${direct ? 6 : own ? 3 : 5} questions. Set "done" true and "remaining" to []`}.
For each question: ${advocate(caseData, trial, by === "PLAINTIFF" ? "DEFENDANT" : "PLAINTIFF").who} objects only when a competent lawyer would ("objection" is the ground, one of: ${GROUNDS.join(", ")}; or ""). The judge rules ("sustained", and "ruling" in a sentence citing the rule; "" when there is no objection). The witness answers in "answer" unless the objection is sustained (then "").
${witnessSystem(caseData, person, calledBy === ourSide(caseData) ? "ours" : "theirs", trial)}
${offerable.length && direct ? `The examining lawyer may offer exhibits from the list below through this witness, after laying a foundation in the questions. A long exhibit (a thread of text messages, a stack of emails) need not come in whole: offer only the pages this witness can authenticate and that matter, and the judge rules page by page where it makes a difference (for example admitting the messages the witness sent or received but excluding hearsay within others). In "offers" give each exhibit id, "pages" (the page numbers offered; [] for the whole exhibit), whether the judge admits them, and the ruling (any objection, the ruling, and what foundation was missing if excluded). The same exhibit may appear in more than one offer with different pages and rulings.` : `"offers" is an empty list.`}
Reply as JSON.` },
      { role: "user", content: `${witnessFile(caseData, person, thorough ? 20000 : 6000)}\n\nCASE FILE:\n${brief(caseData, thorough ? { maxChars: 60000, full: true } : { maxChars: 5000 })}${offerable.length && direct ? `\n\nEXHIBITS NOT YET IN EVIDENCE:\n${offerable.join("\n")}` : ""}\n\n${thorough && from >= 0 ? `THIS WITNESS'S TESTIMONY SO FAR:\n${recordText(trial, { from }) || "(nothing yet)"}` : `RECENT RECORD:\n${recordText(trial, { last: 12 }) || "(nothing yet)"}`}` }
    ];
  }

  /** An examination from the model, cleaned: questions with text, objections only from the list, offers only of real exhibits */
  function normalizeExamination(reply, exhibitIds = [], pageCounts = {}) {
    const ex = Array.isArray(reply && reply.exchanges) ? reply.exchanges : [];
    const exchanges = ex.map(e => {
      const raw = str(e && e.objection).trim();
      const objected = Boolean(raw) && !/^(false|no|none|n\/a)$/i.test(raw);
      const ground = objected ? groundOf(raw, e.ruling) : "";
      const sustained = objected && sustainedBy(e.sustained, e.ruling);
      return { question: clip(e && e.question, 400), objected, objection: ground, sustained, ruling: objected ? clip(e.ruling, 300) : "", answer: sustained ? "" : clip(e && e.answer, 600) };
    }).filter(e => e.question).slice(0, 15);
    const seen = new Set();
    const offers = (Array.isArray(reply && reply.offers) ? reply.offers : []).map(o => {
      const id = exhibitNamed(exhibitIds, o && o.exhibit);
      if (!id) return null;
      const pages = parsePages(o.pages, pageCounts[id] || 0);
      const key = `${id}|${pages.join(",")}`;
      if (seen.has(key)) return null;
      seen.add(key);
      return { exhibit: id, pages, admitted: yes(o.admitted), ruling: clip(o.ruling, 300) };
    }).filter(Boolean).slice(0, 8);
    // A model that leaves "done" out is taken to be done, so a round can't loop forever on it
    const done = !(reply && (reply.done === false || /^\s*(?:false|no)\s*$/i.test(str(reply.done))));
    const remaining = (Array.isArray(reply && reply.remaining) ? reply.remaining : []).map(x => clip(str(x).trim(), 160)).filter(Boolean).slice(0, 20);
    return { exchanges, offers, done, remaining };
  }

  /** After the plaintiff rests, the defense moves for a directed verdict on each of the plaintiff's claims */
  function directedMessages(caseData, trial) {
    const theirs = claims(caseData).filter(c => c.side === "PLAINTIFF");
    return [
      { role: "system", content: `You are the trial judge in a practice mock trial. ${practice} The plaintiff has rested and the defendant moves for a directed verdict. For each of the plaintiff's claims (${theirs.map(c => c.label).join(", ")}), grant it only if, viewing the evidence most favorably to the plaintiff, no reasonable jury could find every element proven: a missing element with no evidence at all. Otherwise deny it so the jury decides. Give "claim" exactly as labeled, "granted", and a one- or two-sentence "reason" as you would say it from the bench. Reply as JSON.` },
      { role: "user", content: `JURY INSTRUCTIONS:\n${instructions(caseData)}\n\nEVIDENCE ADMITTED:\n${brief(caseData, { admitted: trial.admitted, admittedPages: trial.admittedPages, maxChars: 8000 })}\n\nTRIAL RECORD:\n${recordText(trial, { last: 60 })}` }
    ];
  }

  /** The claims a directed-verdict reply takes from the jury: only the plaintiff's, only those granted */
  function directedClaims(caseData, reply) {
    const theirs = claims(caseData).filter(c => c.side === "PLAINTIFF");
    const rulings = (Array.isArray(reply && reply.rulings) ? reply.rulings : []).map(r => {
      const named = str(r && r.claim).trim().toLowerCase().replace(/\s+/g, "");
      // "Count 1" or "Count 1: Breach of contract", never "Count 10" for "Count 1"
      const c = theirs.find(x => x.label.toLowerCase() === str(r && r.claim).trim().toLowerCase())
        || (named ? theirs.find(x => { const l = x.label.toLowerCase().replace(/\s+/g, ""); return named.startsWith(l) && !/^\d/.test(named.slice(l.length)); }) : null);
      return c ? { claim: c.label, granted: yes(r.granted), reason: clip(r.reason, 400) } : null;
    }).filter(Boolean);
    return { rulings, dismissed: rulings.filter(r => r.granted).map(r => r.claim) };
  }

  /** About how many AI calls a full trial makes. Thorough: the fewest it can take (each examination may run many rounds). */
  function estimateFullCalls({ jurors = 6, witnesses: w = 2, oursWritten = 0, thorough = false } = {}) {
    return 2 + (2 - Math.min(2, oursWritten)) + 2 + w * (thorough ? 4 : 2) + 1 + jurors * 2;
  }

  /** The most rounds one thorough examination runs: a guard against a model that never says done, not a budget */
  const MAX_ROUNDS = 40;

  /** True when a round only repeated questions already asked in this examination: the lawyer has run dry */
  function repeatsOnly(exchanges, asked) {
    const key = q => str(q).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const seen = new Set((asked || []).map(key));
    return exchanges.length > 0 && exchanges.every(e => seen.has(key(e.question)));
  }

  /** A new full trial, with an empty plan for each stage */
  function newFullTrial(caseData, { size = 6, rule = "unanimous", plan, rand } = {}) {
    const t = newTrial(caseData, { mode: "full", panel: [], rule });
    t.full = { stage: 0, size, venire: venire(size, rand), struck: [], plan: plan || defaultWitnessPlan(caseData), called: 0, rulings: [], dismissed: [], ours: { opening: "", closing: "" }, you: false, proSe: false, counsel: counselNames(caseData), turn: null, picks: {}, doneSteps: [], thorough: true };
    return t;
  }

  // --- Saved runs ---------------------------------------------------------------------------------------------

  function newTrial(caseData, { mode = "stress", panel, rule = "unanimous" } = {}) {
    return {
      id: `mt-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(), mode, rule,
      panel: (panel || randomPanel(6)).map(normalizeJuror),
      closings: { ours: "", theirs: "" }, openings: { ours: "", theirs: "" },
      transcript: [], admitted: [], excluded: [], admittedPages: {}, excludedPages: {}, phase: "opening",
      witness: null, witnessSide: "ours", examining: "ours",
      ballots: [], verdicts: [], debrief: null, done: false
    };
  }

  /** Saves a run with the case, newest first, keeping the last 10 */
  function save(caseData, trial) {
    if (!Array.isArray(caseData.mockTrials)) caseData.mockTrials = [];
    const list = caseData.mockTrials.filter(t => t && t.id !== trial.id);
    list.unshift(trial);
    caseData.mockTrials = list.slice(0, KEEP);
    return caseData.mockTrials;
  }

  /** "Count 1 proven 6–0 · Count 2 hung 4–2" */
  function verdictLine(verdicts) {
    return (verdicts || []).map(v => v.directed ? `${v.claim} directed verdict` : `${v.claim} ${v.result === "hung" ? "hung" : v.result === "proven" ? "proven" : "not proven"} ${Math.max(v.proven, v.notProven)}–${Math.min(v.proven, v.notProven)}`).join(" · ");
  }

  return {
    yes, sustainedBy, findingOf, exhibitNamed,
    DISCLAIMER, ATTITUDES, GROUNDS, SCHEMAS, KEEP,
    parseParties, groundOf, pagesLabel, parsePages, admittedPagesOf, offerable, recordOffer, admittedLabel, excludedLabel, exhibitPagesText,
    seeded, normalizeJuror, randomPanel, attitudeText, personaText,
    ourSide, otherSide, partyName, claims, evidenceRules, instructions, brief,
    speechMessages, ballotMessages, normalizeBallot, squeeze, fitParts, fitMessages, claimGroups, mergeBallots, jurorTools, tally, ourWin, debrief,
    witnesses, witnessFile, recordText, examineMessages, questionMessages, objectionMessages, offerMessages,
    FULL_STAGES, STRIKES, defaultWitnessPlan, venire, strikeMessages, applyStrikes, examinationMessages, normalizeExamination,
    directedMessages, directedClaims, counselNames, advocate, counselLine, estimateFullCalls, whoIsWho, partyOf, newFullTrial, MAX_ROUNDS, repeatsOnly, EXAM_STAGES,
    newTrial, save, verdictLine
  };
});
