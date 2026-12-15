// Function Module: exportCaseCalendar
// Downloads the case's due dates and clerk calendar as an .ics file (issue #96); CalendarExport builds it.
window.exportCaseCalendar = function exportCaseCalendar() {
  const { ics, count, responses, clerk } = CalendarExport.buildIcs(caseData, { appUrl: `${location.origin}/` });
  if (!count) {
    notify("There are no dates to export yet: no response is due and the clerk calendar is empty.", "info");
    return;
  }
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `opencase-calendar-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const parts = [];
  if (responses) parts.push(`${responses} response deadline${responses === 1 ? "" : "s"}`);
  if (clerk) parts.push(`${clerk} clerk calendar date${clerk === 1 ? "" : "s"}`);
  notify(`Exported ${parts.join(" and ")}. Open the file with your calendar app; importing a newer export updates these entries.`, "info");
};
