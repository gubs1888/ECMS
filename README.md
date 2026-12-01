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
| Database | SQLite (via better-sqlite3) — easily swappable to PostgreSQL |
| Authentication | JWT (JSON Web Tokens), bcryptjs |
| PDF Generation | PDFKit |
| File Upload | Multer |
| HTTP Client | Axios |
| Icons | Lucide React |
| Charts | Recharts |

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌──────────────┐
│   React SPA     │────▶│  Express API     │────▶│   SQLite DB  │
│   (Port 5173)   │     │  (Port 5000)     │     │   (data/)    │
│                 │     │                  │     │              │
│  - Auth Context │     │  - JWT Auth      │     │  - Users     │
│  - Role Routes  │     │  - RBAC          │     │  - Exams     │
│  - API Client   │     │  - File Upload   │     │  - Marks     │
│  - PDF Download │     │  - PDF Gen       │     │  - Results   │
└─────────────────┘     │  - Validation    │     │  - Payments  │
                        └──────────────────┘     └──────────────┘
```

## Database Information

The database uses SQLite for portability, stored at `server/data/ecms.db`. The schema follows six logical data stores from the SRS:

1. **User Credentials Database** — Users, student profiles, faculty profiles
2. **Registration & Payment Database** — Exam registrations, payment transactions
3. **Question Paper & Schedule Database** — Question papers, examination schedules
4. **Seating, Attendance & UFM Database** — Seating plans, attendance records, UFM records
5. **Marks & Results Database** — Marks, results, grade cards
6. **Registration, Course & Fee Database** — Courses, departments, fee structures

Migrations run automatically on server startup and when running `npm run migrate --prefix server`. They create schema and baseline configuration only; users and academic transaction data are not demo-seeded. The server database path defaults to `server/data/ecms.db` (or `DATABASE_PATH`).

## Installation Instructions

### Prerequisites

- **Node.js** v18 or later
- **npm** v9 or later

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
DATABASE_PATH=./data/ecms.db
JWT_SECRET=<private-random-secret-at-least-32-characters>
JWT_EXPIRES_IN=24h
CORS_ORIGIN=http://localhost:5173
```

> **Important:** Change `JWT_SECRET` to a strong random string in production.

## How to Run

### 1. Initialize the Database

The database is automatically created and migrated on first server start.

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

## How to Configure the Database

The database is SQLite-based and requires no external database server. The database file is automatically created at `server/data/ecms.db`.

To use PostgreSQL instead:
1. Replace `better-sqlite3` with `pg` in `server/package.json`
2. Update `server/src/db.js` to use the PostgreSQL client
3. Adjust SQL syntax in migration and route files (e.g., `AUTOINCREMENT` → `SERIAL`)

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

## Deployment Instructions

### Vercel frontend with a persistent API host

The Vercel project deploys the React client from the `client` directory. Keep the Express API, SQLite database and uploads on a separate host with persistent storage. Vercel can run Express as a Function, but it does not provide durable local files for the database and uploads.

1. Create a Vercel project from this repository and set the project root directory to `client`.
2. Set the Vercel environment variable `VITE_API_BASE_URL` to the deployed API URL ending in `/api` (for example, `https://YOUR_API_HOST/api`). The client falls back to `/api` for local development.
3. Set the API host's `CORS_ORIGIN` to the exact Vercel production origin. Keep `JWT_SECRET` private and use a persistent path for `DATABASE_PATH` and `UPLOAD_DIR`.
4. Deploy the Vercel project. `client/vercel.json` routes client-side paths back to the SPA entry point.
5. Provision the first administrator on the API host with `npm run seed-admin --prefix server`, using explicit administrator environment values. Never place credentials or a local database in the repository.

The Vercel client and API must both use HTTPS in deployment. Payment completion is unavailable until a real provider integration is implemented.

### Other production builds

```bash
# Build frontend
cd client
npm run build

# Deploy client/dist as static files; the API is hosted separately.
```

### Environment Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Generate and set a strong `JWT_SECRET`
- [ ] Configure CORS origin for your domain
- [ ] Set up HTTPS/TLS
- [ ] Configure backup for the database file
- [ ] Set up process manager (PM2, systemd)
- [ ] Configure reverse proxy (Nginx, Apache)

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
│   ├── uploads/               # File uploads
│   ├── data/                  # SQLite database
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
- The workspace has no usable Git history or remote configured, so it has not been published and no `ECMS.txt` repository URL is provided.

## License

This project is developed as an academic project for examination cell management.
