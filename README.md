# CaterPro Backend

CaterPro is a catering service management platform for customers, catering managers, and administrators. This Express API stores menus and bookings, enforces role-based permissions, and verifies payments after an event is completed.

- [Live API](https://cater-pro-backend.vercel.app/)
- [API health check](https://cater-pro-backend.vercel.app/api/v1/health)
- [Live website](https://cater-pro-frontend.vercel.app/)
- [Frontend repository](https://github.com/tanvirahmedmahin10/caterPro_frontend)

## Key features

- **Authentication and authorization** with Better Auth, a MongoDB adapter, email and password sign-in, Google OAuth, JWT verification, and resource ownership checks.
- **Package and category management** with embedded menus, manager-scoped editing, admin moderation, and a public catalog with server-side filters, sorting, and pagination.
- **Fixed-price bookings** with server-calculated totals, snapshots of package details, role-controlled status changes, and booking issue moderation.
- **SSLCommerz payments** enabled after event completion, with backend verification, duplicate settlement protection, role-scoped payment history, and outstanding balance reports.
- **Dashboard analytics** using MongoDB aggregation for booking counts, status distribution, popular packages, and verified revenue.
- **CaterPro Assistant** with Gemini-powered answers about catering, bookings, and payments, plus package suggestions drawn from the available catalog.
- **Profiles and reviews** with optional ImgBB profile photo uploads and public testimonials from eligible bookings.

## Technologies and npm packages

| Area | Packages |
| --- | --- |
| HTTP API and configuration | `express`, `cors`, `dotenv` |
| Database | `mongodb`, `mongoose` |
| Authentication and JWT verification | `better-auth`, `jose` |
| AI assistant | `@google/genai` |
| Development tools | `typescript`, `tsx`, `nodemon`, `@types/node`, `@types/express`, `@types/cors` |

SSLCommerz and ImgBB are integrated through HTTP APIs.

## Local setup

Use Node.js 24, npm, and a MongoDB database. Use a replica set or sharded cluster to test payment settlement, which updates payment and booking records in one transaction.

```bash
git clone https://github.com/tanvirahmedmahin10/caterPro_Backend.git
cd caterPro_Backend
npm ci
cp .env.example .env
```

Configure the private `.env` before starting the server.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL`, `DATABASE_NAME` | MongoDB connection URI and application database. The example uses the `caterPro` database. |
| `PORT`, `NODE_ENV` | Local server port and environment. The example uses port `8000` and `development`. |
| `CLIENT_ORIGIN`, `BETTER_AUTH_URL` | Use `http://localhost:3000` for the frontend and `http://localhost:8000` for the local auth origin. |
| `BETTER_AUTH_SECRET` | Required private secret of at least 32 characters. Generate a fresh value for each environment. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_KEY` | Google OAuth client credentials. Register `/api/auth/callback/google` at the auth origin. |
| `SSLCOMMERZ_IS_SANDBOX`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` | Payment mode and store credentials. Use sandbox credentials for local testing. |
| `SSLCOMMERZ_IPN_URL` | Public gateway notification URL ending in `/api/v1/payments/sslcommerz/ipn`. |
| `GEMINI_API_KEY`, `GEMINI_AI_MODEL` | Gemini credentials and model for the assistant. |
| `IMGBB_API_KEY` | ImgBB key for optional profile photo uploads. |

Generate the Better Auth secret with the following command and put the result in your private `.env`.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Once `.env` is configured, start the API.

```bash
npm run dev
```

The server connects to MongoDB before listening. Open [http://localhost:8000/api/v1/health](http://localhost:8000/api/v1/health) to check readiness. Keep provider keys, database credentials, and admin credentials out of Git.

## API overview

| Endpoint | Purpose |
| --- | --- |
| `GET /` | API status |
| `GET /api/v1/health` | MongoDB readiness |
| `/api/auth/*` | Better Auth signup, sign-in, session, OAuth, and JWT endpoints |
| `GET /api/v1/packages` | Public package catalog |
| `/api/v1/bookings` | Booking requests, status updates, and checkout |
| `/api/v1/payments` | Payment history, outstanding balances, and gateway callbacks |
| `GET /api/v1/analytics/overview` | Dashboard statistics for the signed-in role |
| `POST /api/v1/chats` | CaterPro Assistant |

See the [API contract](docs/API_CONTRACT.md) for the complete route list, request examples, and booking state transitions.

## Deployment

The backend runs on Vercel with the Express preset. Vercel invokes the app exported by `src/app.ts`. The standalone `src/server.ts` entry point runs the local listener.

For the deployed two-project setup, point the frontend's `BACKEND_ORIGIN` at the backend URL and its `NEXT_PUBLIC_API_URL` at the frontend URL. Set backend `CLIENT_ORIGIN` and `BETTER_AUTH_URL` to that same frontend HTTPS origin. Use the frontend origin for the Google OAuth callback and the public SSLCommerz notification URL because Next.js forwards `/api/*` to Express.

Verify `/api/v1/health` after deployment. If it returns `503`, check MongoDB connectivity and the Vercel runtime logs.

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

```bash
npm run type-check
npm test
npm run build
```

Tests use a temporary loopback port and simulated persistence. After building and configuring the database, run `npm start` to start the compiled API.

## Author

[Tanvir Ahmed Mahin](https://github.com/tanvirahmedmahin10)
