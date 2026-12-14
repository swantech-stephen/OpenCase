// Shared module: Efiling (issue #282)
// E-filing a document: build the filing package (Prepare for filing), file it on the court's e-filing site, then
// attach the file-stamped copy the court sends back. parseStamp() reads the clerk's stamp (filed date, case number,
// envelope or transaction number) from the copy's text, and record() keeps the filing with the case and marks the
// draft filed.
//
// Providers: "guided" (the court's own site, opened for the user) works everywhere. Courts' filing APIs (Tyler
// Odyssey's EFM, CM/ECF) only accept certified filing service providers, so an API provider is added with
// register({ id, name, kind: "api", submit(pkg), status(ref) }) once someone holds that certification; the dialog
// offers any registered provider beside the guided one. No DOM code: open-efiling.js is the dialog.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Efiling = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // The state courts' e-filing sites we know of; the user can always enter their court's own address instead
  const PORTALS = {
    GA: [
      { name: "PeachCourt", url: "https://www.peachcourt.com/", note: "Used by many Georgia superior and state courts." },
      { name: "eFileGA (Odyssey)", url: "https://efilega.tylerhost.net/", note: "Used by other Georgia courts. Check which one your clerk takes." }
    ],
    FL: [{ name: "Florida Courts E-Filing Portal", url: "https://www.myflcourtaccess.com/", note: "Statewide portal for Florida trial and appellate courts." }],
    SC: [{ name: "SC Courts E-Filing", url: "https://www.sccourts.org/efiling/", note: "Statewide, in the counties that have started e-filing." }],
    US: [{ name: "PACER / CM/ECF", url: "https://pacer.uscourts.gov/", note: "Federal courts. Pro se filers may need the court's permission to e-file; otherwise file on paper or by the court's pro se email or upload page." }]
  };

  const providers = new Map();
  function register(p) {
    if (!p || !p.id || !p.name) throw new Error("A provider needs an id and a name.");
    providers.set(p.id, { kind: "api", ...p });
    return providers.get(p.id);
  }
  register({ id: "guided", name: "The court's e-filing site", kind: "guided" });
  const list = () => [...providers.values()];
  const get = id => providers.get(id) || null;

  function stateOf(caseData) {
    const j = String(caseData?.jurisdiction || caseData?.caseInfo?.jurisdiction || "").toUpperCase();
    const court = String(caseData?.caseInfo?.court || "");
    if (/united states district|u\.s\. district|bankruptcy court/i.test(court)) return "US";
    return j.slice(0, 2);
  }

  /** The sites to offer: the user's saved address first, then the known ones for the case's state. */
  function portalsFor(caseData) {
    const saved = String(caseData?.efiling?.portalUrl || "").trim();
    const known = PORTALS[stateOf(caseData)] || [];
    return [...(saved ? [{ name: "Your court's site", url: saved, note: "Saved for this case." }] : []), ...known.filter(p => p.url !== saved)];
  }

  const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const DATE = `((?<![\\d-])\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2})(?![\\d-])|\\d{4}-\\d{2}-\\d{2}|(?:${MONTHS})\\.?\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\s+(?:${MONTHS})\\.?\\s+\\d{4})`;

  function isoDate(text) {
    let s = String(text || "").trim();
    let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (m) {
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      return `${y}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const t = Date.parse(s.replace(/\./g, ""));
    if (!Number.isFinite(t)) return "";
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  /**
   * Reads a clerk's stamp from the text of a file-stamped copy. Handles "FILED", "E-FILED", "EFILED IN OFFICE",
   * "Electronically filed", "Filed with the clerk" followed (within a few words) by a date, and the case number
   * and envelope/transaction/filing id where the stamp shows them. found is false when no filed date is there.
   */
  function parseStamp(text) {
    const t = String(text || "").replace(/\s+/g, " ");
    const filed = t.match(new RegExp(`(?:e-?filed|electronically\\s+filed|filed)(?:\\s+(?:in\\s+office|with\\s+the\\s+clerk|on|at|date|:)){0,3}[\\s:,-]*.{0,100}?${DATE}`, "i"));
    const caseNo = t.match(/(?:civil\s+action\s+(?:file\s+)?(?:no\.?|number)|case\s+(?:no\.?|number|#)|cafn|docket\s+(?:no\.?|number)|file\s+no\.?)[\s:#]*([A-Z0-9][A-Z0-9:\-./ ]{2,30}?[0-9A-Z])(?=\s{1,}|$|[,;)])/i);
    const env = t.match(/(?:envelope|transaction|filing)\s*(?:id|no\.?|number|#)?[\s:#]*(\d{5,})/i);
    const clerk = t.match(/((?:[A-Z][a-z.'-]+\s){1,3}[A-Z][a-z.'-]+),\s*(?:Clerk|CLERK)\b/);
    return {
      found: Boolean(filed),
      filedAt: filed ? isoDate(filed[1]) : "",
      filedText: filed ? filed[0].trim().slice(0, 120) : "",
      // A labelled number; else one printed inside the stamp itself, as Georgia's "EFILED IN OFFICE … 24-1-0123-45 …"
      caseNumber: caseNo ? caseNo[1].trim() : ((filed && filed[0].match(/\b(\d{2,4}-?[A-Z]{1,4}-?\d{3,}(?:-[A-Z0-9]+)*|\d{2}-\d{1,2}-\d{4,6}(?:-\d{1,3})?)\b/)) || [])[1] || "",
      envelope: env ? env[1] : "",
      clerk: clerk ? clerk[1].trim() : ""
    };
  }

  /**
   * Keeps a filing with the case: caseData.filings gets the entry (newest first), the draft is marked filed, and an
   * empty case number is filled from the stamp. Returns the entry.
   */
  function record(caseData, { draftId = "", title = "", stamp = {}, original = null, provider = "guided", portal = "", now = new Date() } = {}) {
    const draft = (caseData.drafts || []).find(d => d.id === draftId);
    const entry = {
      id: `filing-${now.getTime().toString(36)}`,
      draftId: draftId || "",
      title: String(title || (draft && draft.title) || "Filing").slice(0, 200),
      filedAt: stamp.filedAt || "",
      caseNumber: stamp.caseNumber || "",
      envelope: stamp.envelope || "",
      clerk: stamp.clerk || "",
      provider,
      portal: portal || "",
      original: original ? { id: original.id || "", name: original.name || "", sha256: original.sha256 || "" } : null,
      recordedAt: now.toISOString()
    };
    caseData.filings = [entry, ...(caseData.filings || [])];
    if (draft) draft.filed = { at: entry.filedAt, filingId: entry.id };
    caseData.caseInfo = caseData.caseInfo || {};
    if (entry.caseNumber && !String(caseData.caseInfo.caseNumber || "").trim()) caseData.caseInfo.caseNumber = entry.caseNumber;
    return entry;
  }

  const filingsOf = caseData => Array.isArray(caseData?.filings) ? caseData.filings : [];

  return { PORTALS, register, list, get, stateOf, portalsFor, isoDate, parseStamp, record, filingsOf };
});
