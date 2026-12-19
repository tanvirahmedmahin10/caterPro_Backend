import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

test('public signup grants only customer access and sessions can be revoked', async (t) => {
  const origin = 'http://localhost:3000';
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: 'mongodb://localhost/test',
    CLIENT_ORIGIN: origin,
    BETTER_AUTH_URL: 'http://localhost:8000',
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
  });
  const { default: createApp } = await import('../src/app.ts');
  const { createAuth } = await import('../src/modules/auth/auth.config.ts');
  const { createAuthHandler } = await import('../src/modules/auth/auth.route.ts');
  const data = { user: [], account: [], session: [], verification: [] };
  const app = createApp(createAuthHandler(createAuth(memoryAdapter(data))));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (path, options) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/auth/${path}`, options);
  const post = (path, body, cookie) => request(path, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: JSON.stringify(body),
  });

  const credentials = { email: 'customer@example.com', password: 'customer-password-123' };
  const signup = await post('sign-up/email', { ...credentials, name: 'Test Customer', role: 'ADMIN' });
  assert.equal(signup.status, 200);
  assert.equal((await signup.json()).user.role, 'CUSTOMER');
  assert.equal(data.user[0].role, 'CUSTOMER');
  assert.equal((await post('sign-in/email', { ...credentials, password: 'incorrect-password' })).status, 401);
  assert.equal((await post('sign-up/email', { ...credentials, name: 'Another Customer' })).status, 422);

  const login = await post('sign-in/email', credentials);
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()
    .find(value => value.startsWith('better-auth.session_token='))?.split(';')[0];
  assert.ok(cookie);
  const session = await request('get-session', { headers: { origin, cookie } });
  assert.equal((await session.json()).user.role, 'CUSTOMER');

  assert.equal((await post('sign-out', {}, cookie)).status, 200);
  const revoked = await request('get-session', { headers: { origin, cookie } });
  assert.equal(await revoked.json(), null);
});
