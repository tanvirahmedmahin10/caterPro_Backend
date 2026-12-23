import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

const categoryId = '507f1f77bcf86cd799439011';
const packageId = '507f1f77bcf86cd799439012';
const input = {
  name: ' Evening Buffet ',
  description: 'Dinner service for events',
  categoryId,
  image: 'https://example.test/buffet.jpg',
  pricePerPerson: 500,
  minimumGuestCount: 20,
  menuItems: [{ name: ' Vegetable pilaf ', description: 'Rice and seasonal vegetables', category: 'Main' }],
};

test('package requests validate embedded data and enforce roles and ownership', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origin = 'http://localhost:3000';
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: 'mongodb://localhost/test', CLIENT_ORIGIN: origin,
    BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
  });

  const { createApp } = await import('../src/app.ts');
  const { createAuth } = await import('../src/modules/auth/auth.config.ts');
  const { Category } = await import('../src/modules/category/category.model.ts');
  const { Package } = await import('../src/modules/package/package.model.ts');
  const data = { user: [], account: [], session: [], verification: [], jwks: [] };
  const auth = createAuth(memoryAdapter(data));
  server.on('request', createApp(auth));

  async function actor(name, role) {
    const email = `${name}@example.test`;
    const signup = await auth.api.signUpEmail({
      body: { name, email, password: 'package-test-password-123', phoneNumber: '01700123456' }, asResponse: true,
    });
    assert.equal(signup.status, 200);
    const user = data.user.find(row => row.email === email);
    user.role = role;
    const cookie = signup.headers.getSetCookie().find(value => value.startsWith('better-auth.session_token=')).split(';')[0];
    const issued = await fetch(`${base}/api/auth/token`, { headers: { origin, cookie } });
    assert.equal(issued.status, 200);
    const { token } = await issued.json();
    return { user, headers: { cookie, authorization: `Bearer ${token}` } };
  }

  const owner = await actor('owner', 'MANAGER');
  const other = await actor('other', 'MANAGER');
  const admin = await actor('admin', 'ADMIN');
  const customer = await actor('customer', 'CUSTOMER');
  const request = (method, path, who, body) => fetch(`${base}/api/v1${path}`, {
    method,
    headers: { origin, ...who?.headers, ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });

  t.mock.method(Category, 'exists', async ({ _id, isActive }) => _id === categoryId && isActive ? { _id } : null);
  const distinct = t.mock.method(Category, 'distinct', async (_field, filter) =>
    !filter._id || filter._id === categoryId ? [categoryId] : []);
  t.mock.method(Category, 'findOne', (filter) => ({
    select: () => ({ lean: async () => filter._id === categoryId && filter.isActive ? { name: 'Weddings' } : null }),
  }));
  const create = t.mock.method(Package, 'create', async (fields) => ({ _id: packageId, ...fields }));
  const row = { _id: packageId, categoryId, managerId: owner.user.id };
  const matchesOwner = (filter) => !filter.managerId || filter.managerId === owner.user.id || filter.managerId.$in?.includes(owner.user.id);
  const matchingRows = (filter) =>
    matchesOwner(filter) && filter.categoryId?.$in?.length !== 0 &&
    (filter.isFeatured === undefined || filter.isFeatured === row.isFeatured) ? [row] : [];
  const queryMethods = {
    sort: t.mock.fn(function () { return this; }),
    skip: t.mock.fn(function () { return this; }),
    limit: t.mock.fn(function () { return this; }),
  };
  const find = t.mock.method(Package, 'find', (filter) => ({ ...queryMethods, lean: async () => matchingRows(filter) }));
  const count = t.mock.method(Package, 'countDocuments', async (filter) => matchingRows(filter).length);
  t.mock.method(Package, 'findOne', (filter) => ({ lean: async () => matchesOwner(filter) ? row : null }));
  const update = t.mock.method(Package, 'findOneAndUpdate', (filter, changes) => ({
    lean: () => ({ exec: async () => matchesOwner(filter) ? { ...row, ...changes.$set } : null }),
  }));
  const remove = t.mock.method(Package, 'deleteOne', async (filter) => ({ deletedCount: matchesOwner(filter) ? 1 : 0 }));

  assert.equal((await request('POST', '/packages', undefined, input)).status, 401);
  assert.equal((await request('POST', '/packages', customer, input)).status, 403);
  assert.equal((await request('POST', '/packages', admin, input)).status, 403);
  for (const changes of [
    { managerId: other.user.id }, { pricePerPerson: 0 }, { pricePerPerson: 1.5 }, { minimumGuestCount: 1.5 },
    { menuItems: [] }, { menuItems: [{ ...input.menuItems[0], image: 'javascript:alert(1)' }] },
    { categoryId: packageId },
  ]) {
    assert.equal((await request('POST', '/packages', owner, { ...input, ...changes })).status, 400);
  }
  for (const [changes, message] of [
    [{ pricePerPerson: 0 }, 'Enter a positive price per person with up to two decimal places.'],
    [{ menuItems: [] }, 'Add at least one menu item.'],
  ]) {
    const response = await request('POST', '/packages', owner, { ...input, ...changes });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { success: false, message });
  }
  assert.equal((await request('POST', '/packages', owner, { ...input, isFeatured: true })).status, 403);
  assert.equal(create.mock.callCount(), 0);

  const created = await request('POST', '/packages', owner, input);
  assert.equal(created.status, 201);
  const { data: createdPackage } = await created.json();
  assert.equal(createdPackage.managerId, owner.user.id);
  assert.equal(createdPackage.name, 'Evening Buffet');
  assert.equal(createdPackage.menuItems[0].name, 'Vegetable pilaf');

  const path = `/packages/${packageId}`;
  assert.equal((await request('GET', '/management/packages')).status, 401);
  assert.equal((await request('GET', '/management/packages', customer)).status, 403);
  assert.deepEqual((await (await request('GET', '/management/packages', owner)).json()).data, [row]);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [{ managerId: owner.user.id }]);
  assert.equal((await request('GET', '/management/packages', admin)).status, 200);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [{}]);
  const ownerFilter = `/management/packages?${new URLSearchParams({ managerId: owner.user.id })}`;
  const otherFilter = `/management/packages?${new URLSearchParams({ managerId: other.user.id })}`;
  assert.deepEqual((await (await request('GET', ownerFilter, admin)).json()).data, [row]);
  assert.deepEqual((await (await request('GET', otherFilter, admin)).json()).data, []);
  assert.deepEqual((await (await request('GET', otherFilter, owner)).json()).data, [row]);
  assert.equal((await request('GET', '/management/packages?managerId=invalid%20id', admin)).status, 400);
  const managedQuery = new URLSearchParams({ search: ' Buffet (A)+ ', categoryId, isVisible: 'false' });
  const managedPath = `/management/packages?${managedQuery}`;
  const managedFilter = { name: { $regex: 'Buffet \\(A\\)\\+', $options: 'i' }, categoryId, isVisible: false };
  assert.deepEqual((await (await request('GET', managedPath, admin)).json()).data, [row]);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [managedFilter]);
  assert.deepEqual((await (await request('GET', managedPath, other)).json()).data, []);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [{ ...managedFilter, managerId: other.user.id }]);
  for (const invalid of ['categoryId=invalid', 'search=a&search=b', 'isVisible=hidden', 'isVisible=true&isVisible=false']) {
    assert.equal((await request('GET', `/management/packages?${invalid}`, admin)).status, 400, invalid);
  }
  assert.equal((await request('GET', `/management${path}`, other)).status, 404);
  assert.equal((await request('GET', `/management${path}`, admin)).status, 200);
  assert.equal((await request('GET', '/packages/not-an-id')).status, 400);
  owner.user.businessName = 'Fresh Table Catering';
  const detail = await request('GET', path);
  assert.equal(detail.status, 200);
  assert.deepEqual((await detail.json()).data.manager, { name: 'owner', businessName: 'Fresh Table Catering' });
  const publicBase = {
    isAvailable: true, isVisible: true,
    managerId: { $in: [owner.user.id, other.user.id].sort((a, b) => a.localeCompare(b)) }, categoryId: { $in: [categoryId] },
  };
  const initialList = await request('GET', '/packages');
  assert.deepEqual((await initialList.json()).meta, { page: 1, limit: 12, total: 1, totalPages: 1 });
  assert.deepEqual(find.mock.calls.at(-1).arguments, [publicBase]);
  assert.deepEqual(queryMethods.sort.mock.calls.at(-1).arguments, [{ _id: 1 }]);

  const query = new URLSearchParams({
    search: ' Buffet (A)+ ', categoryId, guestCount: '100', minPrice: '0', maxPrice: '500', sort: 'priceDesc', page: '2', limit: '3',
  });
  const searched = await request('GET', `/packages?${query}`);
  assert.equal(searched.status, 200);
  assert.deepEqual((await searched.json()).meta, { page: 2, limit: 3, total: 1, totalPages: 1 });
  assert.deepEqual(distinct.mock.calls.at(-1).arguments, ['_id', { _id: categoryId, isActive: true }]);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [{
    ...publicBase, minimumGuestCount: { $lte: 100 }, name: { $regex: 'Buffet \\(A\\)\\+', $options: 'i' }, pricePerPerson: { $gte: 0, $lte: 500 },
  }]);
  assert.deepEqual(count.mock.calls.at(-1).arguments, find.mock.calls.at(-1).arguments);
  assert.deepEqual(queryMethods.sort.mock.calls.at(-1).arguments, [{ pricePerPerson: -1, _id: 1 }]);
  assert.deepEqual(queryMethods.skip.mock.calls.at(-1).arguments, [3]);
  assert.deepEqual(queryMethods.limit.mock.calls.at(-1).arguments, [3]);
  assert.equal((await request('GET', '/packages?sort=priceAsc')).status, 200);
  assert.deepEqual(queryMethods.sort.mock.calls.at(-1).arguments, [{ pricePerPerson: 1, _id: 1 }]);
  assert.equal((await request('GET', '/packages?sort=newest&limit=6')).status, 200);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [publicBase]);
  assert.deepEqual(queryMethods.sort.mock.calls.at(-1).arguments, [{ _id: -1 }]);
  assert.deepEqual(queryMethods.limit.mock.calls.at(-1).arguments, [6]);
  const featuredPath = '/packages?isFeatured=true&sort=newest&limit=6';
  assert.deepEqual((await (await request('GET', featuredPath)).json()).data, []);
  assert.deepEqual(find.mock.calls.at(-1).arguments, [{ ...publicBase, isFeatured: true }]);
  row.isFeatured = true;
  assert.deepEqual((await (await request('GET', featuredPath)).json()).data, [row]);
  assert.equal((await request('GET', '/packages?isFeatured=yes')).status, 400);

  const missingCategory = await request('GET', `/packages?categoryId=${packageId}`);
  assert.deepEqual((await missingCategory.json()).data, []);

  const publicFindCalls = find.mock.callCount();
  for (const invalid of [
    'guestCount=0', 'guestCount=-1', 'guestCount=1.5', 'guestCount=1&guestCount=2', 'guestCount=9007199254740992',
    'search=a&search=b', `search=${'a'.repeat(101)}`, 'categoryId=invalid', 'minPrice=-1', 'maxPrice=1.5',
    'minPrice=500&maxPrice=100', 'sort=cheap', 'page=0', 'limit=0', 'limit=101', 'page=9007199254740991&limit=12',
  ]) {
    assert.equal((await request('GET', `/packages?${invalid}`)).status, 400, invalid);
  }
  assert.equal(find.mock.callCount(), publicFindCalls);

  assert.equal((await request('PATCH', path, other, { name: 'Other manager edit' })).status, 404);
  assert.deepEqual(update.mock.calls.at(-1).arguments[0], { _id: packageId, managerId: other.user.id });
  assert.equal((await request('PATCH', path, owner, { isVisible: false })).status, 403);
  assert.equal((await request('PATCH', path, owner, { categoryId: packageId })).status, 400);
  assert.equal((await request('PATCH', path, owner, { isAvailable: false })).status, 200);
  assert.equal((await request('PATCH', path, admin, { isAvailable: true })).status, 403);
  assert.equal((await request('PATCH', path, admin, { isFeatured: true, isVisible: false })).status, 200);
  assert.equal((await request('DELETE', path, other)).status, 404);
  assert.deepEqual(remove.mock.calls.at(-1).arguments, [{ _id: packageId, managerId: other.user.id }]);
  assert.equal((await request('DELETE', path, admin)).status, 200);

  await t.test('catalog includes active managers beyond the first 100', async () => {
    for (let i = 0; i < 103; i++) data.user.push({ id: 'extra-' + i, role: 'MANAGER', active: true });
    assert.equal((await request('GET', '/packages')).status, 200);
    assert.equal(new Set(find.mock.calls.at(-1).arguments[0].managerId.$in).size, 105);
  });
  owner.user.active = false;
  assert.deepEqual((await (await request('GET', '/packages')).json()).data, []);
  assert.equal((await request('GET', path)).status, 404);
  assert.equal((await request('GET', '/management/packages', owner)).status, 403);
});
