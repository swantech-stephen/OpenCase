// Opening statement and closing argument (#543): plain-language drafts built from the person's own proof, with a
// reading time and a target length. The opening says what happened (the chronology), what each witness and exhibit
// will show and what will be asked for, without argument. The closing goes claim by claim and element by element
// through the evidence; once a trial log exists (live-trial.js) it argues only exhibits that were admitted and lists
// the ones it left out. The template works with no AI; the AI wording is optional and may only reword the draft.
// Pure logic shared by the browser and the tests; the window is in open-speeches.js.
//
//   caseData.speeches = { opening: { text, target }, closing: { text, target } }   (target: minutes, 0 = no target)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Speeches = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => {
    if (!isNode) return self[name] || null;
    try { return require(`./${file}`); } catch (e) { return null; }
  };
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const sentence = t => { const s = str(t).replace(/\s+/g, " ").trim().replace(/^[a-z]/, c => c.toUpperCase()); return !s ? "" : /[.!?…”"]$/.test(s) ? s : `${s}.`; };
  // Lowercase a sentence's first word only when it is a common word, never a name ("Rayburn changed the locks")
  const COMMON = new Set("a an the they he she it we i our his her their this that these those there my your on in after before when then".split(" "));
  const lowerFirst = t => { const w = (str(t).match(/^[A-Za-z]+/) || [""])[0]; return COMMON.has(w.toLowerCase()) && w !== "I" ? w.toLowerCase() + str(t).slice(w.length) : str(t); };
  const KINDS = ["opening", "closing"];
  const WPM = 130; // a steady speaking pace in a courtroom
  const MAX_TEXT = 40000;
  const TESTIFY = new Set(["Party", "Witness", "Expert"]);
  const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];

  const CHECK = "Openings may only say what the evidence will show: no argument. Closings may only argue what came into evidence. Courts limit how long each may run; ask the judge for the time allowed.";

  const words = text => (str(text).match(/[A-Za-z0-9’'$%.,-]+/g) || []).filter(w => /[A-Za-z0-9]/.test(w)).length;
  const minutes = text => Math.round((words(text) / WPM) * 10) / 10;
  const readingTime = text => { const m = minutes(text); return m < 1 ? `${Math.max(1, Math.round(m * 60))} seconds` : `${m.toFixed(1).replace(/\.0$/, "")} minute${m === 1 ? "" : "s"}`; };

  /** The saved drafts (never creates anything) */
  function state(caseData) {
    const s = caseData && caseData.speeches && typeof caseData.speeches === "object" ? caseData.speeches : {};
    return Object.fromEntries(KINDS.map(k => {
      const v = s[k] && typeof s[k] === "object" ? s[k] : {};
      return [k, { text: str(v.text), target: Math.max(0, Math.min(120, Number(v.target) || 0)) }];
    }));
  }

  function set(caseData, kind, { text, target } = {}) {
    if (!KINDS.includes(kind)) return { error: `The speech is "opening" or "closing".` };
    const next = state(caseData);
    if (text !== undefined) next[kind].text = str(text).slice(0, MAX_TEXT);
    if (target !== undefined) next[kind].target = Math.max(0, Math.min(120, Number(target) || 0));
    caseData.speeches = next;
    return { [kind]: next[kind], words: words(next[kind].text), readingTime: readingTime(next[kind].text) };
  }

  const ourWord = caseData => {
    const sides = mod("party-side", "PartySide");
    const side = sides ? sides.ourSide(caseData.partyRole) : "PLAINTIFF";
    return side === "DEFENDANT" ? "Defendant" : "Plaintiff";
  };

  /**
   * Which exhibits are in evidence. With no trial log, null (nothing to check: a draft before trial). Otherwise
   * { admitted: Set(exhibit ids), out: [{ id, label, status }] } where out is every trial exhibit not admitted.
   */
  function evidence(copy) {
    const log = Array.isArray(copy.trialLog) ? copy.trialLog : [];
    if (!log.length) return null;
    const live = mod("live-trial", "LiveTrial");
    if (!live) return null;
    let list = [];
    try { list = live.exhibits(copy); } catch (e) { return null; }
    const admitted = new Set(list.filter(e => e.status === "admitted").map(e => str(e.ex && e.ex.id)));
    const out = list.filter(e => e.status !== "admitted").map(e => ({ id: str(e.ex && e.ex.id), label: e.label, status: e.status || "not offered" }));
    return { admitted, out };
  }

  /** The exhibit id at the start of a proof-chart label ("Exhibit 2, Pg 3: the invoice" -> "Exhibit 2") */
  const exhibitIdOf = (label, ids) => ids.find(id => label === id || label.startsWith(`${id},`) || label.startsWith(`${id}:`)) || "";
  const afterColon = label => { const i = label.indexOf(": "); return i >= 0 ? label.slice(i + 2) : label; };

  /** Everything both speeches are built from, read from a copy so nothing in the case is created or changed */
  function gather(caseData) {
    const copy = JSON.parse(JSON.stringify(caseData || {}));
    const board = mod("case-board", "CaseBoard"), people = mod("people", "People"), docs = mod("case-documents", "CaseDocs");
    const tx = mod("trial-exhibits", "TrialExhibits"), dm = mod("damages", "Damages");
    const info = copy.caseInfo || {};
    const us = ourWord(copy);
    let claims = [];
    try { claims = board ? board.proofChart(copy) : []; } catch (e) { claims = []; }
    const counts = Array.isArray(copy.counts) ? copy.counts : [];
    const sides = mod("party-side", "PartySide");
    claims = claims.filter(c => {
      const count = counts.find(x => x && x.id === c.key);
      return !count || !sides || !count.servedBy || sides.isOurs(count, copy.partyRole);
    });
    const events = (Array.isArray(copy.timeline) ? copy.timeline : [])
      .map((e, i) => ({ number: i + 1, date: str(e.date), text: clip(e.event || e.description, 240), status: str(e.status) }))
      .filter(e => e.text)
      .sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : a.number - b.number));
    let witnesses = [];
    if (people) {
      try {
        witnesses = people.kept(copy).filter(p => TESTIFY.has(p.role)).map(p => {
          const m = people.mentions(copy, p);
          return { name: p.name, role: p.role, about: p.notes ? clip(p.notes, 200) : m.events.slice(0, 2).map(e => e.text).join("; ") };
        });
      } catch (e) { witnesses = []; }
    }
    let exhibits = [];
    try {
      const listed = tx ? tx.list(copy) : [];
      exhibits = (listed.length ? listed.map(t => ({ id: str(t.ex.id), label: t.label, ex: t.ex })) : (docs ? docs.exhibits(copy) : []).map(ex => ({ id: str(ex.id), label: str(ex.id), ex })))
        .map(e => ({ id: e.id, label: e.label, description: clip(e.ex.userDescription || e.ex.description || e.ex.name, 160) }));
    } catch (e) { exhibits = []; }
    let damages = null;
    if (dm && copy.damages && Array.isArray(copy.damages.lines) && copy.damages.lines.length) {
      try { const t = dm.totals(copy); if (t.principal > 0) damages = { total: dm.money(t.total), byCategory: t.byCategory.map(c => ({ category: c.category, amount: dm.money(c.amount) })) }; } catch (e) { damages = null; }
    }
    const relief = str(copy.trialBrief && copy.trialBrief.relief).trim();
    const theory = str(copy.trialBrief && copy.trialBrief.theory).trim();
    return { us, ourName: str(info[us.toLowerCase()]), theirName: str(info[us === "Plaintiff" ? "defendant" : "plaintiff"]), claims, events, witnesses, exhibits, damages, relief, theory, evidence: evidence(copy) };
  }

  const relief = d => d.relief ? sentence(d.relief) : d.damages ? `The evidence will show damages of ${d.damages.total}.` : "[What you will ask for at the end of the trial.]";

  /**
   * The opening statement, without argument: { text, words, minutes, slots, trimmed }. `target` (minutes) trims the
   * chronology and the lists to fit; nothing is invented to fill.
   */
  function opening(caseData, { target = 0 } = {}) {
    const d = gather(caseData);
    const budget = target > 0 ? Math.round(target * WPM) : Infinity;
    const them = d.theirName || `the ${d.us === "Plaintiff" ? "defendant" : "plaintiff"}`;
    const intro = [
      `May it please the Court. Members of the jury, my name is ${d.ourName || "[your name]"}, and I am the ${d.us.toLowerCase()} in this case.`,
      d.theory ? sentence(d.theory) : d.claims.length ? `This case is about ${d.claims.length === 1 ? "one claim" : `${d.claims.length} claims`}: ${d.claims.map(c => clip(c.title, 80).replace(/[.!?]+$/, "")).join("; ")}.` : "[In one sentence, what this case is about.]"
    ];
    const close = [
      d.us === "Plaintiff"
        ? `At the end of this trial, I will ask you to find for me against ${them}. ${relief(d)}`
        : `At the end of this trial, I will ask you to find that ${them} has not proved the claims. ${d.relief ? sentence(d.relief) : ""}`.trim(),
      "Thank you."
    ];
    const fixed = words([...intro, ...close].join(" "));
    let left = budget - fixed;
    const take = (items, fn) => {
      const out = [];
      for (const it of items) { const s = fn(it); const n = words(s); if (n > left) break; out.push(s); left -= n; }
      return out;
    };
    const story = take(d.events, e => sentence(`${e.date ? `On ${e.date}, ` : ""}${e.date ? lowerFirst(e.text) : e.text}`));
    const heard = take(d.witnesses, w => `You will hear from ${w.name}.${w.about ? ` ${sentence(w.about)}` : ""}`);
    const seen = take(d.exhibits, e => sentence(`You will see ${e.label}${e.description && e.description !== e.label ? ` (${e.description.replace(/[.!?]+$/, "")})` : ""}`));
    const parts = [intro.join(" ")];
    if (story.length) parts.push(`Here is what the evidence will show. ${story.join(" ")}`);
    else if (!d.events.length) parts.push("[What happened, in order. Add it to the chronology and it will appear here.]");
    if (heard.length || seen.length) parts.push([...heard, ...seen].join(" "));
    parts.push(close.join(" "));
    const text = parts.join("\n\n");
    const trimmed = (d.events.length - story.length) + (d.witnesses.length - heard.length) + (d.exhibits.length - seen.length);
    return { text, words: words(text), minutes: minutes(text), readingTime: readingTime(text), slots: (text.match(/\[[^\]]+\]/g) || []).length, trimmed };
  }

  /**
   * The closing argument, element by element: { text, words, minutes, slots, skipped: [{ label, status }], trimmed }.
   * Admissions always count. Once there is a trial log, an exhibit counts only if it was admitted; the rest are
   * listed in `skipped` and left out of the text.
   */
  function closing(caseData, { target = 0 } = {}) {
    const d = gather(caseData);
    const budget = target > 0 ? Math.round(target * WPM) : Infinity;
    const them = d.theirName || `the ${d.us === "Plaintiff" ? "defendant" : "plaintiff"}`;
    const allIds = d.exhibits.map(e => e.id).concat((mod("case-documents", "CaseDocs") ? mod("case-documents", "CaseDocs").exhibits(JSON.parse(JSON.stringify(caseData || {}))) : []).map(e => str(e.id)));
    const ids = [...new Set(allIds)].sort((a, b) => b.length - a.length);
    const skipped = new Map();
    const usable = label => {
      if (!d.evidence) return true;
      const id = exhibitIdOf(label, ids);
      if (!id) return true;
      if (d.evidence.admitted.has(id)) return true;
      const out = d.evidence.out.find(o => o.id === id);
      skipped.set(id, { label: out ? out.label : id, status: out ? out.status : "not offered" });
      return false;
    };
    // "Exhibit 2, Pg 3: the invoice" is said with its trial number when it has one: "P-2, Pg 3"
    const shown = label => {
      const head = label.split(": ")[0], id = exhibitIdOf(label, ids);
      const t = id && d.exhibits.find(e => e.id === id);
      return t && t.label !== id ? `${t.label}${head.slice(id.length)}` : head;
    };
    const intro = `Members of the jury, thank you for your time and attention. ${d.us === "Plaintiff" ? "I had to prove" : `${them.replace(/^the /, "The ")} had to prove`} ${d.claims.length ? `${d.claims.length === 1 ? "one claim" : `${d.claims.length} claims`}` : "[the claims]"}. Let's go through the evidence${d.us === "Plaintiff" ? " for each part" : ""}.`;
    const close = d.us === "Plaintiff"
      ? `I ask you to find for me against ${them}. ${relief(d)} Thank you.`
      : `${them.replace(/^the /, "The ")} did not prove every part. I ask you to find in my favor. Thank you.`;
    let left = budget - words(`${intro} ${close}`);
    let trimmed = 0;
    const blocks = [];
    d.claims.forEach(c => {
      const head = `${c.title ? `${sentence(clip(c.title, 120)).replace(/\.$/, "")}.` : `${c.label}.`} ${c.elements.length ? `There ${c.elements.length === 1 ? "is one thing" : `are ${c.elements.length} things`} to prove.` : "[The parts of this claim. Add them on the case board.]"}`;
      if (words(head) > left) { trimmed += 1; return; }
      left -= words(head);
      const lines = [head];
      c.elements.forEach((el, i) => {
        const ev = [];
        el.admissions.forEach(a => ev.push(`${them.replace(/^the /, "The ")} admitted it: ${afterColon(a).replace(/[.!?]+$/, "")}.`));
        el.exhibits.filter(usable).forEach(x => ev.push(`${shown(x)} shows it${afterColon(x) !== x ? `: ${afterColon(x).replace(/[.!?]+$/, "")}` : ""}.`));
        el.facts.forEach(f => ev.push(`You heard that ${lowerFirst(afterColon(f).replace(/[.!?]+$/, ""))}.`));
        el.discovery.forEach(x => ev.push(`In discovery, ${afterColon(x).replace(/[.!?]+$/, "")}.`));
        const lead = `${ORDINAL[i] || `Number ${i + 1}`}, ${lowerFirst(str(el.text).replace(/[.!?]+$/, ""))}.`;
        const body = ev.length ? ev.join(" ") : "[No evidence in the record for this part yet. Say what proved it, or leave it out.]";
        const s = `${lead} ${body}`;
        if (words(s) > left) { trimmed += 1; return; }
        left -= words(s);
        lines.push(s);
      });
      blocks.push(lines.join(" "));
    });
    const missing = blocks.join(" ").includes("[No evidence in the record");
    if (d.us === "Plaintiff" && d.claims.length && !missing && !trimmed) blocks.push("The evidence proved every part.");
    if (!d.claims.length) blocks.push("[Each claim and the evidence for each part. Add the claims and their elements on the case board.]");
    const text = [intro, ...blocks, close].join("\n\n");
    return { text, words: words(text), minutes: minutes(text), readingTime: readingTime(text), slots: (text.match(/\[[^\]]+\]/g) || []).length, skipped: [...skipped.values()], trimmed, checked: Boolean(d.evidence) };
  }

  const build = (caseData, kind, opts) => (kind === "opening" ? opening(caseData, opts) : closing(caseData, opts));

  const SCHEMA = { type: "json_schema", json_schema: { name: "speech", strict: true, schema: { type: "object", additionalProperties: false, properties: { speech: { type: "string" } }, required: ["speech"] } } };

  /** Optional AI wording: reword the draft for speaking. It may not add facts, exhibits or witnesses. */
  function messages(kind, draft, { target = 0 } = {}) {
    const rules = kind === "opening"
      ? "This is an opening statement: say what the evidence will show, with no argument, no opinions about credibility and nothing about the law beyond naming the claims."
      : "This is a closing argument: argue from the evidence in the draft only.";
    return [
      { role: "system", content: `You help a person who represents themselves say their own words clearly to a jury. Reword the draft so it is easy to say aloud: short sentences, plain words, no legal jargon, first person. ${rules} Keep every fact, date, name, exhibit and admission exactly as given, and add none. Keep any [bracketed] slot as it is. ${target > 0 ? `Aim for about ${Math.round(target * WPM)} words.` : "Keep about the same length."} Reply as JSON with "speech".` },
      { role: "user", content: str(draft).slice(0, MAX_TEXT) }
    ];
  }

  /** Reject a rewording that dropped the slots or added exhibit numbers the draft didn't have */
  function checkRewording(draft, speech) {
    const s = str(speech).trim();
    if (!s) return { error: "The AI returned nothing." };
    const nums = t => new Set((str(t).match(/\b(?:Exhibit|Ex\.)\s*[A-Z]?-?\d+\b/gi) || []).map(x => x.toLowerCase().replace(/\s+/g, " ")));
    const before = nums(draft), added = [...nums(s)].filter(x => !before.has(x));
    if (added.length) return { error: `The rewording mentions ${added.join(", ")}, which the draft didn't. Kept your draft.` };
    const slots = (str(draft).match(/\[[^\]]+\]/g) || []).length;
    if (slots && !(s.match(/\[[^\]]+\]/g) || []).length) return { error: "The rewording dropped the [slots] you still need to fill. Kept your draft." };
    return { speech: s.slice(0, MAX_TEXT) };
  }

  return { CHECK, KINDS, WPM, words, minutes, readingTime, state, set, gather, opening, closing, build, SCHEMA, messages, checkRewording };
});
