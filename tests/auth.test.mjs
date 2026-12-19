import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

test('public signup grants only customer access and sessions can be revoked', async (t) => {
  const origin = 'http://localhost:3000';
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const baseURL = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: 'mongodb://localhost/test',
    CLIENT_ORIGIN: origin,
    BETTER_AUTH_URL: baseURL,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    IMGBB_API_KEY: 'mock-key',
  });
  const { default: createApp } = await import('../src/app.ts');
  const { createAuth } = await import('../src/modules/auth/auth.config.ts');
  const { createAuthHandler } = await import('../src/modules/auth/auth.route.ts');
  const data = { user: [], account: [], session: [], verification: [], jwks: [] };
  const app = createApp(createAuthHandler(createAuth(memoryAdapter(data))));
  server.on('request', app);
  const request = (path, options) =>
    fetch(`${baseURL}/api/auth/${path}`, options);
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
  const signup = await post('sign-up/email', { ...credentials, ...profile, role: 'ADMIN', active: false });
  assert.equal(signup.status, 200);
  const sessionCookie = response => response.headers.getSetCookie()
    .find(value => value.startsWith('better-auth.session_token='))?.split(';')[0];
  const signupCookie = sessionCookie(signup);
  assert.ok(signupCookie);
  assert.equal((await signup.json()).user.role, 'CUSTOMER');
  assert.equal(data.user[0].role, 'CUSTOMER');
  assert.equal(data.user[0].active, true);
  assert.equal(data.user[0].phoneNumber, '+8801700123456');
  assert.equal((await post('sign-in/email', { ...credentials, password: 'incorrect-password' })).status, 401);
  assert.equal((await post('sign-up/email', { ...credentials, ...profile })).status, 422);

  const login = await post('sign-in/email', credentials);
  assert.equal(login.status, 200);
  const cookie = sessionCookie(login);
  assert.ok(cookie);
  const session = await request('get-session', { headers: { origin, cookie } });
  assert.equal((await session.json()).user.role, 'CUSTOMER');

  const issuance = await request('token', { headers: { origin, cookie } });
  assert.equal(issuance.status, 200);
  const { token } = await issuance.json();
  assert.equal(typeof token, 'string');
  const me = (headers) => fetch(`${baseURL}/api/v1/auth/me`, { headers: { origin, ...headers } });
  const authorization = `Bearer ${token}`;
  assert.equal((await me({ cookie })).status, 401);
  assert.equal((await me({ authorization })).status, 401);
  assert.equal((await me({ cookie: signupCookie, authorization })).status, 401);
  assert.equal((await me({ cookie, authorization: 'Bearer invalid' })).status, 401);
  const verified = await me({ cookie, authorization });
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.get('cache-control'), 'no-store');
  assert.equal((await verified.json()).data.role, 'CUSTOMER');
  const access = (role, headers = { cookie, authorization }) =>
    fetch(`${baseURL}/api/v1/auth/access/${role}`, { headers: { origin, ...headers } });
  assert.equal((await access('customer', {})).status, 401);
  assert.equal((await access('customer')).status, 204);
  assert.equal((await access('manager')).status, 403);
  assert.equal((await access('admin')).status, 403);
  assert.equal((await post('update-user', { role: 'ADMIN' }, cookie)).status, 400);
  assert.equal((await post('update-user', { active: false, name: profile.name }, cookie)).status, 200);
  assert.equal(data.user[0].role, 'CUSTOMER');
  assert.equal(data.user[0].active, true);
  const publicKeys = await (await request('jwks')).json();
  assert.ok(publicKeys.keys.length > 0);
  assert.ok(publicKeys.keys.every(key => key.kid && !('d' in key)));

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

  // Change the database state while retaining the original cookie and JWT.
  data.user[0].role = 'MANAGER';
  delete data.user[0].active;
  assert.equal((await access('manager')).status, 204);
  assert.equal((await access('customer')).status, 403);
  assert.equal((await access('admin')).status, 403);
  data.user[0].active = false;
  assert.equal((await access('manager')).status, 403);
  assert.equal((await me({ cookie, authorization })).status, 403);
  assert.equal((await upload(png, cookie)).status, 403);
  assert.equal(uploads, 1);
  data.user[0].active = true;
  data.user[0].role = 'ADMIN';
  assert.equal((await access('admin')).status, 204);
  assert.equal((await access('manager')).status, 403);
  assert.equal((await access('customer')).status, 403);

  assert.equal((await post('sign-out', {}, cookie)).status, 200);
  assert.equal((await me({ cookie, authorization })).status, 401);
  const revoked = await request('get-session', { headers: { origin, cookie } });
  assert.equal(await revoked.json(), null);
});
