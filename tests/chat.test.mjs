import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

test('chat uses session scope for latest records and keeps lookup results local', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origin = 'http://localhost:3000';
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: 'mongodb://localhost/test', CLIENT_ORIGIN: origin,
    BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    GOOGLE_GEMINI_BASE_URL: base, GEMINI_API_KEY: 'fixture-key', GEMINI_AI_MODEL: 'fixture-model',
  });

  const { default: createApp } = await import('../src/app.ts');
  const { createAuth } = await import('../src/modules/auth/auth.config.ts');
  const { Booking } = await import('../src/modules/booking/booking.model.ts');
  const { Payment, verifiedPaymentFilter } = await import('../src/modules/payment/payment.model.ts');
  const data = { user: [], account: [], session: [], verification: [], jwks: [] };
  const auth = createAuth(memoryAdapter(data));
  const app = createApp(auth);
  const requests = [];
  let calls = [];
  server.on('request', async (req, res) => {
    if (!req.url.endsWith('/interactions')) return app(req, res);
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      steps: calls.map((name, index) => ({ type: 'function_call', name, id: `call-${index}`, arguments: {} })),
      output_text: 'FAQ reply',
    }));
  });

  async function actor(role) {
    const email = `${role.toLowerCase()}@example.test`;
    const signup = await auth.api.signUpEmail({
      body: { name: role, email, password: 'chat-test-password-123', phoneNumber: '01700123456' }, asResponse: true,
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

  const customer = await actor('CUSTOMER');
  const manager = await actor('MANAGER');
  const admin = await actor('ADMIN');
  const chat = (text, who) => fetch(`${base}/api/v1/chats`, {
    method: 'POST', headers: { origin, ...who?.headers, 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  const bookingRead = t.mock.method(Booking, 'findOne', (scope) => {
    assert.deepEqual(scope, { customerId: customer.user.id });
    return {
      sort(order) {
        assert.deepEqual(order, { createdAt: -1, _id: -1 });
        return this;
      },
      select: () => ({ lean: async () => ({ bookingId: 'BK-PRIVATE', bookingStatus: 'PENDING' }) }),
    };
  });

  let expectedScope;
  const paymentRead = t.mock.method(Payment, 'aggregate', (pipeline) => {
    assert.deepEqual(pipeline[0], { $match: verifiedPaymentFilter });
    const lookup = pipeline[1].$lookup;
    assert.equal(lookup.localField, 'bookingId');
    assert.equal(lookup.foreignField, '_id');
    assert.deepEqual(lookup.pipeline[0], { $match: expectedScope });
    assert.deepEqual(pipeline.slice(2, 5), [
      { $unwind: '$booking' }, { $sort: { paidAt: -1, _id: -1 } }, { $limit: 1 },
    ]);
    return { exec: async () => expectedScope.managerId ? [] : [{ transactionId: 'CP-PRIVATE', bookingReference: 'BK-PAID' }] };
  });

  assert.equal((await chat('What is the latest transaction ID?')).status, 401);
  assert.equal(requests.length, 0);

  calls = ['latest_booking', 'latest_payment'];
  expectedScope = { customerId: customer.user.id };
  const own = await chat('Was my latest booking confirmed, and what was my last transaction ID?', customer);
  assert.equal(own.status, 200);
  assert.equal(own.headers.get('cache-control'), 'no-store');
  const { message } = await own.json();
  assert.match(message, /BK-PRIVATE.*pending/);
  assert.match(message, /CP-PRIVATE.*BK-PAID/);
  assert.deepEqual(requests[0].tools.map(tool => tool.name), ['latest_booking', 'latest_payment']);

  calls = ['latest_payment'];
  expectedScope = { managerId: manager.user.id };
  assert.match((await (await chat('Last payment ID?', manager)).json()).message, /no verified payments/i);
  assert.deepEqual(requests[1].tools.map(tool => tool.name), ['latest_payment']);

  expectedScope = {};
  assert.match((await (await chat('Last payment ID?', admin)).json()).message, /CP-PRIVATE/);
  calls = ['latest_booking'];
  assert.equal((await chat('Latest booking?', admin)).status, 502);

  calls = [];
  assert.deepEqual(await (await chat('When do I pay?', customer)).json(), { message: 'FAQ reply' });
  assert.equal(bookingRead.mock.callCount(), 1);
  assert.equal(paymentRead.mock.callCount(), 3);
  assert.equal(requests.length, 5);
  assert.ok(requests.every(request => request.store === false));
  assert.doesNotMatch(JSON.stringify(requests), /CP-PRIVATE|BK-PRIVATE|BK-PAID/);
});
