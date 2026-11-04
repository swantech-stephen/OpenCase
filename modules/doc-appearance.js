// Function Module: docAppearance
window.docAppearance = function docAppearance(ctx) {
  return ctx.represented
    ? `${ctx.activeRole}, by and through undersigned counsel,`
    : `${ctx.activeRole}, Pro Se,`;
}
