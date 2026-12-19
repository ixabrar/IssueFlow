const router = require('express').Router();
const { body, param, query } = require('express-validator');

const Issue = require('../models/Issue');
const Project = require('../models/Project');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const {
  requireAuth,
  requireProjectAccess,
  requireIssueAccess,
} = require('../middleware/auth');
const {
  ISSUE_STATUSES,
  ISSUE_PRIORITIES,
  ISSUE_SORT_FIELDS,
} = require('../utils/constants');

const idParam = param('id').isMongoId().withMessage('Invalid issue id');
const commentParam = param('commentId').isMongoId().withMessage('Invalid comment id');

/** `project` is a required body field when creating an issue. */
const createRules = [
  body('project').isMongoId().withMessage('A valid project id is required'),
  body('title')
    .trim()
    .isLength({ min: 3, max: 140 })
    .withMessage('Title must be between 3 and 140 characters'),
  body('description')
    .trim()
    .isLength({ min: 10, max: 5000 })
    .withMessage('Description must be between 10 and 5000 characters'),
  body('priority')
    .optional()
    .isIn(ISSUE_PRIORITIES)
    .withMessage(`Priority must be one of: ${ISSUE_PRIORITIES.join(', ')}`),
  body('status')
    .optional()
    .isIn(ISSUE_STATUSES)
    .withMessage(`Status must be one of: ${ISSUE_STATUSES.join(', ')}`),
  body('resolution')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Resolution cannot exceed 1000 characters'),
  body('assignee')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('Invalid assignee id'),
  body('labels')
    .optional()
    .isArray({ max: 10 })
    .withMessage('Up to 10 labels are allowed'),
  body('labels.*')
    .optional()
    .trim()
    .isLength({ min: 1, max: 24 })
    .withMessage('Each label must be 1-24 characters'),
];

const updateRules = [
  idParam,
  body('title')
    .optional()
    .trim()
    .isLength({ min: 3, max: 140 })
    .withMessage('Title must be between 3 and 140 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ min: 10, max: 5000 })
    .withMessage('Description must be between 10 and 5000 characters'),
  body('status')
    .optional()
    .isIn(ISSUE_STATUSES)
    .withMessage(`Status must be one of: ${ISSUE_STATUSES.join(', ')}`),
  body('priority')
    .optional()
    .isIn(ISSUE_PRIORITIES)
    .withMessage(`Priority must be one of: ${ISSUE_PRIORITIES.join(', ')}`),
  body('resolution')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Resolution cannot exceed 1000 characters'),
  body('assignee')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('Invalid assignee id'),
  body('labels')
    .optional()
    .isArray({ max: 10 })
    .withMessage('Up to 10 labels are allowed'),
];

const listRules = [
  query('project').isMongoId().withMessage('A valid project id is required'),
  query('status').optional().isIn(ISSUE_STATUSES).withMessage('Unknown status filter'),
  query('priority').optional().isIn(ISSUE_PRIORITIES).withMessage('Unknown priority filter'),
  query('sort')
    .optional()
    .isIn(Object.keys(ISSUE_SORT_FIELDS))
    .withMessage(`Sort must be one of: ${Object.keys(ISSUE_SORT_FIELDS).join(', ')}`),
];

const commentRules = [
  idParam,
  body('body')
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage('Comment must be between 1 and 2000 characters'),
];

const ISSUE_POPULATE = [
  { path: 'reporter', select: 'name email role' },
  { path: 'assignee', select: 'name email role' },
  { path: 'project', select: 'name key' },
];

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/** Strips regex metacharacters so free-text search cannot become ReDoS. */
function escapeRegex(value) {
  return String(value).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Reads page/limit defensively: non-numbers fall back, big limits clamp. */
function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(query.limit, 10) || DEFAULT_LIMIT));
  return { page, limit };
}

/**
 * GET /api/issues?project=<id>&status=&priority=&assignee=&q=&sort=&page=&limit=
 * Filterable, sortable, paginated list scoped to one project.
 */
const listIssues = asyncHandler(async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const filter = { project: req.project._id };

  if (req.query.status) filter.status = req.query.status;
  if (req.query.priority) filter.priority = req.query.priority;
  // "unassigned" is a sentinel the UI sends instead of an empty value.
  if (req.query.assignee) {
    filter.assignee = req.query.assignee === 'unassigned' ? null : req.query.assignee;
  }
  if (req.query.q && String(req.query.q).trim()) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ title: rx }, { description: rx }];
  }

  const sort = ISSUE_SORT_FIELDS[req.query.sort] || ISSUE_SORT_FIELDS.newest;

  const [issues, total] = await Promise.all([
    Issue.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(ISSUE_POPULATE)
      .select('-comments'),
    Issue.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      issues,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    },
  });
});

