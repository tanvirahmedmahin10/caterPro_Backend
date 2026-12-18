# Incremental delivery

Each phase ends with evidence from checks, updated docs and meaningful commits in the affected repositories. Stop after Phase 1 for approval. No pushes without permission.

| Phase | Deliverable | Exit checks |
| --- | --- | --- |
| 1 | Source review and plans | Confirm sources and decisions in [progress](PROGRESS.md) |
| 2 | Preserve backend foundation, validate env, CORS, typed errors, wrapper, response and validation helpers, 404. Verify the existing App Router scaffold, document both apps and add environment examples after approval | Both builds and type checks, invalid env fails safely, allowed/denied origins, sanitized failures. Keep unsafe booking routes out of deployment |
| 3 | Better Auth, Google, sessions, JWT, RBAC, profiles and admin user controls | Refresh/logout, both sign-in paths, role injection, stale tokens, wrong claims, deactivation and cross-account denial |
| 4 | Categories, package CRUD, embedded menus, public pages and discovery | Combined server filters, ordering/counts across pages, visibility, mobile and empty states, manager isolation |
| 5 | Secure booking replacement, dashboard workflows, history, notices and approved issue handling | Invalid dates and minima, forged prices, concurrent cancellation/acceptance, every transition, snapshot after edit/delete |
| 6 | Selected gateway, transaction history and payment feedback | Sandbox full payment, premature access, tampering, concurrent checkout, retry, replay, reversed callback order and reconciliation |
| 7 | Reviews, testimonials and aggregation dashboards | Eligibility, scope, counts, month boundaries, failed attempts, refunds and outstanding balances against fixtures |
| 8 | Gemini assistant | Known catalog matches, no match, invented IDs, hidden packages, timeout and failure UI |
| 9 | Release and submission | Recheck every [acceptance item](REQUIREMENTS.md), responsive flows, production refresh, OAuth and gateway callbacks, secret hygiene, READMEs, commit history and submission links |

## Phase 2 backend foundation

The [backend foundation](PROGRESS.md) includes Step 2.1. The router blocks booking reads and writes until identity, ownership and server-controlled input are verified.

Verify that GET and POST /api/v1/bookings and GET /api/v1/bookings/:id return 403 before any database operation. GET / should still return 200. Leave the schema, frontend and authentication unchanged. Stop for review before committing or moving on.

## Dependency decisions

No installs or lock changes in Phase 1. Local Node 24.18.0 clears the documented [Mongoose 9](https://mongoosejs.com/docs/migrating_to_9.html) and [Next.js](https://nextjs.org/docs/app/getting-started/installation) Node minimums. This is a runtime baseline only. Before each install check stable releases, engines, peer ranges and deprecations against official docs, record resolved versions, commit the independent npm lockfile and verify with clean install, type checks and builds. Align Node typings to the deployment runtime.

- Server already declares Express 5 for HTTP, Mongoose 9 for domain data, cors for origin rules, dotenv for local configuration, TypeScript, tsx, nodemon and type declarations for development. Use plain TypeScript validation functions and existing Mongoose checks. Prefer Node's test runner and native fetch for integration checks.
- Phase 3 needs better-auth for sessions, Google and bundled JWT plugin, [@better-auth/mongo-adapter and mongodb](https://better-auth.com/docs/adapters/mongo) for auth storage and jose for [JWKS verification](https://better-auth.com/docs/plugins/jwt). Verify adapter/driver versions and transaction-capable deployment before sharing a Mongo client.
- Client already declares Next.js 16, React and React DOM 19, TypeScript, Tailwind CSS 4 with PostCSS and [shadcn/ui](https://ui.shadcn.com/docs/installation/next). Reuse the existing components and verify peer compatibility before extending them. Add better-auth client from better-auth, react-hook-form with built-in validation for forms, motion for interactions, sonner for feedback and recharts for dashboards when used.
- Phase 6 only, select one gateway. Use stripe for Stripe or documented SSLCommerz HTTPS endpoints via fetch. Phase 8 only, use @google/genai for Gemini after rechecking provider documentation.

## Future environment inventory

Names are proposals, no values or credentials in Git. Validate at startup for enabled phases. Keep separate development and production origins and credentials.

| Location | Names and purpose |
| --- | --- |
| Server base | NODE_ENV, PORT, DATABASE_URL, DATABASE_NAME (defaults to caterPro and overrides URI database), CLIENT_ORIGIN for explicit CORS and trusted browser origin |
| Server auth | BETTER_AUTH_SECRET, BETTER_AUTH_URL for server origin and issuer, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET for OAuth. Derive JWKS URL and expected issuer/audience from trusted configuration |
| Client public | NEXT_PUBLIC_API_URL for server origin, derive /api/v1 and /api/auth separately. No provider secrets |
| Server payment | PAYMENT_CURRENCY plus either STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET for hosted checkout, or SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD and SSLCOMMERZ_MODE. Derive callbacks and return URLs from trusted origins |
| Server AI | GEMINI_API_KEY and GEMINI_MODEL for credentials and selected model |

Configure Google redirect and gateway notification URLs with providers during their phases. Resolve image hosting before adding any storage credentials.
