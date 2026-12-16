// Witness logistics (issue #555): who is coming to trial, how (on their own or by subpoena), when they are called and
// for how long, what they bring, and whether they have confirmed. Builds the trial-day call sheet, a plain letter to
// each friendly witness, and reminders for the deadline list.
//
//   caseData.witnessPlan = { trialOn, courthouse, reportTime, witnesses: { [personId]: { attendance, subpoenaId,
//                            contact, availability, day, order, minutes, bring: [text], needs, confirmedOn, letterOn } } }
//
// Pure logic with no DOM code, shared by the browser (window.WitnessLogistics) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WitnessLogistics = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const people = () => (isNode ? require("./people") : self.People);
  const subpoenas = () => (isNode ? require("./subpoenas") : self.Subpoenas);
  const iso = v => (isNode ? require("./date-input") : self.DateInput).iso(v);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clip = (v, n) => str(v).trim().slice(0, n);

  const ATTENDANCE = { voluntary: "Coming on their own", subpoena: "Needs a subpoena", unsure: "Not decided" };
  const ROLES = ["Witness", "Expert"];
  const CONFIRM_DAYS = 7;          // ask each witness to confirm a week before
  const SUBPOENA_LEAD_DAYS = 14;   // aim to serve a trial subpoena at least two weeks ahead (courts set their own rules)

  function plan(caseData) {
    const p = caseData.witnessPlan && typeof caseData.witnessPlan === "object" ? caseData.witnessPlan : (caseData.witnessPlan = {});
    if (!p.witnesses || typeof p.witnesses !== "object") p.witnesses = {};
    return p;
  }
  /** Read-only view: never adds witnessPlan to the case */
  const read = caseData => {
    const p = caseData.witnessPlan || {};
    return { trialOn: p.trialOn || "", courthouse: p.courthouse || "", reportTime: p.reportTime || "09:00", witnesses: p.witnesses || {} };
  };

  const addDays = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const longDate = d => { if (!d) return ""; const t = new Date(`${d}T12:00:00Z`); return isNaN(t) ? d : t.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }); };
  const clock = t => { if (!/^\d\d:\d\d/.test(str(t))) return ""; let h = Number(t.slice(0, 2)); const m = t.slice(3, 5); const ap = h >= 12 ? "p.m." : "a.m."; h = h % 12 || 12; return `${h}:${m} ${ap}`; };
  const addMinutes = (t, n) => { const [h, m] = str(t || "09:00").split(":").map(Number); const total = (h || 0) * 60 + (m || 0) + n; return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`; };

  /** One person, found by id or name */
  function personOf(caseData, who) {
    const key = str(who).trim().toLowerCase();
    if (!key) return null;
    return people().kept(caseData).find(p => p.id === who || [p.name, ...(p.aliases || [])].some(n => str(n).toLowerCase() === key)) || null;
  }

  /** Each witness and expert from People, merged with their plan */
  function rows(caseData) {
    const r = read(caseData);
    return people().kept(caseData).filter(p => ROLES.includes(p.role) || r.witnesses[p.id]).map(p => {
      const w = r.witnesses[p.id] || {};
      return {
        id: p.id, name: p.name, role: p.role,
        attendance: ATTENDANCE[w.attendance] ? w.attendance : "unsure",
        subpoenaId: str(w.subpoenaId), contact: str(w.contact || p.contact), availability: str(w.availability),
        day: str(w.day || ""), order: Number(w.order) || 0, minutes: Number(w.minutes) || 0,
        bring: Array.isArray(w.bring) ? w.bring : [], needs: str(w.needs), confirmedOn: str(w.confirmedOn), letterOn: str(w.letterOn)
      };
    });
  }

  /** Sets the plan for one witness: { row } or { error } */
  function set(caseData, who, fields = {}) {
    const p = personOf(caseData, who);
    if (!p) return { error: `No one named ${who} in People. Add them there first.` };
    const all = plan(caseData);
    const w = { ...(all.witnesses[p.id] || {}) };
    const f = fields;
    if (f.attendance !== undefined) w.attendance = ATTENDANCE[f.attendance] ? f.attendance : "unsure";
    if (f.subpoenaId !== undefined) w.subpoenaId = clip(f.subpoenaId, 20);
    if (f.contact !== undefined) w.contact = clip(f.contact, 300);
    if (f.availability !== undefined) w.availability = clip(f.availability, 300);
    if (f.day !== undefined) w.day = iso(f.day);
    if (f.order !== undefined) w.order = Math.max(0, Math.round(Number(f.order) || 0));
    if (f.minutes !== undefined) w.minutes = Math.max(0, Math.min(600, Math.round(Number(f.minutes) || 0)));
    if (f.bring !== undefined) w.bring = (Array.isArray(f.bring) ? f.bring : str(f.bring).split(/\n+|;\s*/)).map(t => clip(t, 200)).filter(Boolean).slice(0, 30);
    if (f.needs !== undefined) w.needs = clip(f.needs, 400);
    if (f.confirmedOn !== undefined) w.confirmedOn = f.confirmedOn ? iso(f.confirmedOn) : "";
    if (f.letterOn !== undefined) w.letterOn = f.letterOn ? iso(f.letterOn) : "";
    all.witnesses[p.id] = w;
    return { row: rows(caseData).find(r => r.id === p.id) };
  }

  /** Sets the trial date, courthouse and the time witnesses should arrive */
  function setTrial(caseData, { trialOn, courthouse, reportTime } = {}) {
    const p = plan(caseData);
    if (trialOn !== undefined) p.trialOn = iso(trialOn);
    if (courthouse !== undefined) p.courthouse = clip(courthouse, 400);
    if (reportTime !== undefined) p.reportTime = /^\d\d:\d\d$/.test(str(reportTime)) ? reportTime : "09:00";
    return read(caseData);
  }

  /** What still needs doing for a witness, as short flags */
  function flags(caseData, row, today = "") {
    const out = [];
    const day = row.day || read(caseData).trialOn;
    if (!row.confirmedOn) out.push({ key: "unconfirmed", text: "Not confirmed" });
    if (row.attendance === "unsure") out.push({ key: "attendance", text: "Coming on their own, or need a subpoena?" });
    if (row.attendance === "subpoena") {
      const s = row.subpoenaId && subpoenas() ? subpoenas().find(caseData, row.subpoenaId) : null;
      if (!s) out.push({ key: "subpoena", text: "No subpoena yet" });
      else if (!s.serviceId) out.push({ key: "subpoena-unserved", text: `Subpoena ${s.id} not served` });
    }
    if (!day) out.push({ key: "day", text: "No day set" });
    if (!row.contact) out.push({ key: "contact", text: "No contact details" });
    if (today && day && day < today) return out.filter(f => f.key !== "unconfirmed");
    return out;
  }

  /** The trial-day call sheet: witnesses by day, in calling order, with estimated times and flags */
  function callSheet(caseData, { today = "" } = {}) {
    const r = read(caseData);
    const list = rows(caseData).map(w => ({ ...w, day: w.day || r.trialOn, flags: flags(caseData, w, today) }));
    const days = [...new Set(list.map(w => w.day || ""))].sort((a, b) => (!a ? 1 : !b ? -1 : a < b ? -1 : 1));
    return days.map(day => {
      let at = r.reportTime;
      const ws = list.filter(w => (w.day || "") === day)
        .sort((a, b) => (a.order || 999) - (b.order || 999) || a.name.localeCompare(b.name))
        .map(w => { const start = at; at = addMinutes(at, w.minutes || 30); return { ...w, start, end: at }; });
      return { day, witnesses: ws, unconfirmed: ws.filter(w => w.flags.some(f => f.key === "unconfirmed")).length };
    });
  }

  function callSheetText(caseData, opts) {
    const r = read(caseData);
    const lines = [`WITNESS CALL SHEET${r.courthouse ? ` (${r.courthouse})` : ""}`];
    callSheet(caseData, opts).forEach(d => {
      lines.push("", d.day ? longDate(d.day) : "Day not set");
      d.witnesses.forEach((w, i) => {
        lines.push(`${i + 1}. ${w.name} (${w.role.toLowerCase()}), about ${clock(w.start)} for ${w.minutes || 30} min. ${ATTENDANCE[w.attendance]}.${w.contact ? ` Contact: ${w.contact}.` : ""}`);
        if (w.bring.length) lines.push(`   Brings: ${w.bring.join("; ")}`);
        if (w.needs) lines.push(`   Needs: ${w.needs}`);
        if (w.flags.length) lines.push(`   ! ${w.flags.map(f => f.text).join("; ")}`);
      });
    });
    return lines.join("\n");
  }

  /** A plain letter to a witness: when and where, what to wear and bring, what to expect. No coaching. */
  function letterHtml(caseData, who, { sender = "", senderContact = "" } = {}) {
    const p = personOf(caseData, who);
    if (!p) return "";
    const r = read(caseData);
    const w = rows(caseData).find(x => x.id === p.id);
    const day = w.day || r.trialOn;
    const info = caseData.caseInfo || {};
    const caseName = [info.plaintiff, info.defendant].filter(Boolean).join(" v. ");
    const slot = t => `<span class="wl-slot">[${esc(t)}]</span>`;
    return `<p>Dear ${esc(p.name)},</p>
      <p>Thank you for agreeing to be a witness in ${caseName ? `<em>${esc(caseName)}</em>` : "my case"}${info.caseNumber ? `, Case No. ${esc(info.caseNumber)}` : ""}${info.court ? `, in the ${esc(info.court)}` : ""}. Here is what you need to know.</p>
      <p><strong>When:</strong> ${day ? esc(longDate(day)) : slot("date")}. Please arrive by ${esc(clock(w.start || r.reportTime) || clock(r.reportTime))}${w.minutes ? `; I expect you'll be needed for about ${w.minutes} minutes, but court schedules change, so please plan for most of the day` : "; court schedules change, so please plan for most of the day"}.</p>
      <p><strong>Where:</strong> ${r.courthouse ? esc(r.courthouse) : slot("courthouse address")}. Allow time for parking and the security line. Phones may have to be turned off in the courtroom.</p>
      <p><strong>What to wear:</strong> clean, neat clothes, as you would for a job interview or a place of worship.</p>
      <p><strong>What to bring:</strong> a photo ID${w.bring.length ? `, and: ${w.bring.map(esc).join("; ")}` : ""}.</p>
      ${w.needs ? `<p><strong>Your request:</strong> ${esc(w.needs)}. I am asking the court about it and will let you know.</p>` : ""}
      <p><strong>What to expect:</strong> you'll take an oath, then answer questions from me and then from the other side. Listen to each question, take your time, and answer only what is asked. Tell the truth. It's fine to say "I don't know" or "I don't remember" if that is the truth, and to ask for a question to be repeated. Don't guess. You may not talk about your testimony with other witnesses while the trial is going on.</p>
      <p>Please let me know by ${day ? esc(longDate(addDays(day, -CONFIRM_DAYS))) : slot("date")} that you can come${w.attendance === "subpoena" ? ". Because you'll receive a subpoena, you are required to attend; please tell me right away if there is a problem with the date" : ""}.</p>
      <p>Thank you,<br>${sender ? esc(sender) : slot("your name")}${senderContact ? `<br>${esc(senderContact)}` : ""}</p>`;
  }

  /** Reminders for the deadline list: confirm each witness a week ahead; serve trial subpoenas two weeks ahead */
  function deadlineEntries(caseData) {
    const r = read(caseData);
    const out = [];
    rows(caseData).forEach(w => {
      const day = w.day || r.trialOn;
      if (!day) return;
      const slug = w.id.replace(/[^a-z0-9]+/gi, "-");
      out.push({ id: `witness-confirm-${slug}`, type: "witness", kind: "Confirm a witness", title: `Confirm ${w.name} will be at trial`,
        due: addDays(day, -CONFIRM_DAYS), rule: "", count: CONFIRM_DAYS, done: !!w.confirmedOn,
        steps: ["Call or write to them with the date, time and place, and note when they confirm in Witness logistics."] });
      if (w.attendance === "subpoena") {
        const s = w.subpoenaId && subpoenas() ? subpoenas().find(caseData, w.subpoenaId) : null;
        out.push({ id: `witness-subpoena-${slug}`, type: "witness", kind: "Serve a trial subpoena", title: `Serve a trial subpoena on ${w.name}`,
          due: addDays(day, -SUBPOENA_LEAD_DAYS), rule: "", count: SUBPOENA_LEAD_DAYS, done: !!(s && s.serviceId),
          steps: ["Draft it in Subpoenas and have it served. Your court's rules set how far ahead, the witness fee and mileage; check them, as this reminder is only a suggested lead time."] });
      }
    });
    return out;
  }

  return { ATTENDANCE, CONFIRM_DAYS, SUBPOENA_LEAD_DAYS, read, rows, set, setTrial, flags, callSheet, callSheetText, letterHtml, deadlineEntries, personOf };
});
