// Function Module: docSignerLines
window.docSignerLines = function docSignerLines(ctx) {
  const info = ctx.info;
  if (ctx.represented) {
    return [
      `<strong>${esc(info.counselName)}</strong>`,
      `Georgia Bar No. ${esc(info.counselBarNumber)}`,
      ...(info.counselFirm ? [esc(info.counselFirm)] : []),
      `Attorney for ${ctx.activeRole}`
    ];
  }
  return [`<strong>${esc(ctx.activeParty)}</strong>, ${ctx.activeRole} Pro Se`];
}
