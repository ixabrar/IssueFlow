const router = require('express').Router();
const { body } = require('express-validator');

const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { signToken } = require('../utils/token');

const registerRules = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be between 2 and 60 characters'),
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be at least 8 characters')
    .matches(/[a-zA-Z]/)
    .withMessage('Password must contain at least one letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number'),
];

const loginRules = [
  body('email').trim().isEmail().withMessage('Please provide a valid email address').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];

/** POST /api/auth/register - creates an account and signs it in immediately. */
const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw ApiError.conflict('An account with that email already exists', [
      { field: 'email', message: 'An account with that email already exists' },
    ]);
  }

  const user = await User.create({ name, email, password });

  res.status(201).json({
    success: true,
    message: 'Account created successfully',
    data: { token: signToken(user._id), user: user.toJSON() },
  });
});

/**
 * POST /api/auth/login
 * Unknown email and wrong password deliberately return the identical
 * 401 so the API cannot be used to enumerate registered addresses.
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user) throw ApiError.unauthorized('Incorrect email or password');

  if (!(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Incorrect email or password');
  }

  res.status(200).json({
    success: true,
    message: 'Signed in successfully',
    data: { token: signToken(user._id), user: user.toJSON() },
  });
});

/** GET /api/auth/me - the profile behind the current token. */
const me = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: { user: req.user.toJSON() } });
});

router.post('/register', registerRules, validate, register);
router.post('/login', loginRules, validate, login);
router.get('/me', requireAuth, me);

module.exports = router;
