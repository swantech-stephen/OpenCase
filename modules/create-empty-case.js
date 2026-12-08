// Function Module: createEmptyCase
window.createEmptyCase = function createEmptyCase() {
  return {
    stage: "INTAKE",
    partyRole: "PLAINTIFF",
    // Uploaded documents (evidence, the answer, discovery), each tagged with what it is; see case-documents.js
    documents: [],
    documentTags: [],
    timeline: [],
    // Counts: each item is { id, title, description, answer }
    counts: [],
    relief: "",
    arguments: [],
    caseInfo: {
      plaintiff: "",
      defendant: "",
      county: "",
      caseNumber: "",
      judge: "",
      jurisdiction: Jurisdictions.DEFAULT_ID,
      courtType: Jurisdictions.get(Jurisdictions.DEFAULT_ID).defaultCourtType,
      courtDistrict: "",
      filingParty: FILING_PARTY.REPRESENTED,
      counselName: "",
      counselBarNumber: "",
      counselFirm: "",
      filerAddress: "",
      filerPhone: "",
      filerEmail: "",
      serveOnName: "",
      serveOnAddress: ""
    },
    // Discovery sets: each item is { id, text, response }
    interrogatories: [],
    documentRequests: [],
    drafts: []
  };
}
