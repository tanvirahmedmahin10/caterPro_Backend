# Step 3.1 review draft

Archived proposal for the Phase 2 backend. Review the diff against current files before use. Wait for approval before implementing authentication.

## Startup and routing

Return the native database from connectDB after Mongoose connects. Pass it to createApp so createAuth can use the existing connection. Keep CORS first and mount the Express 5 handler before the body parsers. Keep booking access blocked.

The adapter can create indexes on user, session, account and verification at startup. Check the target database before running it. The code rollback leaves existing collections and indexes in place. This draft omits transactions, sign-in providers, custom fields, JWT and frontend work.

Use a fresh private random secret of at least 32 characters. The backend URL should match the server origin. Keep credentials out of documentation and Git.

## Proposed src/modules/auth/auth.config.ts

```ts
import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import type { Db } from 'mongodb';
import env from '../../config/env.js';

export function createAuth(db: Db) {
  return betterAuth({
    database: mongodbAdapter(db),
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.CLIENT_ORIGIN],
  });
}
```

## Changes to existing files

The diff below records the proposed edits. Install better-auth, @better-auth/mongo-adapter and a compatible mongodb driver when approved. Extend parseEnv with plain TypeScript checks for BETTER_AUTH_URL (an HTTP or HTTPS origin) and BETTER_AUTH_SECRET (at least 32 characters). Return both settings and report only field names on failure.

