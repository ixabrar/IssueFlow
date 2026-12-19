const { app, registerUser, bearer } = require('./helpers');

describe('POST /api/auth/register', () => {
  it('creates an account and returns a token', async () => {
    const res = await app.post('/api/auth/register').send({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ email: 'ada@example.com', name: 'Ada Lovelace' });
    expect(res.body.data.user).not.toHaveProperty('password');
  });

  it('normalises the email so Ada@Example.com is the same account', async () => {
    const first = await app
      .post('/api/auth/register')
      .send({ name: 'One', email: 'shared@example.com', password: 'Password123' });
    expect(first.status).toBe(201);

    const second = await app
      .post('/api/auth/register')
      .send({ name: 'Two', email: 'Shared@Example.com', password: 'Password123' });

    expect(second.status).toBe(409);
    expect(second.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'email' })])
    );
  });

  it('rejects a password without a number', async () => {
    const res = await app
      .post('/api/auth/register')
      .send({ name: 'Weak', email: 'weak@example.com', password: 'alphabetic' });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'password' })])
    );
  });

  it('rejects an invalid email address', async () => {
    const res = await app
      .post('/api/auth/register')
      .send({ name: 'No Mail', email: 'not-an-email', password: 'Password123' });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'email' })])
    );
  });
});

describe('POST /api/auth/login', () => {
  it('signs in with correct credentials', async () => {
    await registerUser({ email: 'login@example.com' });

    const res = await app
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'Password123' });

    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
  });

  it('returns the same 401 for an unknown email and a wrong password', async () => {
    await registerUser({ email: 'real@example.com' });

    const unknown = await app
      .post('/api/auth/login')
      .send({ email: 'ghost@example.com', password: 'Password123' });
    const wrong = await app
      .post('/api/auth/login')
      .send({ email: 'real@example.com', password: 'WrongPass1' });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('rejects a missing password with 422', async () => {
    const res = await app.post('/api/auth/login').send({ email: 'nobody@example.com' });
    expect(res.status).toBe(422);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the profile behind a valid token', async () => {
    const { token, user } = await registerUser();

    const res = await app.get('/api/auth/me').set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(user.id);
  });

  it('rejects a malformed token with 401', async () => {
    const res = await app.get('/api/auth/me').set(bearer('not-a-real-token'));
    expect(res.status).toBe(401);
  });

  it('rejects a request with no token at all with 401', async () => {
    const res = await app.get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Missing authentication token');
  });

  it('rejects a token signed with a different secret', async () => {
    const jwt = require('jsonwebtoken');
    const forged = jwt.sign({ sub: '656565656565656565656565' }, 'some-other-secret');

    const res = await app.get('/api/auth/me').set(bearer(forged));
    expect(res.status).toBe(401);
  });
});

describe('error handling', () => {
  it('answers unknown routes with a JSON 404', async () => {
    const res = await app.get('/api/definitely-not-a-route');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false });
  });

  it('answers malformed JSON with a 400 rather than crashing', async () => {
    const res = await app
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
