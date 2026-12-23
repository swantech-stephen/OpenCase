// Deposition by written questions (issue #671): questions sent through a court reporter or other officer, who reads
// them to the witness and records the answers, with no lawyer present (Fed. R. Civ. P. 31; O.C.G.A. § 9-11-31).
// Much cheaper than an oral deposition, and the usual way to authenticate a business's records. Builds the notice
// and the direct questions (business-records questions for a records custodian, the witness's facts, the exhibits to
// identify), tracks the times for cross, redirect and recross questions, and turns the answers into a transcript
// that can be cited like any deposition. Pure logic shared with the tests.
//
//   caseData.writtenDepos = [{ id: "WD1", deponent, custodian, organization, officer, records, servedOn, direct: [],
//                              cross: [], crossOn, redirect: [], redirectOn, recross: [], recrossOn, answers: [], answeredOn, transcript }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WrittenDepo = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };
  const qlist = v => (Array.isArray(v) ? v : str(v).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•]|Q[.:])\s*/i, "").trim()).filter(Boolean).slice(0, 150);

  const RULES = {
    US: { cite: "Fed. R. Civ. P. 31", cross: 14, redirect: 7, recross: 7, records: "Fed. R. Evid. 803(6), 902(11)" },
    GA: { cite: "O.C.G.A. § 9-11-31", cross: 30, redirect: 10, recross: 10, records: "O.C.G.A. §§ 24-8-803(6), 24-9-902(11)" }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.US;
  const ROUNDS = ["direct", "cross", "redirect", "recross"];
  const ROUND_LABEL = { direct: "Direct", cross: "Cross", redirect: "Redirect", recross: "Recross" };

  /** Questions that lay the foundation for business records */
  function custodianQuestions({ organization = "", records = "", law: l = "US" } = {}) {
    const org = str(organization).trim() || "your employer";
    const recs = str(records).trim() || "the records described in the subpoena served with this notice";
    return [
      "State your full name, your employer and your job title.",
      `Are you a custodian of records for ${org}, or otherwise qualified to identify its records? Explain how.`,
      `Have you produced all of ${recs}? If anything was not produced, describe it and say why.`,
      "Were the records produced made at or near the time of the acts, events or conditions they record, by, or from information transmitted by, a person with knowledge?",
      `Were the records kept in the course of ${org}'s regularly conducted business activity?`,
      `Was it the regular practice of ${org} to make and keep records of this kind?`,
      "Are the copies produced true, accurate and complete copies of the originals?",
      "Has any record been altered, deleted or destroyed? If so, describe what and when.",
      `Please attach the records produced to your answers and mark them for identification (${law(l).records}).`
    ];
  }

  /** Direct questions about the witness's facts: timeline entries that name them, as yes-or-no questions */
  function factQuestions(caseData, deponent) {
    const name = str(deponent).trim();
    if (!name) return [];
    const words = name.split(/\s+/).filter(w => w.length > 2);
    const last = words[words.length - 1] || name;
    const rx = new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    return (Array.isArray(caseData.timeline) ? caseData.timeline : []).filter(t => t && rx.test(str(t.event || t.text)))
      .slice(0, 25).map(t => {
        const fact = str(t.event || t.text).trim().replace(/[.\s]+$/, "");
        const keep = /^[A-Z][a-z]+ [A-Z]/.test(fact) || /^[A-Z]{2,}/.test(fact);
        return `${t.date ? `On or about ${long(t.date)}, ` : ""}${t.date && !keep ? fact[0].toLowerCase() + fact.slice(1) : fact}. Is that true? If not, state what happened.`;
      });
  }

  /** Questions asking the witness to identify exhibits */
  function exhibitQuestions(caseData, ids = []) {
    const all = docs() ? docs().exhibits(caseData) : [];
    return ids.map(id => all.find(ex => str(ex.id).toLowerCase() === str(id).toLowerCase())).filter(Boolean)
      .map(ex => `Please look at the document marked ${ex.id}${ex.name && ex.name !== ex.id ? ` (${ex.name})` : ""}. Do you recognize it? What is it, and how do you know?`);
  }

  const list = caseData => (Array.isArray(caseData.writtenDepos) ? caseData.writtenDepos : (caseData.writtenDepos = []));
  const find = (caseData, id) => list(caseData).find(w => str(w.id).toLowerCase() === str(id).trim().toLowerCase()) || null;

  function add(caseData, f = {}) {
    const deponent = str(f.deponent).trim().slice(0, 200);
    if (!deponent) return { error: "Who is to answer the questions?" };
    const n = list(caseData).reduce((m, w) => Math.max(m, Number(str(w.id).replace(/\D/g, "")) || 0), 0) + 1;
    const w = { id: `WD${n}`, deponent, custodian: !!f.custodian, organization: "", officer: "", records: "", servedOn: "",
      direct: [], cross: [], crossOn: "", redirect: [], redirectOn: "", recross: [], recrossOn: "", answers: [], answeredOn: "", transcript: "" };
    list(caseData).push(w);
    return edit(caseData, w.id, f);
  }

  function edit(caseData, id, f = {}) {
    const w = find(caseData, id);
    if (!w) return { error: `No written deposition ${id}.` };
    for (const k of ["deponent", "organization", "officer", "records"]) if (k in f) w[k] = str(f[k]).trim().slice(0, k === "records" ? 1500 : 300);
    if ("custodian" in f) w.custodian = f.custodian === true || f.custodian === "true" || f.custodian === "on";
    for (const k of ["servedOn", "crossOn", "redirectOn", "recrossOn", "answeredOn"]) if (k in f) w[k] = iso(f[k]);
    for (const k of ROUNDS) if (k in f) w[k] = qlist(f[k]);
    if ("answers" in f) w.answers = (Array.isArray(f.answers) ? f.answers : []).map(a => str(a).trim().slice(0, 4000));
    return { written: w };
  }

  /** Fills the direct questions: business records for a custodian, then the witness's facts, then exhibits */
  function draftDirect(caseData, id, { exhibits = [], law: l = "US" } = {}) {
    const w = find(caseData, id);
    if (!w) return { error: `No written deposition ${id}.` };
    const qs = [
      ...(w.custodian ? custodianQuestions({ organization: w.organization, records: w.records, law: l }) : ["State your full name, address and occupation."]),
      ...(w.custodian ? [] : factQuestions(caseData, w.deponent)),
      ...exhibitQuestions(caseData, exhibits)
    ];
    w.direct = [...new Set([...w.direct, ...qs])].slice(0, 150);
    return { written: w, added: qs.length };
  }

  /** The dates for each round: { cross, redirect, recross } due dates, each counted from the round before */
  function schedule(w, { law: l = "US" } = {}) {
    const r = law(l);
    const cross = w.servedOn ? addDays(w.servedOn, r.cross) : "";
    const redirect = w.crossOn ? addDays(w.crossOn, r.redirect) : "";
    const recross = w.redirectOn ? addDays(w.redirectOn, r.recross) : "";
    return { cross, redirect, recross };
  }

  function missing(w, { law: l = "US" } = {}) {
    const out = [];
    if (!w.officer) out.push("Name the officer (usually a court reporter) who will put the questions to the witness and record the answers.");
    if (!w.direct.length) out.push("Add the direct questions.");
    if (w.custodian && !w.organization) out.push("Name the business whose records the custodian will identify.");
    if (w.custodian && !w.records) out.push("Describe the records; a subpoena for them usually goes with the notice for someone outside the case.");
    if (!w.servedOn) out.push(`Serve the notice and the questions on every party; the time for cross questions runs from then (${law(l).cite}).`);
    return out;
  }

  /** The notice with the direct questions */
  function noticeHtml(caseData, id, { law: l = "US", role = "Plaintiff" } = {}) {
    const w = find(caseData, id);
    if (!w) return "";
    const r = law(l), sch = schedule(w, { law: l });
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    return [
      p(`PLEASE TAKE NOTICE that, under ${r.cite}, ${esc(role)} will take the deposition upon written questions of ${esc(w.deponent)}${w.custodian && w.organization ? `, custodian of records for ${esc(w.organization)}` : ""}, before ${esc(w.officer) || "[the officer]"}, or another officer authorized to administer oaths. The officer will put the questions below to the witness, record the answers and certify them.`),
      w.custodian && w.records ? p(`The witness is asked to produce: ${esc(w.records)}.`) : "",
      p(`Any party may serve cross questions within ${r.cross} days after being served with this notice and these questions${sch.cross ? ` (by ${esc(long(sch.cross))} if served ${esc(long(w.servedOn))})` : ""}; redirect questions within ${r.redirect} days after being served with cross questions; and recross questions within ${r.recross} days after being served with redirect questions.`),
      `<p style="text-align: center; font-weight: bold; margin: 12px 0 0;">DIRECT QUESTIONS</p>`,
      `<ol style="margin: 0 0 0 0.5in;">${w.direct.map(q => `<li>${esc(q)}</li>`).join("")}</ol>`
    ].join("");
  }

  /** Questions in order, numbered across rounds: [{ round, n, text }] */
  function allQuestions(w) {
    return ROUNDS.flatMap(r => (w[r] || []).map((text, i) => ({ round: r, n: i + 1, text })));
  }

  /** The answers as transcript pages (25 numbered lines a page), so Depositions can cite them by page:line */
  function transcriptPages(w, { width = 62 } = {}) {
    const rows = [];
    const wrap = (prefix, text) => {
      const words = str(text).split(/\s+/).filter(Boolean);
      let line = prefix;
      for (const word of words) {
        if ((line + " " + word).trim().length > width && line.trim() !== prefix.trim()) { rows.push(line.trim()); line = "    " + word; }
        else line = `${line} ${word}`;
      }
      rows.push(line.trim());
    };
    let round = "";
    allQuestions(w).forEach((q, i) => {
      if (q.round !== round) { round = q.round; rows.push(`${ROUND_LABEL[round].toUpperCase()} QUESTIONS`); }
      wrap(`Q. ${q.n}.`, q.text);
      wrap("A.", (w.answers || [])[i] || "[No answer recorded.]");
    });
    const pages = [];
    for (let i = 0; i < rows.length; i += 25) {
      const page = pages.length + 1;
      pages.push({ rawText: [`Page ${page}`, ...rows.slice(i, i + 25).map((t, j) => `${j + 1} ${t}`)].join("\n") });
    }
    return pages;
  }

  /** Adds the answered deposition to the case as a transcript; returns the exhibit */
  function addTranscript(caseData, id) {
    const w = find(caseData, id);
    if (!w) return { error: `No written deposition ${id}.` };
    if (!(w.answers || []).some(a => str(a).trim())) return { error: "Enter the answers first." };
    const d = docs();
    let ex = w.transcript ? d.exhibits(caseData).find(x => x.uid === w.transcript || x.id === w.transcript) : null;
    const pages = transcriptPages(w);
    if (ex) ex.pages = pages;
    else {
      ex = d.add(caseData, { name: `Deposition upon written questions of ${w.deponent}`, userDescription: "", description: `Answers to written deposition questions (${w.id})`, relevance: "", pages }, "exhibit");
      if (!ex.uid) ex.uid = `wd-${w.id.toLowerCase()}-${Date.now().toString(36)}`;
    }
    ex.deposition = { witness: w.deponent, date: w.answeredOn || todayIso(), written: true };
    w.transcript = ex.uid || ex.id;
    return { exhibit: ex };
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso() } = {}) {
    const out = [];
    for (const w of Array.isArray(caseData.writtenDepos) ? caseData.writtenDepos : []) {
      if (!w || w.answeredOn) continue;
      const sch = schedule(w, { law: l });
      const r = law(l);
      const next = !w.crossOn && sch.cross ? ["cross", sch.cross, w.servedOn] : w.crossOn && !w.redirectOn && sch.redirect ? ["redirect", sch.redirect, w.crossOn] : w.redirectOn && !w.recrossOn && sch.recross ? ["recross", sch.recross, w.redirectOn] : null;
      if (next && next[1] >= today) out.push({ id: `written-depo-${w.id}`, type: "discovery", kind: "written-depo", title: `${ROUND_LABEL[next[0]]} questions for ${w.deponent}`, due: next[1],
        rule: `${r[next[0]]} days (${r.cite})`, steps: [`Serve any ${next[0]} questions on every party and the officer.`], servedOn: next[2], method: "", count: 1, done: false });
    }
    return out;
  }

  return { RULES, ROUNDS, ROUND_LABEL, custodianQuestions, factQuestions, exhibitQuestions, list, find, add, edit, draftDirect, schedule, missing, noticeHtml, allQuestions, transcriptPages, addTranscript, deadlineEntries };
});
