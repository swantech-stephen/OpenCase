// Guided path for people representing themselves (issue #221): plain-language explanations of legal terms and of
// each section, a "Next steps" list built from the case, checklists for common situations, and where to get help.
// This is general information, not legal advice. Pure logic shared by the browser and the tests.
//
//   ProSeGuide.GLOSSARY                     ->  { term: plain explanation }
//   ProSeGuide.annotate(text)               ->  escaped HTML with the legal terms wrapped in <abbr title="…">
//   ProSeGuide.SECTIONS                     ->  { headingId: short explainer } for the workspace sections
//   ProSeGuide.stage(caseData, opts)        ->  { id, label, about } where the case is
//   ProSeGuide.nextSteps(caseData, opts)    ->  [{ id, title, detail, due, urgent, action: { label, fn, arg } }], most
//                                               pressing first; opts.limit (default 6, 0 for all)
//   ProSeGuide.CHECKLISTS / checklist(id, caseData)
//   ProSeGuide.resources(caseData)          ->  [{ title, url, about }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProSeGuide = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  // The day on this computer's calendar, not UTC's (which is tomorrow on a US evening)
  const localDay = d => { const t = new Date(d); return isNaN(t) ? "" : new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const docs = () => need("CaseDocs", "./case-documents");
  const actionItems = () => need("ActionItems", "./get-action-items");
  const calendar = () => need("CalendarExport", "./calendar-export");
  const theirProduction = () => need("TheirProduction", "./their-production");
  const partySide = () => need("PartySide", "./party-side");
  const jurisdictions = () => need("Jurisdictions", "./jurisdictions");
  const correspondence = () => need("Correspondence", "./correspondence");
  const caseBoard = () => need("CaseBoard", "./case-board");
  // Modules that may not be in every build: null when missing
  const optional = (name, file) => { try { return need(name, file) || null; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const DISCLAIMER = "This is general information to help you find your way, not legal advice about your case. Court rules and deadlines differ by court; check them, and talk to a lawyer if you can.";

  const GLOSSARY = {
    "complaint": "The document that starts a lawsuit. It says who is suing whom, what happened, and what the person suing wants.",
    "answer": "The defendant's written reply to the complaint, admitting or denying each statement. It has a deadline; missing it can lead to a default.",
    "default": "What can happen when a defendant doesn't answer in time: the court can treat the complaint as true and decide against them.",
    "plaintiff": "The person or business that started the lawsuit.",
    "defendant": "The person or business being sued.",
    "pro se": "Representing yourself in court, without a lawyer. Also called self-represented.",
    "service": "Officially delivering court papers to the other side, in a way the rules allow, so they have notice.",
    "certificate of service": "A short statement at the end of a filing saying how and when you sent a copy to each other party.",
    "caption": "The heading at the top of every court paper: the court, the parties' names and the case number.",
    "exhibit": "A document, photo or other item offered as evidence, labeled (Exhibit 1, Exhibit 2…) so everyone can refer to it.",
    "discovery": "The stage where each side can make the other share information and documents before trial.",
    "interrogatory": "A written question one side sends the other, which must be answered in writing and under oath by a deadline.",
    "interrogatories": "Written questions one side sends the other, which must be answered in writing and under oath by a deadline.",
    "request for production": "A written request that the other side hand over documents or other items they have.",
    "requests for production": "Written requests that the other side hand over documents or other items they have.",
    "request for admission": "A written statement the other side must admit or deny. Ones not answered in time can be treated as admitted.",
    "requests for admission": "Written statements the other side must admit or deny. Ones not answered in time can be treated as admitted.",
    "deemed admitted": "Treated as true because the request for admission wasn't answered by the deadline. It can decide parts of a case, so answer on time.",
    "objection": "A reason given for not answering a discovery request, or for keeping evidence out at a hearing or trial.",
    "privilege": "A legal right to keep certain information private, such as what you tell your lawyer.",
    "bates number": "A unique number stamped on each page produced in discovery, so pages can be cited exactly.",
    "deposition": "Questioning a witness under oath before trial, with a court reporter writing down every word.",
    "subpoena": "A court order requiring someone to testify or to hand over documents.",
    "motion": "A written request asking the judge to make a decision or order something.",
    "motion to compel": "A motion asking the judge to order the other side to answer discovery they haven't answered properly.",
    "meet and confer": "Talking with the other side to try to settle a discovery dispute before asking the judge. Courts often require it.",
    "summary judgment": "A ruling without a trial, when the important facts aren't really disputed and one side wins under the law.",
    "affidavit": "A written statement of facts, signed under oath.",
    "hearing": "A court session where the judge listens to both sides on a specific issue, often a motion.",
    "continuance": "Moving a hearing or trial to a later date.",
    "statute of limitations": "The deadline for starting a lawsuit. After it passes, the claim can usually no longer be brought.",
    "count": "One separate legal claim in a complaint, such as breach of contract or negligence.",
    "prayer for relief": "The part of the complaint that says what the plaintiff is asking the court to award.",
    "damages": "Money awarded to make up for a loss.",
    "chronology": "A timeline of what happened, in date order, with each fact tied to the evidence that proves it.",
    "in forma pauperis": "Permission to file without paying court fees, for people who can't afford them. Also called a fee waiver or pauper's affidavit.",
    "jury instructions": "The judge's explanation to the jury of the law they must apply.",
    "verdict": "The jury's (or judge's) decision at the end of a trial."
  };
  const TERMS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
  const TERM_RE = new RegExp(`\\b(${TERMS.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")).join("|")})\\b`, "gi");

  /** Escaped HTML of text with each legal term's first use wrapped in an <abbr> explaining it */
  function annotate(text) {
    const seen = new Set();
    let out = "", last = 0;
    const t = str(text);
    for (const m of t.matchAll(TERM_RE)) {
      const key = m[1].toLowerCase().replace(/\s+/g, " ");
      const base = key.replace(/s$/, "");
      if (seen.has(key) || seen.has(base)) continue;
      seen.add(key); seen.add(base);
      out += esc(t.slice(last, m.index)) + `<abbr class="legal-term" tabindex="0" title="${esc(GLOSSARY[key])}">${esc(m[1])}</abbr>`;
      last = m.index + m[1].length;
    }
    return out + esc(t.slice(last));
  }

  const SECTIONS = {
    actionsTitle: "Things in your case that need doing, with the soonest deadline first.",
    clerkCalendarTitle: "Hearings, deadlines and court dates from the court's notices and the docket.",
    clerkDocsTitle: "Papers the court has accepted for filing in this case.",
    documentsTitle: "Court papers you've drafted in SuperSuit. Open one to edit, check citations, print or prepare it for filing.",
    caseDetailsTitle: "The court, the case number and the parties. These fill in the caption on everything you draft.",
    chronologyTitle: "What happened, in date order. Tie each fact to an exhibit by typing #. The status shows whether the other side admitted or denied it.",
    claimTitle: "Each count is one legal claim, with the elements you have to prove for it.",
    reliefTitle: "What you're asking the court to award: money (damages), an order, or both.",
    interrogatoriesTitle: "Written questions between the sides, answered under oath. Theirs to you have a deadline, usually 30 days after you were served.",
    documentRequestsTitle: "Requests to hand over documents. Link the evidence that answers each of theirs, and track what they produce for yours."
  };

  const STAGES = {
    starting: { label: "Getting started", about: "Gather what you have: the papers you were served or filed, your evidence, and the dates of what happened." },
    pleadings: { label: "Complaint and answer", about: "The lawsuit has started. The defendant must answer the complaint by a deadline; after that, discovery usually begins." },
    discovery: { label: "Discovery", about: "Both sides exchange information: written questions, documents and admissions. Answer theirs on time and follow up on yours." },
    motions: { label: "Motions", about: "Either side may ask the judge to decide issues before trial, for example a motion to compel or for summary judgment." },
    trial: { label: "Getting ready for trial", about: "Pick and number your exhibits, prepare your witnesses, and practise showing your evidence." }
  };

  const DISCOVERY_LISTS = ["interrogatories", "documentRequests", "admissions"];

  function events(caseData, now) {
    try { return calendar().events(caseData, { now }); } catch { return []; }
  }

  function stage(caseData, { now = new Date() } = {}) {
    const c = caseData || {};
    const today = localDay(now);
    const soon = localDay(new Date(now).getTime() + 45 * 864e5);
    const trialSoon = events(c, now).some(e => /trial|pretrial|pre-trial|calendar call/i.test(e.title) && e.date >= today && e.date <= soon);
    // Requests for admission live in the chronology as facts that were served
    const hasDiscovery = DISCOVERY_LISTS.some(k => Array.isArray(c[k]) && c[k].some(i => i && str(i.text).trim()))
      || (c.timeline || []).some(i => i && i.servedOn);
    const drafts = (c.drafts || []).map(d => str(d.title)).join(" ");
    let id = "starting";
    if ((c.trialExhibits || []).length || trialSoon) id = "trial";
    else if (/motion/i.test(drafts) || c.summaryJudgment) id = "motions";
    else if (hasDiscovery) id = "discovery";
    else if ((c.counts || []).length || str(c.caseInfo && c.caseInfo.caseNumber)) id = "pleadings";
    return { id, ...STAGES[id] };
  }

  const fmt = iso => {
    const d = new Date(`${str(iso).slice(0, 10)}T12:00:00Z`);
    return Number.isNaN(d.getTime()) ? str(iso) : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  };

  /** What to do next, most urgent first: [{ id, title, detail, due, urgent, action }] — at most `limit` */
  function nextSteps(caseData, opts = {}) {
    const { now = new Date(), limit = 6 } = opts;
    const c = caseData || {};
    const info = c.caseInfo || {};
    const steps = [];
    const today = localDay(now);
    const st0 = stage(c, { now });

    if (!str(info.caseNumber).trim() || !str(info.plaintiff).trim() || !str(info.defendant).trim()) {
      steps.push({ id: "details", title: "Fill in the case details", detail: "Add the court, the case number and the parties' names exactly as they appear on the papers. They go on the caption of everything you file.", action: { label: "Case details", fn: "setWorkspaceTab", arg: "overview" } });
    }

    let groups = [];
    try { groups = actionItems().build(c, { now }); } catch {}
    for (const g of groups.filter(g => g.type === "DISCOVERY_UNANSWERED")) {
      const spec = actionItems().KINDS.find(k => k.kind === g.kind) || {};
      const n = g.items.length;
      const due = g.items.map(i => i.dueOn).filter(Boolean).sort()[0] || "";
      const what = `${n} ${n === 1 ? spec.noun : spec.plural}`;
      if (g.kind === "counts") {
        // The plaintiff's unanswered counts are the other side's counterclaim
        const paper = str(c.partyRole).toUpperCase() === "PLAINTIFF" ? "counterclaim" : "complaint";
        steps.push({ id: "answer-complaint", title: `Answer the ${paper}`, detail: `Respond to each numbered statement in the ${paper}: admit, deny, or say you don't know. If you don't answer in time, the court can enter a default against you.${due ? ` Due ${fmt(due)}.` : ""}`, due, urgent: true, action: null });
        continue;
      }
      const admissions = g.kind === "timeline";
      steps.push({
        id: `respond-${g.kind}`, due, urgent: admissions || (due && due <= today),
        title: `Answer their ${what}${due ? ` by ${fmt(due)}` : ""}`,
        detail: admissions
          ? "Admit or deny each one in writing. Anything you don't answer in time can be deemed admitted, which can decide parts of the case against you."
          : `Write an answer (or a specific objection) to each one, and serve it on the other side by the deadline.${g.kind === "documentRequests" ? " Link the evidence that answers each request, then produce it." : ""}`,
        action: spec.draftKind ? { label: "Draft my responses", fn: "draftDiscoveryResponses", arg: spec.draftKind } : null
      });
    }

    let gaps = [];
    try { gaps = theirProduction().deficiencies(c, { today: now }); } catch {}
    if (gaps.length) {
      steps.push({ id: "their-gaps", title: `They haven't fully answered ${gaps.length} of your requests for production`, detail: "First write to them and ask (meet and confer). If they still don't answer, you can file a motion to compel. SuperSuit drafts the letter and keeps a record of it.", action: { label: "Draft the letter", fn: "generateGoodFaithLetter" } });
    } else {
      let theirOverdue = 0;
      try {
        const P = partySide();
        ["interrogatories", "admissions"].forEach(k => { theirOverdue += P.awaitingTheirResponse(k, c[k] || [], c.partyRole).filter(i => i.servedOn && (now - new Date(i.servedOn)) > 35 * 864e5).length; });
      } catch {}
      if (theirOverdue) steps.push({ id: "their-late", title: "The other side may be late answering your discovery", detail: `${theirOverdue} of your requests were served more than 35 days ago and have no answer recorded. Check the deadline, then write to them before asking the judge.`, action: { label: "Draft the letter", fn: "generateGoodFaithLetter" } });
    }

    const soon = localDay(new Date(now).getTime() + 21 * 864e5);
    events(c, now).filter(e => !/^response-/.test(str(e.uid)) && e.date >= today && e.date <= soon).slice(0, 2).forEach(e => {
      const hearing = /hearing|trial|conference|calendar|appear/i.test(e.title);
      steps.push({ id: `event-${e.uid || e.date}`, due: e.date, urgent: true, title: `${e.title}: ${fmt(e.date)}${e.time ? ` at ${e.time}` : ""}`, detail: hearing ? "Plan to arrive early, with copies of everything you'll refer to." : "Put it on your calendar and leave time to finish before the day.", action: hearing ? { label: "Court day kit", fn: "openCourtDayKit", arg: e.date } : null });
    });

    // New docket entries nobody has reviewed (#218); urgent when one sets a response date
    const docket = ((c.docketWatch || {}).entries || []).filter(e => e && !e.reviewed);
    if (docket.length) {
      const due = docket.map(e => str(e.deadline && e.deadline.date)).filter(Boolean).sort()[0] || "";
      steps.push({ id: "docket", due, urgent: !!due, title: `Review ${docket.length} new docket entr${docket.length === 1 ? "y" : "ies"}${due ? `: a response is due ${fmt(due)}` : ""}`, detail: "The court's docket has new filings or orders. Read each one: an order can set a deadline, and a motion from the other side usually needs a response.", action: { label: "Docket", fn: "openDocketWatch" } });
    }

    // Letters and calls with a follow-up date that has come (#174)
    let followUps = [];
    try { followUps = correspondence().followUpsDue(c, today); } catch {}
    followUps.forEach(e => steps.push({
      id: `follow-up-${e.id}`, due: e.followUp, urgent: false,
      title: `Follow up with ${e.with || "the other side"}${e.topic ? ` about ${e.topic.replace(/[.\s]+$/, "")}` : ""}`,
      detail: `You set ${fmt(e.followUp)} to follow up. If they haven't answered, write again and keep a record: the court expects you to have tried to sort it out before you ask it to step in.`,
      action: { label: "Correspondence", fn: "openCorrespondence" }
    }));

    // The other side never answered the complaint (#454)
    const dj = optional("DefaultJudgment", "./default-judgment");
    if (dj && typeof dj.status === "function") {
      let s = null;
      try { s = dj.status(c, { today }); } catch {}
      if (s && s.applies && s.missed && !s.closed) {
        const next = s.steps.find(x => x.id !== "wait" && !x.done);
        if (next) steps.push({ id: "default", urgent: true, title: `They didn't answer by ${fmt(s.due)}: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}`, detail: `${next.detail}${next.cite ? ` (${next.cite}; check the rule)` : ""}`, action: { label: "Default steps", fn: "openDefaultJudgment" } });
      }
    }

    // People or documents added since the initial disclosures were drafted (#457)
    const disclosures = optional("InitialDisclosures", "./initial-disclosures");
    if (disclosures && typeof disclosures.whatsNew === "function") {
      let fresh = null;
      try { fresh = disclosures.whatsNew(c); } catch {}
      if (fresh && fresh.any) {
        const what = [fresh.people.length ? `${fresh.people.length} ${fresh.people.length === 1 ? "person" : "people"} (${fresh.people.slice(0, 3).join(", ")}${fresh.people.length > 3 ? ", …" : ""})` : "",
          fresh.documents.length ? `${fresh.documents.length} document${fresh.documents.length === 1 ? "" : "s"} (${fresh.documents.slice(0, 3).join(", ")}${fresh.documents.length > 3 ? ", …" : ""})` : ""].filter(Boolean).join(" and ");
        steps.push({ id: "supplement-disclosures", title: "Supplement your disclosures?", detail: `Since your initial disclosures were drafted, the case gained ${what}. Disclosures generally have to be kept up to date; drafting them again lists everything now in the case.`, action: { label: "Draft disclosures again", fn: "generateCourtDocument", arg: "initial-disclosures" } });
      }
    }

    // A default against us (#643): the answer deadline passed with no answer, or a default is on record
    const setAside = optional("SetAsideDefault", "./set-aside-default");
    if (setAside && typeof setAside.detect === "function") {
      let d = { inDefault: false };
      try { d = setAside.detect(c, { today }); } catch {}
      const rec = c.defaultAgainstUs || {};
      if ((d.inDefault || rec.defaultOn || rec.judgmentOn) && !rec.filedOn) {
        steps.push({ id: "set-aside-default", title: rec.judgmentOn ? "A default judgment was entered against you" : "Your answer deadline has passed", detail: "Courts can open a default, but the time to ask is short. See the ways to do it and the time left on each.", urgent: true, action: { label: "Ask to set aside the default", fn: "openSetAsideDefault" } });
      }
    }

    // Their deficient answers to your discovery (#274), when the tracker is present
    const tracker = optional("Deficiencies", "./deficiencies");
    if (tracker && typeof tracker.deficient === "function") {
      let bad = [];
      try { bad = tracker.deficient(c, { today, readOnly: true }); } catch {}
      if (bad.length && !gaps.length) steps.push({ id: "deficient", title: `${bad.length} of their discovery answers ${bad.length === 1 ? "is" : "are"} incomplete or evasive`, detail: "Write to them listing what's missing. If they still don't fix it, SuperSuit drafts a motion to compel with each request and answer quoted.", action: { label: "Discovery deficiencies", fn: "openDeficiencies" } });
    }

    // Interpreter or accessibility requests still to send for a hearing coming up (#492); on the Spanish screen,
    // a note that an interpreter can be requested when none has been
    const access = optional("CourtAccess", "./court-access");
    if (access && typeof access.due === "function") {
      const pending = access.due(c, { today, within: 21 });
      if (pending.length) {
        const r = pending[0];
        steps.push({ id: "court-access", urgent: !!r.date, due: r.date, title: `Send the ${access.kindOf(r.kind).label.toLowerCase()} request${r.date ? ` before ${fmt(r.date)}` : ""}`, detail: `For ${r.who}. Courts need time to arrange it, so send it to the court's ADA or interpreter coordinator now${pending.length > 1 ? `, with the ${pending.length - 1} other request${pending.length === 2 ? "" : "s"}` : ""}.`, action: { label: "Interpreter and access", fn: "openCourtAccess" } });
      } else if (opts.lang === "es" && !access.list(c).some(r => r.kind === "interpreter")) {
        steps.push({ id: "court-access-es", title: "Need an interpreter in court?", detail: "Many courts provide a Spanish interpreter for parties and witnesses when asked ahead of time. SuperSuit drafts the request.", action: { label: "Interpreter and access", fn: "openCourtAccess" } });
      }
    }

    // Elements of your claims that nothing proves yet, or that are in dispute (the proof chart)
    let chart = [];
    // Only when the case has a board: proofChart() would add an empty one
    if (c.board && Array.isArray(c.board.elements) && c.board.elements.length) { try { chart = caseBoard().proofChart(c); } catch {} }
    const open = chart.flatMap(count => count.elements.filter(e => e.status === "none").map(e => ({ count, e })));
    const disputed = chart.flatMap(count => count.elements.filter(e => e.status === "disputed").map(e => ({ count, e })));
    if (open.length) {
      const first = open[0];
      steps.push({ id: "proof-gaps", urgent: st0.id === "trial", title: `${open.length} element${open.length === 1 ? "" : "s"} of your claims ${open.length === 1 ? "has" : "have"} no proof yet`, detail: `For example ${first.count.label}: "${first.e.text}". Connect the evidence or facts that show it on the case board, or ask the other side to admit it.`, action: { label: "Case board", fn: "openCaseBoard" } });
    } else if (disputed.length) {
      steps.push({ id: "proof-disputed", title: `${disputed.length} element${disputed.length === 1 ? " is" : "s are"} in dispute`, detail: "Something cuts against these, or the fact proving them was denied. Find more evidence, or plan to test it in a deposition.", action: { label: "Case board", fn: "openCaseBoard" } });
    }

    const exhibits = docs().exhibits(c) || [];
    if (!exhibits.length) steps.push({ id: "evidence", title: "Add your evidence", detail: "Upload the documents, photos, texts and emails that support your side. Each becomes a numbered exhibit you can cite.", action: { label: "Add files", fn: "openDocumentPicker" } });
    if (!(c.timeline || []).length) steps.push({ id: "chronology", title: "Write down what happened, in order", detail: "Add each event to the chronology with its date, and cite the exhibit that shows it by typing #.", action: { label: "Open the chronology", fn: "setWorkspaceTab", arg: "chronology" } });

    const st = stage(c, { now });
    if (st.id === "discovery" && !DISCOVERY_LISTS.some(k => { try { return partySide().filterBySide(c[k] || [], "ours", c.partyRole).length; } catch { return false; } })) {
      steps.push({ id: "ask", title: "Ask the other side for information", detail: "You can send written questions (interrogatories), ask for documents, and ask them to admit facts. SuperSuit drafts each from your case.", action: { label: "Draft interrogatories", fn: "generateInterrogatories" } });
    }
    if (st.id === "trial" && !(c.trialExhibits || []).length) steps.push({ id: "trial-exhibits", title: "Pick and number your trial exhibits", detail: "Choose the exhibits you'll show at trial. They get trial numbers (P-1, P-2 …) and an exhibit list to file.", action: { label: "Trial exhibits", fn: "openTrialExhibits" } });
    if (st.id === "trial" && (c.trialExhibits || []).length) steps.push({ id: "present", title: "Practise presenting your evidence", detail: "Use Present to put exhibits on a second screen, zoom in and highlight the important parts.", action: { label: "Present", fn: "openPresenter" } });

    const rank = s => (s.urgent ? 0 : 1);
    return steps.map((s, i) => ({ due: "", urgent: false, ...s, i }))
      .sort((a, b) => rank(a) - rank(b) || (a.due && b.due ? a.due.localeCompare(b.due) : a.due ? -1 : b.due ? 1 : a.i - b.i))
      .slice(0, limit > 0 ? limit : undefined).map(({ i, ...s }) => s);
  }

  /** The case's jurisdiction, or null when the case doesn't name one */
  function jurisdictionOf(caseData) {
    try { const J = jurisdictions(); return J.isSet(caseData) ? J.forCase(caseData) : null; } catch { return null; }
  }

  function answerRule(caseData) {
    const j = jurisdictionOf(caseData);
    const days = j && jurisdictions().answerDays(j);
    const cite = j && j.rules.answer && j.rules.answer.cite;
    if (days) return `In ${j.kind === "federal" ? "federal court" : `${j.name} state court`} the answer is usually due ${days} days after you were served${cite ? ` (${cite})` : ""}${j.kind === "federal" ? ", longer if you agreed to waive formal service" : ""}. Check the summons: it usually states the deadline.`;
    return "Check the summons and your court's rules for the deadline to answer; it is often 20 to 30 days after you were served.";
  }

  const CHECKLISTS = {
    served: { title: "I was served with a lawsuit", items: c => [
      { text: "Write down the date you were served. Your deadline to answer counts from it." },
      { text: answerRule(c) },
      { text: "Upload the complaint and summons as evidence, and fill in the case details from the caption.", action: { label: "Add files", fn: "openDocumentPicker" } },
      { text: "Read each numbered paragraph and decide: admit, deny, or say you don't have enough information to know." },
      { text: "File your answer with the clerk, send a copy to the other side, and keep proof of how and when you sent it (certificate of service)." },
      { text: "If you can't afford the filing fee, ask the clerk about a fee waiver (pauper's affidavit)." },
      { text: "Contact legal aid or a lawyer referral service early: a short consultation can help a lot." }
    ] },
    "no-answer": { title: "They didn't answer my discovery", items: () => [
      { text: "Check the deadline: usually 30 days after you served the requests (a few more if served by mail), unless you agreed to more time." },
      { text: "Record what they did send, and which requests have no answer or only an objection.", action: { label: "Their production", fn: "openTheirProduction" } },
      { text: "Write to them, list what's missing, and give a reasonable date to fix it. Many courts require this before a motion.", action: { label: "Draft the letter", fn: "generateGoodFaithLetter" } },
      { text: "Keep a record of every letter, email and call (the correspondence log does this)." },
      { text: "If they still don't answer, you can file a motion to compel, with a certificate that you tried to resolve it first." },
      { text: "For unanswered requests for admission, the rules may already treat them as admitted: check Actions required." }
    ] },
    hearing: { title: "The hearing is next week", items: () => [
      { text: "Confirm the date, time and courtroom (or video link) on the court's notice or the docket." },
      { text: "Make three copies of every document you'll refer to: one for the judge, one for the other side, one for you." },
      { text: "Number your exhibits, and know which page proves each point.", action: { label: "Trial exhibits", fn: "openTrialExhibits" } },
      { text: "Write a one-page outline: what you're asking for, the facts that support it, and the rule or law, if you know it." },
      { text: "Practise saying it in two or three minutes. Speak to the judge as \"Your Honor\", and don't interrupt." },
      { text: "If you have a witness, tell them the time and place, and what you'll ask." },
      { text: "Arrive early. If you can't attend, contact the clerk before the hearing and ask how to request a continuance." }
    ] }
  };
  function checklist(id, caseData) {
    const c = CHECKLISTS[id];
    return c ? { id, title: c.title, items: c.items(caseData || {}) } : null;
  }

  /** Where to get help, for the case's court. Links go to each organization's main site. */
  function resources(caseData) {
    const j = jurisdictionOf(caseData);
    const out = [];
    if (j && j.kind === "federal") {
      out.push({ title: "U.S. Courts", url: "https://www.uscourts.gov/", about: "Federal court information, including forms such as the application to proceed without paying fees (in forma pauperis, 28 U.S.C. § 1915). Many district courts also have a pro se help desk." });
    }
    if (j && j.id === "GA") {
      out.push({ title: "Georgia Legal Aid", url: "https://www.georgialegalaid.org/", about: "Free legal information and help finding legal aid in Georgia." });
      out.push({ title: "State Bar of Georgia", url: "https://www.gabar.org/", about: "Lawyer referral and other public resources." });
      out.push({ title: "Fee waiver in Georgia", url: "", about: "Ask the clerk for the affidavit of indigence (pauper's affidavit, O.C.G.A. § 9-15-2) to file without paying costs." });
    }
    out.push({ title: "LawHelp.org", url: "https://www.lawhelp.org/", about: "Find free legal aid programs and self-help information in your state." });
    out.push({ title: "ABA Free Legal Answers", url: "https://abafreelegalanswers.org/", about: "Ask a volunteer lawyer a civil legal question online, if you qualify." });
    out.push({ title: "Find a lawyer (ABA)", url: "https://www.findlegalhelp.org/", about: "Lawyer referral services and low-cost help near you." });
    return out;
  }

  return { DISCLAIMER, GLOSSARY, annotate, SECTIONS, STAGES, stage, nextSteps, CHECKLISTS, checklist, resources };
});
