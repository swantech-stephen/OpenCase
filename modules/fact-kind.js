// Chronology entries come in two kinds, besides plain ones:
//   testimony: a person's account, told at length in their own words (an "infodump"). It is the source, not a
//              request: it stays out of the requests for admission and the pleadings.
//   atomic:    one fact, one sentence, that the other side can admit or deny with a word.
// atomize turns a testimony entry into suggested atomic facts (each tied to the exact words it comes from); the
// person accepts them and they are added after the testimony. A long testimony is split into parts so a small
// model reads each with its whole attention. Pure: shared with Node tests.
//
//   item.kind = "atomic" | "testimony"; item.tid (a testimony's id); item.fromTestimony (an atomic fact's source)
//   item.atoms = [{ id, date, event, quote, status: "pending" | "added" | "dismissed" }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FactKind = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const KINDS = ["atomic", "testimony"];
  const LABELS = { atomic: "Atomic", testimony: "Testimony" };
  const TITLES = { atomic: "One fact that can be admitted or denied", testimony: "An account in the person's own words, to split into atomic facts" };
  const PART_SIZE = 2400;       // characters of testimony one request reads
  const MAX_TESTIMONY = 60000;
  let seq = 0;
  const newId = p => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  const kindOf = item => (item && typeof item === "object" && KINDS.includes(item.kind) ? item.kind : "");
  const isTestimony = item => kindOf(item) === "testimony";

  function setKind(item, kind) {
    if (!item || typeof item !== "object") return "";
    if (KINDS.includes(kind)) item.kind = kind; else delete item.kind;
    if (item.kind === "testimony" && !item.tid) item.tid = newId("tm");
    return kindOf(item);
  }

  /** The testimony in parts of about PART_SIZE characters, broken at paragraphs, then sentences */
  function parts(text, size = PART_SIZE) {
    const t = str(text).replace(/\r/g, "").trim().slice(0, MAX_TESTIMONY);
    if (!t) return [];
    const pieces = t.split(/\n\s*\n/).flatMap(p => (p.length > size ? p.match(/[^.!?\n]+[.!?]*["')\]]*\s*|\S+\s*/g) || [p] : [p + "\n\n"]));
    const out = [];
    let cur = "";
    pieces.forEach(p => {
      if (cur && cur.length + p.length > size) { out.push(cur.trim()); cur = ""; }
      cur += p;
      while (cur.length > size * 1.5) { out.push(cur.slice(0, size).trim()); cur = cur.slice(size); }
    });
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "atomic_facts", strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["facts", "gaps"],
        properties: {
          facts: { type: "array", items: { type: "object", additionalProperties: false, required: ["date", "fact", "quote"], properties: {
            date: { type: "string", description: "YYYY-MM-DD, YYYY-MM or YYYY when the account gives it, else empty" },
            fact: { type: "string", description: "One request-for-admission fact: one sentence, one thing, definite, names not pronouns" },
            quote: { type: "string", description: "The words of the account this fact rests on, copied exactly" } } } },
          gaps: { type: "array", items: { type: "string" }, description: "Short questions to the person for details that would make the facts harder to deny: missing dates, names, exact words, amounts" }
        }
      }
    }
  };

  // A caption's "JOHN Q. SMITH" reads as "John Q. Smith" in a sentence
  const niceName = name => { const n = str(name).trim(); return n && n === n.toUpperCase() && /[A-Z]{2}/.test(n) ? n.toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Llc|Inc|Llp|Pc|Na|Ii|Iii|Usa)\b/g, m => m.toUpperCase()) : n; };

  // How a seasoned litigator drafts requests for admission, as rules a small model can follow
  const RULES = [
    "You draft facts for requests for admission from a person's account, the way an experienced trial lawyer does: each fact so plain, narrow and definite that the other side can only admit it or deny it. You add nothing the account doesn't say, and you give no legal advice.",
    "RULES FOR EVERY FACT:",
    "1. ONE thing per fact. One actor, one act (or one statement, or one thing that existed), one time. If the account joins things with \"and\", \"then\", \"also\" or a list, write a separate fact for each. Never join two facts with \"and\".",
    "2. Break an event into its steps, each its own fact, in order: that a thing or person was there; who was present; what each person did; what each person saw; what each person said. A denial of one step then leaves the others admitted.",
    "3. Definite, not vague. Remove \"would\", \"would have\", \"could\", \"probably\", \"some\", \"sometimes\", \"multiple\", \"a lot\", \"etc.\", \"even\", \"very\", \"whatever\", \"wherever\". For something that happened repeatedly, write \"on more than one occasion\" (plus the period if the account gives one). For a count like \"about three times\", write \"on at least three occasions\".",
    "4. No speculation. \"The cameras would have seen me\" is a guess about what cameras recorded; write only the solid facts under it (\"Security cameras were installed at the house.\" \"A security camera at the house faced the carport.\") and only those the account's words support.",
    "5. Names, never pronouns: no \"I\", \"me\", \"my\", \"he\", \"she\", \"they\", \"her\", \"his\", \"their\". Call a party \"Plaintiff\" or \"Defendant\" when told which one they are; call anyone else by name. Repeat it each time. Use a person's role once if the account gives it (\"Lillie, a child\").",
    "6. Aim at what the other side did, saw, heard, said and knew, in the active voice: \"[Name] saw …\", \"[Name] told … that …\", \"[Name] was present when …\". People can't easily deny their own acts and words.",
    "7. Conduct, not feelings or labels. Replace \"she was enthusiastic\", \"he was rude\", \"she loved it\" with what the person did or said, if the account gives it (\"[Name] encouraged [Name] to …\"). If it gives only the feeling, leave it out. No legal conclusions (\"breached\", \"negligent\", \"harassed\", \"consented\", \"illegal\").",
    "8. Quote spoken or written words exactly when the account gives them: \"[Name] said, \\\"…\\\"\".",
    "9. Each fact stands alone: say where and when inside the sentence whenever the account gives it. Short: under 30 words. No parentheses.",
    "10. In quote, copy the exact words of the account the fact rests on.",
    "In gaps, list up to five short questions for details that would make these facts harder to deny: the dates or period, a person's full name, exact words said, an amount, where a record is."
  ];

  const EXAMPLE = [
    "EXAMPLE (a different case). Account by Maria Lopez; the other side is Dale Properties LLC:",
    "\"The landlord's guy would come by sometimes and he saw the leak in the kitchen ceiling and said he'd fix it etc. but never did, I was really upset. I told Mr. Dale about it like three times in March.\"",
    "Good facts:",
    "- A person who worked for Dale Properties LLC came to Maria Lopez's apartment on more than one occasion.",
    "- A person who worked for Dale Properties LLC saw a leak in the kitchen ceiling of Maria Lopez's apartment.",
    "- A person who worked for Dale Properties LLC told Maria Lopez that he would fix the leak in the kitchen ceiling.",
    "- The leak in the kitchen ceiling of Maria Lopez's apartment was not fixed.",
    "- Maria Lopez told Mr. Dale about the leak in the kitchen ceiling in March.",
    "- Maria Lopez told Mr. Dale about the leak in the kitchen ceiling on at least three occasions in March.",
    "Left out: \"I was really upset\" (a feeling). Gaps: Which year, and which days in March? What is the worker's name? What were his exact words?",
    "Bad fact (two things, a pronoun, vague): \"The landlord's guy would come by sometimes and he saw the leak.\""
  ];

  function context({ speaker = "", otherSide = "", speakerRole = "", otherRole = "", date = "", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const who = niceName(speaker), them = niceName(otherSide);
    // A party is "Plaintiff" or "Defendant" in the facts, as in a filed request for admission; others keep their names
    const me = speakerRole && who ? speakerRole : who, other = otherRole && them ? otherRole : them;
    return [
      who ? (me !== who ? `This account is ${me}'s (${who}): "I", "me" and "my" mean ${me}. Write "${me}", never the name ${who}.` : `This account is ${who}'s: "I", "me" and "my" mean ${who}. Write "${who}".`) : "",
      them ? `The other side, who will answer these, is ${other !== them ? `${other} (${them}). Write "${other}", never the name ${them}.` : `${them}.`}${who ? ` When the account calls someone by a relation ("mom", "my landlord", "my boss") and that person is plainly ${them}, write "${other}".` : ""}` : "",
      `Today is ${today}. Give a date only when the account gives one${date ? ` (this entry is dated ${date}; that is when it was written down unless the account says otherwise)` : ""}.`
    ].filter(Boolean);
  }

  /** The drafting request for one part of a testimony. speaker: whose account it is ("I" in the text). */
  function messages(part, opts = {}) {
    const { before = "", known = [] } = opts;
    return [
      { role: "system", content: [...RULES, "", ...EXAMPLE, "", ...context(opts), known.length ? "Skip facts already listed under \"Already in the chronology\"." : ""].filter(x => x != null).join("\n") },
      { role: "user", content: [
        known.length ? `Already in the chronology:\n${known.slice(-30).map(k => `- ${str(k).slice(0, 160)}`).join("\n")}` : "",
        before ? `Just before this part, the account said (for names and dates only; don't make facts from it):\n…${str(before).slice(-400)}` : "",
        `The account:\n${part}`
      ].filter(Boolean).join("\n\n") }
    ];
  }

  const LINT = [
    [/\b(I|me|my|mine|myself|we|us|our|ours)\b/, "says \"I\", \"me\" or \"we\": use the name"],
    [/\b(he|she|him|her|hers|his|they|them|their|theirs)\b/i, "uses a pronoun: repeat the name"],
    [/\b(would have|could have|might have|may have|must have|would|could|might|probably|maybe|perhaps|seemed?|apparently)\b/i, "guesses or hedges (\"would\", \"could\", \"probably\"): state what definitely happened"],
    [/\b(etc\.?|some|sometimes|multiple|several|a lot|lots of|many|often|usually|whatever|wherever|stuff|things|kind of|sort of|basically|really|very|even)\b/i, "vague wording (\"some\", \"multiple\", \"etc.\", \"even\"): make it definite, e.g. \"on more than one occasion\""],
    [/[()]/, "has parentheses: say it in the sentence or leave it out"]
  ];
  const VERBISH = /\b(\w+ed|saw|said|told|went|came|took|gave|paid|made|did|was|were|had|got|left|met|knew|heard|sent|wrote|put|ran|kept|let|showed|taught)\b/gi;
  /** What still makes a drafted fact easy to deny or object to, by plain checks. [] when it passes. */
  function lint(fact) {
    const t = str(fact).replace(/"[^"]*"|“[^”]*”/g, '""');   // words inside a quotation are the speaker's, not ours
    const notes = LINT.filter(([re]) => re.test(t)).map(([, note]) => note);
    const words = t.split(/\s+/).filter(Boolean).length;
    if (words > 32) notes.push("too long: split it or cut it down");
    // "A and B did X" is one fact; "A did X and B did Y" (or "did X and did Y") is two
    const halves = t.split(/,?\s+(?:and|then|but|while|after which)\s+/i);
    if (halves.length > 1 && halves.slice(1).some(h => (h.match(VERBISH) || []).length) && (halves[0].match(VERBISH) || []).length) notes.push("states two things: write a separate fact for each");
    if (/;/.test(t)) notes.push("states two things: write a separate fact for each");
    return [...new Set(notes)];
  }

  /**
   * The second pass: the drafts go back with what the checks found in each, to be split and tightened.
   * Returns null when there is nothing to fix.
   */
  function reviseMessages(part, drafts, opts = {}) {
    const flagged = drafts.map(d => ({ ...d, notes: lint(d.event || d.fact) }));
    if (!flagged.some(d => d.notes.length)) return null;
    return [
      { role: "system", content: [...RULES, "", ...context(opts), "",
        "You are now the senior lawyer reviewing a junior's draft facts against the account. Return the final list.",
        "Fix every problem noted under a draft: split a draft that states two things into separate facts, replace pronouns with names, replace guesses and vague words with what the account definitely says. If a draft can't be made definite from the account, drop it.",
        "Keep drafts with no problems as they are. Every fact still needs its exact quote from the account. Add nothing the account doesn't say."].join("\n") },
      { role: "user", content: `The account:\n${part}\n\nThe draft facts:\n${flagged.map((d, i) => `${i + 1}. ${d.event || d.fact}\n   quote: ${d.quote}${d.date ? `\n   date: ${d.date}` : ""}${d.notes.length ? `\n   PROBLEMS: ${d.notes.join("; ")}` : "\n   (no problems)"}`).join("\n")}` }
    ];
  }

  // Words that say nothing about which sentence a fact came from
  const STOP = new Set("a an the and or but of to in on at by for with from into onto over under about as is was were be been being am are has have had do did does not no that this these those it its he she him her his hers they them their i me my we us our you your who whom which what when where while then there here so if than too also just".split(" "));
  const stem = w => { let t = w.toLowerCase().replace(/[^a-z0-9]/g, ""); t = t.replace(/(ings?|ed|es|s)$/, ""); return t.length > 5 ? t.slice(0, 5) : t; };
  const wordsOf = (text, skip) => str(text).split(/[^A-Za-z0-9'’]+/).map(w => w.replace(/['’]s?$/, "")).filter(w => w && !STOP.has(w.toLowerCase()) && !skip.has(w.toLowerCase())).map(stem).filter(w => w.length > 1);
  const sentencesOf = text => str(text).split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
  /**
   * The sentence of the account a fact rests on, when the model left the quote out or paraphrased it: the one that
   * holds most of the fact's words (party names and roles don't count, being everywhere). "" when none holds enough.
   */
  function support(fact, quote, testimony, names = []) {
    const skip = new Set(["plaintiff", "defendant", "plaintiffs", "defendants", ...names.flatMap(n => str(n).toLowerCase().split(/\s+/))]);
    const best = (want, min, ratio) => {
      if (want.length < min) return "";
      let top = "", score = 0;
      sentencesOf(testimony).forEach(s => {
        const have = new Set(wordsOf(s, skip));
        const hit = want.filter(w => have.has(w)).length;
        if (hit >= min && hit / want.length >= ratio && hit / want.length > score) { score = hit / want.length; top = s; }
      });
      return top;
    };
    // A quote that isn't word for word still counts when nearly all its words are in one sentence; an empty quote
    // is found from the fact's own words
    return str(quote).trim() ? best([...new Set(wordsOf(quote, skip))], 2, 0.8) : best([...new Set(wordsOf(fact, skip))], 2, 0.5);
  }

  /**
   * Party names to "Plaintiff" / "Defendant" in a fact. parties: [{ label, names: [full name, aliases…] }]. A side with
   * several parties (or none named) is left as written.
   */
  function withRoles(text, parties = []) {
    let out = str(text);
    (parties || []).forEach(p => {
      if (!p || !p.label) return;
      [...new Set((p.names || []).map(n => niceName(n).replace(/\s+/g, " ").trim()).filter(n => n.length > 2))].sort((a, b) => b.length - a.length).forEach(n => {
        const re = new RegExp(`(^|[^A-Za-z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}(?![A-Za-z])`, "gi");
        out = out.replace(re, (m, pre) => pre + p.label);
      });
    });
    return out.replace(new RegExp(`\\b(${(parties || []).map(p => p && p.label).filter(Boolean).join("|") || "$^"}) \\1\\b`, "g"), "$1");
  }

  /** The caption's party for one side, as { label, names } for withRoles; null when the side names several parties */
  function party(caption, label) {
    const raw = str(caption).trim();
    if (!raw || !label) return null;
    const parts = raw.replace(/["“”]/g, ",").split(/,|;|\b(?:a\.?\/?\s?k\.?\/?\s?a|f\.?\/?\s?k\.?\/?\s?a|d\.?\/?\s?b\.?\/?\s?a)\b\.?|\balso known as\b/i).map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean)
      // "Acme Roofing, LLC" is one name: a company suffix stays with the name before it
      .reduce((out, x) => { if (out.length && /^(?:L\.?L\.?C|Inc|Corp|Co|Ltd|L\.?P|L\.?L\.?P|P\.?C|P\.?A|N\.?A|PLLC)\.?$/i.test(x)) out[out.length - 1] += `, ${x}`; else out.push(x); return out; }, []);
    if (!parts.length || /\band\b|&|\bet al\b/i.test(parts[0])) return null;
    // "Acme Roofing" alone names it too
    const bare = parts[0].replace(/,\s*[^,]+$/, "");
    return { label, names: bare !== parts[0] && bare.length > 2 ? [...parts, bare] : parts };
  }

  const unquote = q => str(q).replace(/\s+/g, " ").trim().replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, "").trim();
  /** The model's facts for a testimony, kept only when their quote is really in it, without repeats */
  function clean(reply, testimony, existing = [], { parties = [] } = {}) {
    const list = reply && Array.isArray(reply.facts) ? reply.facts : [];
    const said = norm(testimony);
    const seen = new Set(existing.map(e => norm(e)));
    const names = (parties || []).flatMap(p => (p && p.names) || []);
    return list.map(f => {
      const event = withRoles(str(f.fact || f.event).replace(/\s+/g, " ").trim().replace(/^(please\s+)?admit that\s+/i, "").replace(/^[a-z]/, c => c.toUpperCase()), parties).slice(0, 500);
      let quote = unquote(f.quote).slice(0, 600);
      // Small models often leave the quote out or put it in their own words: find the sentence it rests on instead
      if (!quote || !said.includes(norm(quote))) quote = support(event, quote, testimony, names).slice(0, 600);
      return { date: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(str(f.date).trim()) ? str(f.date).trim() : "", event, quote };
    }).filter(f => {
      const k = norm(f.event);
      if (!k || !f.quote || !said.includes(norm(f.quote)) || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).map(f => { const notes = lint(f.event); return notes.length ? { ...f, notes } : f; });
  }

  const gapsOf = replies => [...new Set((Array.isArray(replies) ? replies : [replies]).flatMap(r => (r && Array.isArray(r.gaps) ? r.gaps : [])).map(g => str(g).replace(/\s+/g, " ").trim().slice(0, 200)).filter(Boolean))].slice(0, 8);

  /** Stores the suggestions on the testimony entry (replacing ones still waiting); returns those added */
  function suggest(item, facts, gaps = null) {
    if (!isTestimony(item)) return [];
    if (!item.tid) item.tid = newId("tm");
    const kept = (Array.isArray(item.atoms) ? item.atoms : []).filter(a => a.status !== "pending");
    const have = new Set(kept.map(a => norm(a.event)));
    const added = facts.filter(f => !have.has(norm(f.event))).map(f => ({ id: newId("at"), date: f.date, event: f.event, quote: f.quote, status: "pending", ...(f.notes && f.notes.length ? { notes: f.notes } : {}) }));
    item.atoms = [...kept, ...added];
    if (Array.isArray(gaps)) { if (gaps.length) item.atomGaps = gaps; else delete item.atomGaps; }
    return added;
  }

  const pending = item => (item && Array.isArray(item.atoms) ? item.atoms.filter(a => a.status === "pending") : []);

  /**
   * Adds suggested atomic facts (all waiting ones, or those in ids) to the chronology, right after the testimony
   * and the atomic facts already made from it. Returns { added: n } or { error }.
   */
  function accept(caseData, index, ids = null) {
    const list = caseData.timeline || [];
    const item = list[index];
    if (!isTestimony(item)) return { error: "That entry isn't testimony." };
    const want = pending(item).filter(a => !ids || ids.includes(a.id));
    if (!want.length) return { error: "No suggested facts are waiting on that entry." };
    let at = index + 1;
    while (at < list.length && list[at] && list[at].fromTestimony === item.tid) at++;
    const made = want.map(a => ({ date: a.date || "", event: a.event, status: "Pending", response: "", ...(item.servedBy ? { servedBy: item.servedBy } : {}), kind: "atomic", fromTestimony: item.tid }));
    list.splice(at, 0, ...made);
    want.forEach(a => { a.status = "added"; });
    return { added: made.length, at };
  }

  function dismiss(item, id) {
    const a = pending(item).find(x => x.id === id);
    if (!a) return false;
    a.status = "dismissed";
    return true;
  }

  /** How many atomic facts in the chronology came from this testimony */
  const madeFrom = (caseData, item) => (item && item.tid ? (caseData.timeline || []).filter(t => t && t.fromTestimony === item.tid).length : 0);

  return { KINDS, LABELS, TITLES, PART_SIZE, SCHEMA, kindOf, isTestimony, setKind, parts, messages, reviseMessages, lint, niceName, support, withRoles, party, clean, gapsOf, suggest, pending, accept, dismiss, madeFrom };
});
