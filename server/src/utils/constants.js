/**
 * Shared domain vocabulary. Keeping these in one place lets the API,
 * the tests and the React client agree on the same values.
 */

const ISSUE_STATUSES = ['open', 'in_progress', 'review', 'resolved', 'closed'];
const ISSUE_PRIORITIES = ['low', 'medium', 'high', 'critical'];
const USER_ROLES = ['member', 'admin'];

/** Statuses that are considered "finished" and therefore require a resolution note. */
const CLOSED_STATUSES = ['resolved', 'closed'];

/** Fields a client is allowed to sort an issue list by. */
const ISSUE_SORT_FIELDS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  updated: { updatedAt: -1 },
  priority: { priorityRank: -1, createdAt: -1 },
};

module.exports = {
  ISSUE_STATUSES,
  ISSUE_PRIORITIES,
  USER_ROLES,
  CLOSED_STATUSES,
  ISSUE_SORT_FIELDS,
};