/** POST /api/issues - the caller becomes the reporter. */
const createIssue = asyncHandler(async (req, res) => {
  const { title, description, priority, assignee, labels, status, resolution } = req.body;

  // Claim the next number before writing the issue. A single `$inc` is atomic
  // in MongoDB, so two requests racing here receive two different numbers —
  // a read followed by a write could hand the same one out twice.
  const counter = await Project.findOneAndUpdate(
    { _id: req.project._id },
    { $inc: { issueSeq: 1 } },
    { new: true, select: 'issueSeq' }
  );
  if (!counter) throw ApiError.notFound('Project not found');

  const issue = await Issue.create({
    key: `${req.project.key}-${counter.issueSeq}`,
    title,
    description,
    priority: priority || 'medium',
    status: status || 'open',
    resolution: resolution || '',
    assignee: assignee || null,
    labels: Array.isArray(labels) ? labels : [],
    project: req.project._id,
    reporter: req.user._id,
  });

  const populated = await Issue.findById(issue._id).populate(ISSUE_POPULATE);

  res.status(201).json({ success: true, message: 'Issue created', data: { issue: populated } });
});

/** GET /api/issues/:id - the issue plus its full comment thread. */
const getIssue = asyncHandler(async (req, res) => {
  const issue = await Issue.findById(req.issue._id)
    .populate(ISSUE_POPULATE)
    .populate({ path: 'comments.author', select: 'name email role' });

  res.status(200).json({ success: true, data: { issue } });
});

/**
 * PATCH /api/issues/:id
 * Any project member may edit. The Issue model itself rejects a terminal
 * status that arrives without a resolution note, and that validation error
 * is converted to a 422 by the global error handler.
 */
const updateIssue = asyncHandler(async (req, res) => {
  const { issue } = req;

  ['title', 'description', 'status', 'priority', 'assignee', 'resolution', 'labels'].forEach(
    (field) => {
      if (req.body[field] !== undefined) issue[field] = req.body[field];
    }
  );

  // Reopening an issue makes the old resolution stale.
  if (issue.status !== 'resolved' && issue.status !== 'closed') issue.resolution = '';

  await issue.save();

  const populated = await Issue.findById(issue._id)
    .populate(ISSUE_POPULATE)
    .populate({ path: 'comments.author', select: 'name email role' });

  res.status(200).json({ success: true, message: 'Issue updated', data: { issue: populated } });
});

/**
 * DELETE /api/issues/:id
 * Restricted to the reporter, the project owner or an admin — ordinary
 * members can report and discuss but not destroy other people's work.
 */
const deleteIssue = asyncHandler(async (req, res) => {
  const { issue, project } = req;

  const isReporter = String(issue.reporter) === String(req.user._id);
  if (!isReporter && !project.isOwner(req.user._id) && req.user.role !== 'admin') {
    throw ApiError.forbidden(
      'Only the reporter, the project owner or an admin can delete this issue'
    );
  }

  await Issue.deleteOne({ _id: issue._id });
  res.status(200).json({ success: true, message: 'Issue deleted' });
});

/** POST /api/issues/:id/comments - appends and returns the new comment. */
const addComment = asyncHandler(async (req, res) => {
  const { issue } = req;

  issue.comments.push({ author: req.user._id, body: req.body.body });
  await issue.save();

  const created = issue.comments[issue.comments.length - 1];
  await Issue.populate(created, { path: 'author', select: 'name email role' });

  res.status(201).json({ success: true, message: 'Comment added', data: { comment: created } });
});

/** DELETE /api/issues/:id/comments/:commentId - author, owner or admin. */
const deleteComment = asyncHandler(async (req, res) => {
  const { issue, project } = req;

  const comment = issue.comments.id(req.params.commentId);
  if (!comment) throw ApiError.notFound('Comment not found');

  const isAuthor = String(comment.author) === String(req.user._id);
  const canModerate = project.isOwner(req.user._id) || req.user.role === 'admin';
  if (!isAuthor && !canModerate) {
    throw ApiError.forbidden('You can only delete your own comments');
  }

  comment.deleteOne();
  await issue.save();

  res.status(200).json({ success: true, message: 'Comment deleted' });
});

router.use(requireAuth);

router.get('/', listRules, validate, requireProjectAccess, listIssues);
router.post('/', createRules, validate, requireProjectAccess, createIssue);

router.get('/:id', idParam, validate, requireIssueAccess, getIssue);
router.patch('/:id', updateRules, validate, requireIssueAccess, updateIssue);
router.delete('/:id', idParam, validate, requireIssueAccess, deleteIssue);

router.post('/:id/comments', commentRules, validate, requireIssueAccess, addComment);
router.delete(
  '/:id/comments/:commentId',
  [idParam, commentParam],
  validate,
  requireIssueAccess,
  deleteComment
);

module.exports = router;
