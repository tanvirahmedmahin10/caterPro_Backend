import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import { bookingLookup } from '../src/modules/booking/booking.validation.ts';
import globalErrorHandler from '../src/middlewares/globalErrorHandler.ts';
import validateRequest from '../src/middlewares/validateRequest.ts';
import catchAsync from '../src/utils/catchAsync.ts';

const settings = {
  NODE_ENV: 'test',
  PORT: '5000',
  DATABASE_URL: 'mongodb://127.0.0.1:27017/test',
  DATABASE_NAME: 'test',
  CLIENT_ORIGIN: 'http://localhost:3000',
  BETTER_AUTH_SECRET: 'a-local-test-secret-never-used-in-production',
};
Object.assign(process.env, settings);
const { parseEnv } = await import('../src/config/env.ts');
const { default: vercelApp, createApp } = await import('../src/app.ts');
const app = createApp();

const harness = express();
harness.disable('x-powered-by');
harness.get('/validate/:id', validateRequest(bookingLookup), (_req, res) => {
  res.json(res.locals.validated);
});
harness.get('/failure', catchAsync(async () => {
  throw new Error('private details');
}));
harness.get('/duplicate', catchAsync(async () => {
  throw new mongoose.mongo.MongoServerError({ code: 11000, message: 'private key' });
}));
const invalidInputs = {
  cast: new mongoose.Error.CastError('ObjectId', 'secret', '_id'),
  validation: new mongoose.Error.ValidationError(),
};
for (const [kind, error] of Object.entries(invalidInputs)) {
  harness.get('/errors/' + kind, (_req, _res, next) => next(error));
}
harness.use(globalErrorHandler);
harness.use(app);

const server = harness.listen(0, '127.0.0.1');
await once(server, 'listening');
after(() => server.close());
const request = (path, options) =>
  fetch(`http://127.0.0.1:${server.address().port}${path}`, options);

test('startup validates configuration without printing values', () => {
  assert.equal(parseEnv(settings).PORT, 5000);
  assert.equal(parseEnv({ ...settings, DATABASE_NAME: undefined }).DATABASE_NAME, 'caterPro');
  for (const override of [
    { PORT: '65536' }, { PORT: '1.2' }, { PORT: '0' }, { NODE_ENV: 'invalid' },
    { DATABASE_URL: undefined }, { CLIENT_ORIGIN: 'ftp://example.org' },
    { DATABASE_URL: 'secret' }, { DATABASE_NAME: ' ' }, { CLIENT_ORIGIN: '*' },
    { CLIENT_ORIGIN: 'https://user:secret@example.org' },
    { CLIENT_ORIGIN: 'https://example.org/path' },
    { BETTER_AUTH_SECRET: 'secret' },
    { BETTER_AUTH_URL: 'http://localhost:5000/api/auth' },
    { NODE_ENV: 'production', CLIENT_ORIGIN: undefined },
  ]) {
    assert.throws(() => parseEnv({ ...settings, ...override }), (error) =>
      /environment settings/.test(error.message) && !error.message.includes('secret'));
  }
});

test('root and unknown routes use stable JSON envelopes', async () => {
  assert.deepEqual(await (await request('/')).json(), {
    success: true, message: 'Express TypeScript API is running',
  });
  const response = await request('/api/v1/unknown');
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { success: false, message: 'Route not found' });
});

test('the Vercel Express entry returns 503 and retries after database initialization fails', async (t) => {
  const connect = t.mock.method(mongoose, 'connect', async () => {
    throw new Error('private connection details');
  });
  t.mock.method(mongoose, 'disconnect', async () => {});
  const entryServer = vercelApp.listen(0, '127.0.0.1');
  await once(entryServer, 'listening');
  t.after(() => entryServer.close());
  const origin = `http://127.0.0.1:${entryServer.address().port}`;

  for (const path of ['/api/v1/health', '/api/v1/packages']) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(3000) });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { success: false, message: 'Service unavailable' });
  }
  assert.equal(connect.mock.callCount(), 2);
});

test('readiness fails closed when disconnected and returns safe headers', async () => {
  const response = await request('/api/v1/health');
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.deepEqual(await response.json(), { success: false, message: 'Service unavailable' });
});

test('readiness uses the database ping when the connection state is stale', async (t) => {
  const connection = mongoose.connection;
  const originalDb = connection.db;
  t.after(() => { connection.db = originalDb; });
  let reachable = true;
  connection.db = {
    async command(command, options) {
      assert.deepEqual(command, { ping: 1 });
      assert.equal(options.timeoutMS, 2000);
      if (!reachable) throw new Error('Unreachable');
      return { ok: 1 };
    },
  };
  assert.equal(connection.readyState, 0);
  assert.equal((await request('/api/v1/health')).status, 200);
  reachable = false;
  assert.equal((await request('/api/v1/health')).status, 503);
});

test('Mongoose input errors are sanitized', async () => {
  for (const kind of Object.keys(invalidInputs)) {
    const response = await request('/errors/' + kind);
    assert.equal(response.status, 400);
    assert.doesNotMatch(await response.text(), /secret|stack|ObjectId/);
  }
});

test('credentialed preflight accepts only the configured origin', async () => {
  const headers = { Origin: settings.CLIENT_ORIGIN, 'Access-Control-Request-Method': 'POST' };
  const accepted = await request('/api/v1/bookings', { method: 'OPTIONS', headers });
  assert.equal(accepted.status, 204);
  assert.equal(accepted.headers.get('access-control-allow-origin'), settings.CLIENT_ORIGIN);
  assert.equal(accepted.headers.get('access-control-allow-credentials'), 'true');
  const denied = await request('/', { headers: { Origin: 'https://untrusted.example' } });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('booking routes fail closed without an auth provider', async (t) => {
  const { Booking } = await import('../src/modules/booking/booking.model.ts');
  const spies = ['find', 'findOne', 'create'].map(name =>
    t.mock.method(Booking, name, async () => assert.fail('Booking model reached')));
  for (const [method, path] of [['GET', ''], ['GET', '/123456789abcdef012345678'], ['POST', '']]) {
    const response = await request('/api/v1/bookings' + path, { method });
    assert.equal(response.status, 403);
  }
  for (const spy of spies) assert.equal(spy.mock.callCount(), 0);
});

test('booking reads and writes are blocked even with forged authority', async () => {
  for (const [method, path] of [['GET', ''], ['GET', '/123456789abcdef012345678'], ['POST', '']]) {
    const response = await request('/api/v1/bookings' + path, {
      method, headers: { Authorization: 'Bearer forged', 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{"role":"ADMIN","totalAmount":0}' : undefined,
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).success, false);
  }
  assert.equal(mongoose.connection.readyState, 0);
});

test('bad JSON and oversized bodies fail safely', async () => {
  for (const [body, status] of [['{"secret":', 400], [JSON.stringify('secret'.repeat(20000)), 413]]) {
    const response = await request('/api/v1/bookings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
    });
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /secret/);
  }
});

test('booking validation keeps only a valid ObjectId and rejects malformed IDs', async () => {
  const id = '123456789abcdef012345678';
  const valid = await request('/validate/' + id + '?role=ADMIN');
  assert.deepEqual(await valid.json(), { params: { id } });
  for (const value of ['secret', 'z'.repeat(24), '1'.repeat(12)]) {
    const response = await request('/validate/' + value);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { success: false, message: 'Select a valid booking.' });
  }
});

test('async failures and unique conflicts never leak exception messages', async () => {
  for (const [path, status] of [['/failure', 500], ['/duplicate', 409]]) {
    const response = await request(path);
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /private/);
  }
});
