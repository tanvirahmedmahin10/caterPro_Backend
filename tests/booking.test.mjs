import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

test('bookings validate the event, freeze package data, and scope reads by role', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origin = 'http://localhost:3000';
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: 'mongodb://localhost/test', CLIENT_ORIGIN: origin,
    BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    SSLCOMMERZ_IS_SANDBOX: 'true', SSLCOMMERZ_STORE_ID: 'fixture-store', SSLCOMMERZ_STORE_PASSWORD: 'fixture-password',
    SSLCOMMERZ_IPN_URL: `${base}/api/v1/payments/sslcommerz/ipn`,
  });

  const { createApp } = await import('../src/app.ts');
  const { createAuth } = await import('../src/modules/auth/auth.config.ts');
  const { Booking } = await import('../src/modules/booking/booking.model.ts');
  const { Payment } = await import('../src/modules/payment/payment.model.ts');
  const { Review } = await import('../src/modules/review/review.model.ts');
  const { default: mongoose } = await import('mongoose');
  const { Category } = await import('../src/modules/category/category.model.ts');
  const { Package } = await import('../src/modules/package/package.model.ts');
  const data = { user: [], account: [], session: [], verification: [], jwks: [] };
  const auth = createAuth(memoryAdapter(data));
  server.on('request', createApp(auth));

  async function actor(name, role) {
    const email = `${name}@example.test`;
    const signup = await auth.api.signUpEmail({
      body: { name, email, password: 'booking-test-password-123', phoneNumber: '01700123456' }, asResponse: true,
    });
    assert.equal(signup.status, 200);
    const user = data.user.find(row => row.email === email);
    user.role = role;
    const cookie = signup.headers.getSetCookie().find(value => value.startsWith('better-auth.session_token=')).split(';')[0];
    const response = await fetch(`${base}/api/auth/token`, { headers: { origin, cookie } });
    assert.equal(response.status, 200);
    const { token } = await response.json();
    return { user, headers: { cookie, authorization: `Bearer ${token}` } };
  }

  const customer = await actor('customer', 'CUSTOMER');
  const otherCustomer = await actor('other-customer', 'CUSTOMER');
  const manager = await actor('manager', 'MANAGER');
  const otherManager = await actor('other-manager', 'MANAGER');
  const admin = await actor('admin', 'ADMIN');

  const category = { _id: '507f1f77bcf86cd799439011', name: 'Weddings', isActive: true };
  const item = {
    _id: '507f1f77bcf86cd799439012', categoryId: category._id, managerId: manager.user.id,
    name: 'Wedding buffet', description: 'Full dinner', image: 'https://example.test/buffet.jpg',
    minimumGuestCount: 20, pricePerPerson: 50000, isVisible: true, isAvailable: true,
    menuItems: [{ name: 'Pilaf', category: 'Main', description: 'Rice and vegetables' }],
  };
  const eventDay = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const eventDate = `${eventDay}T18:30`;
  const input = {
    packageId: item._id, eventName: ' Family wedding ', eventType: 'Wedding',
    eventDate, eventLocation: 'Dhaka', guestCount: 20, contactNumber: '01700-123456',
    specialInstructions: ' Include a vegetarian table. ',
  };
  const request = (method, path = '', who, body) => fetch(`${base}/api/v1/bookings${path}`, {
    method,
    headers: { origin, ...who?.headers, ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });

  const matches = (row, query) => Object.entries(query).every(([key, value]) => {
    if (typeof value?.$exists === 'boolean') return Object.hasOwn(row, key) === value.$exists;
    if (typeof value?.$ne === 'boolean') return row[key] !== value.$ne;
    if (value?.$in) return value.$in.includes(row[key]);
    if (value?.$lte) return row[key] <= value.$lte;
    if (value?.$gt) return row[key] > value.$gt;
    if (value?.$gte) return row[key] >= value.$gte && row[key] < value.$lt;
    return String(row[key]) === String(value);
  });
  const reviews = [];
  const verifiedRecords = new Set();
  t.mock.method(Payment, 'distinct', async (field, filter) => {
    assert.equal(field, 'bookingId');
    assert.equal(filter.status, 'PAID');
    assert.deepEqual(filter.validationId, { $type: 'string', $ne: '' });
    return filter.bookingId.$in.filter(id => verifiedRecords.has(String(id)));
  });
  t.mock.method(Review, 'distinct', async (field, { bookingId: { $in: ids } }) => {
    assert.equal(field, 'bookingId');
    return reviews.filter(row => ids.some(id => String(id) === String(row.bookingId))).map(row => row.bookingId);
  });
  let packageExists = true;
  const findPackage = t.mock.method(Package, 'findOne', (query) => ({
    lean: async () => packageExists && matches(item, query) ? item : null,
  }));
  t.mock.method(Category, 'findOne', (query) => ({
    select: () => ({ lean: async () => matches(category, query) ? category : null }),
  }));
  const records = [];
  const create = t.mock.method(Booking, 'create', async (fields) => {
    const booking = new Booking(fields);
    await booking.validate();
    records.push(booking.toObject());
    return records.at(-1);
  });
  function readQuery(read) {
    let includeIssues = false;
    const project = (row) => {
      if (!row || includeIssues) return row;
      const { issues, moderationHistory, ...booking } = row;
      return booking;
    };
    return {
      sort() { return this; },
      select(projection) { includeIssues = projection === '+issues +moderationHistory'; return this; },
      async lean() {
        const result = read();
        return Array.isArray(result) ? result.map(project) : project(result);
      },
    };
  }
  const readList = t.mock.method(Booking, 'find', (query) =>
    readQuery(() => records.filter(row => matches(row, query))));
  const readDetail = t.mock.method(Booking, 'findOne', (query) =>
    readQuery(() => records.find(row => matches(row, query)) ?? null));

  assert.ok(Booking.schema.indexes().some(([keys, options]) => keys.bookingId === 1 && options.unique));
  assert.equal((await request('POST', '', undefined, input)).status, 401);
  assert.equal((await request('GET')).status, 401);
  const forged = { headers: { ...customer.headers, authorization: 'Bearer forged' } };
  assert.equal((await request('GET', '', forged)).status, 401);
  assert.equal(readList.mock.callCount(), 0);
  for (const staff of [manager, admin]) {
    assert.equal((await request('POST', '', staff, input)).status, 403);
  }

  for (const changes of [
    { customerId: otherCustomer.user.id }, { managerId: otherManager.user.id },
    { pricePerPerson: 1 }, { totalAmount: 0 }, { bookingStatus: 'CONFIRMED' },
    { paymentStatus: 'PAID' }, { bookingId: 'client-id' }, { statusHistory: [] }, { packageSnapshot: {} },
    { eventDate: '2099-02-30' }, { eventDate: '2000-01-01' }, { eventDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()) },
    { eventDate: `${eventDay}T24:00` }, { eventDate: `${eventDay}T18:60` }, { eventDate: `${eventDate}Z` },
    { eventLocation: ' ' }, { eventType: '' }, { eventName: '' }, { packageId: 'invalid' },
    { contactNumber: 'not-a-phone' }, { guestCount: 0 }, { guestCount: 20.5 }, { guestCount: '20' },
    { specialInstructions: null },
  ]) {
    assert.equal((await request('POST', '', customer, { ...input, ...changes })).status, 400, JSON.stringify(changes));
  }
  assert.equal(findPackage.mock.callCount(), 0);
  for (const [changes, message] of [
    [{ eventDate: '2000-01-01' }, 'Choose a valid event date after today in Dhaka.'],
    [{ guestCount: 0 }, 'Guest count must be a positive whole number.'],
    [{ eventType: ' ' }, 'Enter an event type of up to 100 characters.'],
  ]) {
    const response = await request('POST', '', customer, { ...input, ...changes });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { success: false, message });
  }
  assert.equal((await request('POST', '', customer, { ...input, guestCount: 19 })).status, 400);
  assert.equal((await request('POST', '', customer, { ...input, guestCount: Number.MAX_SAFE_INTEGER })).status, 400);

  for (const [record, key] of [[item, 'isAvailable'], [item, 'isVisible'], [category, 'isActive'], [manager.user, 'active']]) {
    record[key] = false;
    assert.equal((await request('POST', '', customer, input)).status, 404, key);
    record[key] = true;
  }
  assert.equal(create.mock.callCount(), 0);

  const response = await request('POST', '', customer, input);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { data: booking } = await response.json();
  assert.equal(booking.bookingId, `BK-${booking._id.toUpperCase()}`);
  assert.equal(booking.customerId, customer.user.id);
  assert.equal(booking.managerId, manager.user.id);
  assert.equal(booking.packageId, item._id);
  assert.equal(booking.pricePerPerson, 50000);
  assert.equal(booking.totalAmount, 1000000);
  assert.equal(booking.bookingStatus, 'PENDING');
  assert.equal(booking.paymentStatus, 'PENDING');
  assert.equal(booking.statusHistory[0].status, 'PENDING');
  assert.equal(booking.statusHistory[0].updatedBy, customer.user.id);
  assert.equal(booking.eventName, 'Family wedding');
  assert.equal(booking.eventDate, new Date(`${eventDate}:00+06:00`).toISOString());
  assert.equal(booking.contactNumber, '01700123456');
  assert.equal(booking.packageSnapshot.category, category.name);
  assert.equal(booking.packageSnapshot.menuItems[0].name, 'Pilaf');
  const secondResponse = await request('POST', '', otherCustomer, { ...input, eventDate: eventDay });
  assert.equal(secondResponse.status, 201);
  const { data: second } = await secondResponse.json();
  assert.notEqual(second.bookingId, booking.bookingId);
  assert.equal(second.eventDate, new Date(`${eventDay}T00:00:00+06:00`).toISOString());

  item.pricePerPerson = 80000;
  item.menuItems[0].name = 'Changed menu';
  packageExists = false;
  const path = `/${booking._id}`;
  for (const [who, ids] of [
    [customer, [booking._id]], [otherCustomer, [second._id]], [manager, [booking._id, second._id]],
    [otherManager, []], [admin, [booking._id, second._id]],
  ]) {
    const list = await request('GET', who === admin ? '' : '?customerId=forged&managerId=forged', who);
    assert.equal(list.status, 200);
    const { data: rows } = await list.json();
    assert.deepEqual(rows.map(row => row._id), ids);
    assert.deepEqual(rows.map(row => row.customerName),
      who === manager || who === admin ? ['customer', 'other-customer'] : ids.map(() => undefined));
    if (who === admin) assert.deepEqual(rows.map(row => row.managerName), ['manager', 'manager']);
  }
  for (const who of [otherCustomer, otherManager]) {
    assert.equal((await request('GET', path, who)).status, 404);
  }
  assert.deepEqual(readDetail.mock.calls.at(-1).arguments, [{ _id: booking._id, managerId: otherManager.user.id }]);
  for (const who of [customer, manager, admin]) {
    const result = await request('GET', path, who);
    assert.equal(result.status, 200);
    const { data: saved } = await result.json();
    assert.equal(saved.pricePerPerson, 50000);
    assert.equal(saved.packageSnapshot.menuItems[0].name, 'Pilaf');
  }
  assert.equal((await request('GET', '/' + booking.bookingId, customer)).status, 400);
  assert.equal((await request('PATCH', path, admin, { bookingStatus: 'CONFIRMED' })).status, 404);
  const adminQuery = new URLSearchParams({
    customerName: 'OTHER-CUST', managerId: manager.user.id, eventDate: eventDay, bookingStatus: 'PENDING', paymentStatus: 'PENDING',
  });
  const filtered = await request('GET', '?' + adminQuery, admin);
  assert.equal(filtered.status, 200);
  assert.deepEqual((await filtered.json()).data.map(row => row._id), [second._id]);
  assert.deepEqual(readList.mock.calls.at(-1).arguments[0], {
    customerId: { $in: [otherCustomer.user.id] }, managerId: manager.user.id,
    eventDate: { $gte: new Date(second.eventDate), $lt: new Date(Date.parse(second.eventDate) + 86400000) },
    bookingStatus: 'PENDING', paymentStatus: 'PENDING',
  });
  assert.deepEqual((await (await request('GET', '?customerName=missing', admin)).json()).data, []);
  for (const query of ['eventDate=2099-02-30', 'paymentStatus=invalid', 'bookingStatus=PENDING&bookingStatus=COMPLETED']) {
    assert.equal((await request('GET', '?' + query, admin)).status, 400);
  }
  await t.test('booking status changes are scoped and atomic', async (statusTest) => {
    const update = statusTest.mock.method(Booking, 'findOneAndUpdate', (query, changes, options) => ({
      lean: async () => {
        assert.deepEqual(options, { returnDocument: 'after', runValidators: true });
        const row = records.find(candidate => matches(candidate, query));
        if (!row) return null;
        Object.assign(row, changes.$set);
        row.statusHistory.push(changes.$push.statusHistory);
        return row;
      },
    }));
    statusTest.mock.method(Booking, 'exists', async (query) =>
      records.find(candidate => matches(candidate, query)) ?? null);
    const change = (id, who, body) => request('PATCH', `/${id}/status`, who, body);
    const accept = { status: 'CONFIRMED' };
    const cancel = { status: 'CANCELLED' };

    assert.equal((await change(booking._id, undefined, accept)).status, 401);
    assert.equal((await change(booking._id, forged, cancel)).status, 401);
    assert.equal((await change(booking._id, admin, accept)).status, 403);
    assert.equal((await change(booking._id, manager, cancel)).status, 403);
    assert.equal((await change(booking._id, customer, accept)).status, 403);
    assert.equal((await change(booking._id, otherManager, accept)).status, 404);
    assert.equal((await change(booking._id, otherCustomer, cancel)).status, 404);
    assert.equal((await change('invalid-id', manager, accept)).status, 400);
    manager.user.active = false;
    assert.equal((await change(booking._id, manager, accept)).status, 403);
    manager.user.active = true;

    for (const payload of [
      {}, { status: 'PENDING' }, { status: 'PAID' }, { status: 'CONFIRMED', reason: 'Unexpected note' },
      { status: 'REJECTED', reason: ' ' }, { status: 'REJECTED', reason: 'x'.repeat(2001) },
      ...['pricePerPerson', 'totalAmount', 'paymentStatus', 'managerId', 'customerId', 'completedAt',
        'paidAt', 'statusHistory', 'packageSnapshot'].map(field => ({ ...accept, [field]: 1 })),
    ]) {
      assert.equal((await change(booking._id, manager, payload)).status, 400, JSON.stringify(payload));
    }
    assert.equal(records[0].statusHistory.length, 1);
    assert.equal((await change(booking._id, manager, { status: 'IN_PROGRESS' })).status, 409);

    for (const [prior, target] of [
      ['PENDING', 'CONFIRMED'], ['CONFIRMED', 'PREPARATION'],
      ['PREPARATION', 'IN_PROGRESS'], ['IN_PROGRESS', 'COMPLETED'],
    ]) {
      if (target === 'IN_PROGRESS') records[0].eventDate = new Date(Date.now() + 86400000);
      if (target === 'COMPLETED') {
        records[0].eventDate = new Date(Date.now() + 86400000);
        assert.equal((await change(booking._id, manager, { status: target })).status, 409);
        assert.equal(records[0].bookingStatus, prior);
        records[0].eventDate = new Date(Date.now() - 1000);
      }
      const response = await change(booking._id, manager, { status: target });
      assert.equal(response.status, 200);
      assert.deepEqual(update.mock.calls.at(-1).arguments[0], {
        _id: booking._id, managerId: manager.user.id, bookingStatus: prior, moderationHeld: { $ne: true },
        ...(target === 'COMPLETED' && { eventDate: { $lte: records[0].statusHistory.at(-1).updatedAt } }),
      });
      const { data: updated } = await response.json();
      assert.equal(updated.bookingStatus, target);
      assert.equal(updated.pricePerPerson, booking.pricePerPerson);
      assert.equal(updated.totalAmount, booking.totalAmount);
      assert.equal(updated.paymentStatus, 'PENDING');
      assert.equal(updated.paidAt, undefined);
      const latest = updated.statusHistory.at(-1);
      assert.equal(latest.status, target);
      assert.equal(latest.updatedBy, manager.user.id);
      assert.ok(Number.isFinite(Date.parse(latest.updatedAt)));
      assert.equal(updated.completedAt, target === 'COMPLETED' ? latest.updatedAt : undefined);
      if (target === 'CONFIRMED') {
        assert.equal((await change(booking._id, customer, cancel)).status, 409);
        assert.equal((await change(booking._id, manager, { status: 'REJECTED' })).status, 409);
      }
    }
    assert.equal((await change(booking._id, manager, { status: 'COMPLETED' })).status, 409);
    assert.equal(records[0].statusHistory.length, 5);

    const cancellation = await change(second._id, otherCustomer, { ...cancel, reason: ' Plans changed. ' });
    assert.equal(cancellation.status, 200);
    const { data: cancelled } = await cancellation.json();
    assert.equal(cancelled.cancellationReason, 'Plans changed.');
    assert.equal(cancelled.statusHistory.at(-1).note, 'Plans changed.');
    assert.equal(cancelled.statusHistory.at(-1).updatedBy, otherCustomer.user.id);
    assert.equal(cancelled.paymentStatus, 'PENDING');
    assert.equal((await change(second._id, manager, accept)).status, 409);

    packageExists = true;
    const rejectionRequest = await request('POST', '', customer, input);
    assert.equal(rejectionRequest.status, 201);
    const { data: toReject } = await rejectionRequest.json();
    const rejection = await change(toReject._id, manager, { status: 'REJECTED', reason: 'Fully booked' });
    assert.equal(rejection.status, 200);
    const { data: rejected } = await rejection.json();
    assert.equal(rejected.rejectionReason, 'Fully booked');
    assert.equal(rejected.statusHistory.at(-1).note, 'Fully booked');
    assert.equal(rejected.paymentStatus, 'PENDING');
    assert.equal((await change(toReject._id, customer, cancel)).status, 409);

    const raceRequest = await request('POST', '', customer, input);
    assert.equal(raceRequest.status, 201);
    const { data: toRace } = await raceRequest.json();
    const outcomes = await Promise.all([change(toRace._id, manager, accept), change(toRace._id, customer, cancel)]);
    assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 409]);
    assert.equal(records.at(-1).statusHistory.length, 2);
  });
  await t.test('only admins can record and resolve private booking issues', async (issueTest) => {
    assert.equal(Booking.schema.path('issues').options.select, false);
    const issueId = '507f1f77bcf86cd799439099';
    const issuePath = `${path}/issue`;
    const report = { action: 'REPORT', note: ' Suspected duplicate request. ' };
    const resolve = { action: 'RESOLVE', issueId, note: 'Verified with the customer.' };
    issueTest.mock.method(Booking, 'exists', async (query) => records.find(row => matches(row, query)));
    const write = issueTest.mock.method(Booking, 'findOneAndUpdate', (filter, changes) => readQuery(() => {
      const row = records.find(candidate => matches(candidate, { _id: filter._id }));
      if (!row) return null;
      if (changes.$push) {
        assert.deepEqual(filter['issues.status'], { $ne: 'OPEN' });
        if (row.issues?.some(issue => issue.status === 'OPEN')) return null;
        (row.issues ??= []).push({ _id: issueId, ...changes.$push.issues });
      } else {
        const issue = row.issues?.find(candidate => matches(candidate, filter.issues.$elemMatch));
        if (!issue) return null;
        for (const [field, value] of Object.entries(changes.$set)) {
          assert.ok(field.startsWith('issues.$.'));
          issue[field.slice('issues.$.'.length)] = value;
        }
      }
      return row;
    }));
    assert.equal((await request('PATCH', issuePath, undefined, report)).status, 401);
    for (const actor of [customer, manager]) {
      assert.equal((await request('PATCH', issuePath, actor, report)).status, 403);
    }
    for (const payload of [
      { action: 'REPORT', note: ' ' }, { ...report, pricePerPerson: 1 },
      { ...resolve, issueId: 'invalid' }, { ...resolve, paymentStatus: 'PAID' },
    ]) {
      assert.equal((await request('PATCH', issuePath, admin, payload)).status, 400);
    }
    assert.equal(write.mock.callCount(), 0);
    const response = await request('PATCH', issuePath, admin, report);
    assert.equal(response.status, 200);
    const { data: reported } = await response.json();
    assert.equal(reported.issues[0].status, 'OPEN');
    assert.equal(reported.issues[0].note, 'Suspected duplicate request.');
    assert.equal(reported.issues[0].recordedBy, admin.user.id);
    assert.equal((await request('PATCH', issuePath, admin, report)).status, 409);
    assert.equal((await (await request('GET', path, customer)).json()).data.issues, undefined);
    assert.equal((await (await request('GET', path, manager)).json()).data.issues, undefined);
    assert.equal((await (await request('GET', path, admin)).json()).data.issues[0].status, 'OPEN');

    const closed = await request('PATCH', issuePath, admin, resolve);
    assert.equal(closed.status, 200);
    const { data: resolved } = await closed.json();
    assert.equal(resolved.issues[0].status, 'RESOLVED');
    assert.equal(resolved.issues[0].resolution, resolve.note);
    assert.equal(resolved.issues[0].resolvedBy, admin.user.id);
    assert.equal(resolved.bookingStatus, 'COMPLETED');
    assert.equal(resolved.paymentStatus, 'PENDING');
    assert.equal(resolved.totalAmount, booking.totalAmount);
    assert.equal((await request('PATCH', issuePath, admin, resolve)).status, 409);
  });
  await t.test('admins can pause and resume manager updates with a private moderation record', async (holdTest) => {
    assert.equal(Booking.schema.path('moderationHistory').options.select, false);
    const createdBooking = await request('POST', '', customer, input);
    assert.equal(createdBooking.status, 201);
    const { data: toModerate } = await createdBooking.json();
    const detailPath = `/${toModerate._id}`;
    const issuePath = `${detailPath}/issue`;
    const statusPath = `${detailPath}/status`;
    const hold = { action: 'HOLD', note: 'Review a duplicate request.' };
    const release = { action: 'RELEASE', note: 'Customer confirmed the request.' };

    holdTest.mock.method(Booking, 'exists', async (query) => records.find(row => matches(row, query)));
    holdTest.mock.method(Booking, 'findOneAndUpdate', (filter, changes) => readQuery(() => {
      const row = records.find(candidate => matches(candidate, filter));
      if (!row) return null;
      Object.assign(row, changes.$set);
      if (changes.$push.moderationHistory) (row.moderationHistory ??= []).push(changes.$push.moderationHistory);
      if (changes.$push.statusHistory) row.statusHistory.push(changes.$push.statusHistory);
      return row;
    }));

    assert.equal((await request('PATCH', issuePath, manager, hold)).status, 403);
    assert.equal((await request('PATCH', `${path}/issue`, admin, hold)).status, 409);
    const onHold = await request('PATCH', issuePath, admin, hold);
    assert.equal(onHold.status, 200);
    const { data: held } = await onHold.json();
    assert.equal(held.moderationHeld, true);
    assert.equal(held.moderationHistory[0].recordedBy, admin.user.id);
    assert.equal(held.moderationHistory[0].note, hold.note);
    assert.equal((await request('PATCH', issuePath, admin, hold)).status, 409);
    const restricted = await request('PATCH', statusPath, manager, { status: 'CONFIRMED' });
    assert.equal(restricted.status, 409);
    assert.match((await restricted.json()).message, /on hold for admin review/);
    const { data: customerView } = await (await request('GET', detailPath, customer)).json();
    assert.equal(customerView.moderationHeld, true);
    assert.equal(customerView.moderationHistory, undefined);
    const { data: heldList } = await (await request('GET', '?moderationHeld=true', admin)).json();
    assert.deepEqual(heldList.map(row => row._id), [toModerate._id]);

    const released = await request('PATCH', issuePath, admin, release);
    assert.equal(released.status, 200);
    const { data: cleared } = await released.json();
    assert.equal(cleared.moderationHeld, false);
    assert.deepEqual(cleared.moderationHistory.map(entry => entry.action), ['HOLD', 'RELEASE']);
    assert.equal((await request('PATCH', statusPath, manager, { status: 'CONFIRMED' })).status, 200);
  });
  await t.test('checkout reserves the saved total and only verified payments settle bookings', async (checkoutTest) => {
    const attempts = [];
    checkoutTest.mock.method(Payment, 'findOne', (filter) => ({
      lean: async () => attempts.find(row => matches(row, filter)),
    }));
    checkoutTest.mock.method(Payment, 'create', async (fields) => {
      const payment = new Payment(fields);
      await payment.validate();
      attempts.push({ ...payment.toObject(), createdAt: new Date() });
    });
    const paymentWrite = checkoutTest.mock.method(Payment, 'updateOne', async (filter, changes) => {
      const attempt = attempts.find(row => matches(row, filter));
      if (!attempt) return { matchedCount: 0 };
      Object.assign(attempt, changes.$set);
      for (const key of Object.keys(changes.$unset ?? {})) delete attempt[key];
      return { matchedCount: 1 };
    });
    checkoutTest.mock.method(Payment, 'findById', (id) => ({
      lean: async () => attempts.find(row => String(row._id) === id),
    }));
    const originalFetch = globalThis.fetch;
    const hosted = 'https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?session=test';
    const calls = [];
    const validationCalls = [];
    let gatewayOnline = true;
    let validationResult;
    let orderResult = { APIConnect: 'DONE', status: 'PENDING' };
    let refundStatusResult;
    const refundCalls = [];
    checkoutTest.mock.method(globalThis, 'fetch', (url, options) => {
      if (!String(url).includes('sandbox.sslcommerz.com')) return originalFetch(url, options);
      if (String(url).includes('/merchantTransIDvalidationAPI.php')) {
        const query = new URL(url).searchParams;
        for (const key of ['refund_amount', 'refund_trans_id', 'refund_remarks', 'bank_tran_id']) {
          assert.equal(query.has(key), false);
        }
        if (query.has('refund_ref_id')) {
          refundCalls.push(query);
          return Promise.resolve(Response.json(refundStatusResult));
        }
        return Promise.resolve(Response.json(orderResult));
      }
      if (String(url).includes('/validator/')) {
        validationCalls.push(new URL(url));
        return validationResult ? Promise.resolve(Response.json(validationResult)) : Promise.reject(new Error('timeout'));
      }
      calls.push(options.body);
      if (!gatewayOnline) return Promise.reject(new Error('timeout'));
      return Promise.resolve(Response.json({ status: 'SUCCESS', sessionkey: 'session-test', GatewayPageURL: hosted }));
    });

    const checkout = `${path}/payments`;
    assert.equal((await request('POST', checkout)).status, 401);
    assert.equal((await request('POST', checkout, manager)).status, 403);
    assert.equal((await request('POST', checkout, otherCustomer)).status, 404);
    assert.equal((await request('POST', checkout, customer, { amount: 1 })).status, 400);
    assert.equal((await request('POST', `/${second._id}/payments`, otherCustomer)).status, 409);
    assert.equal(calls.length, 0);

    const started = await request('POST', checkout, customer);
    assert.equal(started.status, 200);
    assert.deepEqual((await started.json()).data, { checkoutUrl: hosted });
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].amount, booking.totalAmount);
    assert.equal(attempts[0].status, 'PENDING');
    assert.equal(attempts[0].sessionKey, 'session-test');
    assert.equal(calls[0].get('total_amount'), '10000.00');
    assert.equal(calls[0].get('cus_city'), 'Dhaka');
    assert.equal(calls[0].get('cus_postcode'), '1000');
    assert.equal(calls[0].get('num_of_item'), '1');
    assert.equal(calls[0].get('tran_id'), attempts[0].transactionId);
    assert.equal(calls[0].get('ipn_url'), process.env.SSLCOMMERZ_IPN_URL);
    assert.equal((await request('POST', checkout, customer)).status, 200);
    assert.equal(calls.length, 1);

    const notify = (callback, fields) => fetch(`${base}/api/v1/payments/sslcommerz/${callback}`, {
        method: 'POST', redirect: 'manual', headers: { origin: 'https://sandbox.sslcommerz.com' },
        body: new URLSearchParams({ status: 'VALID', tran_id: attempts[0].transactionId, ...fields }),
    });
    const expectResult = async (callback, page, fields) => {
      const browserReturn = await notify(callback, fields);
      assert.equal(browserReturn.status, 303);
      const suffix = page === 'success' ? `?paymentId=${attempts[0]._id}` : '';
      assert.equal(browserReturn.headers.get('location'), `${origin}/payments/${page}${suffix}`);
    };
    await expectResult('success', 'pending');
    await expectResult('fail', 'pending', { val_id: 'fixture-validation' });
    await expectResult('cancel', 'cancelled', { val_id: 'fixture-validation' });
    assert.equal((await notify('ipn', { status: 'CANCELLED', val_id: 'fixture-validation' })).status, 200);
    assert.equal(validationCalls.length, 0);
    assert.equal(records[0].paymentStatus, 'PENDING');
    assert.equal(attempts[0].status, 'PENDING');

    gatewayOnline = false;
    records[1].bookingStatus = 'COMPLETED';
    assert.equal((await request('POST', `/${second._id}/payments`, otherCustomer)).status, 409);
    records[1].eventDate = new Date(Date.now() - 1000);
    assert.equal((await request('POST', `/${second._id}/payments`, otherCustomer)).status, 502);
    assert.equal((await request('POST', `/${second._id}/payments`, otherCustomer)).status, 409);
    assert.equal(calls.length, 2);

    const session = {};
    const transaction = checkoutTest.mock.method(Booking.db, 'transaction', async (settle) => {
      const before = { ...attempts[0] };
      try {
        return await settle(session);
      } catch (error) {
        attempts[0] = before;
        throw error;
      }
    });
    const bookingWrite = checkoutTest.mock.method(Booking, 'updateOne', async (filter, changes, options) => {
      assert.equal(options.session, session);
      const record = records.find(row => matches(row, filter));
      if (!record) return { matchedCount: 0 };
      Object.assign(record, changes.$set);
      return { matchedCount: 1 };
    });
    const fields = { val_id: 'fixture-validation' };
    const verified = {
      status: 'VALID', tran_id: attempts[0].transactionId, val_id: fields.val_id,
      amount: '10000.00', currency: 'BDT', currency_type: 'BDT', risk_level: '0',
      card_type: 'VISA-Brac bank', card_no: 'fixture-card', bank_tran_id: 'fixture-bank',
    };
    assert.equal((await notify('ipn', fields)).status, 502);
    await expectResult('success', 'pending', fields);
    for (const mismatch of [
      { status: 'FAILED' }, { status: 'CANCELLED' }, { tran_id: attempts[1].transactionId },
      { val_id: 'other-validation' }, { amount: '9999.99' }, { currency: 'USD' },
      { currency_type: 'USD' }, { risk_level: '1' },
    ]) {
      validationResult = { ...verified, ...mismatch };
      await expectResult('success', 'pending', { ...fields, amount: verified.amount });
    }
    assert.equal(transaction.mock.callCount(), 0);

    validationResult = verified;
    records[0].totalAmount += 1;
    await expectResult('success', 'pending', fields);
    assert.equal(attempts[0].status, 'PENDING');
    assert.equal(records[0].paymentStatus, 'PENDING');
    records[0].totalAmount -= 1;

    validationResult = { ...verified, status: 'VALIDATED' };
    assert.equal((await notify('ipn', fields)).status, 200);
    const validationRequest = validationCalls.at(-1);
    assert.equal(validationRequest.pathname, '/validator/api/validationserverAPI.php');
    assert.equal(validationRequest.searchParams.get('val_id'), fields.val_id);
    assert.equal(validationRequest.searchParams.get('store_id'), 'fixture-store');
    assert.equal(paymentWrite.mock.calls.at(-1).arguments[2].session, session);
    assert.equal(attempts[0].status, 'PAID');
    assert.equal(attempts[0].method, 'VISA-Brac bank');
    assert.equal(attempts[0].card_no, undefined);
    assert.equal(attempts[0].validationId, fields.val_id);
    assert.ok(attempts[0].paidAt instanceof Date);
    assert.equal(records[0].paidAt, attempts[0].paidAt);
    verifiedRecords.add(booking._id);
    const getOwnedBooking = async () => {
      const response = await request('GET', '', customer);
      return (await response.json()).data.find(row => row._id === booking._id);
    };
    const paidBooking = await getOwnedBooking();
    assert.equal(paidBooking.paymentStatus, 'PAID');
    assert.equal(paidBooking.paymentRecordMissing, undefined);

    await expectResult('success', 'success', fields);
    await expectResult('success', 'pending', { val_id: 'different-validation' });
    assert.equal((await notify('ipn', fields)).status, 200);
    assert.equal(transaction.mock.callCount(), 2);
    assert.equal(bookingWrite.mock.callCount(), 2);
    verifiedRecords.delete(booking._id);
    assert.equal((await getOwnedBooking()).paymentRecordMissing, true);
    const detail = await request('GET', path, customer);
    assert.equal((await detail.json()).data.paymentRecordMissing, true);
    assert.equal(records[0].paymentStatus, 'PAID');
    assert.equal((await request('POST', checkout, customer)).status, 409);

    const failedId = attempts[1].transactionId;
    const confirmedFailure = { status: 'FAILED', tran_id: failedId, amount: '10000.00', currency: 'BDT', currency_type: '' };
    const failFields = { status: 'FAILED', tran_id: failedId };
    orderResult = { APIConnect: 'DONE', element: [confirmedFailure, { ...confirmedFailure, status: 'VALID' }] };
    await expectResult('fail', 'pending', failFields);
    orderResult = { APIConnect: 'DONE', ...confirmedFailure, amount: '1.00' };
    await expectResult('fail', 'pending', failFields);
    assert.equal(attempts[1].status, 'PENDING');
    const bookingWritesBeforeFailure = bookingWrite.mock.callCount();
    orderResult = { APIConnect: 'DONE', ...confirmedFailure };
    await expectResult('fail', 'failed', failFields);
    assert.equal(attempts[1].status, 'FAILED');
    assert.equal(records[1].paymentStatus, 'FAILED');
    assert.equal((await notify('ipn', failFields)).status, 200);
    assert.equal(bookingWrite.mock.callCount(), bookingWritesBeforeFailure + 1);

    const refund = (who, body, route = 'refund-status') => fetch(`${base}/api/v1/payments/${attempts[0]._id}/${route}`, {
      method: 'POST', headers: { origin, ...who?.headers, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    assert.equal((await refund(admin, undefined, 'refund')).status, 404);
    assert.equal((await refund()).status, 401);
    assert.equal((await refund(customer)).status, 403);
    assert.equal((await refund(manager)).status, 403);
    assert.equal((await refund(admin, { amount: 1 })).status, 400);
    assert.equal((await refund(admin)).status, 400);
    assert.equal(refundCalls.length, 0);

    const reference = 'fixture-refund';
    const input = { refundReference: reference, portalAmountMinor: 1000000 };
    const merchantRefund = { APIConnect: 'DONE', bank_tran_id: 'fixture-bank', refund_ref_id: reference };
    refundStatusResult = { ...merchantRefund, tran_id: attempts[0].transactionId, status: 'processing' };
    const processing = await refund(admin, input);
    assert.equal(processing.status, 200);
    assert.deepEqual((await processing.json()).data, { status: 'PAID', refundStatus: 'processing' });
    assert.equal(refundCalls[0].get('refund_ref_id'), reference);
    assert.equal(attempts[0].refundReference, undefined);
    assert.equal(records[0].paymentStatus, 'PAID');

    refundStatusResult = { ...refundStatusResult, status: 'refunded', tran_id: failedId };
    assert.equal((await refund(admin, input)).status, 502);
    assert.equal(attempts[0].status, 'PAID');
    refundStatusResult = { ...refundStatusResult, tran_id: attempts[0].transactionId, refund_amount: '1.00' };
    assert.equal((await refund(admin, input)).status, 409);
    delete refundStatusResult.refund_amount;
    assert.equal((await refund(admin, { refundReference: reference })).status, 409);
    assert.equal(attempts[0].status, 'PAID');
    const completedRefund = await refund(admin, input);
    assert.equal(completedRefund.status, 200);
    assert.deepEqual((await completedRefund.json()).data, { status: 'REFUNDED' });
    assert.equal(attempts[0].status, 'REFUNDED');
    assert.equal(attempts[0].refundReference, reference);
    assert.equal(records[0].paymentStatus, 'REFUNDED');
    assert.ok(attempts[0].refundedAt instanceof Date);
    assert.ok(records[0].paidAt instanceof Date);
    assert.equal((await refund(admin, input)).status, 200);
    assert.equal((await refund(admin, { ...input, refundReference: 'another-refund' })).status, 409);
    assert.equal(refundCalls.length, 5);
    await checkoutTest.test('an abandoned initialization can be retried without replacing a saved checkout', async () => {
      const retry = `/${second._id}/payments`;
      gatewayOnline = false;
      assert.equal((await request('POST', retry, otherCustomer)).status, 502);
      const abandoned = attempts.at(-1);
      assert.equal((await request('POST', retry, otherCustomer)).status, 409);
      abandoned.createdAt = new Date(Date.now() - 61000);
      gatewayOnline = true;
      assert.equal((await request('POST', retry, otherCustomer)).status, 200);
      assert.equal(abandoned.status, 'FAILED');
      const saved = attempts.at(-1);
      saved.createdAt = abandoned.createdAt;
      assert.equal((await request('POST', retry, otherCustomer)).status, 200);
      assert.equal(attempts.at(-1), saved);
    });
    records[0].paymentStatus = 'PAID'; // Preserve the paid fixture for the separate review test.
  });
  await t.test('payment history scopes lists, details, and outstanding balances by role', async (historyTest) => {
    const paymentId = new mongoose.Types.ObjectId();
    const otherPaymentId = new mongoose.Types.ObjectId();
    const payments = [
      { _id: paymentId, bookingId: booking._id, transactionId: 'CP-fixture-paid', status: 'PAID', amount: 1000000 },
      { _id: otherPaymentId, bookingId: second._id, transactionId: 'CP-fixture-failed', status: 'FAILED', amount: 1000000 },
    ];
    const readPayments = historyTest.mock.method(Payment, 'aggregate', ([filter, join, unwind, projection]) => {
      assert.equal(join.$lookup.localField, 'bookingId');
      const scope = join.$lookup.pipeline[0].$match;
      const rows = payments.filter(row => matches(row, filter.$match)).flatMap((row) => {
        const saved = records.find(item => String(item._id) === row.bookingId && matches(item, scope));
        return saved ? [{ ...row, customerId: saved.customerId, managerId: saved.managerId }] : [];
      });
      if (projection.$group) {
        assert.equal(filter.$match.status, 'PAID');
        assert.ok(filter.$match.validationId);
        assert.equal(unwind.$unwind.preserveNullAndEmptyArrays, false);
        assert.deepEqual(projection.$group.count, { $sum: 1 });
        return { exec: async () => scope.managerId === otherManager.user.id ? [] : [{ amount: 1000000, count: 1 }] };
      }
      assert.ok(projection.$project.transactionId);
      assert.ok(projection.$project.verified.$and);
      for (const key of ['sessionKey', 'checkoutUrl', 'validationId']) assert.equal(projection.$project[key], undefined);
      return { exec: async () => filter.$match._id ? rows : [{ rows, totals: [{ count: rows.length }] }] };
    });
    const readAwaiting = historyTest.mock.method(Booking, 'aggregate', ([filter]) => {
      assert.deepEqual(filter.$match.paymentStatus, { $in: ['PENDING', 'FAILED'] });
      assert.equal(filter.$match.bookingStatus, 'COMPLETED');
      return { exec: async () => [{ rows: [], totals: [] }] };
    });
    const paymentRequest = (path, who) => fetch(`${base}/api/v1/payments${path}`, { headers: { origin, ...who?.headers } });

    assert.equal((await paymentRequest('')).status, 401);
    assert.equal((await paymentRequest('/awaiting', customer)).status, 403);
    assert.equal(readPayments.mock.callCount(), 0);
    assert.equal(readAwaiting.mock.callCount(), 0);

    for (const [who, ids, expectedScope] of [
      [customer, [paymentId], { customerId: customer.user.id }],
      [otherCustomer, [otherPaymentId], { customerId: otherCustomer.user.id }],
      [manager, [paymentId, otherPaymentId], { managerId: manager.user.id }],
      [otherManager, [], { managerId: otherManager.user.id }],
      [admin, [paymentId, otherPaymentId], {}],
    ]) {
      const response = await paymentRequest('', who);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const { data: result } = await response.json();
      assert.deepEqual(result.payments.map(({ _id }) => _id), ids.map(String));
      assert.deepEqual(readPayments.mock.calls.at(-1).arguments[0][1].$lookup.pipeline[0].$match, expectedScope);
      assert.ok(result.payments.every(row => !('customerId' in row) && !('managerId' in row)));
    }

    for (const who of [otherCustomer, otherManager]) assert.equal((await paymentRequest(`/${paymentId}`, who)).status, 404);
    const { data: own } = await (await paymentRequest(`/${paymentId}`, customer)).json();
    assert.equal(own.customerName, undefined);
    assert.equal(own.managerName, undefined);
    const { data: managed } = await (await paymentRequest(`/${paymentId}`, manager)).json();
    assert.equal(managed.customerName, 'customer');
    assert.equal(managed.managerName, undefined);
    const { data: oversight } = await (await paymentRequest(`/${paymentId}`, admin)).json();
    assert.equal(oversight.managerName, 'manager');
    const { data: filtered } = await (await paymentRequest(`?status=FAILED&bookingId=${second._id}`, admin)).json();
    assert.deepEqual(filtered.payments.map(({ _id }) => _id), [String(otherPaymentId)]);
    for (const path of ['?status=INVALID', '?page=0', '?bookingId=bad', '/bad']) {
      assert.equal((await paymentRequest(path, admin)).status, 400);
    }
    const { data: summary } = await (await paymentRequest('/awaiting', manager)).json();
    assert.equal(summary.totalReceived, 1000000);
    assert.equal(summary.successfulTransactions, 1);
    const { data: emptySummary } = await (await paymentRequest('/awaiting', otherManager)).json();
    assert.equal(emptySummary.successfulTransactions, 0);
    assert.equal(summary.totalAwaiting, 0);
    assert.equal(readAwaiting.mock.calls[0].arguments[0][0].$match.managerId, manager.user.id);
  });

  await t.test('eligible customers publish one review per booking and public readers see only recent testimonials', async (reviewTest) => {
    const publicUrl = `${base}/api/v1/reviews`;
    const reviewPath = `${path}/reviews`;
    const input = { rating: 5, comment: '  Great service!  ' };
    reviewTest.mock.method(Review, 'create', async (fields) => {
      const review = new Review(fields);
      await review.validate();
      if (reviews.some(row => String(row.bookingId) === String(review.bookingId))) {
        throw new mongoose.mongo.MongoServerError({ code: 11000 });
      }
      reviews.push({ ...review.toObject(), createdAt: new Date() });
    });
    reviewTest.mock.method(Review, 'find', () => {
      let limit = Infinity;
      let keys;
      return {
        sort(sort) { assert.deepEqual(sort, { createdAt: -1, _id: -1 }); return this; },
        limit(value) { limit = value; return this; },
        select(fields) { keys = fields.split(' '); return this; },
        async lean() {
          return [...reviews].sort((a, b) => b.createdAt - a.createdAt || String(b._id).localeCompare(String(a._id)))
            .slice(0, limit).map(row => Object.fromEntries(keys.map(key => [key, row[key]])));
        },
      };
    });
    assert.ok(Review.schema.indexes().some(([keys, options]) => keys.bookingId === 1 && options.unique));
    assert.deepEqual((await (await fetch(publicUrl)).json()).data, []);
    for (const [who, status] of [[undefined, 401], [manager, 403], [admin, 403], [otherCustomer, 404]]) {
      assert.equal((await request('POST', reviewPath, who, input)).status, status);
    }
    for (const body of [
      { rating: 6, comment: 'Good' }, { rating: 1.5, comment: 'Good' }, { rating: '5', comment: 'Good' },
      { rating: 5, comment: '  ' }, { rating: 5, comment: 'x'.repeat(1001) },
      { ...input, customerName: 'forged' }, { ...input, packageId: item._id },
    ]) assert.equal((await request('POST', reviewPath, customer, body)).status, 400);
    records[1].bookingStatus = 'PENDING';
    assert.equal((await request('POST', `/${second._id}/reviews`, otherCustomer, input)).status, 409);
    records[1].bookingStatus = 'COMPLETED';
    assert.equal((await request('POST', `/${second._id}/reviews`, otherCustomer, input)).status, 409);

    customer.user.image = 'https://example.test/profile.jpg';
    const ownReviewStatus = async () => {
      const { data } = await (await request('GET', '', customer)).json();
      return data.find(row => row._id === booking._id).hasReview;
    };
    assert.equal(await ownReviewStatus(), false);
    assert.equal(
      (await (await request('GET', '/' + booking._id, customer)).json()).data.hasReview,
      false
    );
    const submissions = await Promise.all([
      request('POST', reviewPath, customer, input), request('POST', reviewPath, customer, input),
    ]);
    assert.deepEqual(submissions.map(result => result.status).sort(), [201, 409]);
    assert.equal(await ownReviewStatus(), true);
    assert.equal(
      (await (await request('GET', '/' + booking._id, customer)).json()).data.hasReview,
      true
    );
    assert.equal(reviews.length, 1);
    assert.equal(reviews[0].customerId, customer.user.id);
    assert.equal(String(reviews[0].packageId), item._id);
    assert.equal(reviews[0].packageName, booking.packageSnapshot.name);
    const { data } = await (await fetch(publicUrl)).json();
    assert.deepEqual(data, [{
      _id: String(reviews[0]._id), customerName: customer.user.name, customerImage: customer.user.image,
      rating: 5, comment: 'Great service!',
    }]);
    for (let i = 1; i <= 6; i++) {
      reviews.push({ ...reviews[0], _id: new mongoose.Types.ObjectId(), comment: `Review ${i}`,
        createdAt: new Date(reviews[0].createdAt.getTime() + i) });
    }
    const latest = (await (await fetch(publicUrl)).json()).data;
    assert.deepEqual(latest.map(row => row.comment), [6, 5, 4, 3, 2, 1].map(i => `Review ${i}`));
  });
  await t.test('dashboard analytics enforce session scope and aggregate only verified settlements', async (analyticsTest) => {
    const requestAnalytics = (who, query = '') => fetch(`${base}/api/v1/analytics/overview${query}`, {
      headers: { origin, ...who?.headers },
    });
    const overview = async (who, query) => {
      const response = await requestAnalytics(who, query);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return (await response.json()).data;
    };
    const decisions = [
      { _id: booking._id, eventName: booking.eventName, status: 'CONFIRMED', updatedAt: '2027-02-02T00:00:00Z' },
      { _id: '507f1f77bcf86cd799439011', eventName: 'Earlier reception', status: 'REJECTED', updatedAt: '2027-02-01T00:00:00Z', note: 'Unavailable' },
    ];
    let expectedScope = {};
    let empty = false;
    const bookingAggregate = analyticsTest.mock.method(Booking, 'aggregate', ([match, { $facet: facets }]) => {
      assert.deepEqual(match, { $match: expectedScope });
      assert.deepEqual(facets.totals[0].$group.completedAwaitingPayment.$sum.$cond[0].$and, [
        { $eq: ['$bookingStatus', 'COMPLETED'] }, { $in: ['$paymentStatus', ['PENDING', 'FAILED']] },
      ]);
      if (expectedScope.customerId) {
        assert.deepEqual(facets.recentBookings[1], { $limit: 5 });
        assert.equal(facets.recentBookings[2].$project.paymentStatus, 1);
        assert.deepEqual(facets.bookingNotifications.slice(1, 5), [
          { $unwind: '$statusHistory' },
          { $match: { 'statusHistory.status': { $in: ['CONFIRMED', 'REJECTED'] } } },
          { $sort: { 'statusHistory.updatedAt': -1, _id: -1 } },
          { $limit: 5 },
        ]);
        assert.equal(facets.bookingNotifications[5].$project.note, '$statusHistory.note');
        assert.equal(facets.bookingStatusDistribution, undefined);
      } else {
        assert.equal(facets.bookingNotifications, undefined);
        assert.equal(facets.bookingStatusDistribution[0].$group._id, '$bookingStatus');
        assert.equal(facets.popularPackages[1].$group._id, '$packageId');
        assert.deepEqual(facets.popularPackages[3], { $limit: 5 });
      }
      return { exec: async () => empty ? [{ totals: [] }] : [{
        totals: [{ totalBookings: 6, pendingRequests: 2, confirmedBookings: 1, completedEvents: 3, completedAwaitingPayment: 2 }],
        bookingNotifications: decisions,
        recentBookings: [{ _id: booking._id, bookingId: booking.bookingId, paymentStatus: 'PAID' }],
        bookingStatusDistribution: [{ status: 'COMPLETED', count: 3 }],
        popularPackages: [{ packageId: item._id, packageName: item.name, bookingCount: 6 }],
      }] };
    });
    analyticsTest.mock.method(Payment, 'aggregate', ([match, { $lookup: join }, unwind, { $facet: facets }]) => {
      assert.deepEqual(match, { $match: {
        status: 'PAID', currency: 'BDT', amount: { $gt: 0 },
        validationId: { $type: 'string', $ne: '' }, paidAt: { $type: 'date' },
      } });
      assert.equal(join.from, Booking.collection.name);
      assert.equal(join.localField, 'bookingId');
      assert.equal(join.foreignField, '_id');
      assert.deepEqual(join.pipeline[0], { $match: expectedScope });
      assert.deepEqual(unwind, { $unwind: '$booking' });
      assert.deepEqual(facets.totals[0].$group.amount, { $sum: '$amount' });
      if (expectedScope.customerId) assert.equal(facets.monthlyRevenue, undefined);
      else assert.deepEqual(facets.monthlyRevenue[0].$group._id, { $dateToString: {
        date: '$paidAt', format: '%Y-%m', timezone: 'Asia/Dhaka',
      } });
      return { exec: async () => empty || expectedScope.customerId ? [{ totals: [] }] : [{
        totals: [{ amount: 525000, count: 1 }], monthlyRevenue: [{ month: '2027-02', amount: 525000 }],
      }] };
    });
    const packageAggregate = analyticsTest.mock.method(Package, 'aggregate', (pipeline) => {
      assert.deepEqual(pipeline, [{ $match: expectedScope }, { $count: 'count' }]);
      return { exec: async () => empty ? [] : [{ count: 4 }] };
    });
    const userCollection = analyticsTest.mock.method(Booking.db, 'collection', (name) => {
      assert.equal(name, 'user');
      return { aggregate: ([match, { $facet: facets }]) => {
        assert.deepEqual(match, { $match: { role: { $in: ['CUSTOMER', 'MANAGER'] } } });
        assert.deepEqual(facets.bookingsByManager[1].$project.managerId, { $toString: '$_id' });
        assert.equal(facets.bookingsByManager[2].$lookup.foreignField, 'managerId');
        return { toArray: async () => [{ totals: [{ _id: 'CUSTOMER', count: 3 }, { _id: 'MANAGER', count: 2 }],
          bookingsByManager: [{ managerId: otherManager.user.id, managerName: otherManager.user.name, bookingCount: 0 }],
        }] };
      } };
    });

    assert.equal((await requestAnalytics()).status, 401);
    assert.equal(bookingAggregate.mock.callCount(), 0);
    expectedScope = { customerId: customer.user.id };
    assert.deepEqual(await overview(customer, `?customerId=${otherCustomer.user.id}&role=ADMIN`), {
      currency: 'BDT', totalBookings: 6, pendingRequests: 2, confirmedBookings: 1,
      completedEvents: 3, totalAmountPaid: 0, bookingNotifications: decisions, recentBookings: [{
        _id: booking._id, bookingId: booking.bookingId, paymentStatus: 'PAID', paymentRecordMissing: true,
      }],
    });
    assert.equal(packageAggregate.mock.callCount(), 0);

    expectedScope = { managerId: manager.user.id };
    const managerData = await overview(manager, `?managerId=${otherManager.user.id}`);
    assert.equal(managerData.totalPackages, 4);
    assert.equal(managerData.totalRevenueReceived, 525000);
    assert.equal(managerData.successfulTransactions, 1);
    assert.equal(managerData.completedAwaitingPayment, 2);
    assert.equal(managerData.bookingsByManager, undefined);
    assert.equal(userCollection.mock.callCount(), 0);

    expectedScope = {};
    const adminData = await overview(admin);
    assert.equal(adminData.totalCustomers, 3);
    assert.equal(adminData.totalManagers, 2);
    assert.deepEqual(adminData.monthlyRevenue, [{ month: '2027-02', amount: 525000 }]);
    assert.equal(adminData.bookingsByManager[0].bookingCount, 0);

    expectedScope = { managerId: otherManager.user.id };
    empty = true;
    assert.deepEqual(await overview(otherManager), {
      currency: 'BDT', totalBookings: 0, completedEvents: 0, totalPackages: 0, confirmedBookings: 0,
      totalRevenueReceived: 0, successfulTransactions: 0, completedAwaitingPayment: 0,
      monthlyRevenue: [], bookingStatusDistribution: [], popularPackages: [],
    });
    otherManager.user.active = false;
    try {
      assert.equal((await requestAnalytics(otherManager)).status, 403);
    } finally {
      otherManager.user.active = true;
    }
  });
  manager.user.active = false;
  assert.equal((await request('GET', '', manager)).status, 403);
});
