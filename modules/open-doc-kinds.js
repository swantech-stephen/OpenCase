// Function Module: suggest the right reader on a document's card (#1199). When an exhibit's text looks like a pay stub,
// bank statement, medical bill, lease, insurance declarations page or text screenshot, one line offers to read it
// there. "Not this" is remembered on the document. Nothing is read until the person presses Read it. Logic in doc-kinds.js.

const docKindCache = new WeakMap();
/** The reader suggested for an exhibit, or null; only kinds whose area is in this build */
window.docKindSuggestion = function docKindSuggestion(ex) {
  if (!ex || ex.readerDone) return null;
  const sig = `${(ex.pages || []).length}:${DocKinds.textOf(ex).length}:${[].concat(ex.readerSkip || []).join(",")}`;
  const hit = docKindCache.get(ex);
  if (hit && hit.sig === sig) return hit.s;
  const s = DocKinds.guess(DocKinds.textOf(ex)).find(g => !(ex.readerSkip || []).includes(g.kind) && typeof window[g.open] === "function") || null;
  docKindCache.set(ex, { sig, s });
  return s;
};

/** The line on an exhibit's card */
window.docKindHintHtml = function docKindHintHtml(ex, exIdx) {
  const s = docKindSuggestion(ex);
  if (!s) return "";
  return `<div class="doc-kind-hint" role="note"><span>This looks like ${esc(s.label)} <span class="muted">(${esc(s.why.slice(0, 3).join(", "))})</span>. Read it into ${esc(s.area)}?</span>
    <button type="button" class="btn btn-small btn-primary" onclick="readDocAsKind(${exIdx}, '${s.kind}')">Read it</button>
    <button type="button" class="btn btn-small" onclick="skipDocKind(${exIdx}, '${s.kind}')">Not this</button></div>`;
};

/** Reads an exhibit with a kind's reader (where it reads one document) and opens that area */
window.readDocAsKind = async function readDocAsKind(exIdx, kind) {
  const ex = CaseDocs.exhibits(caseData)[exIdx], k = DocKinds.byKind(kind);
  if (!ex || !k || typeof window[k.open] !== "function") return { error: "That reader isn't available." };
  DocKinds.mark(ex, kind, "done");
  saveCaseState();
  renderExhibits?.();
  let read = null;
  if (k.read && typeof window[k.read] === "function") {
    try { read = await window[k.read](ex); } catch (err) { read = { error: err.message || String(err) }; }
    if (read && read.error) notify?.(read.error, "warning");
  }
  await window[k.open]();
  return { opened: k.area, read: !!(read && !read.error) };
};

/** "Not this": the suggestion for that kind isn't shown on this document again */
window.skipDocKind = function skipDocKind(exIdx, kind) {
  const ex = CaseDocs.exhibits(caseData)[exIdx];
  if (!ex) return;
  DocKinds.mark(ex, kind, "skip");
  saveCaseState();
  renderExhibits?.();
};
