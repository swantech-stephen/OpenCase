// Statement of Facts (#607): the brief section made from the chronology. Facts in date order, a paragraph a month,
// each sentence ending with its record cite. Only facts with a source go in (a document cited, or admitted by the
// other side); the rest are listed in a note so the person can find a source first. No AI: the sentences are the
// person's own facts, with party names as "Plaintiff" and "Defendant" where the caption has one party per side.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StatementOfFacts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const sources = () => (isNode ? require("./source-check") : self.SourceCheck);
  const kinds = () => (isNode ? require("./fact-kind") : self.FactKind);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function longDate(d) {
    const m = str(d).match(ISO);
    return m ? `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}` : str(d).trim();
  }
  const monthOf = d => (str(d).match(/^(\d{4}-\d{2})/) || [])[1] || "";

  /** The cite a fact's sentence ends with: "Exhibit 1, Pg 1" (several joined with ";") */
  function citeOf(item) {
    const cites = sources().citesOf(item).map(c => c.replace(/^#\[|\]$/g, "").replace(/^\(|\)$/g, "").trim()).filter(Boolean);
    if (cites.length) return [...new Set(cites)].join("; ");
    if (item && item.responseSource) return str(item.responseSource).trim();
    return "";
  }

  function partiesOf(caseData) {
    const info = (caseData && caseData.caseInfo) || {};
    const K = kinds();
    return [K.party(info.plaintiff, "Plaintiff"), K.party(info.defendant, "Defendant")].filter(Boolean);
  }

  /** One fact as a sentence: "On March 2, 2025, Plaintiff called Acme (Exhibit 1, Pg 1)." */
  function sentence(item, parties = []) {
    let text = str(item.event).replace(/#\[[^\]]+\]/g, "").replace(/\(([^()]{2,80}?),\s*(?:Pg|Page|p\.)\s*\d+\)/gi, "").replace(/\s+/g, " ").trim();
    text = kinds().withRoles(text, parties).replace(/[\s.;,]+$/, "");
    if (!text) return "";
    const when = longDate(item.date);
    // "On March 2, 2025, …" unless the fact already starts with a date or "On …"
    const dated = when && !/^(?:on|in|by|from|between|around|about)\b/i.test(text) && !text.includes(when)
      ? `On ${when}, ${/^(?:The|A|An|He|She|They|It|We|His|Her|Their|Its|Our|My|No|Nobody|Someone|Everyone)\b/.test(text) ? text[0].toLowerCase() + text.slice(1) : text}`
      : text;
    const cite = citeOf(item);
    return `${dated}${cite ? ` (${cite})` : ""}.`;
  }

  /**
   * The statement: { paragraphs: [[sentence…]…], used: [index…], left: [{ index, event, status }] }.
   * Facts in date order (undated ones last, in list order), one paragraph a month, at most `perParagraph` sentences.
   */
  function build(caseData, { perParagraph = 5 } = {}) {
    const S = sources();
    const timeline = Array.isArray(caseData && caseData.timeline) ? caseData.timeline : [];
    const parties = partiesOf(caseData);
    const used = [], left = [];
    timeline.forEach((item, index) => {
      if (!item || !str(item.event).trim() || kinds().isTestimony(item) && !S.citesOf(item).length) {
        if (item && str(item.event).trim()) left.push({ index, event: str(item.event).slice(0, 160), status: "testimony" });
        return;
      }
      const status = S.statusOf(item);
      if (S.SOURCED.has(status)) used.push(index);
      else left.push({ index, event: str(item.event).slice(0, 160), status });
    });
    used.sort((a, b) => {
      const da = str(timeline[a].date), db = str(timeline[b].date);
      if (!da !== !db) return da ? -1 : 1;
      return da < db ? -1 : da > db ? 1 : a - b;
    });
    const paragraphs = [];
    let month = null;
    for (const i of used) {
      const s = sentence(timeline[i], parties);
      if (!s) continue;
      const m = monthOf(timeline[i].date);
      const cur = paragraphs[paragraphs.length - 1];
      if (!cur || m !== month || cur.length >= perParagraph) paragraphs.push([s]);
      else cur.push(s);
      month = m;
    }
    return { paragraphs, used, left };
  }

  const WHY = {
    testimony: "only your own account so far (add a declaration, or find a document)",
    pleaded: "only alleged in a pleading",
    "not-found": "no document found that shows it",
    missing: "no source yet"
  };

  function html(caseData, opts = {}) {
    const b = build(caseData, opts);
    const body = b.paragraphs.length
      ? b.paragraphs.map(p => `<p style="text-indent: 36pt;">${esc(p.join(" "))}</p>`).join("")
      : `<p>No facts with a source yet. Cite a document on each fact in the chronology, or use Find sources.</p>`;
    const note = b.left.length ? `<div class="sof-note" data-sof-note="1"><p><strong>Left out (${b.left.length}), delete this note before filing:</strong></p><ul>${b.left.map(l => `<li>${esc(l.event)} (${esc(WHY[l.status] || l.status)})</li>`).join("")}</ul></div>` : "";
    return `<h2 style="text-align:center;">STATEMENT OF FACTS</h2>${body}${note}`;
  }

  /** Plain text, for the agent */
  function text(caseData, opts = {}) {
    const b = build(caseData, opts);
    const out = ["STATEMENT OF FACTS", ...b.paragraphs.map(p => p.join(" "))];
    if (b.left.length) out.push("", `Left out (${b.left.length}):`, ...b.left.map(l => `- ${l.event} (${WHY[l.status] || l.status})`));
    return out.join("\n\n").replace(/\n\n- /g, "\n- ");
  }

  return { build, sentence, citeOf, longDate, html, text, WHY };
});
