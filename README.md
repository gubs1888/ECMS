# ECMS - Examination Cell Management System

A complete, full-stack web application for managing examination-related activities in educational institutions. ECMS automates the entire examination lifecycle from student registration to grade card generation.

## Project Overview

ECMS is an institution-independent examination management platform designed for colleges and universities. It supports three user roles (Student, Faculty, Administrator) and covers the complete examination workflow including registration, fee processing, hall ticket generation, question paper management, attendance tracking, marks entry, and result publication.

## Main Features

- **Student Exam Registration** — Register for exams, select courses, track registration status
- **Fee & Payment Processing** — Configure fees and calculate charges; live payment gateway processing is deferred and unavailable
- **Hall Ticket Generation** — Generate downloadable PDF hall tickets with verified eligibility
- **Examination Timetable** — Create and publish examination schedules
- **Question Paper Management** — Upload, scrutiny workflow, approve/reject with comments
- **Seating Plan Management** — Create and publish seating allocations
- **Attendance & UFM Tracking** — Record attendance, report unfair means cases
- **Marks Entry & Confirmation** — Faculty marks submission, admin verification and confirmation
- **Results & Grade Cards** — Automated grade calculation, result publication, PDF grade cards
- **Role-Based Access Control** — Student, Faculty, and Admin roles with proper authorization
- **Institution Configuration** — Configurable institution details, grading systems, fee structures
- **Notifications & Audit Logs** — In-app notifications and administrative audit trail
- **Reports** — Registration, payment, attendance, and results reports

## Technology Stack

| Component | Technology |
|-----------|-----------|
| Frontend | React 19, TypeScript, Tailwind CSS, Vite |
| Backend | Node.js, Express.js |
| Database | PostgreSQL via node-postgres |
| Authentication | JWT (JSON Web Tokens), bcryptjs |
| PDF Generation | PDFKit |
| File Upload | Multer |
| HTTP Client | Axios |
| Icons | Lucide React |
| Charts | Recharts |

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌──────────────┐
│   React SPA     │────▶│  Express API     │────▶│   PostgreSQL  │
│   (Port 5173)   │     │  (Port 5000)     │     │               │
│                 │     │                  │     │              │
│  - Auth Context │     │  - JWT Auth      │     │  - Users     │
│  - Role Routes  │     │  - RBAC          │     │  - Exams     │
│  - API Client   │     │  - File Upload   │     │  - Marks     │
│  - PDF Download │     │  - PDF Gen       │     │  - Results   │
└─────────────────┘     │  - Validation    │     │  - Payments  │
                        └──────────────────┘     └──────────────┘
```

## Database Information

PostgreSQL stores application records and document contents. The schema follows six logical data stores from the SRS:

1. **User Credentials Database** — Users, student profiles, faculty profiles
2. **Registration & Payment Database** — Exam registrations, payment transactions
3. **Question Paper & Schedule Database** — Question papers, examination schedules
4. **Seating, Attendance & UFM Database** — Seating plans, attendance records, UFM records
5. **Marks & Results Database** — Marks, results, grade cards
6. **Registration, Course & Fee Database** — Courses, departments, fee structures

Migrations run on server startup and on first API use in a Vercel function. You can also run `npm run migrate --prefix server`. Migrations create schema and neutral configuration. Existing SQLite files are kept as legacy data. A new PostgreSQL deployment starts with an empty roster and transaction history.

## Installation Instructions

### Prerequisites

- **Node.js** 22
- **npm** and a PostgreSQL database

### Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/ECMS.git
cd ECMS
```

### Install Dependencies

```bash
# Backend
cd server
npm install

# Frontend
cd ../client
npm install
```

## Environment Configuration

Copy the example environment file and set a private random JWT secret of at least 32 characters:

```bash
cp server/.env.example server/.env
```

Edit `.env` and configure:

```env
PORT=5000
NODE_ENV=development
DATABASE_URL=<private-postgresql-connection-string>
JWT_SECRET=<private-random-secret-at-least-32-characters>
JWT_EXPIRES_IN=24h
CORS_ORIGIN=http://localhost:5173
```

> **Important:** Change `JWT_SECRET` to a strong random string in production.

## How to Run

### 1. Initialize the Database

Create a PostgreSQL database, configure `DATABASE_URL`, and start the server to apply the schema.

### 2. Provision an Administrator (when needed)

Set `ADMIN_USER_ID`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), `ADMIN_FIRST_NAME`, and `ADMIN_LAST_NAME` in the server environment, then run `npm run seed-admin --prefix server`. The script has no built-in account or password and does not print the password. Remove those one-time values from the runtime environment afterward.

### 4. Start the Backend

```bash
cd server
npm start        # Production
npm run dev      # Development (auto-reload)
```

The API will be available at `http://localhost:5000/api`

### 5. Start the Frontend

```bash
cd client
npm run dev
```

The application will be available at `http://localhost:5173`

### 6. Access the Application

1. Open `http://localhost:5173` in your browser
2. Log in with the administrator account provisioned above
3. Configure institution settings, departments, courses, and exam types
4. Create faculty accounts
5. Students can self-register

