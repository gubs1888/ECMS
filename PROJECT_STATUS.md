# ECMS Project Status

Updated: 2026-12-01

## PostgreSQL and Vercel handoff

- ECMS now uses PostgreSQL for application records and uploaded documents. Existing SQLite files were left in place and their records were not transferred to the deployment.
- Production is live at [ecms-psi.vercel.app](https://ecms-psi.vercel.app). The linked Vercel project has a sensitive JWT signing key and a Neon Free PostgreSQL database in Singapore.
- Public production checks passed for the login page, its JavaScript asset, the health endpoint and the department catalog. The administrator department route returned HTTP 401 without a token.
- PostgreSQL schema setup and six demonstration workflows passed isolated API checks. See [REQUIREMENT_TRACEABILITY.md](REQUIREMENT_TRACEABILITY.md) for the exact workflows. The checks used test-only data and an embedded PostgreSQL engine.
- No production administrator or student, faculty, examination, payment or grades records were provisioned. The first administrator requires explicit values through `npm run seed-admin --prefix server`.

The sections below record the earlier SQLite implementation and verification history.

## Initial state discovered

- Existing React 19 + TypeScript/Vite client and Express/SQLite server; this work continued those sources.
- Client has student, faculty and administrator page groups, including registration, timetable, question papers, seating, attendance/UFM, marks, results and settings.
- Server has corresponding API route groups and a relational SQLite schema covering the six logical stores in the brief.
- Both `data/ecms.db` and `server/data/ecms.db` exist. Their records were not inspected or modified intentionally; the migration command was run against the configured server database path and may have added missing schema/default configuration rows.
- The `.git` directory is empty/unusable in this workspace, so no branch, remote or commit history can be inspected. It is also not writable under current workspace permissions.
- The user-supplied SRS and functional documentation are now reviewed. The documentation contains three embedded DFD diagrams and six logical data stores. The SRS also has unrelated ATM survey images embedded; they are excluded from ECMS scope. No existing XLSX test plan was found.

## Implemented and partially implemented

- Broad UI/API/database support exists for most workflows; see [REQUIREMENT_TRACEABILITY.md](REQUIREMENT_TRACEABILITY.md).
- Authentication uses bcrypt and JWT; student self-registration and faculty provisioning are present.
- SQLite migrations include primary/foreign keys, uniqueness constraints and indexes across users, registrations/payments, examinations, seating/attendance/UFM, marks/results and configuration.
- Registration fee calculation, signed payment webhook scaffolding, hall-ticket/grade-card PDFs, question-paper scrutiny, seating, attendance/UFM, marks verification and result publication are represented in the source.
- Payment provider integration is not implemented. Manual success confirmation has been disabled to prevent unverified payment records.

## Changes made in this continuation

- Removed the hard-coded JWT signing fallback and require a configured JWT secret of at least 32 characters at server startup.
- Every authenticated request now checks the current database account and active status; role claims are taken from the current DB row.
- Removed public static serving of confidential uploads. Only institution logo files are served publicly; other documents must use authenticated handlers.
- Removed default administrator credentials. `seed-admin` now requires explicit administrator environment variables, a unique ID, and a 12+ character password, and never prints the password.
- Disabled the admin endpoint that created successful payment records without external verification.
- Fixed registration form department lookup: it now reads a public, read-only active-department catalog; admin department CRUD remains protected.
- When that catalog is empty, the required-department form now explains setup is needed and disables submission until an active department is available.
- Added this SRS-section-based traceability matrix (including NFRs, DFD/data-store mapping), a 75-case XLSX plan, and project-specific AGENTS.md instructions.

## Bugs/security issues identified and fixed

- Predictable fallback JWT secret when environment configuration was absent.
- Existing signed tokens remained authorized after account deactivation and role changes.
- Public `/uploads` static mount bypassed authenticated file retrieval routes.
- Admin payment confirmation could mark arbitrary registrations paid without gateway verification.
- First-admin script and README provided fixed demo credentials.
- Unauthenticated student registration attempted to load departments from an admin-only endpoint.
- Registration could not proceed when no departments were configured, without making the required dependency sufficiently clear.

## Verification performed

- `npm run build --prefix client` — passed (TypeScript and Vite production build).
- `npm run migrate --prefix server` — passed on the configured database. This is not an isolated DB check and migration/default rows may have been applied.
- Backend smoke check — public `/api/auth/departments` returned HTTP 200 with an empty list; unauthenticated `/api/admin/departments` returned HTTP 401. The configured database currently has no active departments.
- `npm run build --prefix client` — passed after adding the no-departments guidance and submit guard.
- An isolated API check suite ran against a temporary copy of the server and temporary SQLite fixtures. The reduced workbook execution copy records 8 Pass, 8 Blocked and 10 Not Run. Browser UI/printing, question-paper scrutiny, UFM, grade-card generation, payment callbacks and performance were not tested.
- The original `ECMS_Test_Plan.xlsx` remains all `Not Run`. `ECMS_Test_Plan_Reduced_Results.xlsx` is a results copy of the supplied reduced plan, with only fully exercised cases marked Pass and partial/UI cases marked Blocked.

## Coverage

Static estimated eligible SRS coverage is **50.0% (4.5/9 weighted modules)** using the documented mapping: each functional module 3.2.3–3.2.11 has equal weight, Implemented=1, Partial=0.5, Missing=0. Registration/login modules 3.2.1–3.2.2 and all NFRs are excluded. This source review estimate is not an execution result; all test cases are Not Run, so 50% operational completion is not verified.

## Known outstanding issues and external configuration

- Payment provider implementation is deferred per the user's instruction; successful payment completion remains unavailable and must not be represented as operational.
- Add protected retrieval for UFM evidence where needed; remove/replace any UI links that depended on the former public upload mount.
- Review all API endpoints and database authorization against the SRS/DFDs, then add field-level verification for the data dictionary flows.
- Validate schedule conflict rules, marks attendance/UFM rules, seating constraints and file ACLs with isolated integration tests.
- Grade-card client caches metadata in localStorage; database API remains the source for published results and generated PDFs, but cache use should be removed or reconciled.
- Add automated backend tests and isolated database fixtures; manually verify all roles and responsive layouts.
- Update README setup and deployment details; configure `JWT_SECRET` and first-admin values securely. Do not commit `.env` files.
- The workspace has no usable Git repository metadata or GitHub remote, so publication/ECMS.txt cannot be completed without repository setup and GitHub authorization.

## Files modified/added

- `server/src/routes/auth.js`, `server/src/middleware/auth.js`, `server/src/index.js`, `server/src/routes/registrations.js`, `server/src/migrations/seed-admin.js`, `server/.env.example`, `client/src/pages/admin/RegistrationsPage.tsx`, `client/src/pages/auth/RegisterPage.tsx`
- `README.md`, `AGENTS.md`, `PROJECT_STATUS.md`, `REQUIREMENT_TRACEABILITY.md`, `ECMS_Test_Plan.xlsx`, `ECMS_Test_Plan_Reduced_Results.xlsx`

## Recommended next steps

1. Configure institution values and provision an administrator with explicit secrets.
2. Add isolated API/security tests, then execute applicable XLSX cases and record actual observations.
3. Verify schedule/seat conflicts, marks rules, DFD data flows and confidential document retrieval.
4. Measure NFR targets (latency, PDF generation, availability, backups, browser compatibility and load) in staging.
5. Review localStorage grade-card metadata behavior and add a fully database-backed grade-card listing.
6. Initialize/restore Git metadata, inspect desired remote, then publish after review.
