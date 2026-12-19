const router = require('express').Router();

const Issue = require('../models/Issue');
const Project = require('../models/Project');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { ISSUE_STATUSES, ISSUE_PRIORITIES } = require('../utils/constants');

/** Counts every enum value, including the zeros, so charts stay stable. */
function zeroFilled(rows, enumValues) {
  const counts = Object.fromEntries(enumValues.map((value) => [value, 0]));
  rows.forEach((row) => {
    counts[row._id] = row.count;
  });
  return counts;
}

/**
 * GET /api/dashboard/overview
 * Aggregates for the signed-in user across every project they can see:
 * totals, counts by status and by priority, per-project summaries and the
 * most recently touched issues. Everything comes from four queries
 * rather than loading documents into memory.
 */
const getOverview = asyncHandler(async (req, res) => {
  const projects = await Project.find({
    $or: [{ owner: req.user._id }, { members: req.user._id }],
  })
    .select('name key')
    .sort({ updatedAt: -1 });

  const projectIds = projects.map((project) => project._id);
  const match = { project: { $in: projectIds } };

  const [statusRows, priorityRows, projectRows, recentIssues, total] = await Promise.all([
    Issue.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Issue.aggregate([{ $match: match }, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
    Issue.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$project',
          total: { $sum: 1 },
          open: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
        },
      },
    ]),
    Issue.find({ project: { $in: projectIds } })
      .sort({ updatedAt: -1 })
      .limit(8)
      .populate([
        { path: 'reporter', select: 'name email' },
        { path: 'assignee', select: 'name email' },
        { path: 'project', select: 'name key' },
      ])
      .select('key title status priority updatedAt project reporter assignee'),
    Issue.countDocuments(match),
  ]);

  const countByProject = new Map(projectRows.map((row) => [String(row._id), row]));

  res.status(200).json({
    success: true,
    data: {
      total,
      projectCount: projects.length,
      statusCounts: zeroFilled(statusRows, ISSUE_STATUSES),
      priorityCounts: zeroFilled(priorityRows, ISSUE_PRIORITIES),
      projects: projects.map((project) => {
        const stats = countByProject.get(String(project._id)) || { total: 0, open: 0 };
        return {
          _id: project._id,
          name: project.name,
          key: project.key,
          issueCount: stats.total,
          openIssueCount: stats.open,
        };
      }),
      recentIssues,
    },
  });
});

router.use(requireAuth);
router.get('/overview', getOverview);

module.exports = router;
