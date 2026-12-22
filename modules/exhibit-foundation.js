// Exhibit foundations (issue #346): what the evidence rules ask for before an exhibit is admitted at a hearing or
// trial: who can authenticate it, the questions to ask that witness, the hearsay rule or exception its words rely
// on, and whether the original is needed. Built from what the case already knows (people, custody hashes,
// admissions). General information about what the rules ask for, never advice. Pure: shared with Node tests.
//
//   caseData.documents[i].foundation = { type, witness, hearsay, done: [stepId], notes }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitFoundation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const norm = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  // Rule citations: federal (Federal Rules of Evidence) and Georgia (whose 2013 evidence code follows the federal
  // numbering). Georgia's are marked unchecked until checked against the code's text. Elsewhere: the federal rule
  // as the model, with a note to find the court's own version.
  const FRE = { auth: "901(a)", knowledge: "901(b)(1)", handwriting: "901(b)(2)", distinctive: "901(b)(4)", voice: "901(b)(5)", process: "901(b)(9)",
    publicCert: "902(4)", businessCert: "902(11)", electronicCert: "902(13)", dataCert: "902(14)", hearsay: "801(c)", party: "801(d)(2)",
    presentSense: "803(1)", excited: "803(2)", stateOfMind: "803(3)", business: "803(6)", publicRecord: "803(8)", original: "1002", duplicate: "1003", summary: "1006" };
  const GA = { auth: "24-9-901(a)", knowledge: "24-9-901(b)(1)", handwriting: "24-9-901(b)(2)", distinctive: "24-9-901(b)(4)", voice: "24-9-901(b)(5)", process: "24-9-901(b)(9)",
    publicCert: "24-9-902(4)", businessCert: "24-9-902(11)", electronicCert: "", dataCert: "", hearsay: "24-8-801(c)", party: "24-8-801(d)(2)",
    presentSense: "24-8-803(1)", excited: "24-8-803(2)", stateOfMind: "24-8-803(3)", business: "24-8-803(6)", publicRecord: "24-8-803(8)", original: "24-10-1002", duplicate: "24-10-1003", summary: "24-10-1006" };

  function rules(caseData) {
    let j = null;
    try { const J = need("Jurisdictions", "./jurisdictions"); j = J.isSet(caseData) ? J.forCase(caseData) : null; } catch {}
    if (j && j.kind === "federal") return { id: "federal", checked: true, cite: k => FRE[k] ? `Fed. R. Evid. ${FRE[k]}` : "" };
    if (j && j.id === "GA") return { id: "GA", checked: false, cite: k => GA[k] ? `O.C.G.A. § ${GA[k]}` : (FRE[k] ? `[Georgia's rule like Fed. R. Evid. ${FRE[k]}; check the code]` : "") };
    return { id: "other", checked: false, cite: k => FRE[k] ? `[your court's version of Fed. R. Evid. ${FRE[k]}]` : "" };
  }

  // Exhibit types: who can authenticate, how, and the questions that lay it. {label}, {date}, {what} fill in.
  const TYPES = {
    photo: {
      label: "Photo or screenshot", statements: false, original: false,
      steps: [
        ["witness", "A witness with knowledge of what it shows (often the person who took it, but anyone who saw the scene can)", "knowledge"],
        ["accurate", "The witness says it fairly and accurately shows the scene as it was at the time", "knowledge"],
        ["unaltered", "It hasn't been edited (the file's hash and metadata help show this)", "process"]
      ],
      questions: ["I'm showing you what's been marked {label}. Do you recognize it?", "What is it?", "How do you recognize it?", "Were you there on {date}? / How do you know what that place looked like then?", "Does {label} fairly and accurately show {what} as it looked at that time?", "Has it been changed or edited in any way?"]
    },
    recording: {
      label: "Audio or video recording", statements: true, original: true,
      steps: [
        ["witness", "Someone who made the recording, or was there and heard or saw what it captured", "knowledge"],
        ["device", "The device was working and the recording is complete and unedited", "process"],
        ["voices", "Who is speaking: identified by someone who knows the voices", "voice"]
      ],
      questions: ["Do you recognize {label}?", "Who made this recording, and with what device?", "Was the device working properly?", "Have you listened to / watched the whole recording? Is it complete and unedited?", "Whose voices are on it? How do you know their voices?", "Does it accurately capture what happened on {date}?"]
    },
    messages: {
      label: "Text messages or chats", statements: true, original: false,
      steps: [
        ["witness", "The person who sent or received the messages", "knowledge"],
        ["sender", "Who sent them: their number or account, and content or details only they would know", "distinctive"],
        ["accurate", "The screenshots or export are complete and accurate (the export's hash helps)", "process"]
      ],
      questions: ["Do you recognize {label}?", "What is it?", "Whose phone number / account sent these messages? How do you know it's theirs?", "Have you communicated with that person at that number before?", "Is there anything in the messages that only that person would know?", "Are these all the messages from that conversation on those dates, without changes?"]
    },
    email: {
      label: "Email", statements: true, original: false,
      steps: [
        ["witness", "The sender or a recipient", "knowledge"],
        ["sender", "The email address belongs to the sender, and its content, replies or signature show it came from them", "distinctive"],
        ["accurate", "The printout or file is a true copy (the headers and hash help)", "process"]
      ],
      questions: ["Do you recognize {label}?", "Who sent it, and to whom?", "How do you know that email address is theirs?", "Did you reply, or did they refer to it later?", "Is {label} a true and accurate copy of the email as you received it?"]
    },
    web: {
      label: "Web page or social media post", statements: true, original: false,
      steps: [
        ["witness", "The person who saw and captured the page, or a certification of the capture", "knowledge"],
        ["capture", "When and from what address it was captured (the web capture's record and hashes)", "electronicCert"],
        ["account", "The account or page belongs to the person: their name, photos, details only they would post, or their admission", "distinctive"]
      ],
      questions: ["Do you recognize {label}?", "What is it, and where did you find it (web address)?", "When did you capture it, and how?", "Whose account is this? How do you know it's theirs?", "Does {label} accurately show the page as it appeared when you captured it?"]
    },
    business: {
      label: "Business record (bank statement, invoice, medical record)", statements: true, original: false,
      steps: [
        ["witness", "The business's records custodian or another qualified person, or their written certification served before trial", "businessCert"],
        ["regular", "Made at or near the time, by someone with knowledge, kept in the regular course of business, as a regular practice", "business"]
      ],
      questions: ["What is your job, and who do you work for?", "Are you familiar with how {business} makes and keeps its records?", "Was {label} made at or near the time of the events it records, by someone with knowledge of them?", "Is it kept in the course of {business}'s regularly conducted activity?", "Is making records like this a regular practice of that activity?", "Is {label} a true copy of that record?"]
    },
    public: {
      label: "Public or court record", statements: true, original: false,
      steps: [["certified", "A certified copy from the office that keeps it usually proves itself, without a witness", "publicCert"]],
      questions: ["(Usually none: offer the certified copy.) If not certified: Where did you get {label}? Is it a copy of a record kept by {office}?"]
    },
    signed: {
      label: "Signed document, letter or contract", statements: false, original: true,
      steps: [
        ["witness", "Someone who saw it signed, or knows the signer's handwriting or signature", "handwriting"],
        ["copy", "It's the original, or a copy nobody questions as genuine", "duplicate"]
      ],
      questions: ["Do you recognize {label}?", "What is it?", "Whose signature is this? How do you know their signature?", "Were you there when it was signed? / Did you receive it from them?", "Is this the original, or a true copy of it?"]
    },
    summary: {
      label: "Summary or chart of many records", statements: false, original: false,
      steps: [
        ["underlying", "The records it summarizes are too many to examine in court, and were made available to the other side", "summary"],
        ["witness", "The person who made the summary says it's accurate", "knowledge"]
      ],
      questions: ["What is {label}?", "Who prepared it, and from what records?", "Were those records given to the other side?", "Is the summary accurate and complete?"]
    },
    other: {
      label: "Other", statements: false, original: false,
      steps: [["witness", "A witness who can say it is what it's claimed to be", "auth"]],
      questions: ["Do you recognize {label}?", "What is it?", "How do you know?", "Is it in the same condition as when you first saw it?"]
    }
  };

  // When the exhibit's words are someone's statements offered for their truth: the usual ways in
  const HEARSAY = [
    { id: "party", label: "Statement of the other party (their own words used against them)", rule: "party", note: "Not hearsay when offered against the person who said it, or their agent or employee about their job." },
    { id: "notTruth", label: "Not offered for its truth", rule: "hearsay", note: "For example, to show notice, the effect on the listener, or the words of a contract (words with legal effect)." },
    { id: "business", label: "Business record", rule: "business", note: "Needs the custodian or a certification." },
    { id: "public", label: "Public record", rule: "publicRecord", note: "" },
    { id: "presentSense", label: "Said while seeing or hearing the event (present sense impression)", rule: "presentSense", note: "" },
    { id: "excited", label: "Said under the stress of a startling event (excited utterance)", rule: "excited", note: "" },
    { id: "stateOfMind", label: "The speaker's then-existing state of mind, feeling or plan", rule: "stateOfMind", note: "" },
    { id: "none", label: "No statements in it, or none offered for their truth", rule: "", note: "" }
  ];

  /** The type an exhibit most likely is, from what the app knows about it */
  function guessType(ex) {
    if (!ex) return "other";
    const f = ex.foundation && ex.foundation.type;
    if (f && TYPES[f]) return f;
    if (ex.messageImport) return "messages";
    if (ex.capture) return "web";
    if (ex.email || /\.(eml|msg)$/i.test(str(ex.sourceFile || ex.name))) return "email";
    const name = `${str(ex.sourceFile)} ${str(ex.name)} ${str(ex.userDescription)}`.toLowerCase();
    const first = (ex.pages || [])[0] || {};
    if (first.media || /\.(mp3|m4a|wav|ogg|mp4|mov|webm|avi)\b/i.test(name)) return "recording";
    // Whole words only: "Billy" isn't a bill, "context" isn't a text; a witness's statement isn't a business record
    if (/\b(witness|written|sworn|recorded|voluntary) statements?\b|\b(affidavit|declaration)s?\b/.test(name)) return "other";
    if (/\b(statements?|invoices?|estimates?|quotes?|receipts?|medical|bills?|billing|payroll|ledgers?|records? of)\b/.test(name)) return "business";
    if (/\b(certified|court records?|docket|police reports?|deeds?|recorded)\b/.test(name)) return "public";
    if (/\b(contracts?|agreements?|leases?|letters?|signed|promissory notes?)\b/.test(name)) return "signed";
    if (/\b(summary|summaries|charts?|spreadsheets?)\b/.test(name)) return "summary";
    if (/\b(texts?|sms|imessages?|whatsapp|messages?|chats?)\b/.test(name)) return "messages";
    if (first.imageBase64 || /\.(jpe?g|png|heic|heif|webp|gif|tiff?)\b/i.test(name)) return "photo";
    return "other";
  }

  /** Admitted facts (requests for admission) that say the exhibit is genuine: then no witness is needed for that */
  /** The admitted facts that say something is genuine, with their text made plain: found once for a whole report */
  function genuineFacts(caseData) {
    return (caseData.timeline || []).map((e, i) => ({ e, i })).filter(({ e }) => e && /admit/i.test(str(e.status)))
      .map(({ e, i }) => ({ e, i, t: ` ${norm(e.event)} ` }))
      .filter(({ t }) => /genuine|authentic|true (and )?(correct|accurate)|accurate copy|true copy/.test(t));
  }
  function admissions(caseData, ex, facts = genuineFacts(caseData)) {
    const label = norm(ex && ex.id), file = norm(ex && (ex.sourceFile || ex.name));
    return facts.filter(({ t }) => (label && t.includes(` ${label} `)) || (file && file.length > 4 && t.includes(file)))
      .map(({ e, i }) => ({ number: i + 1, text: str(e.event) }));
  }

  /** People who could lay the foundation: those the exhibit mentions, then the parties */
  function witnesses(caseData, ex) {
    let P = null; try { P = need("People", "./people"); } catch {}
    if (!P) return [];
    const label = str(ex && ex.id);
    const mentioned = P.kept(caseData).filter(p => {
      // Only this exhibit's pages: looking through the whole case for each exhibit took minutes on a large one
      try { return P.mentions(caseData, p, { exhibits: [ex] }).exhibits.some(x => x.label === label); } catch { return false; }
    });
    const rest = P.kept(caseData).filter(p => !mentioned.includes(p) && /Party|Witness|Expert/.test(p.role));
    return [...mentioned, ...rest].map(p => ({ id: p.id, name: p.name, role: p.role, mentioned: mentioned.includes(p) }));
  }

  /** Everything for one exhibit: { type, typeLabel, rules note, steps, questions, hearsay, original, admitted, gaps } */
  function build(caseData, ex, { genuine } = {}) {
    const R = rules(caseData);
    const saved = (ex && ex.foundation) || {};
    const type = guessType(ex);
    const T = TYPES[type];
    const label = str(ex && ex.id) || "the exhibit";
    const first = ((ex && ex.pages) || [])[0] || {};
    const fill = q => q.replace(/\{label\}/g, label).replace(/\{date\}/g, str(saved.date) || "[the date]")
      .replace(/\{what\}/g, str(ex && ex.userDescription).replace(/\.$/, "") || "[what it shows]")
      .replace(/\{business\}/g, "[the business]").replace(/\{office\}/g, "[the office]");
    const admitted = admissions(caseData, ex, genuine);
    const hashed = Boolean((first.original && first.original.sha256) || (ex && ex.capture) || (ex && ex.messageImport));
    const done = new Set(saved.done || []);
    const steps = T.steps.map(([id, text, rule]) => {
      const auto = (id === "unaltered" || id === "accurate" || id === "capture") && hashed ? "The case file has the file's SHA-256 hash from when it was added (see the custody report)."
        : admitted.length && id !== "regular" ? `Admitted: fact ${admitted[0].number} says it is genuine.` : "";
      return { id, text, rule: R.cite(rule), done: done.has(id) || Boolean(admitted.length && id === "witness"), helps: auto };
    });
    const people = witnesses(caseData, ex);
    const witness = people.find(p => p.id === saved.witness) || null;
    const hearsay = T.statements ? HEARSAY.map(h => ({ ...h, rule: h.rule ? R.cite(h.rule) : "", chosen: saved.hearsay === h.id })) : [];
    const gaps = [];
    if (!witness && !admitted.length && type !== "public") gaps.push(people.length ? "No witness chosen to authenticate it." : "No one in People who could authenticate it.");
    if (T.statements && !saved.hearsay) gaps.push("Its words may be hearsay: choose how they come in.");
    if (T.original && !hashed) gaps.push("Keep the original file (or the signed original) for trial.");
    return {
      type, typeLabel: T.label, rulesNote: R.checked ? "" : (R.id === "GA" ? "Georgia citations are unchecked: check them against the Georgia Evidence Code (O.C.G.A. Title 24) before relying on them." : "Citations are to the Federal Rules of Evidence as a model; find your court's own rule numbers."),
      jurisdiction: R.id, authRule: R.cite("auth"), steps, witnesses: people, witness, questions: T.questions.map(fill),
      hearsay, hearsayRule: T.statements ? R.cite("hearsay") : "", original: T.original ? `${R.cite("original")}; a duplicate usually works under ${R.cite("duplicate")} unless its genuineness is questioned` : "",
      admitted, hashed, gaps, notes: str(saved.notes)
    };
  }

  /** Saves the person's choices on the exhibit */
  function set(ex, fields = {}) {
    const f = ex.foundation = { ...(ex.foundation || {}) };
    if ("type" in fields) { if (!TYPES[fields.type]) throw new Error(`Unknown type: ${fields.type}`); f.type = fields.type; }
    if ("witness" in fields) f.witness = str(fields.witness);
    if ("hearsay" in fields) { if (fields.hearsay && !HEARSAY.some(h => h.id === fields.hearsay)) throw new Error(`Unknown hearsay choice: ${fields.hearsay}`); f.hearsay = str(fields.hearsay); }
    if ("date" in fields) f.date = str(fields.date).slice(0, 40);
    if ("notes" in fields) f.notes = str(fields.notes).slice(0, 2000);
    if (Array.isArray(fields.done)) f.done = fields.done.filter(Boolean).map(String);
    return f;
  }

  /** Every exhibit's gaps, for the list view and the agent */
  function report(caseData) {
    const D = need("CaseDocs", "./case-documents");
    const genuine = genuineFacts(caseData);
    return D.exhibits(caseData).map(ex => { const b = build(caseData, ex, { genuine }); return { label: str(ex.id), type: b.type, typeLabel: b.typeLabel, witness: b.witness ? b.witness.name : "", gaps: b.gaps }; });
  }

  return { TYPES, HEARSAY, rules, guessType, admissions, witnesses, build, set, report };
});
