# Phase 2 foundation

Phase 2 covers the existing Express and Next.js foundations. Phase 3 awaits approval. No database migration or deployment.

## Baseline and blockers

The shared folder contains two independent Git repositories. The backend has strict Node16 ESM TypeScript, Express and MongoDB startup and three booking routes. The client already has a Next.js starter page, root-level app/, components/, hooks/ and lib/, strict TypeScript, Tailwind and shadcn/ui. Preserve both projects and their lockfiles. Do not run project generators. No separate field document or exact (1) PDF was found. See [requirements](REQUIREMENTS.md), [field audit](DATABASE_DESIGN.md), [architecture](ARCHITECTURE.md), [contract](API_CONTRACT.md) and [delivery plan](DEVELOPMENT_PLAN.md).

## Review findings and changes

- Server startup checks settings with Zod, preserves the database name and handles connection and listen failures without logging credentials. Express restricts origins, handles unknown routes and returns sanitized errors. Request validation stores parsed values in res.locals.validated.
- Booking operations return 403 before reaching controllers. The lookup validates MongoDB IDs behind that guard. Controllers use shared async and response helpers. Removed the race-prone duplicate lookup and incorrect Branch errors. Verify the existing unique bookingId index in the target database before enabling writes.
- Keep the guard through Phase 3. Phase 5 must scope list and detail queries by actor, paginate, replace direct body persistence with an allowlisted request and build ownership, price, snapshot, history and statuses on the server. Validate dates, availability and minimums. Test cross-account denial and concurrent transitions before opening routes.
- The Booking interface describes a stored record. Its schema allows empty menus and zero amounts. Repeated status literals can drift between interface, schema and history. Review constraints and existing data before any schema change. See the field audit for details.
- Client review covered the App Router starter, layout, fonts, theme tokens, keyboard handling, button variants, class utility, aliases and tooling. Preserved the UI. Added a typed Fetch helper, health check and error handling in lib/api.ts.
- Added security headers, direct Zod error handling, GET /api/v1/health with a bounded MongoDB ping and SIGINT/SIGTERM shutdown. The server drains HTTP before disconnecting Mongoose.

## Phase 2 verification

- Backend type check, production build and 9 isolated tests passed. Coverage includes disconnected health, validation, invalid JSON, CORS, unknown routes, booking restrictions, duplicate keys and sanitized failures. No backend lint script.
- The existing listener on port 8000 blocked startup there. Left it untouched. Ran the compiled server on temporary port 41893 with automatic collection and index creation disabled. Confirmed MongoDB ping, health, allowed and denied origins, HTTP headers, 403 and 404 via the client helper. Triggered the SIGTERM handler in process and checked database disconnection and network failure handling.
- Client type check, ESLint, 3 Fetch tests and production build passed. Next.js development mode served the starter page on temporary port 41894. The Windows test harness required manual process cleanup after closing its listener. Integration used the client module from Node, without a browser page.
- Before local startup check port availability and align PORT and NEXT_PUBLIC_API_URL. Both examples use 8000. Verify the separate field analysis when supplied. No OAuth or business workflows tested.

## Conflicts and approval register

| Decision | Recommended interpretation pending approval |
| --- | --- |
| Source and layout | Confirm the reviewed 24-page copy and supply any separate model notes. Keep both physical names, backend src/ and client app/ with the existing root alias |
| Quotes (pp. 2, 5, 7, 13, 17, 20) | Explicit fixed-price rules prevail. Use booking details, confirmation steps and acceptance notices in place of quotation references. No quote records or PDF |
| Manager onboarding (pp. 2, 5, 15) | Partner CTA leads to Contact. Admin promotes an existing customer after authorization. Bootstrap first admin via controlled one-time operator action. Decide handling of prior customer bookings and active events before role changes or deactivation |
| Availability | Propose Asia/Dhaka, future calendar dates, package toggle plus manager review for scheduling. Confirm lead time, same-day capacity, unavailable dates and whether progress requires event date |
| Profile and package content | Confirm required registration fields, business publication minimums, single image URL vs gallery/uploads, additional information in snapshot, event name/phone and mandatory rejection/cancellation reasons |
| Catalog | Block deletion of referenced categories. Keep historical snapshots after package deletion. Rank featured and popular packages by completed count with recent eligible fallback for featured. Confirm category ranking |
| Money | Choose SSLCommerz or Stripe and merchant currency. Propose BDT minor units after checking existing data. Confirm refund source, whether refunds reopen payment, revenue netting and month boundaries. No manual refund UI proposed |
| Reviews (p. 3) | Example places review after payment, brief says completed. Propose one text review per owned completed booking regardless of payment, with explicit permission before public testimonial use |
| Notifications and issues | Use dashboard history plus refresh and toasts, no inbox. Define who reports fraud, permitted admin interventions and audit trail before adding issue fields or actions |
| Access and deployment | Confirm customer-only assistant vs public discovery, frontend/backend hostnames for cookies and OAuth, MongoDB transaction support and inactive manager package visibility. Propose hiding such packages and retaining historical reads for customers |

Next milestone is Phase 3 after approval. Resolve manager onboarding, first-admin setup and deployment origins before integrating auth.
