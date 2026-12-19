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
    IMGBB_API_KEY: 'mock-key',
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
  const profile = { name: 'Test Customer', phoneNumber: '+880 (1700) 123456' };
  const missingPhone = await post('sign-up/email', { ...credentials, name: profile.name });
  assert.equal(missingPhone.status, 400);
  assert.equal(data.user.length, 0);
  const signup = await post('sign-up/email', { ...credentials, ...profile, role: 'ADMIN' });
  assert.equal(signup.status, 200);
  assert.equal((await signup.json()).user.role, 'CUSTOMER');
  assert.equal(data.user[0].role, 'CUSTOMER');
  assert.equal(data.user[0].phoneNumber, '+8801700123456');
  assert.equal((await post('sign-in/email', { ...credentials, password: 'incorrect-password' })).status, 401);
  assert.equal((await post('sign-up/email', { ...credentials, ...profile })).status, 422);

  const login = await post('sign-in/email', credentials);
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()
    .find(value => value.startsWith('better-auth.session_token='))?.split(';')[0];
  assert.ok(cookie);
  const session = await request('get-session', { headers: { origin, cookie } });
  assert.equal((await session.json()).user.role, 'CUSTOMER');

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
  const upload = (body, sessionCookie) => request('profile-image', {
    method: 'POST',
    headers: { origin, 'content-type': 'image/png', ...(sessionCookie && { cookie: sessionCookie }) },
    body,
  });
  const originalFetch = globalThis.fetch;
  let uploads = 0;
  t.mock.method(globalThis, 'fetch', (url, options) => {
    if (!(url instanceof URL) || url.origin !== 'https://api.imgbb.com') return originalFetch(url, options);
    uploads++;
    assert.equal(url.searchParams.get('key'), 'mock-key');
    assert.equal(options.body.get('image'), png.toString('base64'));
    return Promise.resolve(Response.json({ data: { url: 'https://i.ibb.co/example/profile.png' } }));
  });
  assert.equal((await upload(png)).status, 401);
  assert.equal((await upload(Buffer.alloc(5 * 1024 * 1024 + 1), cookie)).status, 413);
  const uploaded = await upload(png, cookie);
  assert.equal(uploaded.status, 200);
  assert.equal((await uploaded.json()).image, data.user[0].image);
  assert.equal(data.user[0].image, 'https://i.ibb.co/example/profile.png');
  assert.equal(uploads, 1);

  assert.equal((await post('sign-out', {}, cookie)).status, 200);
  const revoked = await request('get-session', { headers: { origin, cookie } });
  assert.equal(await revoked.json(), null);
});
