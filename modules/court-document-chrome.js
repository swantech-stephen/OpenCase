// Function Module: courtDocumentChrome
// The court-specific pieces a document template needs (court header, caption, signature block and so on), gathered
// from the existing doc-*.js window functions so DocTemplates (a Node-shareable module) never has to call the DOM
// layer itself.
window.courtDocumentChrome = function courtDocumentChrome() {
  return {
    courtHeader: (ctx) => docCourtHeader(ctx),
    caption: (ctx, title) => docCaption(ctx, title),
    titleBlock: (title) => docTitleBlock(title),
    signatureBlock: (ctx) => docSignatureBlock(ctx),
    certificateOfService: (ctx, title) => docCertificateOfService(ctx, title),
    appearance: (ctx) => docAppearance(ctx),
    signerLines: (ctx) => docSignerLines(ctx),
    addressLines: (value, placeholders) => docAddressLines(value, placeholders),
    countHeading: (count, index) => countHeading(count, index),
    factText: (text) => docFactText(text)
  };
}
