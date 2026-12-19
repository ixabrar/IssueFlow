const { app, registerUser, bearer, createProject, createIssue, listIssues } = require('./helpers');

describe('POST /api/projects', () => {
  it('creates a project with the caller as owner and first member', async () => {
    const { token, user } = await registerUser();

    const res = await app
      .post('/api/projects')
      .set(bearer(token))
      .send({ name: 'Payments', key: 'pay', description: 'Billing services' });

    expect(res.status).toBe(201);
    expect(res.body.data.project.key).toBe('PAY'); // normalised to upper case
    expect(res.body.data.project.owner.id).toBe(user.id);
    expect(res.body.data.project.members.map((m) => m.id)).toContain(user.id);
    expect(res.body.data.project.issueCount).toBe(0);
  });

  it('rejects a malformed project key with 422', async () => {
    const { token } = await registerUser();

    const res = await app
      .post('/api/projects')
      .set(bearer(token))
      .send({ name: 'Bad Key', key: 'x' });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'key' })])
    );
  });

  it('requires authentication', async () => {
    const res = await app.post('/api/projects').send({ name: 'No Auth', key: 'NA' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/projects', () => {
  it('only returns projects the caller belongs to', async () => {
    const owner = await registerUser();
    const outsider = await registerUser();

    await createProject(owner.token, { name: 'Owner Project', key: 'OWN' });
    await createProject(outsider.token, { name: 'Outsider Project', key: 'OUT' });

    const res = await app.get('/api/projects').set(bearer(owner.token));

    expect(res.status).toBe(200);
    const keys = res.body.data.projects.map((p) => p.key);
    expect(keys).toContain('OWN');
    expect(keys).not.toContain('OUT');
  });

  it('includes issue counters for the list view', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id);
    await createIssue(token, project.id, { status: 'resolved', resolution: 'Fixed' });

    const res = await app.get('/api/projects').set(bearer(token));

    expect(res.body.data.projects[0]).toMatchObject({ issueCount: 2, openIssueCount: 1 });
  });
});

describe('GET /api/projects/:id', () => {
  it('hides projects the caller cannot see behind a 404', async () => {
    const owner = await registerUser();
    const outsider = await registerUser();
    const project = await createProject(owner.token);

    const res = await app.get(`/api/projects/${project.id}`).set(bearer(outsider.token));

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
  });

  it('keeps the internal issue counter out of project payloads', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    await createIssue(token, project.id, { title: 'Something to count' });

    const detail = await app.get(`/api/projects/${project.id}`).set(bearer(token));
    const list = await app.get('/api/projects').set(bearer(token));

    // `issueSeq` is `select: false`; the derived key lives on the issue.
    expect(detail.body.data.project.issueSeq).toBeUndefined();
    expect(list.body.data.projects[0].issueSeq).toBeUndefined();
    expect(detail.body.data.project.issueCount).toBe(1);
  });

  it('returns status and priority counts for members', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    await createIssue(token, project.id, { priority: 'critical' });
    await createIssue(token, project.id, {
      priority: 'low',
      status: 'closed',
      resolution: 'wontfix',
    });

    const res = await app.get(`/api/projects/${project.id}`).set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.data.project.statusCounts).toMatchObject({ open: 1, closed: 1 });
    expect(res.body.data.project.priorityCounts).toMatchObject({ critical: 1, low: 1 });
    expect(res.body.data.project.issueCount).toBe(2);
  });

  it('rejects a non-ObjectId id with 422', async () => {
    const { token } = await registerUser();
    const res = await app.get('/api/projects/not-an-id').set(bearer(token));
    expect(res.status).toBe(422);
  });
});

describe('PATCH /api/projects/:id', () => {
  it('lets the owner rename the project', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    const res = await app
      .patch(`/api/projects/${project.id}`)
      .set(bearer(token))
      .send({ name: 'Renamed Platform' });

    expect(res.status).toBe(200);
    expect(res.body.data.project.name).toBe('Renamed Platform');
  });

  it('forbids a non-owner member from editing', async () => {
    const owner = await registerUser();
    const member = await registerUser();
    const project = await createProject(owner.token);

    await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    const res = await app
      .patch(`/api/projects/${project.id}`)
      .set(bearer(member.token))
      .send({ name: 'Hijacked' });

    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/projects/:id', () => {
  it('cascades to issues when the owner deletes a project', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);
    await createIssue(token, project.id);

    const res = await app.delete(`/api/projects/${project.id}`).set(bearer(token));

    expect(res.status).toBe(200);

    const list = await app.get('/api/projects').set(bearer(token));
    expect(list.body.data.projects).toHaveLength(0);
  });

  it('forbids a member from deleting the project', async () => {
    const owner = await registerUser();
    const member = await registerUser();
    const project = await createProject(owner.token);

    await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    const res = await app.delete(`/api/projects/${project.id}`).set(bearer(member.token));
    expect(res.status).toBe(403);
  });
});

describe('project membership', () => {
  it('adds an existing account by email', async () => {
    const owner = await registerUser();
    const member = await registerUser();
    const project = await createProject(owner.token);

    const res = await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    expect(res.status).toBe(200);
    expect(res.body.data.project.members.map((m) => m.email)).toContain(member.user.email);
  });

  it('rejects an unknown email with 404', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    const res = await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(token))
      .send({ email: 'nobody@example.com' });

    expect(res.status).toBe(404);
  });

  it('rejects adding the same member twice with 409', async () => {
    const owner = await registerUser();
    const member = await registerUser();
    const project = await createProject(owner.token);

    await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    const res = await app
      .post(`/api/projects/${project.id}/members`)
      .set(bearer(owner.token))
      .send({ email: member.user.email });

    expect(res.status).toBe(409);
  });

  it('refuses to remove the project owner', async () => {
    const { token, user } = await registerUser();
    const project = await createProject(token);

    const res = await app
      .delete(`/api/projects/${project.id}/members/${user.id}`)
      .set(bearer(token));

    expect(res.status).toBe(400);
  });

  it('rejects a non-ObjectId member id with 422', async () => {
    const { token } = await registerUser();
    const project = await createProject(token);

    const res = await app
      .delete(`/api/projects/${project.id}/members/nope`)
      .set(bearer(token));

    expect(res.status).toBe(422);
  });
});

describe('GET /api/users', () => {
  it('finds accounts by name for the assignee picker', async () => {
    const { token } = await registerUser({ name: 'Zebra Finder' });

    const res = await app.get('/api/users?q=zebra').set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.data.users).toHaveLength(1);
    expect(res.body.data.users[0].name).toBe('Zebra Finder');
    expect(res.body.data.users[0]).not.toHaveProperty('password');
  });

  it('requires authentication', async () => {
    const res = await app.get('/api/users');
    expect(res.status).toBe(401);
  });
});
