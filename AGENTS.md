# CaterPro server guidelines

Check docs/PROGRESS.md for current implementation status. Keep the booking guard until authentication, ownership and safe writes are verified. Run npm run type-check, npm test and npm run build after changes. Never commit secrets or push without approval.

Use plain TypeScript validation and existing Mongoose helpers. Do not add Zod for application validation.

Put each API feature in src/modules/<feature>/, following the health and booking modules. Use <feature>.route.ts for routes, <feature>.controller.ts for HTTP handling and <feature>.service.ts for business logic or database calls. Add other files only as needed. Keep src/routes/index.ts limited to registering module routers.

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
