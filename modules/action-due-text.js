// Function Module: actionDueDate, actionDueText
/** "Nov 12, 2026" for a YYYY-MM-DD day */
window.actionDueDate = function actionDueDate(day) {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? String(day)
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "Overdue by 3 days (due Oct 1, 2026)", "Due today", "Due in 5 days (Nov 9, 2026)" or "Due Dec 3, 2026" */
window.actionDueText = function actionDueText(item) {
  const date = actionDueDate(item.dueOn);
  const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
  if (item.daysLeft < 0) return `Overdue by ${days(-item.daysLeft)} (due ${date})`;
  if (item.daysLeft === 0) return `Due today (${date})`;
  if (item.urgency === "soon") return `Due in ${days(item.daysLeft)} (${date})`;
  return `Due ${date}`;
}
