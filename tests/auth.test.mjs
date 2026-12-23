import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

test('public signup, role guards, and admin role changes enforce authorization', async (t) => {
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
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_KEY: 'test-client-secret',
  });
  const { createApp } = await import('../src/app.ts');
  const { createAuth } = await import('../src/modules/auth/auth.config.ts');
  const data = { user: [], account: [], session: [], verification: [], jwks: [] };
  const auth = createAuth(memoryAdapter(data));
  const app = createApp(auth);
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
  const updateRole = (email, role, authHeaders = { cookie, authorization }) =>
    fetch(`${baseURL}/api/v1/users/role`, {
      method: 'PATCH',
      headers: { origin, 'content-type': 'application/json', ...authHeaders },
      body: JSON.stringify({ email, role }),
    });
  assert.equal((await updateRole(credentials.email, 'MANAGER', {})).status, 401);
  assert.equal((await updateRole(credentials.email, 'MANAGER')).status, 403);
  const listUsers = (query = '', authHeaders = { cookie, authorization }) =>
    fetch(`${baseURL}/api/v1/users${query}`, { headers: { origin, ...authHeaders } });
  assert.equal((await listUsers('', {})).status, 401);
  assert.equal((await listUsers()).status, 403);
  const managerForm = { email: 'manager@example.com', password: 'manager-password-123', ...profile, name: 'Test Manager', role: 'ADMIN' };
  const createManager = (body = managerForm, authHeaders = { cookie, authorization }) =>
    fetch(`${baseURL}/api/v1/users/managers`, {
      method: 'POST', headers: { origin, 'content-type': 'application/json', ...authHeaders }, body: JSON.stringify(body),
    });
  const setActivity = (id, active, authHeaders = { cookie, authorization }) =>
    fetch(`${baseURL}/api/v1/users/managers/${id}/activity`, {
      method: 'PATCH', headers: { origin, 'content-type': 'application/json', ...authHeaders }, body: JSON.stringify({ active }),
    });
  assert.equal((await createManager(managerForm, {})).status, 401);
  assert.equal((await createManager()).status, 403);
  assert.equal((await setActivity(data.user[0].id, false)).status, 403);
  assert.equal((await post('admin/create-user', {}, cookie)).status, 404);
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
  assert.equal((await (await me({ cookie, authorization })).json()).data.image, data.user[0].image);
  assert.equal((await (await me({ cookie, authorization })).json()).data.image, data.user[0].image);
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

  assert.equal((await updateRole(' CUSTOMER@example.com ', 'ADMIN')).status, 403);
  assert.equal((await updateRole(credentials.email, 'MANAGER')).status, 403);
  assert.equal((await updateRole('missing@example.com', 'MANAGER')).status, 404);
  const applicant = { email: 'applicant@example.com', password: 'applicant-password-123' };
  const applicantSignup = await auth.api.signUpEmail({ body: { ...applicant, ...profile, name: 'Applicant Example' }, asResponse: true });
  assert.equal(applicantSignup.status, 200);
  assert.equal((await updateRole(applicant.email, 'OWNER')).status, 400);
  const allUsers = (await (await listUsers()).json()).data;
  assert.deepEqual(allUsers.users.map(user => user.role), ['CUSTOMER', 'ADMIN']);
  assert.ok(allUsers.users[1].isSelf);
  assert.ok(allUsers.users.every(user => !('password' in user)));
  const byName = (await (await listUsers('?search=applicant%20example')).json()).data;
  assert.deepEqual(byName.users.map(user => user.email), [applicant.email]);
  const byEmail = (await (await listUsers('?search=CUSTOMER%40EXAMPLE.COM')).json()).data;
  assert.deepEqual(byEmail.users.map(user => user.email), [credentials.email]);
  assert.equal((await listUsers('?page=0')).status, 400);
  assert.equal((await listUsers('?role=OWNER')).status, 400);
  const customers = (await (await listUsers('?role=CUSTOMER&search=example')).json()).data;
  assert.deepEqual(customers.users.map(user => user.email), [applicant.email]);
  assert.equal((await setActivity(data.user[1].id, false)).status, 404);

  const createdManager = await createManager();
  assert.equal(createdManager.status, 201, await createdManager.clone().text());
  assert.deepEqual((await createdManager.json()).data, { email: managerForm.email });
  assert.equal((await createManager()).status, 409);
  const managers = (await (await listUsers('?role=MANAGER&search=example')).json()).data;
  assert.deepEqual(managers.users.map(user => user.email), [managerForm.email]);
  const [manager] = managers.users;
  assert.equal(manager.role, 'MANAGER');
  assert.equal(manager.active, true);
  assert.equal(manager.phoneNumber, '+8801700123456');

  const managerCredentials = { email: managerForm.email, password: managerForm.password };
  const signIn = (body) => auth.api.signInEmail({ body, asResponse: true });
  const managerLogin = await signIn(managerCredentials);
  assert.equal(managerLogin.status, 200);
  const managerCookie = sessionCookie(managerLogin);
  const { token: managerToken } = await (await request('token', { headers: { origin, cookie: managerCookie } })).json();
  const managerAuth = { cookie: managerCookie, authorization: `Bearer ${managerToken}` };
  assert.equal((await access('manager', managerAuth)).status, 204);
  await t.test('profiles update only the authenticated account and publish manager business details', async (profileTest) => {
    const customerCookie = sessionCookie(applicantSignup);
    const { token: customerToken } = await (await request('token', { headers: { origin, cookie: customerCookie } })).json();
    const customerAuth = { cookie: customerCookie, authorization: `Bearer ${customerToken}` };
    const userProfile = (headers, body) => fetch(`${baseURL}/api/v1/users/me`, {
      method: body === undefined ? 'GET' : 'PATCH',
      headers: { origin, ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    assert.equal((await userProfile({})).status, 401);
    const adminAuth = { cookie, authorization };
    const adminProfile = await userProfile(adminAuth);
    assert.equal(adminProfile.status, 200);
    assert.equal((await adminProfile.json()).data.email, credentials.email);
    const adminChanges = {
      name: 'Updated Admin', phoneNumber: '01700123458', image: 'https://example.test/admin.jpg',
    };
    const savedAdmin = await userProfile(adminAuth, adminChanges);
    assert.equal(savedAdmin.status, 200);
    const expectedAdmin = { ...adminChanges, email: credentials.email };
    assert.deepEqual((await savedAdmin.json()).data, expectedAdmin);
    assert.equal((await userProfile(adminAuth, { businessName: 'Invalid business' })).status, 403);
    for (const changes of [
      { id: manager.id, name: 'Overwrite manager' }, { role: 'MANAGER' },
      { email: 'other@example.test' }, { active: false }, { phoneNumber: 'invalid' },
    ]) {
      assert.equal((await userProfile(adminAuth, changes)).status, 400);
    }
    assert.deepEqual((await (await userProfile(adminAuth)).json()).data, expectedAdmin);
    assert.equal((await access('admin', adminAuth)).status, 204);
    assert.equal((await userProfile(customerAuth, { businessName: 'Invalid business' })).status, 403);
    for (const body of [
      { id: manager.id, name: 'Overwrite manager' }, { email: 'new@example.test' },
      { name: 'New name', role: 'ADMIN' }, { active: false }, { name: ' ' },
      { phoneNumber: 'phone' }, { image: 'javascript:alert(1)' }, { image: 'http://user:pass@example.test/a' },
    ]) {
      assert.equal((await userProfile(customerAuth, body)).status, 400);
    }
    const customerImage = 'https://example.test/profile.jpg';
    const customerSaved = await userProfile(customerAuth, {
      name: ' Updated Customer ', phoneNumber: '01700-123456', image: customerImage,
    });
    assert.equal(customerSaved.status, 200);
    const expectedCustomer = { name: 'Updated Customer', email: applicant.email, phoneNumber: '01700123456', image: customerImage };
    assert.deepEqual((await customerSaved.json()).data, expectedCustomer);
    assert.deepEqual((await (await userProfile(customerAuth)).json()).data, expectedCustomer);
    assert.equal(data.user.find(user => user.id === manager.id).name, managerForm.name);

    const business = {
      businessName: 'Fresh Table Catering', businessDescription: 'Buffet service for private events',
      businessPhone: '+880 1700 123457', businessAddress: 'Dhaka', businessImage: 'https://example.test/business.jpg',
    };
    const saved = await userProfile(managerAuth, { ...business, name: 'Updated Manager' });
    assert.equal(saved.status, 200);
    const { data: businessProfile } = await saved.json();
    assert.equal(businessProfile.businessPhone, '+8801700123457');
    assert.equal(businessProfile.email, manager.email);
    assert.equal((await (await userProfile(managerAuth)).json()).data.businessName, business.businessName);

    const { Category } = await import('../src/modules/category/category.model.ts');
    const { Package } = await import('../src/modules/package/package.model.ts');
    const packageId = '507f1f77bcf86cd799439012';
    const categoryId = '507f1f77bcf86cd799439011';
    profileTest.mock.method(Category, 'findOne', () => ({
      select: () => ({ lean: async () => ({ name: 'Weddings' }) }),
    }));
    profileTest.mock.method(Package, 'findOne', () => ({
      lean: async () => ({ _id: packageId, managerId: manager.id, categoryId }),
    }));
    const details = () => fetch(`${baseURL}/api/v1/packages/${packageId}`);
    const published = await details();
    assert.equal(published.status, 200);
    assert.deepEqual((await published.json()).data.manager, {
      name: 'Updated Manager', ...business, businessPhone: '+8801700123457',
    });
    assert.equal((await userProfile(managerAuth, { businessPhone: '', businessImage: '' })).status, 200);
    const { data: cleared } = await (await details()).json();
    assert.equal(cleared.manager.businessPhone, '');
    assert.equal(cleared.manager.businessImage, '');
    assert.equal(data.user.find(user => user.id === manager.id).role, 'MANAGER');
  });
  assert.equal((await setActivity(manager.id, false, managerAuth)).status, 403);
  assert.equal((await setActivity(manager.id, 'false')).status, 400);
  assert.equal((await setActivity(manager.id, false)).status, 200);
  assert.equal((await access('manager', managerAuth)).status, 401);
  assert.equal((await fetch(`${baseURL}/api/v1/users/me`, { headers: { origin, ...managerAuth } })).status, 401);
  assert.equal((await signIn(managerCredentials)).status, 403);
  assert.equal((await setActivity(manager.id, true)).status, 200);
  assert.equal((await access('manager', managerAuth)).status, 401);
  assert.equal((await signIn(managerCredentials)).status, 200);

  assert.equal((await updateRole(applicant.email, 'MANAGER')).status, 200);
  const authorizedLogin = await auth.api.signInEmail({ body: applicant, asResponse: true });
  assert.equal(authorizedLogin.status, 200);
  const applicantCookie = sessionCookie(authorizedLogin);
  assert.ok(applicantCookie);
  assert.equal((await authorizedLogin.json()).user.role, 'MANAGER');
  const { token: applicantToken } = await (await request('token', { headers: { origin, cookie: applicantCookie } })).json();
  const applicantAuth = { cookie: applicantCookie, authorization: `Bearer ${applicantToken}` };
  assert.equal((await updateRole(credentials.email, 'ADMIN', applicantAuth)).status, 403);
  assert.equal((await updateRole(applicant.email, 'ADMIN')).status, 200);
  assert.equal((await updateRole(applicant.email, 'ADMIN')).status, 200);
  assert.equal((await access('manager', applicantAuth)).status, 403);
  assert.equal((await access('admin', applicantAuth)).status, 204);
  assert.equal((await updateRole(credentials.email, 'CUSTOMER')).status, 403);
  assert.equal((await updateRole(applicant.email, 'CUSTOMER')).status, 200);
  assert.equal((await access('admin', applicantAuth)).status, 403);
  assert.equal((await access('customer', applicantAuth)).status, 204);
  assert.equal((await updateRole(applicant.email, 'ADMIN')).status, 200);

  await t.test('category validation and admin guards apply before persistence', async (categoryTest) => {
    const { categoryService } = await import('../src/modules/category/category.service.ts');
    const { Category } = await import('../src/modules/category/category.model.ts');
    const id = '507f1f77bcf86cd799439011';
    const input = { name: 'Wedding Catering', description: 'Menus for wedding receptions.', image: 'https://example.com/wedding.jpg' };
    const row = { _id: id, ...input, isActive: true };
    const create = categoryTest.mock.method(categoryService, 'create', async (data) => ({ ...row, ...data }));
    const list = categoryTest.mock.method(categoryService, 'list', async ({ page, limit }) => ({ categories: [row], total: 1, page, limit }));
    const lookup = categoryTest.mock.method(categoryService, 'lookup', async () => row);
    const update = categoryTest.mock.method(categoryService, 'update', async (_id, changes) => ({ ...row, ...changes }));
    const remove = categoryTest.mock.method(categoryService, 'remove', async () => undefined);
    const activeOption = { _id: id, name: input.name, isActive: true };
    const inactiveOption = { _id: '507f1f77bcf86cd799439012', name: 'Archived', isActive: false };
    const findOptions = categoryTest.mock.method(Category, 'find', (filter) => ({
      select(fields) {
        assert.equal(fields, '_id name isActive');
        return this;
      },
      sort() { return this; },
      async lean() { return filter.isActive ? [activeOption] : [inactiveOption, activeOption]; },
    }));
    const adminHeaders = { cookie, authorization };
    const call = (method, path = '', body, headers = {}) => fetch(`${baseURL}/api/v1/categories${path}`, {
      method,
      headers: { origin, ...(body && { 'content-type': 'application/json' }), ...headers },
      ...(body && { body: JSON.stringify(body) }),
    });

    assert.equal((await call('GET')).status, 200);
    assert.deepEqual(list.mock.calls[0].arguments, [{ page: 1, limit: 12, includeInactive: false }]);
    assert.equal((await call('GET', '/not-an-id')).status, 400);
    assert.equal((await call('GET', '?limit=101')).status, 400);
    assert.equal((await call('GET', '?includeInactive=yes')).status, 400);
    assert.equal((await call('GET', '?includeInactive=true')).status, 401);
    const publicOptions = await call('GET', '/options');
    assert.equal(publicOptions.status, 200);
    assert.deepEqual((await publicOptions.json()).data, [activeOption]);
    assert.deepEqual(findOptions.mock.calls[0].arguments, [{ isActive: true }]);
    assert.equal((await call('GET', '/options?includeInactive=yes')).status, 400);
    assert.equal((await call('GET', '/options?includeInactive=true')).status, 401);
    const adminOptions = await call('GET', '/options?includeInactive=true', undefined, adminHeaders);
    assert.equal(adminOptions.status, 200);
    assert.deepEqual((await adminOptions.json()).data, [inactiveOption, activeOption]);
    assert.deepEqual(findOptions.mock.calls[1].arguments, [{}]);
    assert.equal((await call('GET', `/${id}`, undefined, adminHeaders)).status, 200);
    assert.deepEqual(lookup.mock.calls[0].arguments, [{ id, includeInactive: false }]);
    assert.equal((await call('GET', '?includeInactive=true&page=2&limit=5', undefined, adminHeaders)).status, 200);
    assert.deepEqual(list.mock.calls[1].arguments, [{ page: 2, limit: 5, includeInactive: true }]);
    assert.equal((await call('GET', `/${id}?includeInactive=true`, undefined, adminHeaders)).status, 200);
    assert.deepEqual(lookup.mock.calls[1].arguments, [{ id, includeInactive: true }]);

    assert.equal((await updateRole(applicant.email, 'CUSTOMER')).status, 200);
    for (const [method, path, body] of [['POST', '', input], ['PATCH', `/${id}`, input], ['DELETE', `/${id}`]]) {
      assert.equal((await call(method, path, body)).status, 401);
      assert.equal((await call(method, path, body, applicantAuth)).status, 403);
    }
    assert.equal((await call('GET', '?includeInactive=true', undefined, applicantAuth)).status, 403);
    assert.equal((await call('GET', '/options?includeInactive=true', undefined, applicantAuth)).status, 403);
    assert.equal((await call('POST', '', { ...input, image: 'javascript:alert(1)' }, adminHeaders)).status, 400);
    assert.equal((await call('POST', '', { ...input, image: 'http:example.com' }, adminHeaders)).status, 400);
    assert.equal((await call('POST', '', { ...input, name: ' ' }, adminHeaders)).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { _id: id }, adminHeaders)).status, 400);
    assert.equal((await call('PATCH', `/${id}`, {}, adminHeaders)).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { isActive: 'false' }, adminHeaders)).status, 400);
    assert.equal(create.mock.callCount(), 0);
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);

    assert.equal((await call('POST', '', { ...input, name: ` ${input.name} ` }, adminHeaders)).status, 201);
    assert.deepEqual(create.mock.calls[0].arguments, [input]);
    assert.equal((await call('PATCH', `/${id}`, { isActive: false }, adminHeaders)).status, 200);
    assert.deepEqual(update.mock.calls[0].arguments, [id, { isActive: false }]);
    assert.equal((await call('DELETE', `/${id}`, undefined, adminHeaders)).status, 200);
    assert.deepEqual(remove.mock.calls[0].arguments, [id]);
    assert.equal((await updateRole(applicant.email, 'ADMIN')).status, 200);
  });

  const concurrent = await Promise.all([
    updateRole(applicant.email, 'MANAGER'),
    updateRole(credentials.email, 'MANAGER', applicantAuth),
  ]);
  assert.deepEqual(concurrent.map(result => result.status).sort(), [200, 403]);
  assert.equal(data.user.filter(user => user.role === 'ADMIN').length, 1);

  assert.equal((await post('sign-out', {}, cookie)).status, 200);
  assert.equal((await me({ cookie, authorization })).status, 401);
  const revoked = await request('get-session', { headers: { origin, cookie } });
  assert.equal(await revoked.json(), null);

  await t.test('Google OAuth provisions a customer and protects existing password accounts', async (googleTest) => {
    const { socialProviders } = await auth.$context;
    const google = socialProviders.find(provider => provider.id === 'google');
    assert.ok(google);
    let profile = { sub: 'google-customer', email: 'google-customer@example.test', email_verified: true };
    googleTest.mock.method(google, 'validateAuthorizationCode', async () => ({ accessToken: 'test-access-token' }));
    googleTest.mock.method(google, 'getUserInfo', async () => ({
      user: { name: 'Google Customer', email: profile.email, emailVerified: profile.email_verified },
      data: profile,
    }));
    const callbackURL = origin + '/dashboard';
    const errorCallbackURL = origin + '/login?google=failed';

    async function googleCallback() {
      const start = await post('sign-in/social', { provider: 'google', callbackURL, errorCallbackURL });
      assert.equal(start.status, 200);
      const url = new URL((await start.json()).url);
      assert.equal(url.origin, 'https://accounts.google.com');
      assert.equal(url.searchParams.get('redirect_uri'), baseURL + '/api/auth/callback/google');
      assert.equal(url.searchParams.get('client_id'), 'test-client-id.apps.googleusercontent.com');
      assert.ok(url.searchParams.get('code_challenge'));
      assert.ok(url.searchParams.get('state'));
      const query = new URLSearchParams({ code: 'test-code', state: url.searchParams.get('state') });
      const stateCookies = start.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
      return request('callback/google?' + query, { redirect: 'manual', headers: { cookie: stateCookies } });
    }

    const created = await googleCallback();
    assert.equal(created.headers.get('location'), callbackURL);
    const googleCookie = sessionCookie(created);
    assert.ok(googleCookie);
    const session = await request('get-session', { headers: { origin, cookie: googleCookie } });
    const { user } = await session.json();
    assert.equal(user.role, 'CUSTOMER');
    assert.equal(user.email, profile.email);
    assert.equal(user.phoneNumber, undefined);

    profile = { sub: 'unverified-google-user', email: 'unverified@example.test', email_verified: false };
    const unverified = await googleCallback();
    assert.match(unverified.headers.get('location'), /google_email_not_verified/);
    assert.ok(!data.user.some(row => row.email === profile.email));

    profile = { sub: 'different-google-user', email: credentials.email, email_verified: true };
    const conflict = await googleCallback();
    assert.match(conflict.headers.get('location'), /account_not_linked/);
    assert.equal(sessionCookie(conflict), undefined);
    assert.equal(data.account.filter(account => account.providerId === 'google').length, 1);
  });
});
