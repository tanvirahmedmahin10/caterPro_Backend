# CaterPro API

Express and TypeScript service for catering discovery, bookings and payments. Phase 2 provides the HTTP foundation. No live deployment yet.

## Local development

Use Node.js 24 and npm. Run npm ci in this directory. For a new setup copy .env.example to .env and configure a development MongoDB instance. Keep existing credentials private. Run npm run dev. The server connects to MongoDB before listening. GET / returns the API status.

- DATABASE_URL supplies the connection URI. DATABASE_NAME selects the application database and overrides the URI database, preserving the existing caterPro default.
- The example uses PORT=8000. Omitting PORT falls back to 5000. CLIENT_ORIGIN defaults to http://localhost:3000 in development and test. Set the exact HTTPS frontend origin for production.
- NODE_ENV accepts development, test and production.

GET /api/v1/health checks MongoDB readiness (200 or 503). SIGINT and SIGTERM drain HTTP requests and disconnect MongoDB with a ten-second shutdown limit.

## Checks

Run npm run type-check, npm test and npm run build. Tests use a temporary loopback port without opening a database connection. Run npm start only after building and configuring the database.

Express handles routing, cors restricts browser origins, dotenv loads local settings, plain TypeScript functions validate configuration and requests, and Mongoose handles persistence. See [delivery plan](docs/DEVELOPMENT_PLAN.md) for tooling and [progress](docs/PROGRESS.md) for pending decisions.

All /api/v1/bookings operations are temporarily forbidden. Keep the guard until verified authorization, scoped reads and server-controlled writes have tests. The [API contract](docs/API_CONTRACT.md) describes the target behavior.
