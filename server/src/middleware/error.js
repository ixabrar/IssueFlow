const ApiError = require('../utils/ApiError');

/** 404 handler for any request that fell through the router stack. */
function notFound(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} does not exist`));
}

/**
 * Central error funnel. Every thrown/rejected error in the app lands here
 * and leaves as one consistent JSON envelope:
 *
 *   { "success": false, "message": "...", "errors": [{ "field", "message" }] }
 *
 * Mongoose errors are translated into meaningful HTTP statuses instead of
 * leaking raw driver messages to the client.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let apiError;

  if (err instanceof ApiError) {
    apiError = err;
  } else if (err.name === 'CastError') {
    apiError = ApiError.badRequest(`Invalid value supplied for "${err.path}"`);
  } else if (err.name === 'ValidationError') {
    apiError = ApiError.unprocessable(
      'Validation failed',
      Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }))
    );
  } else if (err.code === 11000) {
    const fields = Object.keys(err.keyValue || {});
    apiError = ApiError.conflict(
      `A record with that ${fields.join(' and ')} already exists`,
      fields.map((f) => ({ field: f, message: 'Must be unique' }))
    );
  } else if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    // body-parser rejects malformed JSON before any route runs.
    apiError = ApiError.badRequest('Request body is not valid JSON');
  } else {
    apiError = ApiError.internal(
      process.env.NODE_ENV === 'production'
        ? 'Something went wrong on our end'
        : err.message || 'Something went wrong on our end'
    );
    apiError.stack = err.stack;
  }

  const payload = {
    success: false,
    message: apiError.message,
  };
  if (apiError.details && apiError.details.length) payload.errors = apiError.details;

  if (apiError.statusCode >= 500) {
    // Full stack only outside of tests so CI output stays readable.
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.error(`[error] ${req.method} ${req.originalUrl}`, err);
    }
  }

  res.status(apiError.statusCode).json(payload);
}

module.exports = { notFound, errorHandler };