```diff
diff --git a/.env.example b/.env.example
index 0aa2db6..b289c7a 100644
--- a/.env.example
+++ b/.env.example
@@ -3,3 +3,6 @@ PORT=8000
 DATABASE_URL=mongodb://127.0.0.1:27017/caterPro
 DATABASE_NAME=caterPro
 CLIENT_ORIGIN=http://localhost:3000
+BETTER_AUTH_URL=http://localhost:8000
+# Generate a private random secret as described in README.md.
+BETTER_AUTH_SECRET=
diff --git a/src/app.ts b/src/app.ts
index bd59e0b..d0c2e4b 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,38 +1,44 @@
 import express from 'express';
 import cors from 'cors';
+import { toNodeHandler } from 'better-auth/node';
+import type { Db } from 'mongodb';
+import { createAuth } from './modules/auth/auth.config.js';
 import env from './config/env.js';
 import router from './routes/index.js';
 import globalErrorHandler from './middlewares/globalErrorHandler.js';
 import AppError from './errors/AppError.js';
 import sendResponse from './utils/sendResponse.js';
 
-const app = express();
-app.disable('x-powered-by');
-app.use((_req, res, next) => {
-  res.set({
-    'X-Content-Type-Options': 'nosniff',
-    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
-    'Referrer-Policy': 'no-referrer',
+export default function createApp(db: Db) {
+  const app = express();
+  app.disable('x-powered-by');
+  app.use((_req, res, next) => {
+    res.set({
+      'X-Content-Type-Options': 'nosniff',
+      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
+      'Referrer-Policy': 'no-referrer',
+    });
+    next();
   });
-  next();
-});
-app.use(cors({
-  credentials: true,
-  origin(origin, callback) {
-    if (origin && origin !== env.CLIENT_ORIGIN) {
-      return callback(new AppError(403, 'Origin not allowed'));
-    }
-    callback(null, Boolean(origin));
-  },
-}));
-app.use(express.json());
-app.use(express.urlencoded({ extended: true }));
+  app.use(cors({
+    credentials: true,
+    origin(origin, callback) {
+      if (origin && origin !== env.CLIENT_ORIGIN) {
+        return callback(new AppError(403, 'Origin not allowed'));
+      }
+      callback(null, Boolean(origin));
+    },
+  }));
+  // Better Auth reads the raw request body before Express parses it.
+  app.all('/api/auth/*splat', toNodeHandler(createAuth(db)));
+  app.use(express.json());
+  app.use(express.urlencoded({ extended: true }));
 
-app.use('/api/v1', router);
-app.get('/', (_req, res) => {
-  sendResponse(res, 200, 'Express TypeScript API is running');
-});
-app.use((_req, _res, next) => next(new AppError(404, 'Route not found')));
-app.use(globalErrorHandler);
-
-export default app;
+  app.use('/api/v1', router);
+  app.get('/', (_req, res) => {
+    sendResponse(res, 200, 'Express TypeScript API is running');
+  });
+  app.use((_req, _res, next) => next(new AppError(404, 'Route not found')));
+  app.use(globalErrorHandler);
+  return app;
+}
diff --git a/src/config/db.ts b/src/config/db.ts
index bfd1e56..7286dac 100644
--- a/src/config/db.ts
+++ b/src/config/db.ts
@@ -1,9 +1,12 @@
 import mongoose from 'mongoose';
 import env from './env.js';
 
-const connectDB = async (): Promise<void> => {
+const connectDB = async () => {
   await mongoose.connect(env.DATABASE_URL, { dbName: env.DATABASE_NAME });
+  const db = mongoose.connection.db;
+  if (!db) throw new Error('MongoDB database unavailable');
   console.log('MongoDB connected successfully');
+  return db;
 };
 
 export default connectDB;
diff --git a/src/server.ts b/src/server.ts
index 0caf489..9aa7918 100644
--- a/src/server.ts
+++ b/src/server.ts
@@ -1,6 +1,6 @@
 import type { Server } from 'node:http';
 import mongoose from 'mongoose';
-import app from './app.js';
+import createApp from './app.js';
 import env from './config/env.js';
 import connectDB from './config/db.js';
 
@@ -30,8 +30,9 @@ process.on('SIGTERM', shutdown);
 
 const startServer = async (): Promise<void> => {
   try {
-    await connectDB();
+    const db = await connectDB();
     if (stopping) return;
+    const app = createApp(db);
     server = app.listen(env.PORT, (error) => {
       if (error) {
         console.error('Could not listen on the configured port');
@@ -42,7 +43,7 @@ const startServer = async (): Promise<void> => {
       console.log(`Server running on port ${env.PORT}`);
     });
   } catch {
-    console.error('Application startup failed. Check MongoDB connectivity and settings.');
+    console.error('Application startup failed. Check MongoDB connectivity and auth settings.');
     process.exitCode = 1;
     await shutdown();
   }
diff --git a/tests/foundation.test.mjs b/tests/foundation.test.mjs
index 3a5133f..90c8b4b 100644
--- a/tests/foundation.test.mjs
+++ b/tests/foundation.test.mjs
@@ -1,4 +1,5 @@
 import assert from 'node:assert/strict';
+import { randomBytes } from 'node:crypto';
 import { once } from 'node:events';
 import { after, test } from 'node:test';
 import express from 'express';
@@ -14,10 +15,16 @@ const settings = {
   DATABASE_URL: 'mongodb://127.0.0.1:27017/test',
   DATABASE_NAME: 'test',
   CLIENT_ORIGIN: 'http://localhost:3000',
+  BETTER_AUTH_URL: 'http://localhost:5000',
+  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
 };
 Object.assign(process.env, settings);
 const { parseEnv } = await import('../src/config/env.ts');
-const { default: app } = await import('../src/app.ts');
+const { default: createApp } = await import('../src/app.ts');
+// The MongoDB adapter creates indexes at startup. Keep tests entirely offline.
+const app = createApp({
+  collection: () => ({ createIndex: async (_keys, options) => options.name }),
+});
 
 const harness = express();
 harness.disable('x-powered-by');
@@ -49,12 +56,14 @@ const request = (path, options) =>
 
 test('startup validates configuration without printing values', () => {
   assert.equal(parseEnv(settings).PORT, 5000);
-  assert.equal(parseEnv({ DATABASE_URL: settings.DATABASE_URL }).DATABASE_NAME, 'caterPro');
+  assert.equal(parseEnv({ ...settings, DATABASE_NAME: undefined }).DATABASE_NAME, 'caterPro');
   for (const override of [
     { PORT: '65536' }, { PORT: '1.2' }, { PORT: '0' }, { NODE_ENV: 'invalid' },
     { DATABASE_URL: 'secret' }, { DATABASE_NAME: ' ' }, { CLIENT_ORIGIN: '*' },
     { CLIENT_ORIGIN: 'https://user:secret@example.org' },
     { CLIENT_ORIGIN: 'https://example.org/path' },
+    { BETTER_AUTH_URL: 'invalid' }, { BETTER_AUTH_URL: 'https://example.org/path' },
+    { BETTER_AUTH_SECRET: undefined }, { BETTER_AUTH_SECRET: 'secret' },
     { NODE_ENV: 'production', CLIENT_ORIGIN: undefined },
   ]) {
     assert.throws(() => parseEnv({ ...settings, ...override }), (error) =>
@@ -62,6 +71,17 @@ test('startup validates configuration without printing values', () => {
   }
 });
 
+test('Better Auth handles its own routes behind CORS without a session', async () => {
+  const response = await request('/api/auth/ok');
+  assert.equal(response.status, 200);
+  assert.deepEqual(await response.json(), { ok: true });
+  const session = await request('/api/auth/get-session');
+  assert.equal(session.status, 200);
+  assert.equal(await session.json(), null);
+  const denied = await request('/api/auth/ok', { headers: { Origin: 'https://untrusted.example' } });
+  assert.equal(denied.status, 403);
+});
+
 test('root and unknown routes use stable JSON envelopes', async () => {
   assert.deepEqual(await (await request('/')).json(), {
     success: true, message: 'Express TypeScript API is running',
```

## Checks for a future implementation

Run the type check, tests and build. Verify that GET /api/auth/ok returns 200 with `{"ok":true}`, GET /api/auth/get-session returns `null` without a cookie, and GET /api/v1/health returns 200 with MongoDB connected. Booking requests should still return 403.
