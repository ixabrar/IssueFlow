const mongoose = require('mongoose');

const { ISSUE_STATUSES, ISSUE_PRIORITIES } = require('../utils/constants');

/**
 * Numeric stand-in for `priority`.
 *
 * The enum values cannot be sorted as strings: alphabetically "medium" comes
 * after "low" and "critical" comes first, so a plain `sort({ priority: -1 })`
 * returns mediums ahead of criticals. Mirroring the severity as a number lets
 * the list query sort by what the user actually means by "highest priority".
 * The field is `select: false` so it never shows up in an API response.
 */
const PRIORITY_RANK = { low: 0, medium: 1, high: 2, critical: 3 };

const commentSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    body: {
      type: String,
      required: [true, 'Comment body is required'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [2000, 'Comment cannot exceed 2000 characters'],
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

const issueSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Issue title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [140, 'Title cannot exceed 140 characters'],
    },
    description: {
      type: String,
      required: [true, 'Issue description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [5000, 'Description cannot exceed 5000 characters'],
    },
    /**
     * Human-readable identifier, e.g. `MOB-1`.
     *
     * Written once at creation from the project's key plus an atomic
     * per-project counter (see `Project.issueSeq`), so it is stable for the
     * life of the issue and safe to paste into a commit message or a chat.
     * It is denormalised rather than computed on read so listing issues never
     * needs a second lookup to display it.
     */
    key: {
      type: String,
      required: [true, 'Issue key is required'],
      trim: true,
      match: [
        /^[A-Z][A-Z0-9]{1,9}-\d{1,10}$/,
        'Issue key must look like PROJECT-1',
      ],
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    status: {
      type: String,
      enum: ISSUE_STATUSES,
      default: 'open',
    },
    priority: {
      type: String,
      enum: ISSUE_PRIORITIES,
      default: 'medium',
    },
    // Kept in sync with `priority` by the pre-save hook below.
    priorityRank: {
      type: Number,
      default: 0,
      select: false,
    },
    labels: [
      {
        type: String,
        trim: true,
        lowercase: true,
        maxlength: 24,
      },
    ],
    // Required once an issue reaches a terminal status (see issue validation).
    resolution: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    comments: [commentSchema],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Compound indexes back the two hottest list queries: "everything open in
// this project" and "everything critical in this project". The second one
// mirrors `priority` numerically so `sort=priority` can use an index instead
// of sorting in memory.
issueSchema.index({ project: 1, status: 1 });
issueSchema.index({ project: 1, priority: 1, createdAt: -1 });
issueSchema.index({ project: 1, priorityRank: -1, createdAt: -1 });
issueSchema.index({ project: 1, assignee: 1 });

// Derive the sortable rank whenever the document is written, so it can never
// drift away from the enum it mirrors.
issueSchema.pre('save', function syncPriorityRank(next) {
  this.priorityRank = PRIORITY_RANK[this.priority] ?? 0;
  next();
});

// A closing note explains *how* it was fixed or why it will not be fixed.
issueSchema.pre('save', function requireResolutionOnClose(next) {
  const terminal = ['resolved', 'closed'];
  if (terminal.includes(this.status) && !this.resolution.trim()) {
    const err = new mongoose.Error.ValidationError();
    err.addError(
      'resolution',
      new mongoose.Error.ValidatorError({
        path: 'resolution',
        message: 'A resolution note is required when resolving or closing an issue',
        value: this.resolution,
      })
    );
    return next(err);
  }
  return next();
});

// The list view excludes comments with .select('-comments'), so guard this.
issueSchema.virtual('commentCount').get(function commentCount() {
  return Array.isArray(this.comments) ? this.comments.length : 0;
});

module.exports = mongoose.model('Issue', issueSchema);
