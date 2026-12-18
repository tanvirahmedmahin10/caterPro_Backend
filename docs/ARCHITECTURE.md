# Application boundaries

Keep the existing caterPro_Backend (logical caterpro-server) and sibling caterPro_frontend (logical caterpro-client) independent. No renames or workspace framework. Both have independent Git histories, npm lockfiles, scripts and AGENTS.md files. Phase 2 should add missing environment examples and the backend README, and adapt the client README. Planning docs live in the backend.

## Server

Retain current src/app.ts for middleware and src/server.ts for validated startup and DB connection. Keep existing src/{config,middlewares,routes,modules} rather than moving working files solely for nesting. Add errors, utils and interfaces when shared concerns emerge. Use feature-prefixed interface, model, validation, service, controller, route and constant files only when applicable.

| Module | Responsibility |
| --- | --- |
| auth | Better Auth handler, adapter, Google, JWT issuance and verification configuration |
| user | Profile allowlists, business data, protected promotions, activity and account lookup through auth integration |
| category | Admin taxonomy and reference checks |
| package | Owned catalog, embedded menus, publication, search, visibility and public business projection |
| booking | Validation, frozen terms, ownership, workflow, history and issue policy |
| payment | Checkout reservation, provider verification, settlement, reconciliation and scoped history |
| review | Completion and ownership checks, approved testimonial projection |
| analytics | Role-scoped booking and settlement aggregation |
| ai | Retrieve eligible packages, filter by guests and budget, ask Gemini for matching IDs, revalidate and render authoritative facts. No private bookings in prompts |
| notifications | Initially derive notices from booking history and verified payments in dashboard responses. No standalone module until delivery requirements justify it |

Mount credentialed CORS for explicit origins and Better Auth trusted origins. Mount [Better Auth Express handler](https://better-auth.com/docs/integrations/express) at /api/auth before general JSON parsing. Preserve provider-specific callback body requirements. Keep the session cookie for refresh and logout. Obtain short-lived [JWTs](https://better-auth.com/docs/plugins/jwt) through the session, keep in memory and send as Bearer on protected business calls. Verify trusted JWKS, allowed algorithm, issuer, audience, expiry, subject and applicable time claims. Bind to a current session for revocation, reload role/activity and deny inactive managers even with a previously valid token. Test cookie scope across production hosts.

Business requests pass authentication where needed, role check, strict Zod validation, async wrapper, thin controller and scoped service. Finish with global not-found and sanitized centralized errors. Avoid logging secrets or raw provider responses.

## Client route map

Under the existing root-level app/ directory use route groups for layouts only. Bracketed segments are dynamic. Each dashboard base includes overview and role navigation.

| Base | Pages or child segments |
| --- | --- |
| (public) | /, /packages, /packages/[id], /about, /contact |
| (auth) | /login, /register |
| /dashboard | Resolve session and redirect by role |
| /dashboard/customer | packages, bookings, bookings/[id], profile |
| /dashboard/manager | packages, bookings, events, payments, profile |
| /dashboard/admin | managers, customers, packages, categories, bookings, transactions |
| shared | /unauthorized, not-found.tsx, loading.tsx and error.tsx boundaries |

Place booking form on package detail, history and review in customer bookings, transaction details and manager edits in contextual panels, assistant in customer discovery. Use Contact for partner inquiries pending approval.

Separate components/{ui,shared,layout}, features by domain, lib for auth and API configuration, services for requests and hooks/providers/types/constants when shared. Default to Server Components. Isolate forms, menus, charts, chat, motion and toasts as interactive components. Resolve sessions before redirects, avoid shared caching of private results and retain search state in URL queries.
