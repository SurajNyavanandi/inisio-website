# Inisio — Greenfield Project Advisory, Bankability & Debt Syndication Platform

## 1. Overview
**Inisio** (`inisio-website`) is a full-stack MERN + TypeScript platform for Indian industrial promoters, Chartered Accountants (CAs), DPR consultants, and debt syndication teams.

- **Problem solved:** Replaces fragmented spreadsheets and static checklists with automated project bankability scoring (DSCR, IRR, payback), industry-specific Execution Journey tracking, secure MongoDB GridFS document storage, and Razorpay-powered membership & advisor workflows.
- **Target users:**
  - **Promoters (`user`):** Run project assessments, download PDF/DOCX appraisals, track industry-specific Execution Journeys, upload KYC/DPR files, and request CA/Prosync introductions.
  - **Advisors (`ca`, `dpr`, `prosync`):** Manage assigned project pipelines, review documents, and update milestones.
  - **Admins (`admin`, `ca_admin`, `superadmin`):** Manage users, leads, content, assignments, and platform analytics (`superadmin` is view-only).

---

## 2. Tech Stack

| Layer | Technology | Role | Why Chosen |
| :--- | :--- | :--- | :--- |
| **Frontend** | React 19 + TypeScript + Vite 7 | SPA UI & build tooling | Fast HMR, strict typing, route/chunk code-splitting via `React.lazy` + `manualChunks` |
| **Styling & UI** | Tailwind CSS v4 + Radix UI + Lucide | Accessible UI primitives & icons | Consistent design system with minimal CSS footprint |
| **Client Docs / OCR** | `jspdf`, `docx`, `file-saver`, `tesseract.js`, `jsqr` | DPR/CMA exports & visiting-card OCR | Isolated into lazy `vendor-docs` & `vendor-ocr` chunks |
| **Backend** | Node.js (>=20) + Express 4 | REST API server | Modular `route → controller → service → model` architecture |
| **Database & Files** | MongoDB Atlas + Mongoose 8 + `GridFSBucket` | Primary data & binary file storage | Single-database persistence without external S3/Cloudinary dependencies |
| **Auth** | `jsonwebtoken` + `bcryptjs` (12 rounds) + `cookie-parser` | Access + rotating refresh JWTs | Short-lived Bearer access token + `HttpOnly` refresh cookie + `tokenVersion` revocation |
| **Payments** | Razorpay Node SDK + `checkout.js` | Promoter & CA memberships | Native INR/GST support, order creation, HMAC verification, webhook idempotency |
| **Email & Security** | Resend, Helmet, `express-rate-limit`, `hpp`, `express-mongo-sanitize`, Zod, Pino | Transactional mail & hardening | Schema validation, IP-aware rate limiting, CSP headers, structured logging |
| **Hosting** | Vercel (`inisio.in`) + Render (`inisio.onrender.com`) | Static SPA + Express API | Edge CDN for Vite build + persistent Node service for Express/MongoDB |

---

## 3. Architecture

```mermaid
flowchart LR
  User["Browser (inisio.in / Vercel)"] -->|HTTPS + Bearer JWT + Cookies| API["Express API (inisio.onrender.com)"]
  User -->|Dynamic SDK| RZP_UI["Razorpay Checkout (checkout.razorpay.com)"]
  RZP_UI -->|payment_id + signature| User
  API -->|Mongoose 8| MDB[("MongoDB Atlas")]
  API -->|GridFSBucket| GFS[("MongoDB GridFS (documents.files/chunks)")]
  API -->|Orders API| RZP_API["Razorpay REST API"]
  RZP_API -->|POST /api/payments/webhook (raw JSON + HMAC)| API
  API -->|Transactional Emails / OTP| Resend["Resend Email API"]
```

---

## 4. Folder Structure

