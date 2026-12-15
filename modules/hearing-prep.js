// Hearing prep cards (issue #272): for a hearing on the court calendar, a one-page argument, the questions the judge
// is most likely to ask with prepared answers, and the exhibits to have open, built from the motion, the record and the
// judge research. Every citation must be a #[…] tag that points at something in the case; the rest are dropped.
// Pure logic shared by the browser and the tests.
//
//   HearingPrep.hearings(caseData, { today })          ->  [{ key, date, time, title, location, notes, type }]
//   HearingPrep.buildMessages(caseData, hearing, opts) ->  the AI request (opts.motion: a draft's text)
//   HearingPrep.SCHEMA / normalize(raw, caseData)      ->  { argument, questions, exhibits, reminders, dropped }
//   HearingPrep.save(caseData, hearing, cards) / saved(caseData, hearing)
//   HearingPrep.cardsHtml(cards, hearing, opts)        ->  printable HTML, one card per page
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HearingPrep = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  const docs = () => need("CaseDocs", "./case-documents");
  const refs = () => need("ExhibitRef", "./exhibit-ref");
  const judge = () => need("JudgeResearch", "./judge-research");
  const board = () => need("CaseBoard", "./case-board");
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const HEARING_TYPES = ["Hearing", "Conference", "Trial"];
  const MAX_MOTION = 14000;

  /** Hearings, conferences and trial dates on the court calendar, from `today` on, soonest first */
  function hearings(caseData, { today = "" } = {}) {
    const list = Array.isArray(caseData && caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [];
    return list
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => e && /^\d{4}-\d{2}-\d{2}/.test(str(e.date)) && (HEARING_TYPES.includes(e.type) || /hearing|conference|argument|trial/i.test(str(e.title))))
      .filter(({ e }) => !today || str(e.date).slice(0, 10) >= today)
      .map(({ e, i }) => ({ key: `${str(e.date).slice(0, 10)}|${str(e.title)}`, index: i, date: str(e.date).slice(0, 10), time: str(e.time), title: str(e.title) || str(e.type) || "Hearing", location: str(e.location), notes: str(e.notes), type: str(e.type) }))
      // Same day: the ones with a time first, in time order; an untimed one after them
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99:99").localeCompare(b.time || "99:99"));
  }

  /** Which kind of motion a hearing is about, for the judge's past rulings */
  function motionKind(text) {
    const t = str(text).toLowerCase();
    if (/summary judgment/.test(t)) return "summary-judgment";
    if (/dismiss/.test(t)) return "dismiss";
    if (/compel/.test(t)) return "compel";
    if (/sanction/.test(t)) return "sanctions";
    if (/protective order/.test(t)) return "protective-order";
    if (/default/.test(t)) return "default";
    if (/continu/.test(t)) return "continuance";
    return "any";
  }

  /** What the AI reads: the hearing, the motion, the claims and their proof, the facts, the exhibits and the judge */
  function contextText(caseData, hearing, { motion = "", motionTitle = "" } = {}) {
    const c = caseData || {};
    const parts = [`HEARING: ${hearing.title} on ${hearing.date}${hearing.time ? ` at ${hearing.time}` : ""}${hearing.location ? `, ${hearing.location}` : ""}${hearing.notes ? `. ${hearing.notes}` : ""}`];
    if (motion) parts.push(`THE MOTION${motionTitle ? ` (${motionTitle})` : ""}:\n${str(motion).slice(0, MAX_MOTION)}`);
    let chart = [];
    if (c.board && Array.isArray(c.board.elements) && c.board.elements.length) { try { chart = board().proofChart(c); } catch {} }
    if (chart.length) {
      parts.push("CLAIMS AND THEIR PROOF:\n" + chart.map(count => `${count.label}: ${count.title}\n${count.elements.map(e =>
        `- ${e.text} [${e.status}]${e.admissions.length ? ` admitted: ${e.admissions.join("; ")}` : ""}${e.exhibits.length ? ` exhibits: ${e.exhibits.join("; ")}` : ""}${e.facts.length ? ` facts: ${e.facts.join("; ")}` : ""}${e.against.length ? ` against: ${e.against.join("; ")}` : ""}`).join("\n")}`).join("\n"));
    }
    const facts = (Array.isArray(c.timeline) ? c.timeline : []).filter(t => t && str(t.event).trim()).slice(0, 60);
    if (facts.length) parts.push("FACTS (chronology):\n" + facts.map(t => `- ${t.date || "undated"}: ${clip(t.event, 240)}${t.status ? ` [${t.status}]` : ""}`).join("\n"));
    const exhibits = docs().exhibits(c) || [];
    if (exhibits.length) parts.push("EXHIBITS (cite as #[Exhibit N] or #[Exhibit N, Pg P]):\n" + exhibits.slice(0, 80).map(e =>
      `- ${e.id}${(e.pages || []).length ? ` (${e.pages.length} pg)` : ""}: ${clip(e.userDescription || e.description || e.name, 220)}`).join("\n"));
    try {
      const j = judge().researchText(c, { motion: motionKind(`${hearing.title} ${motionTitle}`) });
      if (j && !/^JUDGE: \(not set\)$/.test(j.trim())) parts.push(j);
    } catch {}
    return parts.join("\n\n");
  }

  const SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["argument", "questions", "exhibits", "reminders"],
    properties: {
      argument: {
        type: "object",
        additionalProperties: false,
        required: ["headline", "points", "ask"],
        properties: {
          headline: { type: "string", description: "One sentence: what the user wants and why they should get it." },
          points: {
            type: "array",
            items: { type: "object", additionalProperties: false, required: ["point", "cites"], properties: { point: { type: "string" }, cites: { type: "array", items: { type: "string" } } } },
            description: "Three to six short points, strongest first, each with the #[…] tags that support it."
          },
          ask: { type: "string", description: "The exact order the user asks the judge for." }
        }
      },
      questions: {
        type: "array",
        items: {
          type: "object", additionalProperties: false, required: ["question", "answer", "cites"],
          properties: { question: { type: "string" }, answer: { type: "string", description: "A short, honest answer the user can say aloud." }, cites: { type: "array", items: { type: "string" } } }
        },
        description: "The questions the judge is most likely to ask, the hardest ones included, with prepared answers."
      },
      exhibits: {
        type: "array",
        items: { type: "object", additionalProperties: false, required: ["ref", "why"], properties: { ref: { type: "string", description: "A #[…] tag" }, why: { type: "string" } } },
        description: "The exhibits to have open, in the order they're likely needed."
      },
      reminders: { type: "array", items: { type: "string" }, description: "Practical reminders from the judge's rules and standing orders, if any." }
    }
  };

  function buildMessages(caseData, hearing, { motion = "", motionTitle = "", role = "", today = "" } = {}) {
    return [
      {
        role: "system",
        content: [
          "You prepare a litigant for a court hearing. Build short cards they can hold at the podium.",
          role ? `The user is the ${role}.` : "",
          "Use only the case material given. Cite it with #[…] tags exactly as the material names it (#[Exhibit 3], #[Exhibit 3, Pg 2]); never invent an exhibit, page, fact, rule or case.",
          "Argument: the strongest points first, in plain spoken sentences. Questions: what this judge is most likely to ask, including the hard questions about weak spots, each with an honest answer.",
          "Exhibits: what to have open, in order. Reminders: only what the judge's notes or standing orders say.",
          today ? `Today is ${today}.` : ""
        ].filter(Boolean).join(" ")
      },
      { role: "user", content: contextText(caseData, hearing, { motion, motionTitle }) }
    ];
  }

  const TAG = /#\[([^\]]+)\]/g;
  const tagsIn = text => [...str(text).matchAll(TAG)].map(m => m[1].trim());

  /** Cleans the reply: citations that don't resolve in the case are dropped (and counted) */
  function normalize(raw, caseData) {
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = need("DocBrowser", "./doc-browser").jsonIn(raw); } }
    const r = raw && typeof raw === "object" ? raw : {};
    let dropped = 0;
    const ok = tag => { const good = !!refs().resolve(caseData, tag); if (!good) dropped++; return good; };
    const cites = list => [...new Set((Array.isArray(list) ? list : []).flatMap(c => {
      const inner = tagsIn(c);
      return inner.length ? inner : [str(c).replace(/^#?\[?|\]?$/g, "").trim()];
    }).filter(Boolean))].filter(ok).map(t => `#[${t}]`);
    // Tags written into the text itself that point at nothing are unwrapped, so nothing looks cited that isn't
    const clean = text => str(text).replace(TAG, (m, tag) => (refs().resolve(caseData, tag.trim()) ? m : (dropped++, tag.trim()))).trim();
    const a = r.argument && typeof r.argument === "object" ? r.argument : {};
    const out = {
      argument: {
        headline: clean(a.headline),
        points: (Array.isArray(a.points) ? a.points : []).filter(p => p && str(p.point).trim()).slice(0, 8).map(p => ({ point: clean(p.point), cites: cites(p.cites) })),
        ask: clean(a.ask)
      },
      questions: (Array.isArray(r.questions) ? r.questions : []).filter(q => q && str(q.question).trim()).slice(0, 12)
        .map(q => ({ question: clean(q.question), answer: clean(q.answer), cites: cites(q.cites) })),
      exhibits: [],
      reminders: (Array.isArray(r.reminders) ? r.reminders : []).map(clean).filter(Boolean).slice(0, 10)
    };
    const seen = new Set();
    (Array.isArray(r.exhibits) ? r.exhibits : []).forEach(e => {
      const tag = (tagsIn(e && e.ref)[0] || str(e && e.ref).replace(/^#?\[?|\]?$/g, "")).trim();
      if (!tag || seen.has(tag.toLowerCase())) return;
      if (!ok(tag)) return;
      seen.add(tag.toLowerCase());
      out.exhibits.push({ ref: `#[${tag}]`, why: clean(e.why) });
    });
    out.dropped = dropped;
    return out;
  }

  function save(caseData, hearing, cards, { motionTitle = "", at = new Date().toISOString() } = {}) {
    if (!caseData.hearingPrep || typeof caseData.hearingPrep !== "object") caseData.hearingPrep = {};
    caseData.hearingPrep[hearing.key] = { at, motionTitle, title: hearing.title, date: hearing.date, cards };
    return caseData.hearingPrep[hearing.key];
  }
  const saved = (caseData, hearing) => (caseData && caseData.hearingPrep && caseData.hearingPrep[hearing.key]) || null;

  /** One card per printed page: the argument, the judge's questions, the exhibits and reminders */
  function cardsHtml(cards, hearing, { caseTitle = "", motionTitle = "" } = {}) {
    const cite = list => (list && list.length ? ` <span class="hp-cites">${list.map(esc).join(" ")}</span>` : "");
    const head = name => `<header><span>${esc(caseTitle)}</span><span>${esc(hearing.title)}, ${esc(hearing.date)}${hearing.time ? ` ${esc(hearing.time)}` : ""}</span></header><h2>${name}</h2>`;
    const a = cards.argument;
    return `
<section class="hp-card">${head("Argument")}
  ${motionTitle ? `<p class="hp-motion">${esc(motionTitle)}</p>` : ""}
  ${a.headline ? `<p class="hp-headline">${esc(a.headline)}</p>` : ""}
  <ol>${a.points.map(p => `<li>${esc(p.point)}${cite(p.cites)}</li>`).join("")}</ol>
  ${a.ask ? `<p class="hp-ask"><strong>I ask the Court to:</strong> ${esc(a.ask)}</p>` : ""}
</section>
<section class="hp-card">${head("Questions the judge may ask")}
  ${cards.questions.length ? `<dl>${cards.questions.map(q => `<dt>${esc(q.question)}</dt><dd>${esc(q.answer)}${cite(q.cites)}</dd>`).join("")}</dl>` : "<p>No questions prepared.</p>"}
</section>
<section class="hp-card">${head("Have open")}
  ${cards.exhibits.length ? `<ul class="hp-exhibits">${cards.exhibits.map(e => `<li><span class="hp-box"></span><strong>${esc(e.ref)}</strong> ${esc(e.why)}</li>`).join("")}</ul>` : "<p>No exhibits listed.</p>"}
  ${cards.reminders.length ? `<h3>Reminders</h3><ul>${cards.reminders.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
</section>`;
  }

  return { HEARING_TYPES, hearings, motionKind, contextText, SCHEMA, buildMessages, normalize, save, saved, cardsHtml };
});
