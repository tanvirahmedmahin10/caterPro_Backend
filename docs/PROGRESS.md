# Phase 1 review

Planning only. No initialization, dependency changes, runtime edits, database access or deployment. Phase 2 awaits explicit approval.

## Baseline and blockers

The shared folder contains two independent Git repositories. The backend has strict Node16 ESM TypeScript, Express and MongoDB startup and three booking routes. The client already has a Next.js starter page, root-level app/, components/, hooks/ and lib/, strict TypeScript, Tailwind and shadcn/ui. Preserve both projects and their lockfiles. Do not run project generators. No separate field document or exact (1) PDF was found. See [requirements](REQUIREMENTS.md), [field audit](DATABASE_DESIGN.md), [architecture](ARCHITECTURE.md), [contract](API_CONTRACT.md) and [delivery plan](DEVELOPMENT_PLAN.md).

Do not expose current booking routes publicly. GET collection and detail lack identity and ownership checks. POST passes the body into persistence including prices, roles' IDs, snapshots and statuses. Duplicate pre-check is race-prone. Errors mention Branch, expose raw messages, misspell success and always return 500. CORS is unrestricted, environment casts lack validation, DB name is hardcoded, and no global 404 or working test script exists. Source inspection only.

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

Next milestone is Phase 2 foundation only after approval. Resolve remaining domain choices before their affected phases.