```text
inisio-website/
├── client/                        # React + Vite + TypeScript SPA
│   ├── public/                    # Static assets, robots.txt, sitemap.xml
│   ├── src/
│   │   ├── api/apiClient.ts       # Fetch wrapper, token attach, 401 refresh lock, blob downloads
│   │   ├── components/
│   │   │   ├── common/            # ExecutionJourneyPanel, FileUpload, MembershipPlansModal, AuthModal
│   │   │   ├── layout/            # Navbar, Footer, DashboardLayout
│   │   │   └── sections/          # Landing page sections (Hero, HowItWorks, MembershipSection, etc.)
│   │   ├── pages/                 # HomePage, ProjectAssessmentPage, User/Ca/Dpr/Prosync/Admin Dashboards
│   │   ├── routes/AppRoutes.tsx   # lazyWithRetry + role-guarded routes
│   │   └── utils/                 # razorpayCheckout, visitorStore, executionJourney, pdf/docx generators
│   ├── vercel.json                # API proxy rewrite + SPA fallback
│   └── vite.config.ts             # Manual vendor chunking + dev /api proxy
├── server/                        # Node.js + Express REST API
│   ├── src/
│   │   ├── config/                # env.js (Zod startup validation), db.js (pool), razorpay.js
│   │   ├── controllers/           # HTTP request/response handlers
│   │   ├── data/                  # executionJourneyTemplates.js, defaultData.js
│   │   ├── middlewares/           # authMiddleware.js, uploadMiddleware.js (memory Multer), rateLimitMiddleware.js, errorMiddleware.js
│   │   ├── models/                # User, Lead, Project, Assessment, Document, Payment, Blog, FAQ, etc.
│   │   ├── routes/                # Express routers mounted under /api
│   │   ├── scripts/               # migrateFilesToGridfs.js, seedAdmin.js
│   │   ├── services/              # Business logic (razorpayService, gridfsService, documentService, executionJourneyService, leadService)
│   │   ├── utils/                 # generateToken.js, cache.js, emailService.js, logger.js, responseHandler.js
│   │   ├── validators/            # requestValidators.js (Zod schemas)
│   │   ├── app.js                 # Helmet, compression, CORS, raw webhook route, /health, /api router
│   │   └── server.js              # DB connect, optional dev Vite middleware, graceful SIGTERM/SIGINT shutdown
│   └── .env.example               # Documented server environment template
├── docs/                          # Testing & interview reference docs
├── scripts/dev.js                 # Concurrent backend + frontend runner logging actual bound ports
└── vercel.json                    # Monorepo rewrite rules
```

---

## 5. Frontend Architecture
- **Routing (`client/src/routes/AppRoutes.tsx`):** Uses `lazyWithRetry` (auto-reloads once with a 15s guard on stale chunk errors) + `<Suspense fallback={<DashboardSkeleton />}>`. Role-restricted portals (`/ca-dashboard`, `/dpr-dashboard`, `/prosync-dashboard`, `/admin-dashboard`) verify `isRoleAuthorizedForDashboard(currentUser.role, tab)` and render `PortalLoginPage` or `ForbiddenPage`.
- **State Management:** React state + `localStorage` (`inisio_active_user`, `inisio_auth_token`) synced via custom window events (`inisio_membership_updated`, `inisio_visitor_logged`).
- **API Layer (`client/src/api/apiClient.ts`):**
  - Central `request<T>()` with 12s `AbortController` timeout, `credentials: 'include'`, `Authorization: Bearer <token>`, single-flight 401 refresh (`activeRefreshPromise`), and `data.data` unwrapping.
  - `fetchAuthenticatedBlob()` for authenticated GridFS file previews/downloads.
- **Key Components:**
  - `ExecutionJourneyPanel.tsx`: Ultra-minimalistic vertical timeline with top-right `Progress` card, `STEP` badges, click-to-expand status/notes/documents, custom milestone modal, and industry switch modal.
  - `FileUpload.tsx`: Reusable client-validated uploader (`<= 10 MB`) + `DocumentActionRow` for auth-aware inline preview, `?download=1`, and delete.
  - `MembershipPlansModal.tsx` / `CaMembershipModal.tsx`: Preloads `checkout.razorpay.com/v1/checkout.js` on modal open and triggers Razorpay Checkout.

