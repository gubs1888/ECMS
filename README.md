# Examination Cell Management System

ECMS is a college project that follows an examination from scheduling and student registration through marks entry and result publication. It brings the examination cell, faculty, and students into one web application, with a separate workspace for each role.

## Examination workflow

| Role | Work supported by the prototype |
| --- | --- |
| Examination cell administrator | Configure departments and courses, schedule examinations, review registrations, and manage seating and hall tickets. |
| Faculty | View assigned examinations, submit question papers, record attendance, and enter marks. |
| Student | Register for examinations, check the timetable and seat allocation, and view available hall tickets and published results. |

The client uses React 19, TypeScript, and Vite. An Express API connects it to PostgreSQL. The repository also includes a Vercel deployment configuration. Live exam-fee collection requires a payment provider integration and verified callbacks.

## Run locally

Use Node.js 22 and a PostgreSQL database for the project. From the repository root, install the dependencies and create the local configuration file on first setup.

```bash
npm ci --prefix client
npm ci --prefix server
cp -n server/.env.example server/.env
```

In `server/.env`, set `DATABASE_URL` to your PostgreSQL connection string and replace the example `JWT_SECRET` with a private random value of at least 32 characters.

For the first administrator, set `ADMIN_USER_ID`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, and `ADMIN_LAST_NAME` in the server environment. Use a password of at least 12 characters. Run the following command once, then remove those five values from the environment.

```bash
npm run seed-admin --prefix server
```

Start the API and client in separate terminals from the repository root.

```bash
npm run dev --prefix server
```

```bash
npm run dev --prefix client
```

Open [ECMS on localhost](http://localhost:5173) and sign in with the administrator account. Create a department before trying student registration. The development client forwards API requests to the server on port 5000.
