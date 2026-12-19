const router = require('express').Router();
const { body, param } = require('express-validator');

const Project = require('../models/Project');
const User = require('../models/User');
const Issue = require('../models/Issue');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');

const idParam = param('id').isMongoId().withMessage('Invalid project id');

const createRules = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Project name must be between 2 and 80 characters'),
  body('key')
    .trim()
    .matches(/^[A-Za-z][A-Za-z0-9]{1,9}$/)
    .withMessage('Key must be 2-10 characters, start with a letter, letters and numbers only')
    .customSanitizer((value) => String(value).toUpperCase()),
  body('description')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters'),
];

const updateRules = [
  idParam,
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Project name must be between 2 and 80 characters'),
  body('key')
    .optional()
    .trim()
    .matches(/^[A-Za-z][A-Za-z0-9]{1,9}$/)
    .withMessage('Key must be 2-10 characters, start with a letter, letters and numbers only')
    .customSanitizer((value) => String(value).toUpperCase()),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters'),
];

const addMemberRules = [
  idParam,
  body('email').trim().isEmail().withMessage('Please provide a valid email address').normalizeEmail(),
];

const removeMemberRules = [idParam, param('userId').isMongoId().withMessage('Invalid user id')];

const PROJECT_FIELDS = 'name key description owner members createdAt updatedAt';
const PROJECT_POPULATE = [
  { path: 'owner', select: 'name email role' },
  { path: 'members', select: 'name email role' },
];

/** Loads a project for single-resource routes and enforces visibility. */
async function findVisibleProject(id, userId) {
  const project = await Project.findById(id).populate(PROJECT_POPULATE);
  if (!project || !project.hasAccess(userId)) {
    throw ApiError.notFound('Project not found');
  }
  return project;
}

/** Loads a project and refuses anyone who is not the owner. */
async function findOwnedProject(id, userId) {
  const project = await Project.findById(id);
  if (!project) throw ApiError.notFound('Project not found');
  if (!project.isOwner(userId)) {
    throw ApiError.forbidden('Only the project owner can do that');
  }
  return project;
}

/** GET /api/projects - every project the caller owns or belongs to. */
const listProjects = asyncHandler(async (req, res) => {
  const projects = await Project.find({
    $or: [{ owner: req.user._id }, { members: req.user._id }],
  })
    .sort({ updatedAt: -1 })
    .select(PROJECT_FIELDS)
    .populate(PROJECT_POPULATE);

  // One aggregation instead of one count query per project (avoids N+1).
  const counts = await Issue.aggregate([
    { $match: { project: { $in: projects.map((p) => p._id) } } },
    {
      $group: {
        _id: '$project',
        total: { $sum: 1 },
        open: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
      },
    },
  ]);
  const countByProject = new Map(counts.map((row) => [String(row._id), row]));

  const data = projects.map((project) => {
    const stats = countByProject.get(String(project._id)) || { total: 0, open: 0 };
    return { ...project.toJSON(), issueCount: stats.total, openIssueCount: stats.open };
  });

  res.status(200).json({ success: true, data: { projects: data } });
});

/** POST /api/projects - the caller becomes owner and first member. */
const createProject = asyncHandler(async (req, res) => {
  const { name, key, description } = req.body;

  const project = await Project.create({
    name,
    key,
    description: description || '',
    owner: req.user._id,
    members: [req.user._id],
  });

  const populated = await Project.findById(project._id).populate(PROJECT_POPULATE);

  res.status(201).json({
    success: true,
    message: 'Project created',
    data: { project: { ...populated.toJSON(), issueCount: 0, openIssueCount: 0 } },
  });
});

/** GET /api/projects/:id - includes per-status and per-priority counters. */
const getProject = asyncHandler(async (req, res) => {
  const project = await findVisibleProject(req.params.id, req.user._id);

  const [statusRows, priorityRows, total] = await Promise.all([
    Issue.aggregate([{ $match: { project: project._id } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Issue.aggregate([{ $match: { project: project._id } }, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
    Issue.countDocuments({ project: project._id }),
  ]);

  const toMap = (rows) => Object.fromEntries(rows.map((row) => [row._id, row.count]));

  res.status(200).json({
    success: true,
    data: {
      project: {
        ...project.toJSON(),
        issueCount: total,
        statusCounts: toMap(statusRows),
        priorityCounts: toMap(priorityRows),
      },
    },
  });
});

/** PATCH /api/projects/:id - owner only. */
const updateProject = asyncHandler(async (req, res) => {
  const project = await findOwnedProject(req.params.id, req.user._id);

  ['name', 'key', 'description'].forEach((field) => {
    if (req.body[field] !== undefined) project[field] = req.body[field];
  });
  await project.save();

  const populated = await Project.findById(project._id).populate(PROJECT_POPULATE);
  res.status(200).json({
    success: true,
    message: 'Project updated',
    data: { project: populated.toJSON() },
  });
});

/**
 * DELETE /api/projects/:id - owner only.
 * Issues are removed explicitly rather than relying on DB-level cascades,
 * which MongoDB does not provide.
 */
const deleteProject = asyncHandler(async (req, res) => {
  const project = await findOwnedProject(req.params.id, req.user._id);

  await Promise.all([
    Issue.deleteMany({ project: project._id }),
    Project.deleteOne({ _id: project._id }),
  ]);

  res.status(200).json({ success: true, message: 'Project deleted' });
});

/** POST /api/projects/:id/members - owner adds an account by email. */
const addMember = asyncHandler(async (req, res) => {
  const project = await findOwnedProject(req.params.id, req.user._id);

  const user = await User.findOne({ email: String(req.body.email).toLowerCase() });
  if (!user) {
    throw ApiError.notFound('No account found with that email address', [
      { field: 'email', message: 'No account found with that email address' },
    ]);
  }
  if (project.members.some((id) => String(id) === String(user._id))) {
    throw ApiError.conflict('That user is already a member of this project');
  }

  project.members.push(user._id);
  await project.save();

  const populated = await Project.findById(project._id).populate(PROJECT_POPULATE);
  res.status(200).json({
    success: true,
    message: `${user.name} added to the project`,
    data: { project: populated.toJSON() },
  });
});

/**
 * DELETE /api/projects/:id/members/:userId - owner only.
 * The owner cannot remove themselves; transferring ownership is out of
 * scope for this build and is listed as a known limitation.
 */
const removeMember = asyncHandler(async (req, res) => {
  const project = await findOwnedProject(req.params.id, req.user._id);
  const { userId } = req.params;

  if (String(project.owner) === String(userId)) {
    throw ApiError.badRequest('The project owner cannot be removed');
  }
  if (!project.members.some((id) => String(id) === String(userId))) {
    throw ApiError.notFound('That user is not a member of this project');
  }

  project.members = project.members.filter((id) => String(id) !== String(userId));
  await project.save();

  const populated = await Project.findById(project._id).populate(PROJECT_POPULATE);
  res.status(200).json({
    success: true,
    message: 'Member removed',
    data: { project: populated.toJSON() },
  });
});

router.use(requireAuth);

router.get('/', listProjects);
router.post('/', createRules, validate, createProject);
router.get('/:id', idParam, validate, getProject);
router.patch('/:id', updateRules, validate, updateProject);
router.delete('/:id', idParam, validate, deleteProject);

router.post('/:id/members', addMemberRules, validate, addMember);
router.delete('/:id/members/:userId', removeMemberRules, validate, removeMember);

module.exports = router;
