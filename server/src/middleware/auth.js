const mongoose = require('mongoose');

const User = require('../models/User');
const Project = require('../models/Project');
const Issue = require('../models/Issue');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/token');

/**
 * Verifies `Authorization: Bearer <token>` and attaches `req.user`.
 * Runs first on every protected route.
 */
const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) throw ApiError.unauthorized('Missing authentication token');

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    throw ApiError.unauthorized(
      err.name === 'TokenExpiredError'
        ? 'Session expired, please sign in again'
        : 'Invalid authentication token'
    );
  }

  const user = await User.findById(payload.sub);
  if (!user) throw ApiError.unauthorized('This account no longer exists');

  req.user = user;
  return next();
});

/**
 * Resolves the project the request is about and attaches it as `req.project`.
 *
 * The id is read from, in order: `:projectId` route params, the `project`
 * query string, then the `project` body field — which lets both
 * `/api/projects/:projectId` and the flat `/api/issues?project=` routes
 * share a single guard.
 *
 * A project that does not exist *and* a project the caller cannot see both
 * answer 404, so the API never confirms that a private project exists.
 */
const requireProjectAccess = asyncHandler(async (req, _res, next) => {
  const projectId =
    req.params.projectId || req.query.project || req.body.project || null;

  if (!projectId) throw ApiError.badRequest('A project id is required');
  if (!mongoose.isValidObjectId(projectId)) {
    throw ApiError.badRequest('Invalid project id');
  }

  const project = await Project.findById(projectId);
  if (!project || !project.hasAccess(req.user._id)) {
    throw ApiError.notFound('Project not found');
  }

  req.project = project;
  return next();
});

/**
 * Resolves `:id` into an issue (`req.issue`) plus its owning project
 * (`req.project`), applying the same 404-not-403 rule as above.
 */
const requireIssueAccess = asyncHandler(async (req, _res, next) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest('Invalid issue id');

  const issue = await Issue.findById(id);
  if (!issue) throw ApiError.notFound('Issue not found');

  const project = await Project.findById(issue.project);
  if (!project || !project.hasAccess(req.user._id)) {
    throw ApiError.notFound('Issue not found');
  }

  req.issue = issue;
  req.project = project;
  return next();
});

module.exports = { requireAuth, requireProjectAccess, requireIssueAccess };
