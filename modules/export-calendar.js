// Function Module: exportCaseCalendar
// Downloads the case's due dates and clerk calendar as an .ics file (issue #96); CalendarExport builds it.
window.exportCaseCalendar = function exportCaseCalendar() {
  const { ics, count, responses, clerk, limitations = 0, deadlines = 0 } = CalendarExport.buildIcs(caseData, { appUrl: `${location.origin}/` });
  if (!count) {
    notify("There are no dates to export yet: no deadline is open and the clerk calendar is empty.", "info");
    return;
  }
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `opencase-calendar-${DiscoveryResponse.todayIso()}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const parts = [];
  if (responses) parts.push(`${responses} response deadline${responses === 1 ? "" : "s"}`);
  if (deadlines) parts.push(`${deadlines} other deadline${deadlines === 1 ? "" : "s"}`);
  if (clerk) parts.push(`${clerk} clerk calendar date${clerk === 1 ? "" : "s"}`);
  if (limitations) parts.push(`${limitations} filing limit${limitations === 1 ? "" : "s"}`);
  notify(`Exported ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]}. Open the file with your calendar app; importing a newer export updates these entries.`, "info");
};
