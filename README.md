# CaterPro API

Express and TypeScript service for catering discovery, bookings and payments. Phase 2 provides the HTTP foundation. No live deployment yet.

## Local development

Use Node.js 24 and npm. Run npm ci in this directory. For a new setup copy .env.example to .env and configure a development MongoDB instance. Keep existing credentials private. Run npm run dev. The server connects to MongoDB before listening. GET / returns the API status.

- DATABASE_URL supplies the connection URI. DATABASE_NAME selects the application database and overrides the URI database, preserving the existing caterPro default.
- The example uses PORT=8000. Omitting PORT falls back to 5000. CLIENT_ORIGIN defaults to http://localhost:3000 in development and test. Set the exact HTTPS frontend origin for production.
- NODE_ENV accepts development, test and production.

GET /api/v1/health checks MongoDB readiness (200 or 503). SIGINT and SIGTERM drain HTTP requests and disconnect MongoDB with a ten-second shutdown limit.

## Vercel

Deploy the backend project with the Express preset and the backend directory as the root. Vercel invokes the default Express app export in `src/app.ts`. The standalone `src/server.ts` entry point runs the local listener. After deployment, open `/api/v1/health` on the backend URL. A `503` response means the runtime started but the database or index initialization did not complete. Check the backend runtime logs and database access settings.

## Email and password authentication

Set BETTER_AUTH_URL to the backend origin and CLIENT_ORIGIN to the frontend origin. Use the same hostname for both in local development, such as localhost on ports 8000 and 3000. Generate a private BETTER_AUTH_SECRET in .env with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Production needs an HTTPS backend origin. Plan on deploying both apps on the same site so browser session cookies work.

Run both dev servers and open /register on the frontend. Register with a development email, refresh the homepage to confirm the session, log out and sign in again at /login. Better Auth uses the Mongoose connection and initializes auth indexes in MongoDB. Public signups always receive the CUSTOMER role. Email ownership verification and Google sign-in are pending.

Customer signup requires a phone number and accepts an optional JPEG or PNG profile photo up to 5 MB. Set `IMGBB_API_KEY` in the private backend `.env` and restart the backend to enable uploads. The frontend creates the account first, then uploads the selected photo with the new session. MongoDB stores the phone number and the ImgBB URL on the user. If the upload fails, the customer can retry with their existing session or continue without a photo.

## Verify the signed-in user

After login, get a five-minute JWT with `authClient.token()` or `GET /api/auth/token`. Send it as `Authorization: Bearer <token>` with the session cookie to `GET /api/v1/auth/me`. In the browser, send the cookie with `credentials: "include"` and keep the JWT in memory.

The backend verifies the token against Better Auth's public keys at `/api/auth/jwks` and checks that it matches the current session. `/api/v1/auth/me` returns the user's current role. Invalid credentials return 401 and deactivated accounts receive 403.

Use the same credentials for `GET /api/v1/auth/access/customer`, `/api/v1/auth/access/manager` or `/api/v1/auth/access/admin`. Each returns 204 for the matching active role, 403 for a different role or deactivated account, and 401 for missing or invalid credentials. The role and activity are checked against the current database-backed session on each request. Accounts created before the `active` field was added are treated as active.

## Initialize the first admin

Register an account you control and verify you can sign in. From the backend directory, run the command below with that account's email and the backend `.env` pointed at the intended database.

```powershell
npm run bootstrap:admin -- admin@example.com
```

The command promotes the existing customer in Better Auth's user collection and requires operator access to MongoDB, including permission to create the bootstrap index. It refuses to run when an admin already exists. Sign in again and call `/api/v1/auth/me` to confirm the `ADMIN` role. The admin access endpoint should return 204, and the customer and manager endpoints should return 403. A separate newly registered account should still return `CUSTOMER` and receive 403 from the admin endpoint.

## Checks

Run npm run type-check, npm test and npm run build. Tests use a temporary loopback port without opening a database connection. Run npm start only after building and configuring the database.

Express handles routing, cors restricts browser origins, dotenv loads local settings, plain TypeScript functions validate configuration and requests, and Mongoose handles persistence. See [delivery plan](docs/DEVELOPMENT_PLAN.md) for tooling and [progress](docs/PROGRESS.md) for pending decisions.

All /api/v1/bookings operations are temporarily forbidden. Keep the guard until verified authorization, scoped reads and server-controlled writes have tests. The [API contract](docs/API_CONTRACT.md) describes the target behavior.
