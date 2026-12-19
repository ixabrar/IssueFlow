const router = require('express').Router();

const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');

/** Strips regex metacharacters so free-text search cannot become ReDoS. */
function escapeRegex(value) {
  return String(value).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * GET /api/users?q=
 * Small directory used by the assignee picker. Auth is required so a
 * company's member list is never public.
 */
const listUsers = asyncHandler(async (req, res) => {
  const filter = {};
  const q = req.query.q && String(req.query.q).trim();

  if (q) {
    const rx = { $regex: escapeRegex(q), $options: 'i' };
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const users = await User.find(filter)
    .sort({ name: 1 })
    .limit(50)
    .select('name email role');

  res.status(200).json({ success: true, data: { users } });
});

router.use(requireAuth);
router.get('/', listUsers);

module.exports = router;
