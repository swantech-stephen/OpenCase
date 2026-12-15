// Court forms (issue #311): fill a court's own fillable PDF form from the case. Shared with server.js and the tests,
// so no DOM code here. Reading and filling the PDF itself happens on the server (court-forms-pdf.js, pdf-lib); this
// works out which case value goes in which field, and keeps each form's record: its source link, when it was
// downloaded, its SHA-256 (to notice a newer version) and the values typed in so far (the draft).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./jurisdictions"));
  else root.CourtForms = factory(root.Jurisdictions);
})(typeof self !== "undefined" ? self : this, function (Jurisdictions) {
  const str = v => (v == null ? "" : String(v));

  // The case values a form can use. Labels are shown next to each filled field.
  const KEYS = {
    plaintiff: "Plaintiff", defendant: "Defendant", caseNumber: "Case number", court: "Court", county: "County",
    state: "State (of the court)", judge: "Judge", date: "Today's date",
    filerName: "Your name", filerAddress: "Your street address", filerCity: "Your city", filerState: "Your state",
    filerZip: "Your ZIP code", filerCityStateZip: "Your city, state and ZIP", filerPhone: "Your phone", filerEmail: "Your email",
    barNumber: "Bar number", firm: "Firm", opposingName: "Other side's name", serveOnName: "Serve on (name)",
    serveOnAddress: "Serve on (address)"
  };

  // Field-name patterns, tried in order. Field names in court PDFs look like "Plaintiff", "CaseNo", "Petitioner Name",
  // "topmostSubform[0].Page1[0].CaseNumber[0]" or "Attorney or Party Without Attorney Name". The first match wins.
  const RULES = [
    ["", /^(court|clerk)('?s)?[ _-]*(address|street|city|zip|phone|tel|e-?mail|fax|date|time|room|hours)/i],
    // Another party's address, phone or email isn't in the case details: leave it for the person
    ["", /(plaintiff|defendant|petitioner|respondent|opposing|other[ _-]?party).*(addr|phone|tel|e-?mail|city|zip|street)/i],
    // A party's lawyer isn't the party: "Plaintiff's attorney" is left for the person
    ["", /(plaintiff|defendant|petitioner|respondent)'?s?[ _-]*(attorney|counsel|lawyer)/i],
    ["opposingName", /(opposing|adverse|other[ _-]?(side|party))/i],
    ["caseNumber", /(case|docket|civil[ _-]?action|file|cause|index)[ _.-]*(no|num|number|#)|^case$|caseno|civil[ _-]?action[ _-]?file/i],
    ["serveOnAddress", /serve[ _-]?on.*addr|served.*addr/i],
    ["serveOnName", /serve[ _-]?on|person[ _-]?served|served[ _-]?name/i],
    ["barNumber", /bar[ _.-]*(no|num|number|#|id)|state[ _-]?bar/i],
    ["firm", /firm/i],
    ["filerEmail", /e-?mail/i],
    ["filerPhone", /phone|telephone|tel[ _.-]*no|^tel$/i],
    ["filerCityStateZip", /city.*state.*zip|city.*zip/i],
    ["filerZip", /\bzip|postal/i],
    ["filerCity", /\bcity\b|^city/i],
    ["judge", /judge|magistrate|hon(orable)?\b/i],
    ["county", /county|parish|borough/i],
    ["court", /court[ _-]?(name)?$|name[ _-]?of[ _-]?court|^court/i],
    ["plaintiff", /plaintiff|petitioner|claimant|movant|applicant/i],
    ["defendant", /defendant|respondent|appellee/i],
    ["filerAddress", /address|street|mailing/i],
    ["filerState", /^(your[ _-]?)?state$|[ _.-]state$/i],
    // Only a plain "Date" / "Date signed" field gets today's date; "Hearing date" and the like are left for the person
    ["date", /^(date|dated|date[ _-]?signed|signed[ _-]?date|signature[ _-]?date|today'?s?[ _-]?date)$/i],
    ["filerName", /(your|filer|party|attorney|signer|print(ed)?)[ _-]?name|^name$|name[ _-]?of[ _-]?(party|filer|person)/i]
  ];

  /** The last part of a field's name that means something ("topmostSubform[0].Page1[0].CaseNumber[0]" → "CaseNumber") */
  function shortName(name) {
    const parts = str(name).split(".").map(p => p.replace(/\[\d+\]$/, "")).filter(Boolean);
    return parts[parts.length - 1] || str(name);
  }

  /** The case value a field holds, by its name (and its tooltip, if the PDF has one), or "" when none fits */
  function guessKey(field) {
    const name = typeof field === "string" ? field : (field && field.name);
    const tip = typeof field === "object" && field ? str(field.tooltip) : "";
    const words = [shortName(name), tip].filter(Boolean)
      .map(s => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " "));
    for (const text of words) for (const [key, re] of RULES) if (re.test(text)) return key; // "" for a leave-blank rule
    return "";
  }

  const STATES = { alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
    delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN",
    iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI",
    minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
    "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK",
    oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX",
    utah: "UT", vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY" };

  const ABBRS = new Set(Object.values(STATES));
  /** "123 Main St\nAtlanta, GA 30303", "123 Main St, Atlanta, GA 30303" or "…Atlanta, Georgia 30303" → { street, city, state, zip } */
  function splitAddress(address) {
    const lines = str(address).split(/\n|;/).map(s => s.trim()).filter(Boolean);
    const out = { street: str(address).trim(), city: "", state: "", zip: "" };
    const last = lines[lines.length - 1] || "";
    // "<city>[,] <state> <zip>": the state is the last one to three words before the ZIP code ("West Virginia" before "Virginia")
    let m = null, st = "";
    const zm = last.match(/^(.*?)[\s,]+(\d{5}(?:-\d{4})?)$/);
    if (zm) {
      const words = zm[1].replace(/\.$/, "").split(/\s+/);
      for (let k = Math.min(3, words.length); k >= 1 && !st; k--) {
        const cand = words.slice(-k).join(" ").replace(/[.,]/g, "").trim();
        const code = /^[A-Za-z]{2}$/.test(cand) && ABBRS.has(cand.toUpperCase()) ? cand.toUpperCase() : STATES[cand.toLowerCase()];
        if (code) { st = code; m = [null, words.slice(0, -k).join(" "), code, zm[2]]; }
      }
    }
    if (m && st) {
      let city = m[1].replace(/,$/, "").trim(), street = lines.slice(0, -1).join(", ");
      // All on one line: the street is everything before the city's comma
      if (!street && city.includes(",")) { const at = city.lastIndexOf(","); street = city.slice(0, at).trim(); city = city.slice(at + 1).trim(); }
      out.city = city;
      out.state = st;
      out.zip = m[3];
      out.street = street || out.street;
    }
    return out;
  }

  /** Every value the case can put in a form */
  function caseValues(caseData, { today = new Date() } = {}) {
    const info = (caseData && caseData.caseInfo) || {};
    const j = Jurisdictions && Jurisdictions.forInfo ? Jurisdictions.forInfo(info) : null;
    const weAreDefendant = !!caseData && str(caseData.partyRole).toUpperCase() === "DEFENDANT";
    const party = weAreDefendant ? info.defendant : info.plaintiff;
    const self = info.filingParty === "SELF" || !str(info.counselName).trim();
    const addr = splitAddress(info.filerAddress);
    const d = today instanceof Date ? today : new Date(today);
    const court = j && Jurisdictions.headerLines
      ? Jurisdictions.headerLines(j, { courtType: info.courtType, county: info.county, district: info.courtDistrict }).join(", ")
      : "";
    return {
      plaintiff: str(info.plaintiff), defendant: str(info.defendant), caseNumber: str(info.caseNumber),
      court, county: str(info.county), state: j ? str(j.name) : "", judge: str(info.judge),
      date: isNaN(d) ? "" : `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`,
      filerName: str(self ? party : info.counselName), filerAddress: addr.street, filerCity: addr.city,
      filerState: addr.state, filerZip: addr.zip,
      filerCityStateZip: addr.city ? `${addr.city}, ${addr.state} ${addr.zip}` : "", filerPhone: str(info.filerPhone), filerEmail: str(info.filerEmail),
      barNumber: self ? "" : str(info.counselBarNumber), firm: self ? "" : str(info.counselFirm),
      opposingName: str(weAreDefendant ? info.plaintiff : info.defendant),
      serveOnName: str(info.serveOnName), serveOnAddress: str(info.serveOnAddress)
    };
  }

  const TEXT_TYPES = ["text", "dropdown", "optionlist"];

  /**
   * What goes in each field: { name, type, options, key, label, value, from } where `from` is "saved" (typed in
   * before), "case" (filled from the case) or "" (left for the person). Check boxes and radio buttons are never
   * ticked on a guess: only a saved value sets them.
   */
  function plan(fields, caseData, saved = {}, opts = {}) {
    const values = caseValues(caseData, opts);
    return (fields || []).map(f => {
      const key = TEXT_TYPES.includes(f.type) ? guessKey(f) : "";
      const row = { name: f.name, type: f.type, options: f.options || [], key, label: key ? KEYS[key] : "", value: "", from: "" };
      if (Object.prototype.hasOwnProperty.call(saved || {}, f.name)) { row.value = saved[f.name]; row.from = "saved"; }
      else if (key && values[key]) {
        let v = values[key];
        if (f.type !== "text" && row.options.length && !row.options.includes(v)) v = "";
        if (v && f.maxLength && v.length > f.maxLength) v = v.slice(0, f.maxLength);
        if (v) { row.value = v; row.from = "case"; }
      }
      return row;
    });
  }

  /** The values to send to the filler: every row with a value (check boxes as true/false) */
  function valuesOf(rows) {
    const out = {};
    rows.forEach(r => {
      if (r.type === "checkbox") { if (r.value === true || r.value === "true") out[r.name] = true; else if (r.from === "saved") out[r.name] = false; }
      else if (str(r.value) !== "") out[r.name] = str(r.value);
    });
    return out;
  }

  const list = caseData => (caseData.courtForms = Array.isArray(caseData.courtForms) ? caseData.courtForms : []);

  /** Finds a form by id, or by its title (case-insensitive, whole or start) */
  function find(caseData, ref) {
    const forms = list(caseData);
    const r = str(ref).trim().toLowerCase();
    return forms.find(f => f.id === ref) || forms.find(f => f.title.toLowerCase() === r)
      || (r ? forms.find(f => f.title.toLowerCase().includes(r)) : null) || null;
  }

  /** Adds a form record. `original` is the stored blank PDF ({ id, sha256, name, size }). */
  function add(caseData, { title, sourceUrl = "", downloadedAt = "", original, fields = [], state = "" }) {
    if (!original || !original.id) throw new Error("The form's PDF wasn't stored.");
    const forms = list(caseData);
    const id = "form-" + (forms.reduce((n, f) => Math.max(n, Number(str(f.id).replace(/\D/g, "")) || 0), 0) + 1);
    const form = {
      id, title: str(title).trim() || str(original.name).replace(/\.pdf$/i, "") || "Court form",
      sourceUrl: str(sourceUrl).trim(), downloadedAt: str(downloadedAt) || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
      state: str(state), original: { id: original.id, sha256: original.sha256 || "", name: original.name || "", size: original.size || 0 },
      fields: fields.map(f => ({ name: f.name, type: f.type, options: f.options || [], maxLength: f.maxLength || 0, tooltip: f.tooltip || "" })),
      values: {}, check: null
    };
    forms.push(form);
    return form;
  }

  /** Saves typed values (the draft). Values equal to what the case would fill in are not kept, so the form follows the case. */
  function saveValues(caseData, form, values, opts = {}) {
    const fromCase = {};
    plan(form.fields, caseData, {}, opts).forEach(r => { if (r.from === "case") fromCase[r.name] = r.value; });
    const kept = {};
    Object.entries(values || {}).forEach(([name, v]) => {
      if (!form.fields.some(f => f.name === name)) return;
      if (fromCase[name] !== undefined && str(fromCase[name]) === str(v)) return;
      kept[name] = typeof v === "boolean" ? v : str(v);
    });
    form.values = kept;
    form.updatedAt = new Date().toISOString();
    return form;
  }

  /** Records the result of checking the form's link for a newer version */
  function recordCheck(form, { sha256, checkedAt = new Date().toISOString(), error = "" }) {
    form.check = error ? { checkedAt, error } : { checkedAt, sha256, changed: !!sha256 && sha256 !== form.original.sha256 };
    return form.check;
  }

  /** "Newer version published" when the last check found a different file at the form's link */
  const outdated = form => !!(form && form.check && form.check.changed);

  /** Fields the person still has to fill in (text fields with no value) */
  const unfilled = rows => rows.filter(r => TEXT_TYPES.includes(r.type) && str(r.value) === "");

  return { KEYS, RULES, shortName, guessKey, splitAddress, caseValues, plan, valuesOf, find, add, saveValues, recordCheck, outdated, unfilled, list };
});
