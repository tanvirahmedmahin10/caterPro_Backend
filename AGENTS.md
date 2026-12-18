# CaterPro server guidelines

Work only in the approved phase. Phase 1 covers planning only. Check the backend docs/PROGRESS.md for unresolved decisions and docs/REQUIREMENTS.md for the PDF checklist. Update the relevant plan, contract and progress when decisions change. Keep separate npm projects, lockfiles, env examples and READMEs. Preserve existing work, make meaningful commits and never push without approval. Never commit secrets, credentials or tokens.

Use strict TypeScript without any, stable compatible APIs and feature-oriented files. Avoid unused layers and dependencies. Defer payment and Gemini packages until their phases. Exclude PDF quotes, email notifications, wishlists, calendars, ratings and standalone menu, event or quotation management.

New accounts are CUSTOMER. Only ADMIN promotes users. Active MANAGER accounts manage their own packages and bookings. Customers cancel only their own pending requests. Follow docs/API_CONTRACT.md for transitions. Preserve frozen package terms and embedded menus. Only the server calculates price × guests. One verified full payment after COMPLETED. Never accept manual paid status or negotiated prices. Recommend only available database packages.

Keep src/app.ts and server.ts separate. Use src/modules/<feature>/<feature>.<responsibility>.ts with validation, route, controller, service, model, interface and constants as needed. Keep HTTP handling thin and database work in services. Validate env and request input with Zod. Use async/await, shared async wrapper, safe consistent responses, centralized errors, explicit CORS and a final 404.

Better Auth owns users and sessions. Verify JWT signature and claims plus current session, activity, role and ownership on protected business routes. Use canonical auth IDs and ObjectIds for domain links. Guard transitions atomically. Verify payment callbacks idempotently. Use scoped MongoDB aggregation for dashboards.

Run npm run type-check, npm test and npm run build after code changes. Keep automated tests isolated. Check readiness and shutdown after lifecycle changes with a read-only ping. Keep the booking guard until authorization and safe workflows are covered. Add ownership, concurrency, snapshot, payment replay and aggregation tests as features land. Never use production data for tests. Report unrun checks. Target at least 12 meaningful server commits.

## Incremental Development and Code Review

- Implement only one small, clearly defined task at a time.
- Never implement an entire development phase in a single operation.
- Preserve existing working code.
- Keep implementations simple, readable, and maintainable.
- Avoid unnecessary abstractions and overengineering.
- Explain every newly created or modified file.
- Explain important functions and their responsibilities.
- Provide manual testing instructions.
- Allow me to review and understand the code before proceeding.
- Do not automatically commit changes before my approval.
- Never start the next task without my explicit approval.