// Shared module: Findings
// Proposed findings of fact and conclusions of law (#553), for a bench trial or after a hearing. Built from the
// proof chart: each element of each of our claims becomes numbered findings (what is undisputed, what the
// chronology shows, which exhibits are in evidence, what they said under oath), and a conclusion that cites
// those findings by number. An element nothing proves yet is listed as a gap with a slot to fill, never a
// conclusion. When a trial log exists, exhibits that weren't admitted are left out and listed.
//
// Dual-format, no DOM code: require()d by tests, imported as a module in the browser (sets window.Findings).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Findings = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => {
    if (!isNode) return self[name] || null;
    try { return require(`./${file}`); } catch (e) { return null; }
  };
  const str = v => (v == null ? "" : String(v));
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const sentence = t => { const s = str(t).replace(/\s+/g, " ").trim().replace(/^[a-z]/, c => c.toUpperCase()); return !s ? "" : /[.!?…”"]$/.test(s) ? s : `${s}.`; };
  const COMMON = new Set("a an the they he she it we i our his her their this that these those there my your on in after before when then".split(" "));
  const lowerFirst = t => { const w = (str(t).match(/^[A-Za-z]+/) || [""])[0]; return COMMON.has(w.toLowerCase()) && w !== "I" ? w.toLowerCase() + str(t).slice(w.length) : str(t); };
  const bare = t => str(t).replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];

  /** "Plaintiff" or "Defendant": the side we're on */
  function ourWord(caseData) {
    const sides = mod("party-side", "PartySide");
    let side = "";
    try { side = sides ? str(sides.ourSide(caseData)) : ""; } catch (e) { side = ""; }
    if (!side) side = str(caseData && caseData.partyRole);
    return /def/i.test(side) ? "Defendant" : "Plaintiff";
  }

  /** "Exhibit 2: the invoice Answer: …" → { cite: "Exhibit 2", title: "the invoice", answer: "…" } */
  function split(label) {
    const s = str(label);
    const i = s.indexOf(": ");
    const cite = i > -1 ? s.slice(0, i) : s;
    let title = i > -1 ? s.slice(i + 2) : "";
    let answer = "";
    const a = title.indexOf(" Answer: ");
    if (a > -1) { answer = title.slice(a + 9); title = title.slice(0, a); }
    return { cite: cite.trim(), title: title.trim(), answer: answer.trim() };
  }

  /** The trial record, when there is one: which exhibits were admitted (by exhibit id) and which weren't */
  function record(copy) {
    const log = Array.isArray(copy.trialLog) ? copy.trialLog : [];
    if (!log.length) return null;
    const live = mod("live-trial", "LiveTrial");
    if (!live) return null;
    let list = [];
    try { list = live.exhibits(copy); } catch (e) { return null; }
    return {
      admitted: new Set(list.filter(e => e.status === "admitted").map(e => str(e.ex && e.ex.id))),
      labelOf: new Map(list.map(e => [str(e.ex && e.ex.id), e.label]))
    };
  }

  /** Our claims from the proof chart (theirs are left out), read on a copy so nothing in the case changes */
  function claims(copy) {
    const board = mod("case-board", "CaseBoard");
    let chart = [];
    try { chart = board ? board.proofChart(copy) : []; } catch (e) { chart = []; }
    const counts = Array.isArray(copy.counts) ? copy.counts : [];
    const sides = mod("party-side", "PartySide");
    return chart.filter(c => {
      const count = counts.find(x => x && x.id === c.key);
      try { return !count || !sides || !count.servedBy || sides.isOurs(count, copy.partyRole); } catch (e) { return true; }
    });
  }

  /**
   * Builds the findings and conclusions. Returns
   *   { us, them, findings: [{ n, text, cites }], conclusions: [{ n, text, findings }],
   *     claims: [{ label, title, elements: [{ text, status, findings, conclusion }] }],
   *     gaps: [{ claim, element, status }], skipped: [exhibit label], empty }
   */
  function build(caseData) {
    const copy = JSON.parse(JSON.stringify(caseData || {}));
    const us = ourWord(copy);
    const them = us === "Plaintiff" ? "Defendant" : "Plaintiff";
    const info = copy.caseInfo || {};
    const trial = record(copy);
    const timeline = Array.isArray(copy.timeline) ? copy.timeline : [];
    const findings = [];
    const byText = new Map();
    const skipped = new Set();
    const add = (text, cite) => {
      const t = sentence(text);
      if (!t) return null;
      const key = t.toLowerCase();
      if (byText.has(key)) {
        const f = byText.get(key);
        if (cite && !f.cites.includes(cite)) f.cites.push(cite);
        return f.n;
      }
      const f = { n: findings.length + 1, text: t, cites: cite ? [cite] : [] };
      findings.push(f);
      byText.set(key, f);
      return f.n;
    };
    // A fact's full text (the chart's titles are shortened) and its date
    const fact = cite => {
      const m = /^Fact (\d+)/.exec(cite);
      const e = m ? timeline[Number(m[1]) - 1] : null;
      return e ? { text: str(e.event || e.description).replace(/\s*#?\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim(), date: str(e.date) } : null;
    };
    const factText = (label, prefix) => {
      const p = split(label);
      const f = fact(p.cite);
      const text = bare(f && f.text ? f.text : p.title);
      if (!text) return null;
      return add(prefix ? prefix(text, f) : (f && f.date ? `On ${f.date}, ${lowerFirst(text)}` : text), p.cite.replace(/ \(.*\)$/, ""));
    };

    const outClaims = [];
    const gaps = [];
    const conclusions = [];
    const conclude = (text, refs) => { const c = { n: conclusions.length + 1, text: sentence(text), findings: refs || [] }; conclusions.push(c); return c.n; };

    claims(copy).forEach((claim, ci) => {
      const label = `Count ${ROMAN[ci] || ci + 1}`;
      const title = bare(claim.title) || "Claim";
      const elements = claim.elements.map(el => {
        const refs = [];
        const push = n => { if (n && !refs.includes(n)) refs.push(n); };
        el.admissions.forEach(a => push(factText(a, text => `It is undisputed that ${lowerFirst(text)}`)));
        el.facts.forEach(f => push(factText(f)));
        el.exhibits.forEach(x => {
          const p = split(x);
          const id = p.cite.replace(/,.*$/, "");
          if (trial && !trial.admitted.has(id)) { skipped.add(trial.labelOf.get(id) || id); return; }
          const shown = trial ? trial.labelOf.get(id) || p.cite : p.cite;
          push(add(p.title ? `${shown} (${bare(p.title)}) is in evidence` : `${shown} is in evidence`, shown));
        });
        el.discovery.forEach(d => {
          const p = split(d);
          if (!p.answer || !/^Our /.test(p.cite)) return;   // the answers they swore to, to what we served
          push(add(`In a sworn discovery answer, ${them} stated: “${bare(p.answer)}”`, p.cite));
        });
        const proved = refs.length && el.status !== "none";
        if (!proved || el.status === "disputed") gaps.push({ claim: `${label}: ${title}`, element: bare(el.text), status: proved ? "disputed" : "none" });
        const conclusion = proved ? conclude(`${us} has proved this element of ${label}: ${bare(el.text)}`, refs) : null;
        return { text: bare(el.text), status: el.status, findings: refs, conclusion };
      });
      outClaims.push({ label, title, elements });
    });

    // The closing conclusions: each claim whose every element is proved, then the relief
    outClaims.forEach(c => {
      if (!c.elements.length || c.elements.some(e => !e.conclusion)) return;
      conclude(`${us} has proved each element of ${c.label} (${c.title}) and is entitled to judgment on it`, c.elements.flatMap(e => e.findings).filter((n, i, a) => a.indexOf(n) === i));
    });
    const relief = bare(copy.trialBrief && copy.trialBrief.relief);
    let money = "";
    const dm = mod("damages", "Damages");
    if (dm && copy.damages && Array.isArray(copy.damages.lines) && copy.damages.lines.length) {
      try { const t = dm.totals(copy); if (t.total > 0) money = dm.money(t.total); } catch (e) { money = ""; }
    }
    if (relief || money) conclude(relief ? `${us} is entitled to the following relief: ${lowerFirst(relief)}` : `${us} is entitled to judgment in the amount of ${money}`, []);

    return {
      us, them, ourName: str(info[us.toLowerCase()]), theirName: str(info[them.toLowerCase()]),
      findings, conclusions, claims: outClaims, gaps, skipped: [...skipped],
      empty: !outClaims.length
    };
  }

  const cited = refs => refs && refs.length ? ` (Finding${refs.length > 1 ? "s" : ""} ${refs.join(", ")})` : "";

  /** Plain text, for the chat and the agent */
  function text(result) {
    const r = result;
    const lines = ["PROPOSED FINDINGS OF FACT", ""];
    r.findings.forEach(f => lines.push(`${f.n}. ${f.text}${f.cites.length ? ` [${f.cites.join("; ")}]` : ""}`));
    lines.push("", "PROPOSED CONCLUSIONS OF LAW", "");
    lines.push("1. [The basis for the Court's jurisdiction over the parties and this action.]");
    r.conclusions.forEach(c => lines.push(`${c.n + 1}. ${c.text}${cited(c.findings)}`));
    if (r.gaps.length) {
      lines.push("", "STILL TO PROVE (not in the document):");
      r.gaps.forEach(g => lines.push(`- ${g.claim}: ${g.element}${g.status === "disputed" ? " (disputed)" : " (nothing proves this yet)"}`));
    }
    if (r.skipped.length) lines.push("", `Left out because not admitted at trial: ${r.skipped.join(", ")}`);
    return lines.join("\n");
  }

  /** The document body (HTML, escaped), between the caption and the signature */
  function body(result) {
    const r = result;
    const p = "margin: 0 0 12px; text-indent: 0.5in;";
    const h = "text-align: center; font-weight: bold; margin: 18px 0 12px;";
    const slot = t => `<span style="background: #fff3b0;">[${esc(t)}]</span>`;
    const parts = [];
    const who = r.ourName ? `${esc(r.ourName)}, ${r.us}` : r.us;
    parts.push(`<p style="${p}">${who} submits the following proposed findings of fact and conclusions of law.</p>`);
    parts.push(`<p style="${h}">PROPOSED FINDINGS OF FACT</p>`);
    if (!r.findings.length) parts.push(`<p style="${p}">${slot("The facts the evidence proves, one per numbered paragraph, each citing the exhibit or testimony")}</p>`);
    r.findings.forEach(f => parts.push(`<p style="${p}">${f.n}. ${esc(f.text)}${f.cites.length ? ` (${esc(f.cites.join("; "))}.)` : ""}</p>`));
    parts.push(`<p style="${h}">PROPOSED CONCLUSIONS OF LAW</p>`);
    parts.push(`<p style="${p}">1. ${slot("The basis for the Court's jurisdiction over the parties and this action")}</p>`);
    r.conclusions.forEach(c => parts.push(`<p style="${p}">${c.n + 1}. ${esc(c.text)}${esc(cited(c.findings))}</p>`));
    r.gaps.filter(g => g.status === "none").forEach((g, i) => parts.push(`<p style="${p}">${r.conclusions.length + 2 + i}. ${slot(`How the evidence proves: ${g.element}`)}</p>`));
    parts.push(`<p style="${p}">${r.us} respectfully asks the Court to adopt these findings of fact and conclusions of law.</p>`);
    return parts.join("\n");
  }

  return { build, text, body, split };
});