## PostgreSQL configuration

Set `DATABASE_URL` to the provider's pooled connection string when using Vercel. Keep it in the server environment. The React client calls relative `/api` routes on the same origin. Question papers, UFM evidence, hall tickets, and grade cards are stored in PostgreSQL and served through authenticated routes.

## Payment Integration Configuration

ECMS has signed webhook verification scaffolding, but no payment provider adapter is implemented. To accept online payments:

1. Set the following environment variables in `server/.env`:
   ```env
   PAYMENT_GATEWAY_PROVIDER=razorpay   # or stripe, paypal, etc.
   PAYMENT_GATEWAY_KEY_ID=your_key_id
   PAYMENT_GATEWAY_KEY_SECRET=your_key_secret
   PAYMENT_GATEWAY_WEBHOOK_SECRET=your_webhook_secret
   ```

2. Implement and configure the provider-specific order and callback adapter.
3. Verify the provider's signature and transaction state using its official server API before updating a payment. Successful payments are not recorded until this is implemented; the administrator manual-confirmation endpoint is disabled.

> **Note:** ECMS never stores card numbers, CVV, or banking credentials.

## Testing Instructions

`ECMS_Test_Plan.xlsx` contains 75 SRS-derived cases. Every case is `Not Run`; execution results have not been fabricated. Use an isolated temporary database and accounts when executing them. The workbook contains test cases covering all 11 functional modules, SRS DFD flows, security, and non-functional requirements.

To execute tests:
1. Start the backend server
2. Start the frontend dev server
3. Follow the test cases in the Excel workbook
4. Record actual results in the "Actual Result" and "Status" columns

## Vercel deployment

1. Link the repository **root** to a Vercel Hobby project. The root `vercel.json` builds the React client and serves Express at `/api`.
2. Connect a PostgreSQL database from the Vercel Marketplace. For a college demo, the Neon Free plan is the intended choice. Connect the database to the Production environment and verify that Vercel provides `DATABASE_URL` or `POSTGRES_URL`.
3. Set a private random `JWT_SECRET` of 32 or more characters as a sensitive Production environment variable.
4. Deploy from the repository root with `vercel deploy --prod`. Check `/api/health` and open a React route such as `/login` directly.
5. To provision the first administrator, run `npm run seed-admin --prefix server` in a trusted local shell with the production database connection and the five explicit `ADMIN_*` values described above. Keep those one-time values out of the Vercel runtime. Use the administrator UI to add the department, session, hall, course, and faculty assignments before trying student registration.

Vercel deployments accept files up to 4 MiB per upload. Payment processing requires a real provider integration and remains outside the demo.

## API Documentation

All API endpoints are prefixed with `/api/`.

| Endpoint Group | Base Path | Auth Required |
|---------------|-----------|---------------|
| Authentication | `/api/auth` | Partial |
| Admin | `/api/admin` | Admin only |
| Examinations | `/api/examinations` | Yes |
| Registrations | `/api/registrations` | Yes |
| Hall Tickets | `/api/halltickets` | Yes |
| Question Papers | `/api/questionpapers` | Yes |
| Seating & Attendance | `/api/seating` | Yes |
| Marks & Results | `/api/marks` | Yes |
| Notifications | `/api/notifications` | Yes |

See individual route files in `server/src/routes/` for detailed endpoint documentation.

## Project Structure

```
ECMS/
├── client/                    # React frontend
│   ├── src/
│   │   ├── components/        # Reusable UI components
│   │   ├── contexts/          # React contexts (Auth)
│   │   ├── hooks/             # Custom hooks
│   │   ├── lib/               # Utilities, API client
│   │   └── pages/             # Page components
│   │       ├── admin/         # Admin pages
│   │       ├── auth/          # Login/Register
│   │       ├── faculty/       # Faculty pages
│   │       └── student/       # Student pages
│   ├── index.html
│   ├── vite.config.ts
│   └── package.json
├── server/                    # Express backend
│   ├── src/
│   │   ├── middleware/        # Auth middleware
│   │   ├── migrations/        # DB migrations
│   │   ├── routes/            # API route handlers
│   │   ├── db.js              # Database connection
│   │   └── index.js           # Server entry point
│   ├── .env.example
│   └── package.json
├── ECMS_Test_Plan.xlsx        # Test plan workbook (cases currently Not Run)
├── REQUIREMENT_TRACEABILITY.md # SRS capability traceability and estimated coverage
├── PROJECT_STATUS.md          # Handoff notes and outstanding work
├── AGENTS.md                  # Development instructions
└── README.md                  # This file
```

## Current Limitations

- Payment provider integration and credentials are not configured; successful payment recording is disabled until verified callbacks are available.
- Automated backend/integration/security tests and browser acceptance checks have not been added or run.
- The SRS and functional/DFD documents were supplied and reviewed; see `REQUIREMENT_TRACEABILITY.md` for the source-based mapping and limitations.

## License

This project is developed as an academic project for examination cell management.
