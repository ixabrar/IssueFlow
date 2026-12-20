const { app, registerUser, bearer, createProject, createIssue, listIssues } = require('./helpers');

describe('POST /api/issues', () => {
  it('creates an issue and records the caller as reporter', async () => {
    const { token, user } = await registerUser();
    const project = await createProject(token);

    const res = await app.post('/api/issues').set(bearer(token)).send({
      project: project.id,
      title: 'Gateway times out under load',
      description: 'Requests to /api/deploy time out when concurrency exceeds 50.',
      priority: 'critical',
      labels: ['backend', 'perf'],
    });

    expect(res.status).toBe(201);
    expect(res.body.data.issue).toMatchObject({
      status: 'open',
      priority: 'critical',
      labels: ['backend', 'perf'],
    });
    expect(res.body.data.issue.reporter.id).toBe(user.id);
    expect(res.body.data.issue.project.id).toBe(project.id);
    expect(res.body.data.issue.project.key).toBe('CLD');
  });

  it('numbers issues per project as PROJECT-1, PROJECT-2, …', async () => {
    const { token } = await registerUser();
    const first = await createProject(token, { name: 'First', key: 'ONE' });
    const second = await createProject(token, { name: 'Second', key: 'TWO' });

    const one = await createIssue(token, first.id, { title: 'First issue raised' });
    const two = await createIssue(token, first.id, { title: 'Second issue raised' });
    // A different project restarts its own sequence at 1.
    const other = await createIssue(token, second.id, { title: 'Issue in the other project' });

    expect(one.key).toBe('ONE-1');
    expect(two.key).toBe('ONE-2');
    expect(other.key).toBe('TWO-1');
  });

  it('hands out unique keys when issues are created concurrently', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    const created = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        createIssue(token, project.id, { title: `Concurrent issue number ${i}` })
      )
    );

    const keys = created.map((issue) => issue.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual(['CLD-1', 'CLD-2', 'CLD-3', 'CLD-4', 'CLD-5', 'CLD-6']);
  });

  it('rejects a title shorter than 3 characters with 422', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    const res = await app
      .post('/api/issues')
      .set(bearer(token))
      .send({ project: project.id, title: 'x', description: 'A perfectly valid description here.' });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'title' })])
    );
  });

  it('requires a project id with 422', async () => {
    const { token } = await registerUser();

    const res = await app
      .post('/api/issues')
      .set(bearer(token))
      .send({ title: 'No project here', description: 'This should not be accepted at all.' });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'project' })])
    );
  });

  it('returns 404 for a project the caller cannot access', async () => {
    const owner = await registerUser();
    const outsider = await registerUser();
    const project = await createProject(owner.token);

    const res = await app.post('/api/issues').set(bearer(outsider.token)).send({
      project: project.id,
      title: 'Sneaky issue',
      description: 'Should never be persisted anywhere.',
    });

    expect(res.status).toBe(404);
  });
});

