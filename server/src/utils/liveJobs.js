// Which jobs the public sees: approved, and not past the "Apply by" date.
// That date is saved as midnight, so compare with the start of today: a job stays open through its last day.
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const liveJobs = () => ({ status: 'approved', $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: startOfToday() } }] });

module.exports = { liveJobs };
