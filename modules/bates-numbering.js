// Bates numbering calculation and formatting for exhibits and document production
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BatesNumbering = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const caseDocs = () => (typeof module === "object" && module.exports ? require("./case-documents") : self.CaseDocs);
  const DEFAULT_DIGITS = 6;
  const DEFAULT_START = 1;

  function defaultPrefix(role) {
    return String(role || "").toUpperCase() === "DEFENDANT" ? "DEF-" : "PLTF-";
  }

  function formatBates(number, prefix = "", digits = DEFAULT_DIGITS) {
    const n = Math.max(1, parseInt(number, 10) || 1);
    const d = Math.max(1, parseInt(digits, 10) || DEFAULT_DIGITS);
    const padded = String(n).padStart(d, "0");
    return `${prefix || ""}${padded}`;
  }

  function getBatesConfig(caseData) {
    const cfg = (caseData && caseData.batesConfig) || {};
    const role = (caseData && caseData.partyRole) || "PLAINTIFF";
    const prefix = typeof cfg.prefix === "string" ? cfg.prefix : defaultPrefix(role);
    const startNumber = Number.isFinite(cfg.startNumber) && cfg.startNumber > 0 ? Math.floor(cfg.startNumber) : DEFAULT_START;
    const digits = Number.isFinite(cfg.digits) && cfg.digits > 0 ? Math.floor(cfg.digits) : DEFAULT_DIGITS;
    return { prefix, startNumber, digits };
  }

  function calculateExhibitBates(caseData) {
    const config = getBatesConfig(caseData);
    const exhibits = caseDocs().exhibits(caseData); // the documents tagged as evidence (case-documents.js)
    let currentNumber = config.startNumber;

    const exhibitResults = exhibits.map((ex) => {
      const pages = ex && Array.isArray(ex.pages) ? ex.pages : [];
      const pageCount = pages.length;

      if (pageCount === 0) {
        // A document with no pages is still produced as one page (its text, or a slip sheet), so it takes one
        // number; without this the next exhibit would start on the same number (#111)
        const bates = formatBates(currentNumber, config.prefix, config.digits);
        currentNumber += 1;
        return {
          exhibitId: ex ? ex.id : "",
          startNumber: currentNumber,
          endNumber: currentNumber,
          batesStart: bates,
          batesEnd: bates,
          pageCount: 0,
          pageBates: [bates]
        };
      }

      const startNumber = currentNumber;
      const endNumber = currentNumber + pageCount - 1;
      const pageBates = [];

      for (let i = 0; i < pageCount; i++) {
        pageBates.push(formatBates(currentNumber + i, config.prefix, config.digits));
      }

      currentNumber += pageCount;

      return {
        exhibitId: ex ? ex.id : "",
        startNumber,
        endNumber,
        batesStart: formatBates(startNumber, config.prefix, config.digits),
        batesEnd: formatBates(endNumber, config.prefix, config.digits),
        pageCount,
        pageBates
      };
    });

    const totalPages = currentNumber - config.startNumber;
    return {
      config,
      totalPages,
      exhibits: exhibitResults
    };
  }

  function updateCaseBates(caseData) {
    const calculation = calculateExhibitBates(caseData);
    caseDocs().exhibits(caseData).forEach((ex, idx) => {
      const match = calculation.exhibits[idx];
      if (!match) return;
      ex.batesStart = match.batesStart;
      ex.batesEnd = match.batesEnd;
      if (Array.isArray(ex.pages)) {
        ex.pages.forEach((page, pIdx) => {
          if (page && typeof page === "object") {
            page.batesNumber = match.pageBates[pIdx] || "";
          }
        });
      }
    });
    return calculation;
  }

  return {
    DEFAULT_DIGITS,
    DEFAULT_START,
    defaultPrefix,
    formatBates,
    getBatesConfig,
    calculateExhibitBates,
    updateCaseBates
  };
});
