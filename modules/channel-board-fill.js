// Function Module: fillChannelBoard (#1309). The AI fills the channel board from the person's own pictures and farm
// log (ChannelBoardAI): each picture is looked at once, through the shared pool; a picked one becomes a background
// photo, shrunk for the board. With no model, file names and the person's own notes decide.

/** A data: picture made small enough for a board post */
window.channelBoardShrink = async function channelBoardShrink(dataUrl) {
  try { return await channelBoardPicture(await (await fetch(dataUrl)).blob()); } catch { return ""; }
};

/**
 * Looks through the pictures and the farm log and puts what suits a public screen on the board. Returns
 * { looked, photos, drafts, played, waiting, byModel }. onProgress(done, total) as pictures are looked at.
 */
window.fillChannelBoard = async function fillChannelBoard({ useModel = !!window.aiAvailable, outside = false, max = 24, onProgress = null, now = new Date() } = {}) {
  const out = { looked: 0, photos: 0, drafts: 0, played: 0, waiting: 0, byModel: 0 };
  const count = r => { if (r.played) out.played++; else if (r.suggestion) out.waiting++; return !r.error && !r.skipped; };
  for (const d of ChannelBoardAI.freshDrafts(caseData, now)) if (count(ChannelBoard.suggest(caseData, d))) out.drafts++;
  const cands = ChannelBoardAI.photoCandidates(caseData, { max });
  let done = 0;
  await Promise.all(cands.map(async cand => {
    let verdict = null;
    if (useModel && typeof streamFetchJSON === "function") {
      try {
        const work = () => streamFetchJSON({ model: MODEL_NAME, messages: ChannelBoardAI.photoMessages(cand), temperature: 0, response_format: ChannelBoardAI.PHOTO_SCHEMA }, `Channel board photo: ${cand.name}`);
        const reply = await (window.agentPool ? agentPool.run(work, { label: `Channel board · ${cand.name}`, group: "channel-board", outside }) : work());
        verdict = ChannelBoardAI.photoVerdict(typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply, cand);
        out.byModel++;
      } catch { verdict = null; }
    }
    if (!verdict) verdict = ChannelBoardAI.photoFallback(cand);
    out.looked++;
    if (verdict.use) {
      const image = await channelBoardShrink(cand.image);
      if (image && count(ChannelBoard.suggest(caseData, ChannelBoardAI.photoPost(cand, verdict, image)))) out.photos++;
    } else {
      // looked at and passed over: not looked at again
      const b = ChannelBoard.state(caseData);
      if (!b.dismissed.includes(cand.src)) b.dismissed = [...b.dismissed, cand.src].slice(-500);
    }
    done++;
    if (onProgress) onProgress(done, cands.length);
  }));
  if (out.drafts || out.looked) saveCaseState();
  if (window.caseChannelBus && window.caseChannelGenre) caseChannelSend();
  return out;
};
