// Shared module: how a re-analysis of some pages is written into an exhibit's description and relevance, so that
// looking at the same pages again replaces the earlier result instead of piling up copies (issue #80).
//
// Relevance is a list of blocks separated by blank lines, newest first, each "[Page 1 & Page 2]: text", or
// "[Page 1 | question]: text" when the re-analysis had a focus question. A block has no blank line inside it, so
// any other paragraph (the first analysis, or the user's own text) is told apart and always kept.
// A targeted re-analysis of part of an exhibit adds a section to the description:
// "--- Updated Targeted Re-analysis (Page 1, Page 2) ---\ntext".
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitAnalysisText = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const BLOCK_START = /^\[(Page \d+(?: & Page \d+)*)(?: \| ([^\]]*))?\]: /;
  const SECTION_HEAD = /^--- Updated Targeted Re-analysis \(([^)]*)\) ---\n?/;

  const str = v => (v == null ? "" : String(v));
  const pagesIn = label => (str(label).match(/\d+/g) || []).map(Number);
  const cleanQuestion = q => str(q).replace(/[\[\]|]/g, " ").replace(/\s+/g, " ").trim();

  /** "[Page 1 & Page 2]" or "[Page 1 | When was it paid?]", the label a relevance block starts with. */
  function relevanceLabel(pages, question) {
    const where = pages.map(p => `Page ${p}`).join(" & ");
    const q = cleanQuestion(question);
    return `[${where}${q ? ` | ${q}` : ""}]`;
  }

  const paragraphs = text => str(text).trim().split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const oneParagraph = text => str(text).trim().replace(/\n\s*\n+/g, "\n");

  // Description sections run to the next section: they always come after the description itself
  function splitSections(text, startPattern) {
    const source = str(text).trim();
    if (!source) return [];
    const parts = source.split(/\n\n/);
    const blocks = [];
    for (const part of parts) {
      if (!blocks.length || startPattern.test(part)) blocks.push(part);
      else blocks[blocks.length - 1] += `\n\n${part}`;
    }
    return blocks;
  }

  /**
   * New relevance blocks first, then the earlier ones, leaving out any earlier block for pages the new ones cover
   * and the same question (or both without a question). `added` is [{ pages: [1, 2], text }].
   */
  function mergeRelevance(existing, added, question) {
    const fresh = (added || []).filter(a => str(a.text).trim());
    if (!fresh.length) return str(existing).trim();
    const covered = new Set(fresh.flatMap(a => a.pages));
    const q = cleanQuestion(question).toLowerCase();
    const kept = paragraphs(existing).filter(block => {
      const m = block.match(BLOCK_START);
      if (!m) return true; // the first analysis, or the user's own text
      const samePages = pagesIn(m[1]).every(p => covered.has(p));
      const sameQuestion = cleanQuestion(m[2]).toLowerCase() === q;
      return !(samePages && sameQuestion);
    });
    const newBlocks = fresh.map(a => `${relevanceLabel(a.pages, question)}: ${oneParagraph(a.text)}`);
    return [...newBlocks, ...kept].join("\n\n").trim();
  }

  /** The description with a section for the pages just re-analyzed, replacing earlier sections for those pages. */
  function mergeTargetedDescription(existing, pages, text) {
    const added = str(text).trim();
    if (!added) return str(existing).trim();
    const covered = new Set(pages);
    const blocks = splitSections(existing, SECTION_HEAD);
    const kept = blocks.filter(block => {
      const m = block.match(SECTION_HEAD);
      if (!m) return true; // the description itself
      return !pagesIn(m[1]).every(p => covered.has(p));
    });
    const head = `--- Updated Targeted Re-analysis (${pages.map(p => `Page ${p}`).join(", ")}) ---`;
    return [...kept, `${head}\n${added}`].join("\n\n").trim();
  }

  return { relevanceLabel, mergeRelevance, mergeTargetedDescription };
});
