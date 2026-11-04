// Function Module: docCertificateOfService
window.docCertificateOfService = function docCertificateOfService(ctx, docTitle) {
  const info = ctx.info;
  const serveName = info.serveOnName || ctx.opposingParty;
  const serveAddress = docAddressLines(info.serveOnAddress, ["[Address]", "[City, State ZIP]"]);
  return `
      <div style="page-break-before: always; margin-top: 36pt;">
        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin-bottom: 18pt;">
          CERTIFICATE OF SERVICE
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          I hereby certify that I have this day served a true and correct copy of the foregoing <strong>${esc(docTitle)}</strong> upon ${ctx.opposingRole} by depositing a copy in the United States Mail in a properly addressed envelope with adequate postage affixed thereto, or via electronic service as agreed, addressed to:
        </p>

        <div style="margin-left: 72pt; margin-top: 18pt; margin-bottom: 24pt; line-height: 1.4;">
          <strong>${esc(serveName)}</strong><br>
          ${serveAddress.join("<br>")}
        </div>

        <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
          This _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          ${docSignerLines(ctx).join("<br>")}
        </div>
        <div style="clear: both;"></div>
      </div>`;
}
