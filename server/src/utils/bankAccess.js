// Who can see a subject or topic: approved ones (older records have no status) for everyone,
// plus a company's own requests while they wait for approval.
const LIVE = { status: { $nin: ['pending', 'rejected'] } };
const visibleTo = (user) => (user && user.role === 'employer' && user.company ? { $or: [LIVE, { company: user.company }] } : LIVE);
module.exports = { LIVE, visibleTo };
