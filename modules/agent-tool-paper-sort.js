// Agent tool: what the documents are, by kind, and the dates ahead found on them (#1370). The same sorting as
// Documents → Sort my papers. Read-only: dates are added with the renewals tool once the user agrees.
(function () {
  AgentTools.register({
    name: "sort_papers",
    description: "Sort the documents by what they are (receipts, invoices and bills, contracts and leases, insurance, permits, letters, court papers, photos, " +
      "and papers a reader can fill in such as pay stubs or bank statements), with the date on each and any date still ahead that reads like something due. " +
      "Use it when the user has added a pile of papers and asks what is in them, what is coming due, or where to start.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "sort_papers lists the documents by kind with dates ahead found on them; the dates come from the words alone, so ask before adding one with renewals.",
    run: async () => {
      const sorted = PaperSort.sort(CaseDocs.exhibits(caseData));
      return {
        result: { documents: sorted.total, courtPapers: sorted.court, groups: sorted.groups.map(g => ({ kind: g.label, documents: g.items.map(i => ({ id: i.id, title: i.title, dated: i.date || undefined, reader: i.reader ? i.reader.label : undefined, datesAhead: i.upcoming.length ? i.upcoming : undefined })) })) },
        step: `Sorted ${sorted.total} document${sorted.total === 1 ? "" : "s"} into ${sorted.groups.length} kind${sorted.groups.length === 1 ? "" : "s"}${sorted.dates ? `, ${sorted.dates} date${sorted.dates === 1 ? "" : "s"} ahead` : ""}`
      };
    }
  });
})();
