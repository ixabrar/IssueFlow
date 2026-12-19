const mongoose = require('mongoose');

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      minlength: [2, 'Project name must be at least 2 characters'],
      maxlength: [80, 'Project name cannot exceed 80 characters'],
    },
    // Short human-friendly identifier used as a prefix on issue keys, e.g. OPS-14.
    key: {
      type: String,
      required: [true, 'Project key is required'],
      uppercase: true,
      trim: true,
      match: [
        PROJECT_KEY_PATTERN,
        'Project key must be 2-10 characters, start with a letter and contain only letters or numbers',
      ],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    /**
     * Monotonic counter behind issue keys (`PAY-1`, `PAY-2`, …).
     *
     * Incremented with a single atomic `$inc` when an issue is created, which
     * is what makes keys unique even when two requests race — a read-then-write
     * would hand out the same number twice. `select: false` keeps the raw
     * counter out of API responses; the derived key lives on the issue itself.
     */
    issueSeq: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

projectSchema.index({ name: 'text', key: 'text' });

/**
 * Normalises an id that may be a raw ObjectId, a string or a populated
 * user document into a comparable string. Access checks run against
 * `.populate('members owner')` results, so plain `String(id)` would yield
 * "[object Object]" and lock every caller out.
 */
function toId(value) {
  if (!value) return null;
  if (typeof value === 'object') return String(value._id ?? value.id ?? value);
  return String(value);
}

// The owner always belongs to the member list so access checks stay simple.
projectSchema.pre('save', function ensureOwnerIsMember(next) {
  const isMember = this.members.some((id) => toId(id) === toId(this.owner));
  if (!isMember) this.members.unshift(this.owner);
  next();
});

projectSchema.methods.isOwner = function isOwner(userId) {
  return toId(this.owner) === toId(userId);
};

projectSchema.methods.hasAccess = function hasAccess(userId) {
  const target = toId(userId);
  // `members` is undefined when the query excluded it with .select().
  if (!this.members) return this.isOwner(target);
  return this.isOwner(target) || this.members.some((id) => toId(id) === target);
};

// Guarded because list views select only `name key`, leaving members out.
// Returning undefined (rather than a fabricated 0) drops the key from the
// JSON payload, so a response never claims a count it did not actually read.
projectSchema.virtual('memberCount').get(function memberCount() {
  return Array.isArray(this.members) ? this.members.length : undefined;
});

module.exports = mongoose.model('Project', projectSchema);
