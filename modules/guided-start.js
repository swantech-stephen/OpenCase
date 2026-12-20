// Guided start: the wording and logic behind the first-run walk-through (open-guided-start.js shows it, and
// guided-tour.js points out the parts of the screen). It helps a person enter and organize what is already in
// their own papers. It never tells anyone what to do in their case: no recommendations, predictions or
// strategy. Pure: shared with Node tests, which also check the wording.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GuidedStart = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const NOTICE = [
    "SuperSuit is software for organizing your own case: your papers, dates, evidence and notes. It is not a law firm or a lawyer, and nothing in it is legal advice.",
    "It can't tell you what to do in your case or how a court will decide. For advice about your situation, talk to a licensed attorney. Many courts have a self-help center, and legal aid organizations may help at low or no cost."
  ];

  // Which side the person is on, as it appears in the papers. "Not sure" keeps the default and can be changed later.
  const SIDES = [
    { id: "PLAINTIFF", label: "I started the case", detail: "The papers list me as the plaintiff or petitioner." },
    { id: "DEFENDANT", label: "The case was started against me", detail: "The papers list me as the defendant or respondent." },
    { id: "", label: "I'm not sure yet", detail: "You can set this later in the toolbar under Our side." }
  ];

  const STEPS = [
    { id: "about", title: "Before you start" },
    { id: "case", title: "Your case" },
    { id: "papers", title: "Your papers" },
    { id: "ai", title: "AI help (optional)" },
    { id: "done", title: "You're set up" }
  ];

  // Where things are, for the short tour. A stop whose element isn't on screen is skipped.
  const TOUR = [
    { selector: "#sidebar-left", title: "Documents", text: "Everything you upload lands here: the complaint, the answer, discovery and your evidence. Each file keeps its original and its pages." },
    { selector: "#workspaceTabs", title: "Your case, in sections", text: "Facts and dates, claims, discovery and drafts each have a tab, so a large case stays easy to move around." },
    { selector: "#toolbarSearchBtn", title: "Find anything", text: "Search for any tool or any part of your case. Ctrl K (⌘K on a Mac) opens it from anywhere." },
    { selector: "#deadlinesSection", title: "Dates you entered", text: "Due dates are counted from the dates you enter, with the rule shown so you can check the count against your court's rules." },
    { selector: "#situationsBtn", title: "Tools for your situation", text: "A deposit, unpaid wages, a ticket, a divorce: each kind of problem has its own tool with its dates, notes and drafts. Situations lists them by topic, and you can search them." },
    { selector: ".toolbar-featured", title: "Case board and practice", text: "Lay out how facts, evidence and claims connect on the case board. Mock trial lets you practice presenting your case." },
    { selector: "#sidebar-right", title: "Chat", text: "Ask about what's in your case file, or have the AI help with tasks like organizing papers. You review every change it suggests." },
    { selector: "#tourBtn", title: "Take the tour again", text: "Press Tour any time to see this again. It's also under Case → Tour of the screen." }
  ];

  const str = v => (v == null ? "" : String(v)).trim();

  /** True for a case nothing has been entered in yet */
  function isNew(caseData) {
    const c = caseData || {};
    const info = c.caseInfo || {};
    const any = k => Array.isArray(c[k]) && c[k].length > 0;
    return !any("documents") && !any("exhibits") && !any("timeline") && !any("counts") && !any("interrogatories") &&
      !any("documentRequests") && !str(info.plaintiff) && !str(info.defendant) && !str(info.caseNumber);
  }

  /**
   * Writes the answers from the "Your case" step into the case. Only fields the person filled in are written;
   * empty ones leave what is there. Returns the list of fields changed.
   */
  function apply(caseData, answers = {}) {
    const changed = [];
    if (!caseData.caseInfo || typeof caseData.caseInfo !== "object") caseData.caseInfo = {};
    const info = caseData.caseInfo;
    if (answers.side === "PLAINTIFF" || answers.side === "DEFENDANT") {
      if (caseData.partyRole !== answers.side) changed.push("side");
      caseData.partyRole = answers.side;
    }
    ["plaintiff", "defendant", "jurisdiction", "county", "caseNumber"].forEach(k => {
      const v = str(answers[k]);
      if (v && info[k] !== v) { info[k] = v; changed.push(k); }
    });
    if (answers.smallClaims === true && !(info.smallClaims && info.smallClaims.on)) {
      info.smallClaims = { ...(info.smallClaims && typeof info.smallClaims === "object" ? info.smallClaims : {}), on: true };
      changed.push("smallClaims");
    }
    return changed;
  }

  return { NOTICE, SIDES, STEPS, TOUR, isNew, apply };
});
