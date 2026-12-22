// Channel board, filled by the AI (#1309). Picks the person's own pictures that suit a public screen (a field, the
// animals, produce, the stand) as background photos with a short caption, and drafts "Fresh today" posts from today's
// harvest lines in the farm log. Everything it makes lands on the channel board (ChannelBoard.suggest): straight on
// the screen when the board's switch is on, or as a suggestion to use or dismiss. A public channel still plays only
// what's on the board.
//
// It reads pictures and the farm log only: never the chronology, a document's text, payments or anything legal.
// Small models: one picture a request, a strict JSON answer, and with no model at all the file name and the caption
// the person wrote decide.
//
// Pure logic with no DOM code, shared by the browser (window.ChannelBoardAI) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./channel-board"), require("./case-documents"));
  else root.ChannelBoardAI = factory(root.ChannelBoard, null, root);
})(typeof self !== "undefined" ? self : this, function (Board, Docs, root) {
  // case-documents.js loads after this file in the browser, so it is looked up when used
  const docs = () => Docs || (root && root.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const PHOTO = /\.(jpe?g|png|heic|heif|webp)$/i;
  /** File names that say a picture is of a paper or a screen, not of the place */
  const PAPER = /scan|receipt|invoice|statement|screenshot|screen[ _-]?shot|document|letter|contract|form|bill|notice|page[ _-]?\d|\bdoc\b|\bpdf\b|whatsapp|signal|messages?/i;
  const isPrivate = doc => !!(doc && (doc.privileged || doc.sealed || (Array.isArray(doc.tags) && doc.tags.some(t => /privilege|sealed|confidential|private/i.test(str(t && t.name || t))))));

  /**
   * The pictures that may be looked at: photo pages of exhibits that aren't private and aren't already on the board,
   * suggested or dismissed. [{ src, exhibit, page, name, caption, image }], newest exhibits first, `max` at most.
   */
  function photoCandidates(caseData, { max = 24 } = {}) {
    const b = Board.read(caseData);
    const out = [];
    let list = [];
    try { list = docs().exhibits(caseData).filter(Boolean); } catch { list = (Array.isArray(caseData.exhibits) ? caseData.exhibits : []).filter(Boolean); }
    for (const e of list.slice().reverse()) {
      if (isPrivate(e)) continue;
      (e.pages || []).forEach((p, i) => {
        if (!p || !p.imageBase64 || !PHOTO.test(str(p.sourceFile))) return;
        const src = `photo:${e.uid || e.id || "x"}:${i}`;
        if (Board.srcTaken(b, src)) return;
        out.push({ src, exhibit: str(e.id), page: i, name: str(p.sourceFile), caption: clip(e.userDescription || "", 120),
          image: /^data:/.test(p.imageBase64) ? p.imageBase64 : `data:image/jpeg;base64,${p.imageBase64}` });
      });
      if (out.length >= max) break;
    }
    return out.slice(0, max);
  }

  const KINDS = ["field", "animals", "produce", "building", "equipment", "landscape", "people", "document", "screenshot", "other"];
  const PHOTO_SCHEMA = { type: "json_schema", json_schema: { name: "photo_pick", strict: true, schema: { type: "object", additionalProperties: false,
    required: ["shows", "suitable", "caption"],
    properties: { shows: { type: "string", enum: KINDS }, suitable: { type: "boolean" }, caption: { type: "string" } } } } };
  /** One picture, one question: is it fine for a public screen, and a short caption of what's in it */
  function photoMessages(cand) {
    return [
      { role: "system", content: "You pick photos for a screen at a farm stand or shop counter that customers look at. Answer in JSON only. Say what the photo mostly shows. suitable is true only for a clear photo of a place, animals, crops, produce, a building or equipment. suitable is false for a photo of a paper, a letter, a receipt, a screen, a text message, an ID, a license plate, an injury or damage, or a person's face up close. caption is at most 8 plain words describing what is in the photo, with no names of people, no guesses and no opinions; leave it empty if unsure." },
      { role: "user", content: [{ type: "text", text: `File name: ${clip(cand.name, 80)}${cand.caption ? `\nThe owner's note: ${cand.caption}` : ""}\nIs this photo fine for the public screen?` }, { type: "image_url", image_url: { url: cand.image } }] }
    ];
  }
  const OK_KINDS = new Set(["field", "animals", "produce", "building", "equipment", "landscape", "other"]);
  /** The model's answer about a picture, checked: { use, caption } */
  function photoVerdict(raw, cand) {
    const r = raw && typeof raw === "object" ? raw : {};
    const use = r.suitable === true && OK_KINDS.has(r.shows) && !PAPER.test(str(cand && cand.name));
    let caption = clip(r.caption, 80).replace(/["“”]/g, "");
    if (caption.split(/\s+/).length > 12) caption = "";
    return { use, caption: use ? (cand && cand.caption) || caption : "" };
  }
  /** With no model: a camera-style file name that doesn't say paper or screen is used, with the owner's own note */
  function photoFallback(cand) {
    const name = str(cand && cand.name);
    return { use: PHOTO.test(name) && !PAPER.test(name) && !PAPER.test(str(cand && cand.caption)), caption: (cand && cand.caption) || "" };
  }
  /** The post a picked picture becomes (image: the picture made small enough for the board) */
  const photoPost = (cand, verdict, image) => ({ kind: "background", title: verdict.caption || "", text: "", image, src: cand.src });

  const HARVEST = /harvest|pick|gather|dug|cut|collect|pull/i;
  const cap = s => { const t = str(s).trim(); return t ? t[0].toUpperCase() + t.slice(1) : ""; };
  /** "Fresh today" drafts from today's harvest lines in the farm log: one per crop, playing today only */
  function freshDrafts(caseData, now = new Date()) {
    const today = isoDay(now);
    const b = Board.read(caseData);
    const log = caseData.farm && Array.isArray(caseData.farm.fieldLog) ? caseData.farm.fieldLog : [];
    const seen = new Set(), out = [];
    for (const e of log) {
      if (!e || str(e.date).slice(0, 10) !== today || !HARVEST.test(str(e.what))) continue;
      const crop = cap(clip(e.crop || e.product, 40));
      if (!crop || seen.has(crop.toLowerCase())) continue;
      seen.add(crop.toLowerCase());
      const src = `farm:${e.id || `${today}:${crop.toLowerCase()}`}`;
      if (Board.srcTaken(b, src)) continue;
      out.push({ kind: "fresh", title: crop, text: "Picked today", from: today, until: today, channels: ["stand"], src });
    }
    return out;
  }

  return { PHOTO, PAPER, KINDS, PHOTO_SCHEMA, isPrivate, photoCandidates, photoMessages, photoVerdict, photoFallback, photoPost, freshDrafts };
});