---

## 6. Backend Architecture
- **Startup (`server/src/server.js`):** Loads `.env`, validates environment via `env.js`, connects MongoDB (`maxPoolSize: 10, minPoolSize: 2, bufferCommands: false`), mounts `/api` + static `client/dist` (or Vite middleware), attaches `notFound` + `errorHandler`, and binds `0.0.0.0:PORT` with graceful `SIGTERM`/`SIGINT` shutdown.
- **Middleware Pipeline (`server/src/app.js`):**
  1. `helmet` (with Razorpay, Cloudinary, Google Fonts CSP directives) + `compression()`.
  2. `cors()` with origin allowlist + dev localhost regex (`credentials: true`).
  3. **Before `express.json()`:** `POST /api/payments/webhook` using `express.raw({ type: 'application/json' })`.
  4. `cookieParser()`, `express.json({ limit: '1mb' })`, `mongoSanitize()`, `hpp()`, `httpLogger` (Pino).
  5. `generalApiLimiter` (300 req / 15 min) on `/api` + `publicCacheHeader` (`Cache-Control: public, max-age=..., stale-while-revalidate=300`) on public catalog routes.
- **Flow:** `route` (rate limiter + auth + Zod `validateSchema`) → `controller` (HTTP params + `sendSuccess`/`sendError`) → `service` (business logic + Mongoose `.lean()` / GridFS / Razorpay) → `model`.

---

## 7. Authentication Flow
1. **Register / Login (`POST /api/auth/register`, `POST /api/auth/login`):**
   - Passwords hashed with `bcryptjs` (`BCRYPT_ROUNDS`, default `12`) in `User.pre('save')`.
   - Issues short-lived **Access JWT** (`JWT_EXPIRES_IN` default `15m` in `env.js`, containing `{ id, email, role, tokenVersion }`) + **Rotating Refresh JWT** (`JWT_REFRESH_EXPIRES_IN` default `7d`, with unique `jti`).
2. **Storage & Security Tradeoff:**
   - **Refresh token** is stored in an `HttpOnly`, `SameSite=Lax`, `Path=/api/auth` cookie (`secure: true` in production) and its HMAC-SHA256 hash is persisted on `User`.
   - **Access token** is returned in JSON and stored in `localStorage` (`inisio_auth_token` / `inisio_active_user`). *Tradeoff:* Simplifies cross-origin Bearer headers (`inisio.in` → `inisio.onrender.com`), mitigated by short 15m TTL and Helmet CSP.
3. **Refresh (`POST /api/auth/refresh`):** Verifies refresh cookie, compares hashed token, rotates refresh token, and issues a new access token (serialized on the client via `activeRefreshPromise`).
4. **Logout / Revocation (`POST /api/auth/logout`):** Clears refresh cookie and increments `User.tokenVersion` so existing access tokens are rejected immediately.

---

## 8. Integrations

### A. Razorpay Checkout & Webhooks (`razorpayService.js`, `paymentController.js`)
1. **Order Creation (`POST /api/payments/create-order`):** Resolves plan server-side via `calculatePlanPricing()`, computes base price + 18% GST in paise (`Math.round(totalPayableInr * 100)`), creates order via `razorpay.orders.create({ amount, currency: 'INR', receipt, payment_capture: 1, notes })`, and saves a `Payment` record (`status: 'created'`).
2. **Checkout Initialization (`razorpayCheckout.ts`, `MembershipPlansModal.tsx`):** Preloads `checkout.razorpay.com/v1/checkout.js` on modal open (10s timeout) and calls `new window.Razorpay(options).open()`.
3. **Signature Verification (`POST /api/payments/verify-signature`):** Computes `HMAC-SHA256(order_id|payment_id, key_secret)` and compares with `crypto.timingSafeEqual`. Calls `finalizeCapturedPaymentAndActivateMembership()` (idempotent via `status === 'captured' && invoiceNumber`), generates `INV-INISIO-YYYY-XXXXX`, and activates membership.
4. **Webhook (`POST /api/payments/webhook`):** Mounted with `express.raw({ type: 'application/json' })` before `express.json()`. Verifies `X-Razorpay-Signature` with `RAZORPAY_WEBHOOK_SECRET` and handles `payment.captured` and `payment.failed`.
5. **Test vs Live Keys:** Controlled via `RAZORPAY_KEY_ID` (`rzp_test_...` vs `rzp_live_...`) and `RAZORPAY_KEY_SECRET`. `env.js` blocks dummy keys in `NODE_ENV=production`.

