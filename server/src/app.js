const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const projectRoutes = require('./routes/projects');
const issueRoutes = require('./routes/issues');
const dashboardRoutes = require('./routes/dashboard');
const { notFound, errorHandler } = require('./middleware/error');

/**
 * Builds the Express application without binding a port, so the same
 * instance can be exercised by supertest in tests and listened on in dev.
 *
 * @returns {import('express').Express}
 */
function createApp() {
  const app = express();

  app.use(
    cors({
      origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Liveness probe used by the client to show an "API offline" banner.
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ success: true, message: 'IssueFlow API is healthy' });
  });

  // One router per resource.
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/issues', issueRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
