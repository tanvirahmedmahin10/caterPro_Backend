# CaterPro API

Express and TypeScript service for catering discovery, bookings and payments. Phase 2 provides the HTTP foundation. No live deployment yet.

## Local development

Use Node.js 24 and npm. Run npm ci in this directory. For a new setup copy .env.example to .env and configure a development MongoDB instance. Keep existing credentials private. Run npm run dev. The server connects to MongoDB before listening. GET / returns the API status.

- DATABASE_URL supplies the connection URI. DATABASE_NAME selects the application database and overrides the URI database, preserving the existing caterPro default.
- PORT defaults to 5000. CLIENT_ORIGIN defaults to http://localhost:3000 in development and test. Set the exact frontend origin in production. Use HTTPS for deployment.
- NODE_ENV accepts development, test and production.

## Checks

Run npm run type-check, npm test and npm run build. Tests use a temporary loopback port without opening a database connection. Run npm start only after building and configuring the database.

Express handles routing, cors restricts browser origins, dotenv loads local settings, Zod validates configuration and requests, and Mongoose handles persistence. See [delivery plan](docs/DEVELOPMENT_PLAN.md) for tooling and [progress](docs/PROGRESS.md) for pending decisions.

All /api/v1/bookings operations are temporarily forbidden. Keep the guard until verified authorization, scoped reads and server-controlled writes have tests. The [API contract](docs/API_CONTRACT.md) describes the target behavior.