describe('GET /api/issues', () => {
  it('filters by status and priority', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id, { status: 'open', priority: 'high' });
    await createIssue(token, project.id, { status: 'closed', priority: 'low', resolution: 'n/a' });
    await createIssue(token, project.id, { status: 'open', priority: 'low' });

    const open = await listIssues(token, project.id, 'status=open');
    expect(open.body.data.issues).toHaveLength(2);
    expect(open.body.data.pagination.total).toBe(2);

    const narrow = await listIssues(token, project.id, 'status=open&priority=low');
    expect(narrow.body.data.issues).toHaveLength(1);
  });

  it('searches title and description with the q parameter', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id, { title: 'Redis cache is stale' });
    await createIssue(token, project.id, { title: 'UI button misaligned' });

    const res = await listIssues(token, project.id, 'q=redis');

    expect(res.body.data.issues).toHaveLength(1);
    expect(res.body.data.issues[0].title).toContain('Redis');
  });

  it('treats regex metacharacters in q as literal text', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id, { title: 'Literal dots needed here' });

    const res = await listIssues(token, project.id, `q=${encodeURIComponent('.*')}`);

    expect(res.body.data.issues).toHaveLength(0);
  });

  it('paginates results and reports honest page metadata', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    for (let i = 0; i < 5; i += 1) {
      await createIssue(token, project.id, { title: `Paginated issue number ${i}` });
    }

    const res = await listIssues(token, project.id, 'page=2&limit=2');

    expect(res.status).toBe(200);
    expect(res.body.data.issues).toHaveLength(2);
    expect(res.body.data.pagination).toMatchObject({
      page: 2,
      limit: 2,
      total: 5,
      pages: 3,
      hasNext: true,
      hasPrev: true,
    });
  });

  it('clamps an absurd limit instead of returning everything', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    await createIssue(token, project.id);

    const res = await listIssues(token, project.id, 'limit=99999');

    expect(res.body.data.pagination.limit).toBe(100);
  });

  it('clamps page=0 and negative pages back to the first page', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    for (let i = 0; i < 3; i += 1) {
      await createIssue(token, project.id, { title: `Page clamp check ${i}` });
    }

    const zero = await listIssues(token, project.id, 'page=0&limit=2');
    expect(zero.status).toBe(200);
    expect(zero.body.data.pagination.page).toBe(1);
    expect(zero.body.data.issues).toHaveLength(2);
    expect(zero.body.data.pagination.hasPrev).toBe(false);

    const negative = await listIssues(token, project.id, 'page=-4');
    expect(negative.body.data.pagination.page).toBe(1);
    expect(negative.body.data.pagination.hasPrev).toBe(false);
  });

  it('falls back to defaults when page or limit is not a number', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    await createIssue(token, project.id);

    const res = await listIssues(token, project.id, 'page=abc&limit=xyz');

    expect(res.status).toBe(200);
    expect(res.body.data.pagination).toMatchObject({ page: 1, limit: 20, total: 1 });
    expect(res.body.data.issues).toHaveLength(1);
  });

  it('finds titles containing regex metacharacters when they are searched literally', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id, { title: 'Fix c++ crash on restart' });
    await createIssue(token, project.id, { title: 'Cache [eviction] runs twice' });

    const plus = await listIssues(token, project.id, `q=${encodeURIComponent('c++')}`);
    expect(plus.status).toBe(200);
    expect(plus.body.data.issues).toHaveLength(1);
    expect(plus.body.data.issues[0].title).toContain('c++');

    const brackets = await listIssues(token, project.id, `q=${encodeURIComponent('[eviction]')}`);
    expect(brackets.body.data.issues).toHaveLength(1);

    // A metacharacter search still matches literally, never as a wildcard.
    const phrase = await listIssues(token, project.id, `q=${encodeURIComponent('c++ crash')}`);
    expect(phrase.body.data.issues).toHaveLength(1);
  });

  it('rejects an unknown status filter with 422', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    const res = await listIssues(token, project.id, 'status=banana');
    expect(res.status).toBe(422);
  });

  it('requires a project id with 422', async () => {
    const { token } = await registerUser();
    const res = await app.get('/api/issues').set(bearer(token));
    expect(res.status).toBe(422);
  });

  it('scopes results to the requested project only', async () => {
    const { token } = await registerUser();
    const first = await createProject(token, { name: 'First', key: 'ONE' });
    const second = await createProject(token, { name: 'Second', key: 'TWO' });

    await createIssue(token, first.id, { title: 'Belongs to project one' });
    await createIssue(token, second.id, { title: 'Belongs to project two' });

    const res = await listIssues(token, first.id);

    expect(res.body.data.issues).toHaveLength(1);
    expect(res.body.data.issues[0].title).toContain('project one');
  });

  // Regression: priority used to be sorted as a plain string, so alphabetical
  // order (medium > low > high > critical) was returned instead of severity.
  it('sorts by priority severity, not alphabetically', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    for (const priority of ['low', 'critical', 'medium', 'high']) {
      await createIssue(token, project.id, {
        title: `Issue filed as ${priority}`,
        priority,
      });
    }

    const res = await listIssues(token, project.id, 'sort=priority');

    expect(res.body.data.issues.map((issue) => issue.priority)).toEqual([
      'critical',
      'high',
      'medium',
      'low',
    ]);
  });

  it('does not expose the internal priority rank field', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    await createIssue(token, project.id, { priority: 'critical' });

    const res = await listIssues(token, project.id);

    expect(res.body.data.issues[0]).not.toHaveProperty('priorityRank');
  });
});

describe('PATCH /api/issues/:id', () => {
  it('requires a resolution note when an issue is resolved', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    const res = await app.patch(`/api/issues/${issue.id}`).set(bearer(token)).send({
      status: 'resolved',
    });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'resolution' })])
    );
  });

  it('accepts a resolved issue once a resolution note is supplied', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    const res = await app.patch(`/api/issues/${issue.id}`).set(bearer(token)).send({
      status: 'resolved',
      resolution: 'Added a connection pool timeout',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.issue).toMatchObject({
      status: 'resolved',
      resolution: 'Added a connection pool timeout',
    });
  });

  it('clears a stale resolution when the issue is reopened', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id, {
      status: 'resolved',
      resolution: 'Was fixed',
    });

    const res = await app.patch(`/api/issues/${issue.id}`).set(bearer(token)).send({
      status: 'open',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.issue.status).toBe('open');
    expect(res.body.data.issue.resolution).toBe('');
  });

  it('rejects an unknown status with 422', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    const res = await app.patch(`/api/issues/${issue.id}`).set(bearer(token)).send({
      status: 'banana',
    });

    expect(res.status).toBe(422);
  });

  it('lets any project member update an issue', async () => {
    const owner = await registerUser();
    const member = await registerUser();
    const project = await createProject(owner.token);
    const issue = await createIssue(owner.token, project.id);

    await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    const res = await app
      .patch(`/api/issues/${issue.id}`)
      .set(bearer(member.token))
      .send({ priority: 'critical' });

    expect(res.status).toBe(200);
    expect(res.body.data.issue.priority).toBe('critical');
  });

  it('accepts a null assignee to unassign the issue', async () => {
    const { token, user } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id, { assignee: user.id });

    const res = await app
      .patch(`/api/issues/${issue.id}`)
      .set(bearer(token))
      .send({ assignee: null });

    expect(res.status).toBe(200);
    expect(res.body.data.issue.assignee).toBeNull();
  });
});

