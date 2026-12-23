// Remote depositions (#716). A deposition can be taken by phone or video if the parties agree in writing or the court
// orders it (Fed. R. Civ. P. 30(b)(4); O.C.G.A. § 9-11-30(b)(4)), which saves travel and a reporter's room. Records the
// terms (platform, how exhibits are shared, who may attend, where the officer is, recording), drafts the stipulation or,
// if the other side refuses, the motion, and keeps a checklist for the day. Pure logic shared with the tests; the
// window is open-remote-depo.js. A deposition can be linked to one in Take a deposition (caseData.depoNotices).
//   caseData.remoteDepos = [{ id, noticeId, deponent, date, time, timeZone, platform, exhibits, attendees, officer,
//                             recording, interpreter, agreement, askedOn, motionFiledOn, outcome, done: [key] }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RemoteDepo = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const days = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
  const isGA = law => str(law).toUpperCase() === "GA";

  const PLATFORMS = { zoom: "Zoom", teams: "Microsoft Teams", webex: "Webex", reporter: "The court reporter's platform", phone: "Telephone only", other: "Other" };
  const EXHIBITS = { share: "Shared on screen during the deposition", sent: "Sent ahead in a sealed envelope or file, opened on the record", both: "Sent ahead and shared on screen" };
  const OFFICER = { remote: "Remote, administering the oath by video", withWitness: "In the room with the witness" };
  const RECORDING = { steno: "Stenographic (court reporter) only", video: "Video recorded by the officer, plus stenographic", audio: "Audio recorded, plus stenographic" };
  const AGREEMENT = { "": "Not asked yet", asked: "Asked; waiting for an answer", agreed: "Agreed (stipulation)", refused: "Refused (motion needed)" };
  const OUTCOMES = { "": "Not decided yet", granted: "Granted", denied: "Denied" };
  /** The checklist for the day */
  const DAY = [
    { key: "link", text: "Everyone has the link and a call-in number; the platform was tested the day before." },
    { key: "exhibits", text: "Exhibits are pre-marked with numbers and either sent ahead or ready to share on screen." },
    { key: "reporter", text: "The court reporter confirmed they can hear everyone and will swear the witness by video." },
    { key: "room", text: "The witness is alone in the room, with no notes, phone or chat open unless everyone agreed on the record." },
    { key: "camera", text: "The witness's camera shows their face and hands for the whole deposition." },
    { key: "backup", text: "A backup plan if the connection drops: phone numbers, and going off the record until everyone is back." },
    { key: "timezone", text: "The start time is stated with its time zone, and breaks are agreed." },
    { key: "record", text: "On the record at the start: who is present and where, and the stipulation to proceed remotely." }
  ];

  const list = caseData => (Array.isArray(caseData && caseData.remoteDepos) ? caseData.remoteDepos : []);
  const find = (caseData, id) => list(caseData).find(d => d.id === id) || null;
  const notices = caseData => (Array.isArray(caseData && caseData.depoNotices) ? caseData.depoNotices : []);

  function clean(f, caseData) {
    const n = f.noticeId ? notices(caseData).find(x => x.id === f.noticeId) : null;
    return {
      noticeId: n ? n.id : "",
      deponent: str(f.deponent || (n && n.deponent)).slice(0, 200),
      date: iso(f.date || (n && n.date)), time: /^\d{1,2}:\d{2}/.test(str(f.time || (n && n.time))) ? str(f.time || n.time).slice(0, 5) : "",
      timeZone: str(f.timeZone).slice(0, 40),
      platform: PLATFORMS[f.platform] ? f.platform : "zoom", exhibits: EXHIBITS[f.exhibits] ? f.exhibits : "both",
      attendees: str(f.attendees).slice(0, 1000), officer: OFFICER[f.officer] ? f.officer : "remote",
      recording: RECORDING[f.recording] ? f.recording : (n && n.method === "video" ? "video" : n && n.method === "audio" ? "audio" : "steno"),
      interpreter: str(f.interpreter).slice(0, 100),
      agreement: AGREEMENT[f.agreement] != null ? f.agreement || "" : "", askedOn: iso(f.askedOn), motionFiledOn: iso(f.motionFiledOn),
      outcome: OUTCOMES[f.outcome] != null ? f.outcome || "" : "", done: (Array.isArray(f.done) ? f.done : []).filter(k => DAY.some(d => d.key === k))
    };
  }

  /** Adds a remote deposition (optionally from a deposition in Take a deposition); returns { depo } or { error } */
  function add(caseData, fields = {}) {
    const c = clean(fields, caseData);
    if (!c.deponent) return { error: "Name who is being deposed, or pick a deposition you noticed." };
    if (!Array.isArray(caseData.remoteDepos)) caseData.remoteDepos = [];
    const n = caseData.remoteDepos.reduce((m, x) => Math.max(m, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1;
    const depo = { id: `RD${n}`, ...c };
    caseData.remoteDepos.push(depo);
    return { depo };
  }
  function edit(caseData, id, fields = {}) {
    const d = find(caseData, id);
    if (!d) return { error: `No remote deposition ${id}.` };
    const c = clean({ ...d, ...fields }, caseData);
    if (!c.deponent) return { error: "Name who is being deposed." };
    Object.assign(d, c);
    return { depo: d };
  }
  function remove(caseData, id) {
    const all = list(caseData), i = all.findIndex(d => d.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }
  function toggleDone(caseData, id, key, on) {
    const d = find(caseData, id);
    if (!d) return null;
    return edit(caseData, id, { done: on ? [...d.done, key] : d.done.filter(k => k !== key) }).depo;
  }

  const rule = law => (isGA(law) ? "O.C.G.A. § 9-11-30(b)(4)" : "Fed. R. Civ. P. 30(b)(4)");

  function warnings(caseData, d, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    if (!d) return [];
    const out = [], n = d.noticeId ? notices(caseData).find(x => x.id === d.noticeId) : null, soon = d.date && days(today, d.date);
    if (!d.agreement) out.push(`A deposition by phone or video needs a written agreement of the parties or a court order (${rule(law)}). Ask the other side first; most agree.`);
    if (d.agreement === "asked" && d.askedOn && days(d.askedOn, today) >= 7) out.push("It's been a week since you asked. Follow up in writing; if they refuse or don't answer, you can file the motion.");
    if (d.agreement === "refused" && !d.motionFiledOn) out.push("They refused. File the motion, saying you asked them first and why remote makes sense (cost, distance, health, schedules)." + (isGA(law) ? "" : " Many local rules require a good-faith conference before a discovery motion."));
    if (d.agreement === "agreed" && !d.done.includes("record")) out.push("Get the agreement signed, and state it on the record at the start of the deposition.");
    if (d.agreement === "refused" && d.motionFiledOn && !d.outcome && d.date && soon != null && soon < 14) out.push("The motion isn't decided and the deposition is less than two weeks away. Ask to move the date, or the court for a quick ruling.");
    if (d.outcome === "denied") out.push("The court denied it: the deposition goes forward in person unless the parties agree otherwise.");
    if (d.officer === "remote") out.push(isGA(law) ? "Check that the court reporter may swear the witness by video in Georgia; reporters usually know the current rule." : "The deposition takes place where the witness answers (Rule 30(b)(4)). Check that the reporter may swear a witness in that state by video.");
    if (d.recording !== "steno" && n && n.method === "stenographic") out.push(`Your notice says stenographic only; to also ${d.recording === "video" ? "video" : "audio"} record it, the notice has to say so${isGA(law) ? "" : " (Rule 30(b)(3))"}. Re-serve it or get it in the stipulation.`);
    if (n && n.kind === "nonparty") out.push("A witness outside the case still has to be subpoenaed; the subpoena can say the deposition is by video.");
    if (d.exhibits !== "share" && d.date && soon != null && soon >= 0 && soon <= 3) out.push("Exhibits to be sent ahead should be on their way now, so they arrive before the deposition.");
    if (d.date && !d.timeZone) out.push("State the time zone with the start time, especially if people join from different states.");
    if (d.interpreter) out.push("Tell the reporter and the platform about the interpreter; it may need a separate audio channel or consecutive interpretation.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  const when = d => `${d.date ? esc(d.date) : "[date]"}${d.time ? ` at ${esc(d.time)}` : ""}${d.timeZone ? ` ${esc(d.timeZone)}` : ""}`;
  function terms(d) {
    return [
      `The deposition will be taken by remote means using ${esc(PLATFORMS[d.platform])}${d.platform === "phone" ? "" : ", with the witness on camera for its entire duration"}.`,
      `The officer before whom the deposition is taken will be ${d.officer === "remote" ? "located remotely and will administer the oath by audiovisual means" : "physically present with the witness"}, and the deposition will be recorded by ${esc(RECORDING[d.recording].toLowerCase())}.`,
      `Exhibits: ${esc(EXHIBITS[d.exhibits].toLowerCase())}${d.exhibits !== "share" ? "; exhibits sent ahead will be pre-marked and not opened until on the record" : ""}.`,
      `Attendance is limited to the witness, counsel or self-represented parties, the officer${d.interpreter ? `, an interpreter (${esc(d.interpreter)})` : ""}${d.attendees ? `, and ${esc(d.attendees)}` : ""}. Each participant will identify everyone present in their location.`,
      "The witness will not use notes, documents, or electronic communication during testimony except exhibits presented on the record, and no one will communicate privately with the witness while a question is pending.",
      "If the connection is lost, the deposition will pause off the record and resume when all participants have reconnected; time off the record will not count against the time allowed.",
      "Objections to the remote format are waived except as to technical failures that prevent a fair examination, and the transcript may be used as if taken in person."
    ];
  }
  function stipulationHtml(caseData, d, { law = "US" } = {}) {
    const out = [P(`The parties stipulate under ${rule(law)} that the deposition of ${esc(d.deponent)}, set for ${when(d)}, will be taken by remote means on the following terms:`)];
    terms(d).forEach((t, i) => out.push(P(`${i + 1}. ${t}`)));
    out.push(P("Signed by all parties below."));
    return out.join("");
  }
  function motionHtml(caseData, d, { law = "US", party = "Plaintiff" } = {}) {
    const out = [P(`${esc(party)} moves under ${rule(law)} for an order that the deposition of ${esc(d.deponent)}, set for ${when(d)}, be taken by remote means.`)];
    out.push(P(`1. ${esc(party)} asked the other side${d.askedOn ? ` on ${esc(d.askedOn)}` : ""} to agree to a remote deposition, and they ${d.agreement === "refused" ? "refused" : "have not agreed"}.`));
    out.push(P(`2. A remote deposition will avoid travel and the cost of a reporter's room, and modern platforms allow the witness to be seen and heard, exhibits to be shown, and the oath to be administered as fully as in person. [Add the specific reasons: distance, cost, health, schedules.]`));
    out.push(P(`3. ${esc(party)} proposes these terms, which protect the fairness of the examination:`));
    terms(d).forEach((t, i) => out.push(P(`(${String.fromCharCode(97 + i)}) ${t}`)));
    out.push(P(`For these reasons, ${esc(party)} asks the Court to order that the deposition proceed remotely on the terms above.`));
    return out.join("");
  }

  return { PLATFORMS, EXHIBITS, OFFICER, RECORDING, AGREEMENT, OUTCOMES, DAY, list, find, add, edit, remove, toggleDone, rule, warnings, stipulationHtml, motionHtml };
});
