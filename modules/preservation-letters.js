// Preservation letters (#500): ask the other side, an insurer or a third party (a store, a phone company, an employer)
// to keep evidence before it is deleted or recorded over. The kinds of evidence to keep come from the chronology
// (cameras, messages, emails, vehicle data, posts, business records, locations); each letter lists what to keep, the
// dates it covers and asks for a written reply. Sending a letter is logged in Correspondence.
//
//   caseData.preservationLetters = [{ id: "PL1", recipient, role, address, items: [text], dateFrom, dateTo,
//     sentOn, method, replyOn, reply }]
//
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PreservationLetters = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Corr = () => (isNode ? require("./correspondence") : self.Correspondence);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  // "Oct 12, 2025" parses as local midnight: read the local date back, since toISOString() would give the day
  // before for anyone east of UTC
  const isoOf = v => { const s = str(v); if (ISO.test(s)) return s; const d = new Date(s); return s && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : ""; };
  const pretty = d => (ISO.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

  const ROLES = { party: "The other party", insurer: "An insurance company", third: "Someone else who has records" };
  const METHODS = ["Certified mail", "Email", "Letter", "Hand delivery"];
  const CATEGORIES = [
    { id: "video", label: "Video and camera footage", re: /\b(camera|cameras|cctv|surveillance|video|footage|dash ?cam|body ?cam|ring doorbell)\b/i,
      items: ["Surveillance and security camera footage, in its original format with its time stamps", "Logs showing when footage was viewed, copied, exported or deleted"] },
    { id: "messages", label: "Texts, calls and messages", re: /\b(text(ed|s)?|message[sd]?|sms|imessage|whatsapp|call(ed|s)?|voicemail|phone)\b/i,
      items: ["Text messages, iMessages and app messages, with their attachments and dates", "Call logs and voicemails", "The phones and accounts these are stored on, and their backups"] },
    { id: "email", label: "Emails", re: /\b(e-?mail(ed|s)?|inbox|outlook|gmail)\b/i,
      items: ["Emails, with attachments and their header information, including deleted items still recoverable", "Email accounts, server copies and archives"] },
    { id: "vehicle", label: "Vehicle data", re: /\b(car|truck|vehicle|crash|collision|accident|driver|driving|wreck)\b/i,
      items: ["The vehicle itself, unrepaired, until it can be inspected", "Event data recorder (black box) and telematics data", "Dash camera footage, GPS and fleet tracking records", "Driver logs, maintenance and inspection records"] },
    { id: "social", label: "Social media posts", re: /\b(facebook|instagram|tiktok|twitter|snapchat|linkedin|youtube|post(ed|s)?|social media)\b/i,
      items: ["Social media posts, comments, messages and photos, including ones since hidden or deleted", "Account activity and download-your-information archives"] },
    { id: "business", label: "Business records", re: /\b(invoice|contract|agreement|receipt|payroll|timesheet|schedule|policy|incident report|account|billing|lease|work order)\b/i,
      items: ["Contracts, invoices, receipts and account statements", "Incident reports, work orders, schedules and time records", "Policies and procedures in effect at the time"] },
    { id: "location", label: "Location records", re: /\b(gps|location|tracking|tracked|uber|lyft|map|toll)\b/i,
      items: ["GPS, location history and tracking data", "Toll, ride-share and access-card records"] }
  ];
  const ALWAYS = ["Documents, notes, photographs and recordings about the events in this matter, in paper or electronic form"];

  const list = caseData => (Array.isArray(caseData.preservationLetters) ? caseData.preservationLetters : (caseData.preservationLetters = []));
  const find = (caseData, id) => list(caseData).find(l => str(l.id).toLowerCase() === str(id).toLowerCase()) || null;
  const lines = v => (Array.isArray(v) ? v : str(v).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "")).filter(Boolean).slice(0, 40);
  const timeline = caseData => (Array.isArray(caseData && caseData.timeline) ? caseData.timeline : []).filter(t => t && typeof t === "object");
  const textOf = t => `${str(t.event || t.description)} ${str(t.notes)}`;

  /** The kinds of evidence the chronology mentions, each with what to keep and the facts it came from. */
  function suggestions(caseData) {
    const out = [];
    CATEGORIES.forEach(c => {
      const facts = timeline(caseData).filter(t => c.re.test(textOf(t)));
      if (facts.length) out.push({ id: c.id, label: c.label, items: c.items.slice(), from: facts.slice(0, 3).map(t => str(t.event || t.description).slice(0, 90)) });
    });
    return out;
  }

  /** The chronology's first and last dates, so the letter covers the whole period. */
  function dateRange(caseData) {
    const ds = timeline(caseData).map(t => isoOf(t.date)).filter(Boolean).sort();
    return { dateFrom: ds[0] || "", dateTo: ds[ds.length - 1] || "" };
  }

  /** Items for a letter: what every letter asks for, plus the chosen categories. */
  function itemsFor(categoryIds) {
    const ids = new Set(categoryIds || []);
    return [...ALWAYS, ...CATEGORIES.filter(c => ids.has(c.id)).flatMap(c => c.items)];
  }

  function clean(f, old = {}) {
    const v = { ...old, ...f };
    return {
      recipient: str(v.recipient).slice(0, 200), role: ROLES[v.role] ? v.role : "party", address: str(v.address).slice(0, 400),
      items: lines(v.items), dateFrom: isoOf(v.dateFrom), dateTo: isoOf(v.dateTo),
      sentOn: isoOf(v.sentOn), method: METHODS.includes(v.method) ? v.method : (v.sentOn ? "Letter" : ""),
      replyOn: isoOf(v.replyOn), reply: str(v.reply).slice(0, 2000)
    };
  }

  function add(caseData, fields) {
    const c = clean(fields);
    if (!c.recipient) return { error: "Who is the letter to?" };
    if (!c.items.length) c.items = itemsFor([]);
    const n = list(caseData).reduce((m, l) => Math.max(m, Number(str(l.id).replace(/\D/g, "")) || 0), 0) + 1;
    const letter = { id: `PL${n}`, ...c };
    list(caseData).push(letter);
    return { letter };
  }

  function update(caseData, id, fields) {
    const l = find(caseData, id);
    if (!l) return { error: `No preservation letter ${id}.` };
    const c = clean(fields, l);
    if (!c.recipient) return { error: "Who is the letter to?" };
    Object.assign(l, c);
    return { letter: l };
  }

  function remove(caseData, id) {
    const before = list(caseData).length;
    caseData.preservationLetters = list(caseData).filter(l => str(l.id).toLowerCase() !== str(id).toLowerCase());
    return caseData.preservationLetters.length < before;
  }

  /** Mark a letter sent and log it in Correspondence (once). */
  function markSent(caseData, id, { date, method } = {}) {
    const l = find(caseData, id);
    if (!l) return { error: `No preservation letter ${id}.` };
    l.sentOn = isoOf(date) || l.sentOn;
    if (!l.sentOn) return { error: "When was it sent?" };
    l.method = METHODS.includes(method) ? method : (l.method || "Letter");
    const topic = `Preservation letter ${l.id}`;
    const C = Corr();
    if (C && !C.list(caseData).some(e => e.topic === topic)) {
      C.add(caseData, { date: l.sentOn, type: "sent", method: /mail|letter|hand/i.test(l.method) ? "Letter" : "Email", with: l.recipient, topic,
        summary: `Asked them to keep: ${l.items.slice(0, 4).join("; ")}${l.items.length > 4 ? "; …" : ""}` });
    }
    return { letter: l };
  }

  function status(l) {
    if (l.replyOn) return { state: "replied", text: `Replied ${l.replyOn}` };
    if (l.sentOn) return { state: "sent", text: `Sent ${l.sentOn}, no reply yet` };
    return { state: "draft", text: "Draft" };
  }

  /**
   * The letter. ctx: { from: [signer lines], caseName, caseNumber, today }.
   * Plain wording; asks, it doesn't threaten.
   */
  function letterHtml(caseData, letter, ctx = {}) {
    const l = letter;
    const period = l.dateFrom || l.dateTo ? ` from ${pretty(l.dateFrom) || "the start of these events"} through ${pretty(l.dateTo) || "the present"}` : "";
    const ref = [ctx.caseName, ctx.caseNumber ? `Case No. ${ctx.caseNumber}` : ""].filter(Boolean).join(", ");
    return `<div class="preservation-letter">
      <p>${esc(pretty(ctx.today) || ctx.today || "")}</p>
      <p>${esc(l.recipient)}${l.address ? `<br>${esc(l.address).replace(/\n/g, "<br>")}` : ""}</p>
      <p><strong>Re: Request to preserve evidence${ref ? ` — ${esc(ref)}` : ""}</strong></p>
      <p>I am writing to ask you to preserve evidence related to ${ref ? "this matter" : "a dispute I am involved in"}. Please keep the following${period}, and suspend any routine deletion, overwriting or recycling that would affect it:</p>
      <ol>${l.items.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
      <p>This includes paper and electronic copies wherever they are kept: computers, phones, servers, cloud accounts and backups. Please keep electronic items in their original form, with their dates and other information about them.</p>
      <p>Please confirm in writing, within 10 days of receiving this letter, that you have received it and will keep these items. If any of them has already been deleted or lost, please tell me what, and when.</p>
      <p>Thank you.</p>
      <p>${(ctx.from || []).map(esc).join("<br>")}</p>
    </div>`;
  }

  return { ROLES, METHODS, CATEGORIES, list, find, suggestions, dateRange, itemsFor, add, update, remove, markSent, status, letterHtml };
});
