// Proposed order (#479): the order a motion asks the judge to sign, drafted from the motion itself.
//
// It grants exactly what the motion asks: the relief is taken word for word from the motion's conclusion (the
// "WHEREFORE" or CONCLUSION paragraph), never reworded or added to, and is marked for the person to check. With no
// conclusion to read, it says the motion is granted and leaves a marked line for the relief.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.ProposedOrder).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProposedOrder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PREFIX = "Proposed Order on ";

  const baseTitle = t => str(t).replace(/\s*\(\d+\)$/, "").trim();
  /** A draft that is a motion (or a response with a motion in it), not itself an order */
  const isMotion = draft => !!draft && /\bmotion\b/i.test(str(draft.title)) && !/\border\b/i.test(baseTitle(draft.title).replace(/protective order/ig, ""));
  const titleFor = motionTitle => `${PREFIX}${baseTitle(motionTitle)}`;
  const orderFor = (caseData, draft) => (Array.isArray(caseData.drafts) ? caseData.drafts : []).find(d => d && d.forDraft === draft.id) || null;

  function htmlToText(html) {
    return str(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<\/(p|div|h\d|li|tr|br)\s*>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  }

  /** The relief the motion asks for, word for word: its WHEREFORE paragraph or CONCLUSION section, or "" */
  function reliefOf(html) {
    const text = htmlToText(html);
    const stop = /\n\s*(respectfully submitted|certificate of service|dated:|this \d+(st|nd|rd|th)? day of|\/s\/)/i;
    const cut = t => { const m = stop.exec(t); return (m ? t.slice(0, m.index) : t).trim(); };
    const where = /(^|\n)\s*(WHEREFORE[\s\S]*)/.exec(text);
    if (where) return cut(where[2]).replace(/\s+/g, " ").slice(0, 3000);
    const concl = /(^|\n)\s*(?:[IVX]+\.\s*)?CONCLUSION\s*\n([\s\S]*)/.exec(text);
    if (concl) return cut(concl[2]).replace(/\s+/g, " ").slice(0, 3000);
    return "";
  }

  /** The movant: "Plaintiff Jane Doe" style, from the motion's opening words when they say who moves */
  function movantOf(html, fallback = "") {
    const m = /\b((?:Plaintiff|Defendant|Petitioner|Respondent)(?:\s+[A-Z][\w.'-]*){0,4})\s*(?:,\s*pro se,?\s*)?(?:hereby\s+|respectfully\s+)*(?:moves|files|submits|asks)/.exec(htmlToText(html));
    return m ? m[1].trim() : fallback;
  }

  /** The order's body (caption, title and the judge's signature are added by the screen) */
  function bodyHtml({ motionTitle = "", movant = "", relief = "" } = {}) {
    const p = t => `<p style="text-indent:0.5in">${t}</p>`;
    const mark = t => `<span style="background:#fff3bf">${t}</span>`;
    const name = baseTitle(motionTitle) || "Motion";
    return [
      p(`This matter is before the Court on ${movant ? `${esc(movant)}'s ` : "the "}${esc(name)}. Having considered the motion, any response, the record and the applicable law, the Court finds that the motion should be granted.`),
      p(`IT IS THEREFORE ORDERED that the ${esc(name)} is GRANTED.`),
      relief
        ? p(`IT IS FURTHER ORDERED that the relief requested is granted as follows: ${mark(`${esc(relief)} [Check: reword each request as an order the judge can sign, and keep only what the motion asks for.]`)}`)
        : p(mark("[State the relief the motion asks for, as an order, for example: “Defendant shall serve complete answers to Interrogatories 3 and 5 within 14 days of this Order.”]")),
      p(`SO ORDERED this ____ day of ______________, 20___.`),
      `<p style="margin-top:36pt">______________________________<br>Judge</p>`,
      `<p style="margin-top:18pt">Prepared and presented by:</p>`
    ].join("\n");
  }

  return { PREFIX, isMotion, titleFor, orderFor, htmlToText, reliefOf, movantOf, bodyHtml };
});
