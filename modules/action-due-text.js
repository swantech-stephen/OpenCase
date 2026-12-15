// Function Module: actionDueDate, actionDueText
/** "Nov 12, 2026" for a YYYY-MM-DD day */
window.actionDueDate = function actionDueDate(day) {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? String(day)
    : date.toLocaleDateString(uiLocale(), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "Overdue by 3 days (due Oct 1, 2026)", "Due today", "Due in 5 days (Nov 9, 2026)" or "Due Dec 3, 2026" */
window.actionDueText = function actionDueText(item) {
  const date = actionDueDate(item.dueOn);
  const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
  // A due date that fell on a weekend or court holiday says so (issue #96)
  const moved = item.dueMovedFrom ? `; moved from ${actionDueDate(item.dueMovedFrom)}, ${item.dueMovedReason}` : "";
  if (item.daysLeft < 0) return `Overdue by ${days(-item.daysLeft)} (due ${date}${moved})`;
  if (item.daysLeft === 0) return `Due today (${date}${moved})`;
  if (item.urgency === "soon") return `Due in ${days(item.daysLeft)} (${date}${moved})`;
  return moved ? `Due ${date} (${moved.slice(2)})` : `Due ${date}`;
}
