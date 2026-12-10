// Function Module: processEmailFile — an .eml or .msg file (issue #125). The email becomes one page of text (From, To,
// Cc, Date, Subject, then the body); the .eml/.msg stays its original, for producing it as sent. Uploaded as an
// exhibit, each attachment becomes its own exhibit right after it, linked both ways through the attachments'
// stored originals (emailAttachments on the email, attachmentOf on each attachment), so the links survive
// renumbering. Elsewhere (discovery, the answer, clerk documents) attachments are only listed by name.
window.processEmailFile = async function processEmailFile(file, mode = 'exhibits') {
  let email;
  try {
    email = EmailFiles.parse(file.name, new Uint8Array(await file.arrayBuffer()));
  } catch (err) {
    notify(`${file.name}: ${err.message} It was added as text instead.`, "error");
    return processTextOrDocxFile(file, mode);
  }
  const attachments = email.attachments || [];
  const splitOut = mode === 'exhibits' && attachments.length > 0;
  const note = attachments.length
    ? `Attachments: ${attachments.map(a => a.name).join(", ")}${splitOut ? " (each added as its own exhibit)" : ""}`
    : "";
  await attachPageToExhibitGroup(file, { sourceFile: file.name, imageBase64: null, rawText: EmailFiles.pageText(email, [note]) }, mode);
  if (!splitOut) return;

  const emailOriginal = originalRefs.get(file);
  const emailExhibit = emailOriginal ? exhibitsWithOriginal(emailOriginal.id)[0] || null : null;
  const ids = [];
  for (const a of attachments) {
    const part = new File([a.bytes], a.name, { type: a.type || "" });
    const original = await processUploadedFile(part, mode);
    const added = CaseDocs.exhibits(caseData)[CaseDocs.exhibits(caseData).length - 1];
    if (added && emailOriginal) added.attachmentOf = emailOriginal.id;
    if (original) ids.push(original.id);
  }
  if (emailExhibit && ids.length) emailExhibit.emailAttachments = ids;
  renderAll();
};

/** Labels of the exhibits holding an original id */
window.exhibitsWithOriginal = function exhibitsWithOriginal(originalId) {
  return CaseDocs.exhibits(caseData).filter(ex => originalsOf(ex).some(o => o.id === originalId));
};

/** The "Attached to Exhibit 5" / "Attachments: Exhibit 6, Exhibit 7" line on an exhibit card */
window.emailLinksHtml = function emailLinksHtml(ex) {
  const parts = [];
  if (ex.attachmentOf) {
    const parent = exhibitsWithOriginal(ex.attachmentOf)[0];
    if (parent) parts.push(`Attached to the email in ${exhibitTagHtml(esc(parent.id))}`);
  }
  if (Array.isArray(ex.emailAttachments) && ex.emailAttachments.length) {
    const kids = ex.emailAttachments.map(id => exhibitsWithOriginal(id)[0]).filter(Boolean);
    if (kids.length) parts.push(`Attachments: ${kids.map(k => exhibitTagHtml(esc(k.id))).join(" ")}`);
  }
  return parts.length ? `<p class="exhibit-note email-links">${parts.join(" · ")}</p>` : "";
};
