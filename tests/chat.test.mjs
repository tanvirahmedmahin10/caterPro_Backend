import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { memoryAdapter } from 'better-auth/adapters/memory';

test('chat scopes private lookups and recommends published packages from saved catalog data', async (t) => {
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
  const { Category } = await import('../src/modules/category/category.model.ts');
  const { Package } = await import('../src/modules/package/package.model.ts');
  const { Payment, verifiedPaymentFilter } = await import('../src/modules/payment/payment.model.ts');
  const data = { user: [], account: [], session: [], verification: [], jwks: [] };
  const auth = createAuth(memoryAdapter(data));
  const app = createApp(auth);
  const requests = [];
  let calls = [];
  let recommendationArgs = {};
  server.on('request', async (req, res) => {
    if (!req.url.endsWith('/interactions')) return app(req, res);
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      steps: calls.map((name, index) => ({
        type: 'function_call', name, id: `call-${index}`,
        arguments: name === 'recommend_packages' ? recommendationArgs : {},
      })),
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
  const chat = (text, who, history) => fetch(`${base}/api/v1/chats`, {
    method: 'POST', headers: { origin, ...who?.headers, 'content-type': 'application/json' },
    body: JSON.stringify({ text, history }),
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
  assert.deepEqual(requests[0].tools.map(tool => tool.name), ['latest_booking', 'latest_payment', 'recommend_packages']);

  calls = ['latest_payment'];
  expectedScope = { managerId: manager.user.id };
  assert.match((await (await chat('Last payment ID?', manager)).json()).message, /no verified payments/i);
  assert.deepEqual(requests[1].tools.map(tool => tool.name), ['latest_payment', 'recommend_packages']);

  expectedScope = {};
  assert.match((await (await chat('Last payment ID?', admin)).json()).message, /CP-PRIVATE/);
  calls = ['latest_booking'];
  assert.equal((await chat('Latest booking?', admin)).status, 502);

  calls = [];
  assert.deepEqual(await (await chat('When do I pay?', customer)).json(), { message: 'FAQ reply' });
  assert.equal(bookingRead.mock.callCount(), 1);
  assert.equal(paymentRead.mock.callCount(), 3);
  assert.equal(requests.length, 5);
  for (const history of [null, 'Wedding', [' '], ['x'.repeat(4001)], Array(9).fill('Wedding'), [{ role: 'assistant', text: 'Wedding' }]]) {
    assert.equal((await chat('Any menu ideas?', customer, history)).status, 400);
  }
  assert.equal(requests.length, 5);

  await t.test('catalog tool filters by event, guests, budget, and menu preferences', async () => {
    const categoryId = '507f1f77bcf86cd799439011';
    t.mock.method(Category, 'distinct', async (field, filter) => {
      assert.equal(field, '_id');
      assert.deepEqual(filter, { isActive: true });
      return [categoryId];
    });
    const basePackage = {
      _id: '507f1f77bcf86cd799439012', name: 'Garden buffet', description: 'A reception buffet.',
      categoryName: 'Weddings', pricePerPerson: 52550, minimumGuestCount: 40,
      menuItems: [
        { name: 'Chicken roast', description: 'Roasted chicken.', category: 'Main' },
        { name: 'Vegetable pilaf', description: 'A vegetarian rice dish.', category: 'Main' },
        { name: 'Chickpea salad', description: 'A vegetarian starter.', category: 'Starter' },
        { name: 'Fruit cups', description: 'A fruit dessert.', category: 'Dessert' },
      ],
      additionalInformation: 'Buffet setup and serving staff included.',
    };
    const catalog = [
      { ...basePackage, name: 'Office lunch', categoryName: 'Corporate', description: 'A business lunch.' },
      { ...basePackage, name: 'Meat buffet', menuItems: [{ name: 'Chicken pilaf', description: 'Non-vegetarian main.', category: 'Main' }] },
      basePackage,
    ];
    let maxPrice = 52550;
    let closed = 0;
    const catalogRead = t.mock.method(Package, 'aggregate', pipeline => {
      assert.deepEqual(pipeline[0].$match, {
        isAvailable: true, isVisible: true, managerId: { $in: [manager.user.id] }, categoryId: { $in: [categoryId] },
        minimumGuestCount: { $gt: 0, $lte: 80 }, pricePerPerson: { $gt: 0, $lte: maxPrice }, 'menuItems.0': { $exists: true },
      });
      assert.deepEqual(pipeline[1], { $sort: { pricePerPerson: 1, _id: 1 } });
      assert.deepEqual(pipeline[4], { $match: { 'category.isActive': true } });
      const candidates = catalog.filter(item => item.pricePerPerson <= maxPrice);
      return { cursor: () => ({ next: async () => candidates.shift() ?? null, close: async () => { closed++; } }) };
    });

    calls = ['recommend_packages'];
    const question = 'Wedding for 80 guests with a BDT 42,040 budget. Any vegetarian options?';
    recommendationArgs = { eventTerms: ['weddings'], guestCount: 80, budget: 42040, budgetBasis: 'total', preferences: [['vegetarian']] };
    const result = await chat(question, customer);
    assert.equal(result.status, 200);
    const { message } = await result.json();
    assert.match(message, /\[Garden buffet\]\(\/packages\/507f1f77bcf86cd799439012\)/);
    assert.match(message, /BDT\s525\.50 per guest.*BDT\s42,040 total for 80 guests/);
    assert.match(message, /Vegetable pilaf.*\(Main\)/);
    assert.match(message, /Buffet setup and serving staff included/);
    assert.doesNotMatch(message, /Office lunch|Meat buffet|FAQ reply/);
    assert.match(message, /Suggested combination:\*\* Vegetable pilaf \(Main\) \+ Chickpea salad \(Starter\) \+ Fruit cups \(Dessert\)/);
    const tool = requests.at(-1).tools.find(({ name }) => name === 'recommend_packages');
    assert.equal(tool.parameters.properties.guestCount.type, 'integer');

    recommendationArgs = { ...recommendationArgs, preferences: [], dietaryPreferences: [['vegetarian']] };
    const followUp = await chat('Which dishes could I serve together for vegetarians?', customer, [question]);
    assert.equal(followUp.status, 200);
    assert.deepEqual(JSON.parse(requests.at(-1).input), {
      earlierUserMessages: [question],
      currentMessage: 'Which dishes could I serve together for vegetarians?',
    });
    const followUpReply = (await followUp.json()).message;
    assert.match(followUpReply, /BDT\s42,040 total for 80 guests/);
    assert.match(followUpReply, /Suggested combination:\*\* Vegetable pilaf \(Main\) \+ Chickpea salad \(Starter\)\n/);
    assert.match(followUpReply, /Full included menu:\*\* Chicken roast/);

    recommendationArgs = { ...recommendationArgs, budget: 525.49, budgetBasis: 'per_guest' };
    maxPrice = 52549;
    const noMatch = await chat('Wedding for 80, vegetarian, under BDT 525.49 per guest?', customer);
    assert.equal(noMatch.status, 200);
    assert.match((await noMatch.json()).message, /No available CaterPro packages matched your criteria/);

    recommendationArgs = { budget: 42040 };
    assert.match((await (await chat('My budget is BDT 42,040 total. What can you offer?', customer)).json()).message, /How many guests/);
    recommendationArgs = { dietaryPreferences: [['vegetarian'], []] };
    assert.equal((await chat(question, customer)).status, 502);
    recommendationArgs = { guestCount: 'eighty' };
    assert.equal((await chat(question, customer)).status, 502);
    assert.equal(catalogRead.mock.callCount(), 3);
    assert.equal(closed, 3);
  });

  assert.ok(requests.every(request => request.store === false));
  assert.doesNotMatch(JSON.stringify(requests), /CP-PRIVATE|BK-PRIVATE|BK-PAID|Garden buffet|Vegetable pilaf/);
});
