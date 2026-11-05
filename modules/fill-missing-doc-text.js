// Function Module: fillMissingDocText
/**
 * Scanned pages have no text layer, so a model that can read images transcribes them, once; the text is kept on
 * the page. If the first attempt fails the model likely can't read images, so the rest are skipped.
 * `label` names the document in the log ("Answer", "Filed Doc 1"). Without a connected AI model nothing is read.
 * Returns { pages: [page numbers left without text], reason }.
 */
window.fillMissingDocText = async function fillMissingDocText(doc, label) {
  const left = { pages: [], reason: "" };
  let visionFailed = false;

  for (let i = 0; i < doc.pages.length; i++) {
    const page = doc.pages[i];
    if (AnswerIngest.pageText(page)) continue;
    if (!AnswerIngest.needsVision(page) || visionFailed) {
      left.pages.push(i + 1);
      continue;
    }
    if (!aiAvailable) {
      visionFailed = true;
      left.pages.push(i + 1);
      left.reason = "Scanned pages need a connected AI model that can read images";
      continue;
    }
    try {
      logAI("Reading a Scanned Page", `${label}, Pg ${i + 1}: no text layer, reading the image…`);
      const reply = await streamFetchJSON({
        model: MODEL_NAME,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: "Copy all of the text on this page exactly as written, in reading order. Do not summarize or add anything." },
            { type: "image_url", image_url: { url: page.imageBase64 } }
          ]
        }],
        temperature: 0,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "page_text",
            strict: true,
            schema: { type: "object", properties: { text: { type: "string", description: "The text on the page." } }, required: ["text"] }
          }
        }
      }, `Reading ${label}, Pg ${i + 1}`);
      const text = String(reply?.text ?? "").trim();
      if (text) {
        page.rawText = text;
        page.textSource = "image";
      } else {
        left.pages.push(i + 1);
      }
    } catch (err) {
      visionFailed = true;
      left.pages.push(i + 1);
      left.reason = `Scanned pages need an AI model that can read images (${err.message})`;
    }
  }
  if (doc.pages.some(p => p.textSource === "image")) saveCaseState();
  return left;
}