### B. MongoDB GridFS (`gridfsService.js`, `uploadMiddleware.js`, `documentService.js`)
- `multer.memoryStorage()` (10 MB max, sanitized filename, extension/MIME allowlist + `%PDF-` header & `fileTypeFromBuffer` magic-byte verification).
- Streams buffer into `GridFSBucket` (`documents` bucket) and stores only `{ fileId, filename, mimeType, size, storageProvider: 'gridfs' }` on `Document`.
- Streams inline or as attachment (`?download=1`), deletes GridFS chunks on `DELETE /api/documents/:id` or when parent `Lead`/`Project` is deleted.

### C. Resend Email (`emailService.js`)
- Sends verification OTPs, password reset codes, assessment confirmations, and DPR milestone status emails using `RESEND_API_KEY` and `EMAIL_FROM`.

---

## 9. API Reference (Core Endpoints)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health`, `/api/health` | Public | Server & MongoDB health check (`200` / `503`) |
| `POST` | `/api/auth/register`, `/login`, `/admin-login` | Public (`authLimiter`) | Register / login and issue access JWT + refresh cookie |
| `POST` | `/api/auth/refresh`, `/logout` | Cookie / Optional | Rotate refresh token or revoke session |
| `GET` | `/api/auth/me` | Bearer JWT | Return authenticated user profile |
| `POST` | `/api/auth/verify-email`, `/forgot-password`, `/reset-password` | Public (`otpLimiter`) | Email OTP verification & password reset |
| `GET` | `/api/leads/journey-templates` | Optional | List configurable industry journey templates |
| `GET` / `PUT` | `/api/leads/:id/journey` | Bearer JWT | Fetch or update Execution Journey (`update_milestone`, `add_milestone`, `switch_template`) |
| `GET` / `POST` | `/api/leads`, `/api/projects` | Auth / Optional POST | List scoped records or submit new project assessment |
| `DELETE` | `/api/leads/:id`, `/api/projects/:id` | Admin JWT | Delete record & cascade-delete GridFS documents |
| `POST` | `/api/documents/upload` | Bearer JWT | Multipart upload (`leadId`, `category`, `file`) → GridFS |
| `GET` | `/api/documents/project/:leadId` | Bearer JWT | List documents for an authorized project |
| `GET` | `/api/documents/:id/download` | Bearer JWT | Stream file inline (or attachment with `?download=1`) |
| `DELETE` | `/api/documents/:id` | Bearer JWT | Delete GridFS file + `Document` metadata (owner/admin) |
| `GET` | `/api/payments/config` | Public | Return `keyId`, `isTestMode`, GST rate, and plan tiers |
| `POST` | `/api/payments/create-order` | Optional Auth | Create Razorpay order (paise) + `Payment` record |
| `POST` | `/api/payments/verify-signature` | Optional Auth | Verify HMAC SHA256 signature & activate membership |
| `POST` | `/api/payments/webhook` | Razorpay HMAC | Raw-body webhook for `payment.captured` / `payment.failed` |
| `GET` | `/api/payments/history` | Bearer JWT | User/admin payment transaction history |
| `GET` | `/api/industries`, `/api/blogs`, `/api/faqs`, `/api/testimonials`, `/api/stats` | Public (cached) | Cached public catalog endpoints |

---

## 10. Environment Variables

**Server (`server/.env`):**

