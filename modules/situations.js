// Step-by-step help (situations): a walkthrough for a common situation, such as answering the other side's motion for
// a protective order with a motion to compel. Each step says in plain words what it is, whether the case already
// shows it done, and which button (or chat request) does it. General information about how the process usually goes,
// not legal advice: rules differ by court, and every step says to check them. Pure logic shared by the browser
// (window.Situations) and the tests.
//
//   Situations.list()                         -> [{ id, title, about }]
//   Situations.walk(id, caseData, { today })  -> { id, title, about, disclaimer, rules, steps: [{ id, title, what, done, note, due, actions, ask }] }
//   Situations.current(walk)                  -> the first step not done (or null)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Situations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  const optional = (name, file) => { try { return need(name, file) || null; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const DISCLAIMER = "This is general information about how this usually goes, not legal advice about your case. Rules and deadlines differ by court: check your court's rules (and its local rules), and talk to a lawyer or legal aid if you can.";

  const jurisdictionId = caseData => {
    const J = optional("Jurisdictions", "./jurisdictions");
    const j = J && J.forInfo ? J.forInfo((caseData && caseData.caseInfo) || {}) : null;
    return j ? { id: j.id, kind: j.kind, name: j.name } : { id: "", kind: "", name: "" };
  };
  const docsOf = caseData => {
    const CaseDocs = optional("CaseDocs", "./case-documents");
    return CaseDocs ? CaseDocs.entries(caseData).map(e => e.doc) : [];
  };
  const docText = d => [d.name, d.id, d.description, d.userDescription, ...(Array.isArray(d.tags) ? d.tags : [])].map(str).join(" ");
  const addDays = (iso, n) => {
    const d = new Date(`${iso}T12:00:00Z`);
    if (isNaN(d)) return "";
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const PROTECTIVE = /protective\s+order/i;

  // The rules a step mentions, by court. Only rules SuperSuit's law library already cites; the response time is a
  // reminder to check, not a computed deadline, except where the court's own rule is in the deadline engine.
  function rulesFor(caseData) {
    const j = jurisdictionId(caseData);
    const D = optional("Deficiencies", "./deficiencies");
    const r = D ? D.ruleFor(j.kind === "federal" ? "US" : j.id) : {};
    if (j.id === "GA") return { ...r, protective: "O.C.G.A. § 9-11-26(c)", responseDays: 30, responseRule: "Uniform Superior Court Rule 6.2" };
    if (j.kind === "federal" || j.id === "US") return { ...r, protective: "Fed. R. Civ. P. 26(c)", responseDays: 0, responseRule: "your district's local rules" };
    return { ...r, protective: "", responseDays: 0, responseRule: "" };
  }

  const SITUATIONS = {
    "protective-order-compel": {
      title: "They asked for a protective order, and I want the discovery",
      about: "The other side filed a motion asking the court to excuse them from producing some of what you asked for. This walks through answering that motion and asking the court to order them to produce it (a motion to compel).",
      steps(caseData, { today }) {
        const rules = rulesFor(caseData);
        const docs = docsOf(caseData);
        const theirMotion = docs.find(d => PROTECTIVE.test(docText(d)));
        const service = Array.isArray(caseData.service) ? caseData.service : [];
        const servedOnUs = service.find(s => s.direction === "on-us" && PROTECTIVE.test(`${s.paper} ${s.note}`));
        const D = optional("Deficiencies", "./deficiencies");
        const deficient = D ? D.deficient(caseData, { readOnly: true }) : [];
        const corr = Array.isArray(caseData.correspondence) ? caseData.correspondence : [];
        const conferred = corr.filter(e => e.type === "conference" || (e.type === "sent" && (e.requests || []).length));
        const drafts = Array.isArray(caseData.drafts) ? caseData.drafts : [];
        const hasDraft = re => drafts.some(d => re.test(str(d.title)));
        const motionDrafted = hasDraft(/protective order.*compel|compel/i);
        const filedServed = service.find(s => s.direction === "by-us" && /compel|protective/i.test(s.paper));
        const due = servedOnUs && rules.responseDays ? addDays(servedOnUs.on, rules.responseDays) : "";
        return [
          {
            id: "their-motion", title: "Add their motion to the case",
            what: "Upload their motion for a protective order (and any brief or affidavit with it) as a document, so the chat and the motion builder can read exactly what they're asking for and why.",
            done: !!theirMotion, note: theirMotion ? `Found: ${str(theirMotion.id || theirMotion.name)}` : "",
            actions: [{ label: "Add files", fn: "openDocumentPicker" }],
            ask: "Read their motion for a protective order and tell me in plain words what they want excused, which of my requests it covers, and the reasons they give."
          },
          {
            id: "deadline", title: "Find your deadline to respond to their motion",
            what: rules.responseDays
              ? `In this court a response to a motion is usually due ${rules.responseDays} days after you were served with it (${rules.responseRule}). Record the date you were served, and the deadline is counted for you. Check the rule and any order in your case that sets a different date.`
              : `The time to respond to a motion is set by ${rules.responseRule || "your court's rules"} and sometimes by an order in your case. Look it up, record when you were served, and add the date to your calendar.`,
            done: !!servedOnUs, note: servedOnUs ? `Served on you ${servedOnUs.on}${due ? `; response usually due by ${due} (check it)` : ""}` : "", due,
            actions: [{ label: "Record service", fn: "openServiceLog" }, { label: "Deadlines", fn: "openDeadlines" }],
            ask: "Record that I was served with their motion for a protective order (ask me the date and how), then tell me when a response is usually due here and which rule says so."
          },
          {
            id: "what-they-refuse", title: "Mark which of your requests they won't answer",
            what: "For each request their motion covers, mark how they answered (objection only, incomplete, no response). These are the requests your motion asks the court about.",
            done: deficient.length > 0, note: deficient.length ? `${deficient.length} request${deficient.length === 1 ? "" : "s"} marked` : "",
            actions: [{ label: "Discovery deficiencies", fn: "openDeficiencies" }],
            ask: "Go through my discovery requests that their protective order motion covers and rate their responses with rate_deficiency (objection only, incomplete, evasive or none). Show me the list before you change anything."
          },
          {
            id: "confer", title: "Try to work it out with them first",
            what: `Most courts expect you to confer with the other side in good faith before a discovery motion, and to say so in a certificate${rules.conference ? ` (${rules.conference})` : ""}. Send a letter or email listing what's missing and offering to talk, for example about a confidentiality agreement if their worry is privacy. Log every letter, email and call.`,
            done: conferred.length > 0, note: conferred.length ? `${conferred.length} letter${conferred.length === 1 ? "" : "s"} or conference${conferred.length === 1 ? "" : "s"} logged` : "",
            actions: [{ label: "Draft the letter", fn: "generateGoodFaithLetter" }, { label: "Correspondence log", fn: "openCorrespondence" }],
            ask: "Draft a short, polite good-faith letter to the other side about the requests their protective order motion covers: list each one, say why I need it, and offer to discuss a confidentiality agreement. Then remind me to log it once I send it."
          },
          {
            id: "draft", title: "Draft your response and motion to compel",
            what: `One document can answer their motion and ask the court to order production. It usually covers: what you asked for and why it matters to your claims, why their reasons don't justify withholding it${rules.protective ? ` (${rules.protective} lets a court limit discovery for good cause, and the side asking usually has to show it)` : ""}, any less drastic option (such as a confidentiality order), and exactly what you want ordered.`,
            done: motionDrafted, note: motionDrafted ? "A draft is in your documents" : "",
            actions: [{ label: "Motion builder", fn: "openMotionBuilder", arg: "protective" }],
            ask: "Draft my response to their motion for a protective order combined with a motion to compel, with draft_motion kind \"protective\". Focus on the requests rated deficient and the reasons their motion gives."
          },
          {
            id: "certificate", title: "Add the certificate of conference",
            what: "A short statement of when and how you tried to resolve it with them, built from your correspondence log.",
            done: hasDraft(/conference/i), note: hasDraft(/conference/i) ? "A certificate is in your documents" : "",
            actions: [{ label: "Make the certificate", fn: "makeConferenceCertificate" }],
            ask: "Using my correspondence log, tell me what my certificate of good-faith conference will say, and whether anything is missing (dates, how we conferred)."
          },
          {
            id: "exhibits", title: "Gather the papers the judge needs",
            what: "Usually: your requests, their written responses and objections, their motion, and your conference letters. Courts often want the disputed requests and answers quoted word for word (the motion builder does this in Exhibit A). Some courts also want a proposed order: check yours.",
            done: null, note: "",
            actions: [{ label: "All document templates", fn: "openDocumentPicker" }],
            ask: "List the documents in my case that I'd attach to the response and motion to compel (my requests, their responses and objections, their motion, the letters), and tell me which are missing."
          },
          {
            id: "file-serve", title: "File it and serve a copy on them",
            what: "File with the clerk (or the e-filing system), serve a copy on the other side, and keep proof of how and when. Many courts decide motions on the papers unless someone asks for a hearing: check how yours schedules one.",
            done: !!filedServed, note: filedServed ? `Served ${filedServed.on}` : "",
            actions: [{ label: "Service of papers", fn: "openServiceLog" }],
            ask: "Help me check the response and motion to compel before I file it: run the citation check, list any [bracketed] blanks left, and then record that I served it once I tell you the date and method."
          }
        ];
      }
    }
  };

  function list() {
    return Object.entries(SITUATIONS).map(([id, s]) => ({ id, title: s.title, about: s.about }));
  }

  function walk(id, caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const s = SITUATIONS[id];
    if (!s) return null;
    return { id, title: s.title, about: s.about, disclaimer: DISCLAIMER, rules: rulesFor(caseData || {}), steps: s.steps(caseData || {}, { today }) };
  }

  const current = w => (w ? w.steps.find(s => s.done === false) || null : null);

  return { DISCLAIMER, list, walk, current, rulesFor };
});