describe('DELETE /api/issues/:id', () => {
  it('lets the reporter delete their own issue', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    const res = await app.delete(`/api/issues/${issue.id}`).set(bearer(token));

    expect(res.status).toBe(200);

    const list = await listIssues(token, project.id);
    expect(list.body.data.issues).toHaveLength(0);
  });

  it('forbids an unrelated member from deleting someone else’s issue', async () => {
    const owner = await registerUser();
    const member = await registerUser();
    const project = await createProject(owner.token);
    const issue = await createIssue(owner.token, project.id);

    await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    const res = await app.delete(`/api/issues/${issue.id}`).set(bearer(member.token));

    expect(res.status).toBe(403);
  });

  it('hides issues from non-members behind a 404', async () => {
    const owner = await registerUser();
    const outsider = await registerUser();
    const project = await createProject(owner.token);
    const issue = await createIssue(owner.token, project.id);

    const res = await app.delete(`/api/issues/${issue.id}`).set(bearer(outsider.token));

    expect(res.status).toBe(404);
  });
});

describe('issue comments', () => {
  it('appends a comment and returns it populated', async () => {
    const { token, user } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    const res = await app
      .post(`/api/issues/${issue.id}/comments`)
      .set(bearer(token))
      .send({ body: 'Reproduced on staging.' });

    expect(res.status).toBe(201);
    expect(res.body.data.comment.body).toBe('Reproduced on staging.');
    expect(res.body.data.comment.author.id).toBe(user.id);
  });

  it('returns the comment thread on GET /api/issues/:id', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    await app
      .post(`/api/issues/${issue.id}/comments`)
      .set(bearer(token))
      .send({ body: 'First note' });

    const res = await app.get(`/api/issues/${issue.id}`).set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.data.issue.comments).toHaveLength(1);
    expect(res.body.data.issue.comments[0].author.name).toEqual(expect.any(String));
  });

  it('rejects an empty comment with 422', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    const issue = await createIssue(token, project.id);

    const res = await app
      .post(`/api/issues/${issue.id}/comments`)
      .set(bearer(token))
      .send({ body: '   ' });

    expect(res.status).toBe(422);
  });

  it('lets the author delete their own comment but not someone else’s', async () => {
    const author = await registerUser();
    const other = await registerUser();
    const project = await createProject(author.token);
    const issue = await createIssue(author.token, project.id);

    await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(author.token))
      .send({ email: other.user.email });

    const created = await app
      .post(`/api/issues/${issue.id}/comments`)
      .set(bearer(author.token))
      .send({ body: 'Mine to remove.' });

    const commentId = created.body.data.comment.id;

    const denied = await app
      .delete(`/api/issues/${issue.id}/comments/${commentId}`)
      .set(bearer(other.token));
    expect(denied.status).toBe(403);

    const allowed = await app
      .delete(`/api/issues/${issue.id}/comments/${commentId}`)
      .set(bearer(author.token));
    expect(allowed.status).toBe(200);
  });
});

describe('GET /api/dashboard/overview', () => {
  it('aggregates status, priority and recent issues across visible projects', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id, { status: 'open', priority: 'critical' });
    await createIssue(token, project.id, { status: 'open', priority: 'low' });
    await createIssue(token, project.id, {
      status: 'closed',
      priority: 'medium',
      resolution: 'not reproducible',
    });

    const res = await app.get('/api/dashboard/overview').set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(3);
    expect(res.body.data.projectCount).toBe(1);
    expect(res.body.data.statusCounts).toMatchObject({ open: 2, closed: 1, in_progress: 0 });
    expect(res.body.data.priorityCounts).toMatchObject({ critical: 1, low: 1, medium: 1 });
    expect(res.body.data.recentIssues).toHaveLength(3);
    expect(res.body.data.projects[0]).toMatchObject({ key: 'CLD', issueCount: 3 });
  });

  it('requires authentication', async () => {
    const res = await app.get('/api/dashboard/overview');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/health', () => {
  it('responds without authentication', async () => {
    const res = await app.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
