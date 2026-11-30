# Inisio Server — Backend Interview Guide

## 1. What the API Does
The **Inisio Server** (`server/`) is a RESTful Node.js + Express + MongoDB backend that powers user/admin/partner authentication, OTP verification & password resets, greenfield underwriting assessments, project lifecycle workflows (Promoter → CA → DPR → ProSync → Bank Syndication), Razorpay billing/webhooks, secure KYC/DPR document uploads, CA onboarding/claim links, and public content endpoints.

---

## 2. Main API Endpoints
All routes are mounted under `/api` in `src/routes/index.js`:
- `GET /health` & `GET /api/health`: Server & MongoDB connection readiness check.
- `/api/auth/*`: Registration, email OTP verification, login, refresh token rotation, logout, forgot/reset password, and strict Gmail-allowlisted `/admin-login`.
- `/api/users/*`: Admin user listing with aggregated project counts, role/status updates, and deletion.
- `/api/assessments/*`: Assessment quota eligibility check, financial scoring engine, and saved underwriting reports.
- `/api/projects/*` & `/api/leads/*`: Role-scoped CRUD and CA/DPR/ProSync assignment & audit status updates.
- `/api/documents/*`: Authenticated multipart uploads (local disk or S3), MIME/magic-byte verification, and authorized downloads.
- `/api/payments/*`: Razorpay order creation, HMAC signature verification, billing history, and raw-body webhook handler.
- `/api/ca-admin/*`: Visiting card OCR/onboarding directory, claim invitations, CA activation, nearest consultant discovery, and metrics.
- `/api/industries`, `/api/services`, `/api/testimonials`, `/api/blogs`, `/api/faqs`, `/api/stats`, `/api/consultations`, `/api/contact`, `/api/notifications`, `/api/visitors`: Public catalog, enquiry, and notification endpoints.

---

## 3. Libraries Used & Why
| Library | Why It Is Used |
| :--- | :--- |
| `express` | Core HTTP server and modular router architecture. |
| `mongoose` | MongoDB ODM schemas, compound indexes, and `.lean()` queries. |
| `jsonwebtoken` & `cookie-parser` | Short-lived JWT access tokens + HTTP-only refresh token cookie rotation. |
| `bcryptjs` | Salted password hashing (`>= 12` rounds). |
| `zod` & `validator` | Strict request payload schema validation and NoSQL key stripping. |
| `helmet`, `cors`, `hpp`, `express-mongo-sanitize`, `express-rate-limit` | Security headers (CSP), strict CORS allowlisting, HPP/NoSQL injection protection, and brute-force rate limiting. |
| `compression` | Gzip/Brotli HTTP response compression. |
| `multer` & `file-type` | Safe multipart uploads with true file-header magic-byte verification. |
| `@aws-sdk/client-s3` | Optional S3-compatible object storage adapter for KYC/DPR files. |
| `razorpay` | Order creation and payment verification with server-side webhook HMAC checks. |
| `resend` | Transactional OTP verification, password reset, and CA claim invitation emails. |
| `libphonenumber-js` | E.164 / Indian mobile number validation and formatting. |
| `tesseract.js` | Server OCR fallback for visiting card extraction. |
| `pino` & `pino-http` | Structured JSON request and application logging. |
| `dotenv` | Environment variable loading across local and production deployments. |

---

## 4. Request Flow
Every endpoint follows a strict layered pipeline:
1. **Route (`src/routes/*.js`)**: Defines path, rate limiters, `protect`/`authorize` middlewares, and Zod validation.
2. **Validator (`src/validators/requestValidators.js`)**: Strips unsafe `$`/prototype keys and validates `req.body`.
3. **Controller (`src/controllers/*.js`)**: Parses request inputs (`req.body`, `req.params`, `req.user`) and formats standard JSON via `responseHandler.js` — **zero direct database queries**.
4. **Service (`src/services/*.js`)**: Runs business rules, quota checks, scoring, and database operations.
5. **Model (`src/models/*.js`)**: Enforces Mongoose schemas, enums, and indexes in MongoDB.

---

## 5. Where Auth & Error Handling Happen
- **Authentication & RBAC (`src/middlewares/authMiddleware.js`)**: `protect` verifies Bearer JWTs + `tokenVersion` against MongoDB; `authorize(...roles)` restricts portal access by role (`user`, `ca`, `dpr`, `prosync`, `ca_admin`, `admin`, `superadmin`).
- **Validation (`src/validators/requestValidators.js`)**: Centralized `validateSchema(schema)` factory catches malformed requests before controllers run.
- **Error Handling (`src/middlewares/errorMiddleware.js`)**: `notFound` catches unmatched routes and `errorHandler` formats Mongoose, JWT, validation, and runtime errors cleanly without leaking stack traces in production.

---

## 6. Likely Interview Questions & Short Answers
1. **Why do you separate `app.js` from `server.js`?**
   `app.js` configures Express routes and middleware cleanly so it can be imported for testing without binding a live TCP port, while `server.js` connects to MongoDB and starts listening.
2. **Why should controllers call services instead of querying Mongoose directly?**
   Keeping controllers focused solely on HTTP request/response handling makes business logic reusable, easier to test, and cleaner to maintain as endpoints grow.
3. **How do you secure file uploads against spoofed extensions?**
   `uploadMiddleware.js` validates MIME/extensions, enforces size limits, and inspects true binary file signatures with `file-type` before saving outside public web roots.
4. **How is Razorpay payment verification protected from tampering?**
   The `/api/payments/webhook` endpoint is mounted before `express.json()` using `express.raw()` so HMAC-SHA256 signatures are verified against exact raw request bytes using timing-safe comparison.
5. **How do you prevent brute-force login or OTP abuse?**
   `rateLimitMiddleware.js` applies strict per-IP/route sliding windows on auth, OTP, contact, and general `/api` routes alongside capped OTP verification attempts in `User.js`.

---

## 7. How to Run It
```bash
# From server/ (or npm run dev:server from root)
cp .env.example .env   # Fill MONGO_URI, JWT_SECRET, etc.
npm run dev
# Runs API server on http://localhost:5000 (Health check: http://localhost:5000/health)
```
