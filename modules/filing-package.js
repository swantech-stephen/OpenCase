// Filing package (issue #219): what goes into a court filing (the exhibits the document cites), the checks before
// filing (caption, signature block, certificate of service, proposed order, deadline, fee), how to split the file
// under the court's size limit, and the PDF/A pieces (an sRGB color profile and the XMP metadata).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FilingPackage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  // E-filing limits differ by court and change: this is a cautious starting point the user can change per case
  const DEFAULT_PROFILE = { maxMB: 10, pdfa: true, bookmarks: true, pageNumbers: true, coverSheets: true };

  function profileOf(caseData) {
    const p = { ...DEFAULT_PROFILE, ...(caseData && caseData.filingProfile) };
    p.maxMB = Number(p.maxMB) > 0 ? Math.min(500, Number(p.maxMB)) : DEFAULT_PROFILE.maxMB;
    return p;
  }

  /** Exhibit ids the text refers to ("Exhibit 3", "Ex. 3", "#[Exhibit 3, Pg 2]"), in exhibit order */
  function citedExhibits(text, exhibitIds) {
    const t = str(text);
    return exhibitIds.filter(id => {
      const n = /(\d+|[A-Z]{1,2})$/.exec(id);
      if (!n) return false;
      return new RegExp(`\\b(?:exhibit|ex\\.)\\s*${n[1]}\\b(?![-\\w])`, "i").test(t);
    });
  }

  /** Automatic checks on the document's text: [{ id, ok, label, detail }] */
  function checks(text, { caseData = {}, title = "", draft = null } = {}) {
    const t = str(text);
    const info = caseData.caseInfo || {};
    const caseNo = str(info.caseNumber).trim();
    const motion = /\bmotion\b/i.test(title) || /^\s*(?:[^\n]*\n){0,12}[^\n]*\bmotion\b/i.test(t.slice(0, 1500));
    const list = [
      { id: "caption", ok: caseNo ? t.includes(caseNo) : /civil action|case no|file no|docket no/i.test(t),
        label: "Caption with the case number", detail: caseNo ? `Looks for ${caseNo}.` : "No case number in Case details: add it so the caption can be checked." },
      { id: "signature", ok: /respectfully submitted|\/s\/\s*\S|signature|pro se|attorney for/i.test(t), label: "Signature block", detail: "Name, address, phone and email under \"Respectfully submitted\", or /s/ for e-filing." },
      { id: "service", ok: /certificate of service/i.test(t), label: "Certificate of service", detail: "States how and when each other party was served." }
    ];
    // A proposed order in the text, or its own draft in Drafts (#479)
    const orderDraft = (Array.isArray(caseData.drafts) ? caseData.drafts : []).some(d => d && str(d.title).replace(/\s*\(\d+\)$/, "") === `Proposed Order on ${str(title).replace(/\s*\(\d+\)$/, "")}`);
    const hasOrder = /proposed order/i.test(t) || orderDraft;
    // Working notes SuperSuit puts in a draft (tables' page-number note, facts left out) come out before filing
    const notes = (t.match(/delete this note before filing|and delete this note\./gi) || []).length;
    if (notes) list.push({ id: "notes", ok: false, label: "Working notes removed", detail: `${notes} note${notes === 1 ? "" : "s"} in the draft say${notes === 1 ? "s" : ""} to delete before filing (they don't print, but remove them from the file).` });
    // Record cites (#605): checked, and nothing left that the page doesn't support
    if (/#\[[^\]]+\]|\((?:see\s+)?Ex(?:h(?:ibit)?)?\.?\s*\w+[^()]{0,20}\)|Exhibit\s+\w+,\s*Pg\s*\d+/i.test(t)) {
      const rc = draft && draft.recordCiteCheck;
      list.push({ id: "record-cites", ok: !!rc && !rc.problems, label: "Record cites checked",
        detail: !rc ? "Run Check record cites so each exhibit page cited says what the sentence claims." : `The last check found ${rc.problems} cite${rc.problems === 1 ? "" : "s"} the page doesn't support or that point at nothing. Fix them and check again.` });
    }
    if (motion) list.push({ id: "proposed-order", ok: hasOrder, manual: !hasOrder, label: "Proposed order", detail: "Many courts want a proposed order with a motion. File it as its own document if yours does." });
    return list;
  }

  /** The things only the filer can confirm, with the next deadline from the calendar */
  function manualChecks(caseData = {}, { nextDeadline = null } = {}) {
    const info = caseData.caseInfo || {};
    return [
      `The caption matches the docket: case number ${info.caseNumber || "(not set)"}, the court, and the parties' names as the court lists them.`,
      nextDeadline ? `Filed on time: the next deadline is ${nextDeadline.date}, ${nextDeadline.title}.` : "Filed on time: check the deadline for this filing.",
      "The filing fee is paid, or a fee waiver (pauper's affidavit) is filed with it.",
      "The court's e-filing rules for size, PDF/A and attachments: the size limit here is a cautious default you can change."
    ];
  }

  /**
   * Groups the parts of a filing under the size limit, in order: sizes[0] is the document, the rest the exhibits.
   * Returns [[indexes]] — the document always starts the first part; an exhibit too big alone gets its own part.
   */
  function planParts(sizes, limit) {
    const parts = [[0]];
    let used = sizes[0] || 0;
    for (let i = 1; i < sizes.length; i++) {
      if (used + sizes[i] > limit && parts[parts.length - 1].length) { parts.push([]); used = 0; }
      parts[parts.length - 1].push(i);
      used += sizes[i];
    }
    return parts.filter(p => p.length);
  }

  // --- PDF/A pieces ---------------------------------------------------------------------------------------------
  /** A small ICC v2 sRGB display profile (D50 primaries, gamma 2.2), for the PDF/A output intent */
  function iccSrgb() {
    const enc = s => Array.from(s, c => c.charCodeAt(0));
    const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    const s15 = x => u32(Math.round(x * 65536) >>> 0);
    const xyz = (x, y, z) => [...enc("XYZ "), 0, 0, 0, 0, ...s15(x), ...s15(y), ...s15(z)];
    const curv = [...enc("curv"), 0, 0, 0, 0, ...u32(1), 0x02, 0x33, 0, 0];
    const descText = "sRGB (SuperSuit)";
    const desc = [...enc("desc"), 0, 0, 0, 0, ...u32(descText.length + 1), ...enc(descText), 0, ...u32(0), ...u32(0), 0, 0, 0, ...new Array(67).fill(0)];
    const cprtText = "No copyright, use freely";
    const cprt = [...enc("text"), 0, 0, 0, 0, ...enc(cprtText), 0];
    const tags = [["desc", desc], ["cprt", cprt], ["wtpt", xyz(0.9642, 1, 0.8249)],
      ["rXYZ", xyz(0.4361, 0.2225, 0.0139)], ["gXYZ", xyz(0.3851, 0.7169, 0.0971)], ["bXYZ", xyz(0.1431, 0.0606, 0.7141)],
      ["rTRC", curv], ["gTRC", curv], ["bTRC", curv]];
    const pad = a => a.concat(new Array((4 - (a.length % 4)) % 4).fill(0));
    let offset = 128 + 4 + tags.length * 12;
    const table = [...u32(tags.length)], data = [];
    for (const [sig, bytes] of tags) {
      table.push(...enc(sig), ...u32(offset), ...u32(bytes.length));
      const padded = pad(bytes.slice());
      data.push(...padded);
      offset += padded.length;
    }
    const size = 128 + table.length + data.length;
    const header = [...u32(size), 0, 0, 0, 0, 0x02, 0x10, 0, 0, ...enc("mntr"), ...enc("RGB "), ...enc("XYZ "),
      0x07, 0xea, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, // date 2026-01-01 00:00:00
      ...enc("acsp"), 0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(0), ...u32(0), ...u32(0), ...u32(0),
      ...s15(0.9642), ...s15(1), ...s15(0.8249), ...u32(0), ...new Array(16).fill(0), ...new Array(28).fill(0)];
    return Uint8Array.from([...header, ...table, ...data]);
  }

  const xmlEsc = s => str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  /** XMP metadata naming the file PDF/A-2b */
  function xmp({ title = "", now = new Date(), producer = "SuperSuit" } = {}) {
    const when = now.toISOString().replace(/\.\d{3}Z$/, "Z");
    return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title></rdf:Description>
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreateDate>${when}</xmp:CreateDate><xmp:ModifyDate>${when}</xmp:ModifyDate><xmp:MetadataDate>${when}</xmp:MetadataDate><xmp:CreatorTool>${xmlEsc(producer)}</xmp:CreatorTool></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>${xmlEsc(producer)}</pdf:Producer></rdf:Description>
</rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
  }

  return { DEFAULT_PROFILE, profileOf, citedExhibits, checks, manualChecks, planParts, iccSrgb, xmp };
});
