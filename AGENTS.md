# ECMS development instructions

- Continue the existing React 19 + TypeScript/Vite client and Express + better-sqlite3 backend; do not replace the stack or recreate the project.
- Keep the platform institution-independent. Institution details belong in `institution_config`; do not add institution branding or example identities.
- Never seed demo users, student/faculty records, examination data, payment successes or results. Migrations may create schema and neutral configuration only. Use isolated temporary databases for tests.
- Preserve existing databases and user data. Never reset, delete, or inspect private records unless required and authorized.
- Set a strong `JWT_SECRET` (32+ characters). Never add a fallback secret. Provision an administrator only with explicit environment values using `npm run seed-admin --prefix server`. Never print credentials.
- Validate permissions in Express routes, not only in React. Use database ownership checks for student records. Never serve question papers, UFM evidence, tickets or grade cards from public static paths.
- Successful payments require a verified provider callback. Do not create fake completed transactions or re-enable manual confirmation without a documented real reconciliation workflow.
- Schema changes belong in `server/src/migrations/run.js` and must preserve existing records. Keep foreign keys and transactions enabled.
- Client API calls use `client/src/lib/api.ts`; route pages are under `client/src/pages`. Keep loading, empty and error states.
- Before reporting results, run the relevant existing build/check command and distinguish source inspection from execution. Do not claim unrun XLSX cases passed.
- Current handoff, implementation estimate and unresolved issues are in `PROJECT_STATUS.md` and `REQUIREMENT_TRACEABILITY.md`.
