const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

/**
 * Runs the express-validator chains attached to the current request and
 * converts any failures into a single 422 response with per-field details
 * the React client can map straight back onto its form inputs.
 *
 * @type {import('express').RequestHandler}
 */
function validate(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const details = result.array().map((error) => ({
    field: error.path,
    message: error.msg,
  }));

  return next(ApiError.unprocessable('Validation failed', details));
}

module.exports = validate;
