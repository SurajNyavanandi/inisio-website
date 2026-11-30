# Inisio — Greenfield Project Assessment & Debt Syndication Platform

Inisio is a full-stack **React + Vite (TypeScript)** and **Express + MongoDB** web application that helps greenfield project promoters evaluate funding feasibility, structure capital outlays, generate editable project teasers, and connect with independent Chartered Accountants (CAs), DPR/TEV consultants, and banking advisory teams.

---

## How Frontend & Backend Connect

```text
Browser (React SPA)
   │  User submits assessment / logs in / opens dashboard
   ▼
client/src/api/apiClient.ts
   │  Dev: Vite proxy (/api -> http://127.0.0.1:5000)
   │  Prod: Vercel rewrite or https://inisio.onrender.com/api
   ▼
server/src/app.js (Express REST API)
   │  Helmet CSP → CORS → Rate Limit → Routes → Validators → Controllers → Services
   ▼
MongoDB Atlas (Mongoose Models)
```

---

## Running Locally

### 1. Install Workspace Dependencies
```bash
npm install
```

### 2. Configure Environment Files
Copy the example env files and populate your own credentials (never commit `.env`):
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

### 3. Start Both Client & Server
```bash
# Runs Express server (:5000) and Vite client (:5173) concurrently
npm run dev
```

Or run them separately:
```bash
npm run dev:server   # Starts server/src/server.js on port 5000
npm run dev:client   # Starts Vite dev server on port 5173
```

---

## Environment Variables Explained

### `server/.env`
| Variable | Purpose |
| :--- | :--- |
| `NODE_ENV` | `development` or `production` (enables strict env validation & disables test shortcuts in production). |
| `PORT` | Port the Express server listens on (default `5000`). |
| `MONGO_URI` | MongoDB connection string for persistent storage. |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Cryptographic secrets for signing access & HTTP-only refresh tokens. |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins (e.g., `http://localhost:5173,https://inisio.vercel.app`). |
| `APP_URL` | Public frontend URL used inside password-reset and CA claim invitation email links. |
| `ADMIN_EMAIL` / `SUPER_ADMIN_EMAIL` / `CA_ADMIN` | Strict Gmail allowlist controlling Admin, Super Admin, and CA Admin dashboard logins. |
| `RESEND_API_KEY` / `EMAIL_FROM` | Resend API key and verified sender identity for transactional OTP & invitation emails. |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Razorpay checkout keys and webhook verification secret. |
| `S3_BUCKET` / `DOCUMENT_STORAGE_DIR` | Private file storage location (S3 bucket or local disk fallback). |

### `client/.env`
| Variable | Purpose |
| :--- | :--- |
| `VITE_BACKEND_URL` | Backend origin for dev/prod API requests (production builds ignore localhost URLs and default to `https://inisio.onrender.com`). |
| `VITE_ADMIN_EMAIL` / `VITE_SUPER_ADMIN_EMAIL` / `VITE_CA_ADMIN` | Optional UI pre-checks/labels for admin login modals (enforced authoritatively on the server). |

---

## Pre-Launch Multi-Dashboard Testing
See [docs/DUMMY_TESTING_GUIDE.md](docs/DUMMY_TESTING_GUIDE.md) (or `server/src/data/seedDummyWorkflow.js`) for seeding and cleaning up dummy promoter, CA, DPR, and ProSync test workflows.
