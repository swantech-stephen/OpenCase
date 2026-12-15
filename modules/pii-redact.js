// Function Module: the browser side of the personal-info scan (PiiScan). findPersonalInfo lists the hits in the
// case's documents; redactPersonalInfo reads the word boxes of each chosen page with OCR and adds black Redact
// boxes over the hits. The Evidence → Find personal info dialog and the agent's find_personal_info tool both call
// these, so a person and the agent do the same thing.

const PII_DOC_LABEL = (kind, index, doc) =>
  kind === "exhibit" ? (doc.id || `Exhibit ${index + 1}`) : `${doc.name || doc.fileName || kind[0].toUpperCase() + kind.slice(1)}`;

/** Names and words the person asked to find (a minor's name), saved with the case */
window.piiTerms = function piiTerms() {
  return Array.isArray(caseData.piiTerms) ? caseData.piiTerms.filter(t => typeof t === "string" && t.trim()) : [];
};
window.setPiiTerms = function setPiiTerms(list) {
  caseData.piiTerms = [...new Set((list || []).map(t => String(t).trim()).filter(Boolean))].slice(0, 50);
  saveCaseState();
  return caseData.piiTerms;
};

/** Every page with personal info: [{ doc, kind, index, docLabel, page, hasImage, hits, redacted }] */
window.findPersonalInfo = function findPersonalInfo({ terms = piiTerms() } = {}) {
  const counts = {};
  const docs = CaseDocs.entries(caseData).map(({ doc, kind }) => {
    const index = (counts[kind] = (counts[kind] ?? -1) + 1);
    return { doc, kind, index, label: PII_DOC_LABEL(kind, index, doc) };
  });
  const byDoc = new Map(docs.map(d => [d.doc, d]));
  return PiiScan.scanDocuments(docs, { terms }).map(r => ({ ...r, kind: byDoc.get(r.doc).kind, index: byDoc.get(r.doc).index }));
};

/**
 * Adds Redact boxes over the hits on each page in `pages` ([{ doc, page, hits }] from findPersonalInfo, with only
 * the hits to black out). Returns { pages, boxes, missed: [{ docLabel, page, text, why }] }.
 */
window.redactPersonalInfo = async function redactPersonalInfo(pages, { onProgress } = {}) {
  const out = { pages: 0, boxes: 0, missed: [] };
  const list = (pages || []).filter(p => p && p.doc && p.hits && p.hits.length);
  let n = 0;
  for (const p of list) {
    n += 1;
    const page = (p.doc.pages || [])[p.page];
    const where = `${p.docLabel}, Pg ${p.page + 1}`;
    if (onProgress) onProgress(n, list.length, where);
    logAI("Personal info", `Placing redactions on ${where} (${n} of ${list.length})…`);
    if (!page || !page.imageBase64) {
      p.hits.forEach(h => out.missed.push({ docLabel: p.docLabel, page: p.page, text: h.text, why: "no page image to black out" }));
      continue;
    }
    let read;
    try { read = await ocrPageWords(page.imageBase64); } catch (e) {
      p.hits.forEach(h => out.missed.push({ docLabel: p.docLabel, page: p.page, text: h.text, why: e.message }));
      continue;
    }
    let added = 0;
    const placed = PiiScan.boxesForHits(p.hits, read.words, read.width, read.height);
    p.hits.forEach((h, k) => {
      const boxes = placed[k];
      if (!boxes.length) { out.missed.push({ docLabel: p.docLabel, page: p.page, text: h.text, why: "not found on the page image" }); return; }
      added += PiiScan.addRedactions(page, boxes);
    });
    if (added) {
      out.pages += 1;
      out.boxes += added;
      // A redacted exhibit is produced with the boxes burned in; say why in the privilege log unless it already does
      if ((p.kind || CaseDocs.locate(caseData, p.doc)?.kind) === "exhibit" && !(p.doc.redaction && p.doc.redaction.basis)) {
        ProductionExport.setRedaction(p.doc, { basis: "Personal identifiers (privacy rule)", description: "Personal identifiers redacted under the court's privacy rule." });
      }
    }
  }
  saveCaseState();
  renderAll();
  return out;
};
