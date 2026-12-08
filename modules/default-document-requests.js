// Function Module: defaultDocumentRequests
window.defaultDocumentRequests = function defaultDocumentRequests(ctx) {
  const { isDefense } = ctx;
  const documentRequests = [
    `All documents, correspondence, text messages, emails, or written notes between Plaintiff and Defendant relating to the allegations in the Complaint or Answer.`,
    `All photographs, video recordings, audio recordings, or visual media in ${ctx.opposingRole}'s possession depicting or capturing the property, scene, or events in dispute.`
  ];

  if (CaseDocs.exhibits(caseData) && CaseDocs.exhibits(caseData).length > 0) {
    documentRequests.push(`All underlying contracts, receipts, records, or original files corresponding to the Exhibits tagged or identified in the case file.`);
  }

  documentRequests.push(`All written statements, affidavits, or recorded reports from any witness or third party concerning the incidents giving rise to this lawsuit.`);

  if (isDefense) {
    documentRequests.push(`All invoices, repair estimates, purchase receipts, or valuation documents supporting Plaintiff's calculated claim for damages.`);
    documentRequests.push(`All records showing Plaintiff's ownership of, or other interest in, any property at issue in this action.`);
  } else {
    documentRequests.push(`All insurance policies, liability agreements, or indemnification contracts that may satisfy or cover all or part of any judgment entered in this action.`);
    documentRequests.push(`All internal logs, work orders, notices, or records Defendant maintained regarding the subject matter of this action.`);
  }

  return documentRequests;
}
