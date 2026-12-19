const request = require('supertest');

const createApp = require('../src/app');

/** One stateless app instance shared by every test. */
const app = request(createApp());

let sequence = 0;

/** Registers a user and returns `{ token, user, password }`. */
async function registerUser(overrides = {}) {
  sequence += 1;
  const payload = {
    name: `Test User ${sequence}`,
    email: `user${sequence}.${Date.now()}@example.com`,
    password: 'Password123',
    ...overrides,
  };

  const res = await app.post('/api/auth/register').send(payload);
  if (res.status !== 201) {
    throw new Error(`registerUser failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return { ...res.body.data, password: payload.password };
}

/** Standard `Authorization: Bearer <token>` header. */
function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}

/** Creates a project owned by the user behind `token`. */
async function createProject(token, overrides = {}) {
  const res = await app
    .post('/api/projects')
    .set(bearer(token))
    .send({ name: 'Cloud Platform', key: 'CLD', description: 'Internal platform work', ...overrides });

  if (res.status !== 201) {
    throw new Error(`createProject failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return res.body.data.project;
}

/** Creates an issue inside `projectId`. */
async function createIssue(token, projectId, overrides = {}) {
  const res = await app
    .post('/api/issues')
    .set(bearer(token))
    .send({
      project: projectId,
      title: 'API returns 500 on deploy',
      description: 'Deploying a service fails intermittently with a 500 from the gateway.',
      priority: 'high',
      ...overrides,
    });

  if (res.status !== 201) {
    throw new Error(`createIssue failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return res.body.data.issue;
}

/** Convenience for listing issues: `listIssues(token, projectId, 'status=open')`. */
function listIssues(token, projectId, queryString = '') {
  const suffix = queryString ? `&${queryString}` : '';
  return app.get(`/api/issues?project=${projectId}${suffix}`).set(bearer(token));
}

module.exports = { app, registerUser, bearer, createProject, createIssue, listIssues };
