// Opponent brief breakdown (issue #271): every claim of fact and of law in the other side's motion or brief,
// each checked against the record (does the case's evidence say that?) and the cited authority (citation check),
// and a response outline from what doesn't hold up.
//
// Pure logic with no DOM code, shared by the browser (window.BriefBreakdown), the agent tool and the tests. The AI
// calls and the subagents live in run-brief-breakdown.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BriefBreakdown = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docBrowser = () => (isNode ? require("./doc-browser") : self.DocBrowser);

  const MAX_CLAIMS = 40;
  const MAX_SAVED = 10;
  const MAX_BRIEF_CHARS = 60000;

  /** What a claim's check came to. `problem` marks the ones the response outline is built from. */
  const STATUS = {
    supported: { label: "Supported", problem: false },
    contradicted: { label: "Contradicted by the record", problem: true },
    not_in_record: { label: "Not in the record", problem: true },
    citation: { label: "Citation problem", problem: true },
    no_authority: { label: "No authority cited", problem: true },
    law_ok: { label: "Citations check out", problem: false },
    unchecked: { label: "Not checked", problem: false }
  };

  const str = (v) => String(v == null ? "" : v);
  const flat = (t) => str(t).replace(/[“”]/g, "\"").replace(/[‘’]/g, "'").replace(/[\s ]+/g, " ").trim().toLowerCase();

  /** The brief's pages, [{ label, text }], from a document ref the case holds ("Discovery 3", "Exhibit 12") */
  function pages(caseData, ref) {
    const D = docBrowser();
    const found = D.find(caseData, ref);
    if (!found) return [];
    const out = [];
    for (let n = 1; n <= found.doc.pages.length; n++) {
      const got = D.read(caseData, found.ref, { from: n, to: n }).read || [];
      for (const p of got) out.push({ label: p.label, text: p.text });
    }
    return out;
  }

  /** Which page a quote is on, word for word (its first 80 characters), or "" */
  function locate(list, quote, prefer = "") {
    const q = flat(quote);
    if (q.length < 12) return "";
    const probe = q.slice(0, 80);
    const ordered = [...(list || [])].sort((a, b) => (b.label === prefer) - (a.label === prefer));
    const hit = ordered.find(p => flat(p.text).includes(probe));
    if (hit) return hit.label;
    // A quote that runs onto the next page: the page whose text ends with the quote's first 25+ characters
    const spans = ordered.find(p => { const t = flat(p.text); for (let n = Math.min(probe.length - 1, t.length); n >= 25; n--) if (t.endsWith(probe.slice(0, n))) return true; return false; });
    return spans ? spans.label : "";
  }

  // --- Step 1: the claims ------------------------------------------------------------------------

  const EXTRACT_SCHEMA = {
    type: "object",
    properties: {
      claims: {
        type: "array",
        items: {
          type: "object",
          properties: {
            quote: { type: "string", description: "The sentence making the claim, copied word for word from the brief" },
            type: { type: "string", enum: ["fact", "law"] },
            page: { type: "string", description: "The page it is on, e.g. Discovery 3, Pg 2" },
            cites: { type: "array", items: { type: "string" }, description: "What it cites for the claim, as written (an exhibit, a deposition page, a case, a statute)" }
          },
          required: ["quote", "type", "page", "cites"]
        }
      }
    },
    required: ["claims"]
  };

  function extractMessages(briefPages, { title = "" } = {}) {
    let text = "";
    for (const p of briefPages) {
      const block = `=== ${p.label} ===\n${p.text}\n\n`;
      if (text.length + block.length > MAX_BRIEF_CHARS) break;
      text += block;
    }
    return [
      { role: "system", content: [
        "You break down the other side's motion or brief for a litigant who must respond to it.",
        "List every claim it makes: each statement of fact about the case (what happened, what a document or witness says) and each statement of law (what a rule, statute or case holds).",
        "Copy each claim's sentence word for word from the brief, with the page it is on and what it cites for it, as written. A claim citing nothing has an empty cites list.",
        "Skip the caption, headings, signature block, certificate of service and bare requests for relief.",
        `At most ${MAX_CLAIMS} claims, the most important first. Reply with JSON only.`
      ].join(" ") },
      { role: "user", content: `${title ? `${title}\n\n` : ""}${text.trim()}` }
    ];
  }

  /** The claims the AI listed, kept only when the quote is word for word in the brief. Each gets its page from the text. */
  function acceptClaims(reply, briefPages) {
    const list = reply && Array.isArray(reply.claims) ? reply.claims : [];
    const seen = new Set();
    const out = [];
    for (const c of list) {
      if (!c || typeof c !== "object") continue;
      const quote = str(c.quote).replace(/\s+/g, " ").trim();
      const key = flat(quote).slice(0, 80);
      if (!quote || seen.has(key)) continue;
      const page = locate(briefPages, quote, str(c.page));
      if (!page) continue;
      seen.add(key);
      out.push({
        id: `c${out.length + 1}`,
        quote,
        type: /^\s*law/i.test(str(c.type)) ? "law" : "fact",
        page,
        cites: (Array.isArray(c.cites) ? c.cites : []).map(x => str(x).trim()).filter(Boolean).slice(0, 8),
        status: "unchecked"
      });
      if (out.length >= MAX_CLAIMS) break;
    }
    return out;
  }

  // --- Step 2: checking a claim of fact against the record ---------------------------------------

  const CHECK_SCHEMA = {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["supported", "contradicted", "not_in_record"] },
      page: { type: "string", description: "The record page you checked it against, e.g. Exhibit 4, Pg 2" },
      quote: { type: "string", description: "What that page says, copied word for word" },
      note: { type: "string", description: "One sentence: how the page supports or contradicts the claim, or what you looked through" }
    },
    required: ["verdict", "page", "quote", "note"]
  };

  function checkPrompt(claim, briefRef) {
    return {
      system: [
        "You check one claim of fact from the other side's brief against the case record: the exhibits, discovery, the complaint and the answer.",
        `Do not use the brief itself (${briefRef}) as support: find what the record says.`,
        "supported: a record page says it. contradicted: a record page says otherwise. not_in_record: you looked and nothing in the record says it.",
        "Quote the record page word for word. The other side's exhibit numbers may not match the case's own; find the document by what it is."
      ].join(" "),
      user: `Their claim (${claim.page}): "${claim.quote}"${claim.cites.length ? `\nThey cite: ${claim.cites.join("; ")}` : "\nThey cite nothing for it."}`
    };
  }

  /** A subagent's verdict, kept only when its quote is word for word on a record page it read (not the brief). */
  function acceptCheck(answer, read, briefRef) {
    const a = answer && typeof answer === "object" ? { ...answer } : {};
    // "Supported", "Not in record", "not-in-record" → the schema's words
    a.verdict = str(a.verdict).trim().toLowerCase().replace(/[\s-]+/g, "_");
    const record = (read || []).filter(p => !str(p.label).startsWith(`${briefRef},`));
    const note = str(a.note).trim();
    if (a.verdict === "supported" || a.verdict === "contradicted") {
      const page = locate(record, a.quote, str(a.page));
      if (!page) return { status: "not_in_record", note: "The check's quote isn't word for word on any record page it read, so it wasn't used.", checked: record.map(p => p.label) };
      return { status: a.verdict, checkedPage: page, checkedQuote: str(a.quote).trim(), note, checked: record.map(p => p.label) };
    }
    if (a.verdict === "not_in_record") return { status: "not_in_record", note: note || "Nothing in the record says this.", checked: record.map(p => p.label) };
    return { status: "unchecked", note: "The check didn't finish.", checked: record.map(p => p.label) };
  }

  // --- Step 3: claims of law ---------------------------------------------------------------------

  /** A claim of law from its citation check findings (CitationCheck.check): problems, fine, or nothing cited */
  function lawStatus(claim, findings) {
    const list = Array.isArray(findings) ? findings : [];
    if (!list.length) return claim.cites.length
      ? { status: "unchecked", note: `Cites ${claim.cites.join("; ")}, which isn't a case or statute citation this can check.` }
      : { status: "no_authority", note: "States the law without citing any authority." };
    const bad = list.filter(f => f.blocking);
    const citations = list.map(f => ({ citation: f.citation, status: f.status, label: f.label, name: f.writtenName || "", note: f.note || "", url: (f.matches && f.matches[0] && f.matches[0].url) || f.url || "" }));
    if (bad.length) return { status: "citation", note: bad.map(f => `${f.writtenName ? `${f.writtenName}, ` : ""}${f.citation}: ${f.label}${f.note ? ` (${f.note})` : ""}`).join("; "), citations };
    return { status: "law_ok", note: "The cited cases and statutes were found. Read them: a real case can still be cited for something it doesn't say.", citations };
  }

  // --- Results ------------------------------------------------------------------------------------

  function counts(claims) {
    const n = {};
    for (const c of claims || []) n[c.status] = (n[c.status] || 0) + 1;
    return n;
  }

  function summary(claims) {
    const n = counts(claims);
    const parts = Object.keys(STATUS).filter(k => n[k]).map(k => `${n[k]} ${STATUS[k].label.toLowerCase()}`);
    return parts.length ? parts.join(", ") : "No claims found.";
  }

  /** A response outline, plain text, from what doesn't hold up (and what to concede or distinguish) */
  function outline(run) {
    const claims = (run && run.claims) || [];
    const by = s => claims.filter(c => c.status === s);
    const lines = [`Response to ${run.title || run.ref}`, ""];
    let section = 0;
    const roman = ["I", "II", "III", "IV", "V", "VI"];
    const add = (heading, list, fn) => {
      if (!list.length) return;
      lines.push(`${roman[section++]}. ${heading}`);
      list.forEach((c, i) => { lines.push(`  ${i + 1}. They say (${c.page}): "${c.quote}"`); lines.push(`     ${fn(c)}`); });
      lines.push("");
    };
    add("Their facts the record contradicts", by("contradicted"), c => `The record says otherwise: ${c.checkedPage}: "${c.checkedQuote}". ${c.note || ""}`.trim());
    add("Their facts with no support in the record", by("not_in_record"), c => `Nothing in the record supports this${c.cites.length ? ` (they cite ${c.cites.join("; ")})` : " (they cite nothing)"}. Point out that argument is not evidence.`);
    add("Their law with citation problems", by("citation"), c => `Check before relying on it: ${c.note}`);
    add("Their law with no authority cited", by("no_authority"), () => "Ask the court to disregard a rule stated without authority, or answer it with yours.");
    add("Points the record supports: concede, distinguish or explain", by("supported"), c => `Supported by ${c.checkedPage}. Explain why it doesn't decide the issue.`);
    if (!section) lines.push("Nothing to respond to was found.");
    lines.push("Check every page cited here before filing. This outline is a starting point, not legal advice.");
    return lines.join("\n");
  }

  /** Saves a run on the case (newest first, the last MAX_SAVED) and returns it */
  function save(caseData, run) {
    if (!Array.isArray(caseData.briefBreakdowns)) caseData.briefBreakdowns = [];
    caseData.briefBreakdowns = [run, ...caseData.briefBreakdowns.filter(r => r && r.id !== run.id)].slice(0, MAX_SAVED);
    return run;
  }

  return { STATUS, MAX_CLAIMS, EXTRACT_SCHEMA, CHECK_SCHEMA, pages, locate, extractMessages, acceptClaims, checkPrompt, acceptCheck, lawStatus, counts, summary, outline, save };
});
