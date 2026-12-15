// Server-only (plain CommonJS, not imported in modules/index.js): reads and fills a court's fillable PDF form
// (issue #311) with pdf-lib. CourtForms (court-forms.js) decides what goes in each field.
const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFName } = require("pdf-lib");

const typeOf = f =>
  f instanceof PDFTextField ? "text" : f instanceof PDFCheckBox ? "checkbox" : f instanceof PDFDropdown ? "dropdown"
    : f instanceof PDFOptionList ? "optionlist" : f instanceof PDFRadioGroup ? "radio" : "other";

/** A field's tooltip (the /TU entry), which often says what the field is for when its name doesn't */
function tooltipOf(field) {
  try {
    const tu = field.acroField.dict.get(PDFName.of("TU"));
    return tu && typeof tu.decodeText === "function" ? tu.decodeText() : "";
  } catch { return ""; }
}

/** The form's fields: [{ name, type, options, maxLength, tooltip }]. Throws if the PDF has no fillable fields. */
async function readFields(bytes) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const fields = doc.getForm().getFields().map(f => {
    const type = typeOf(f);
    const out = { name: f.getName(), type, options: [], maxLength: 0, tooltip: tooltipOf(f) };
    if (type === "dropdown" || type === "optionlist" || type === "radio") out.options = f.getOptions();
    if (type === "text") out.maxLength = f.getMaxLength() || 0;
    return out;
  }).filter(f => f.type !== "other");
  return { fields, pageCount: doc.getPageCount() };
}

/**
 * Fills the form with `values` ({ fieldName: text | true/false }) and returns the new PDF's bytes and the names
 * of any values that couldn't be set. With `flatten`, the fields become plain page content (not editable).
 */
async function fill(bytes, values, { flatten = false } = {}) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const skipped = [];
  for (const [name, value] of Object.entries(values || {})) {
    let field;
    try { field = form.getField(name); } catch { skipped.push(name); continue; }
    try {
      const type = typeOf(field);
      if (type === "text") {
        let v = String(value);
        const max = field.getMaxLength();
        if (max && v.length > max) v = v.slice(0, max);
        field.setText(v);
      } else if (type === "checkbox") { if (value === true || value === "true") field.check(); else field.uncheck(); }
      else if (type === "dropdown" || type === "optionlist" || type === "radio") field.select(String(value));
      else skipped.push(name);
    } catch { skipped.push(name); }
  }
  if (flatten) form.flatten();
  return { bytes: await doc.save(), skipped };
}

module.exports = { readFields, fill };