| Variable | Purpose | Example (Masked) |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode | `production` |
| `PORT` | HTTP port | `5000` |
| `MONGO_URI` | MongoDB Atlas connection string | `mongodb+srv://user:***@cluster.mongodb.net/inisio_new_db` |
| `JWT_SECRET` | Access token signing secret (32+ chars in prod) | `***` |
| `JWT_REFRESH_SECRET` | Refresh token signing & HMAC hash secret | `***` |
| `JWT_EXPIRES_IN` | Access token TTL | `15m` |
| `CORS_ORIGIN` | Allowed comma-separated origins | `https://inisio.in,https://www.inisio.in,https://inisio.onrender.com` |
| `FRONTEND_URL` / `APP_URL` | Deployed frontend URL | `https://inisio.in` |
| `ADMIN_EMAIL` / `SUPER_ADMIN_EMAIL` / `CA_ADMIN` | Admin portal allowlist emails | `admin@inisio.in` |
| `RESEND_API_KEY` / `EMAIL_FROM` | Resend API key & verified sender | `re_***` / `Inisio Advisory <no-reply@inisio.in>` |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Razorpay credentials | `rzp_test_***` / `***` / `***` |
| `GRIDFS_BUCKET_NAME` / `MAX_UPLOAD_SIZE_MB` | GridFS bucket & upload limit | `documents` / `10` |
| `ALLOW_MEMORY_FALLBACK` | Allow in-memory fallback if DB down (`false` in prod) | `false` |

**Client (`client/.env`):**

| Variable | Purpose | Example |
| :--- | :--- | :--- |
| `VITE_BACKEND_URL` | Backend API origin | `https://inisio.onrender.com` |
| `VITE_ADMIN_EMAIL` / `VITE_SUPER_ADMIN_EMAIL` / `VITE_CA_ADMIN` | Portal UI display config | `admin@inisio.in` |

---

## 11. Local Setup

```bash
# 1. Install workspace dependencies (from repo root)
npm install

# 2. Configure environment files
cp server/.env.example server/.env
cp client/.env.example client/.env   # Set VITE_BACKEND_URL=http://127.0.0.1:5000 for local dev

# 3. Run both servers concurrently (logs actual bound ports)
npm run dev

# Optional: typecheck, lint & build client
npx --workspace=client tsc --noEmit
npm run lint
npm run build
```

---

## 12. Deployment
- **Frontend (Vercel — `inisio.in`):** Root `client`, Build `npm run build`, Output `dist`, env `VITE_BACKEND_URL=https://inisio.onrender.com`. `client/vercel.json` proxies `/api/*` to Render and rewrites SPA routes to `/index.html`.
- **Backend (Render — `inisio.onrender.com`):** Root `server`, Build `npm install`, Start `npm start`, Health Check `/health`, Webhook `https://inisio.onrender.com/api/payments/webhook`.

---

## 13. Security & Known Limitations
- **Security:** `bcryptjs` (12 rounds), Zod validation, `express-mongo-sanitize`, `hpp`, Helmet CSP, IP-aware rate limiting, `%PDF-` / `file-type` magic-byte upload checks, and `crypto.timingSafeEqual` for Razorpay HMAC verification.
- **Known Limitations:**
  - No automated test suite (Jest/Vitest/Supertest) configured yet.
  - Refresh cookie uses `sameSite: 'lax'`, which relies on Vercel's `/api/*` rewrite in production (direct cross-origin `inisio.in` → `onrender.com` cookie refresh would require `sameSite: 'none'`).
  - No admin Razorpay refund endpoint yet (handled via Razorpay Dashboard).
  - In-memory `cache.js` and `express-rate-limit` would need Redis for multi-instance horizontal scaling.

---

For interview Q&A, quick reference card, and step-by-step deployment checklist, see [INTERVIEW_AND_QUICK_REFERENCE.md](file:///c:/Users/Suraj/Desktop/P26/Inisio/inisio-website/docs/INTERVIEW_AND_QUICK_REFERENCE.md).
