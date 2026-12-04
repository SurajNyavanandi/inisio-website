# Inisio — Interview Preparation, Quick Reference & Deployment Guide

## Part 1: 15 Likely Interview Questions & Model Answers

1. **Why did you store uploaded files in MongoDB GridFS instead of local disk or S3?**
   - Render's container filesystem is ephemeral across deploys. GridFS (`GridFSBucket` on `mongoose.connection.db`) keeps binary chunks (`documents.chunks`) and metadata (`documents.files`) inside the existing MongoDB Atlas cluster with zero extra cloud credentials or billing.
2. **How do you prevent malicious files disguised with a `.pdf` or `.png` extension?**
   - Multer uses `memoryStorage()` with a 10 MB limit and extension/MIME allowlist, then `verifyFileContent` checks the `%PDF-` header for PDFs and inspects actual binary magic bytes with `fileTypeFromBuffer` before writing to GridFS.
3. **Why does `GET /api/documents/:id/download` use `fetchAuthenticatedBlob()` on the frontend instead of a plain `<a href>`?**
   - The API authenticates via `Authorization: Bearer <token>`. A plain `<a href>` or `window.open()` cannot attach the `Authorization` header, so the client fetches the stream as a `Blob` with the JWT and creates a temporary `URL.createObjectURL` link.
4. **How does your JWT refresh flow prevent race conditions when multiple API calls get `401` simultaneously?**
   - `apiClient.ts` uses a module-level `activeRefreshPromise` lock. Concurrent `401` responses await the same `/api/auth/refresh` promise instead of firing multiple rotation requests.
5. **How do you immediately revoke a compromised user session if JWTs are stateless?**
   - `User` has a `tokenVersion` counter embedded in both access and refresh tokens. Logout or password reset increments `tokenVersion`, and `authenticateUser` rejects any token whose `tokenVersion` doesn't match the database.
6. **Why is `express.raw({ type: 'application/json' })` mounted before `express.json()` for `/api/payments/webhook`?**
   - Razorpay signs the exact raw HTTP request bytes with HMAC SHA256. Parsing and re-stringifying with `express.json()` first can alter formatting and break `X-Razorpay-Signature` verification.
7. **How do you prevent double-activating a membership if both `verify-signature` and Razorpay's `payment.captured` webhook arrive?**
   - Both call `finalizeCapturedPaymentAndActivateMembership()`, which checks `existingRecord.status === 'captured' && Boolean(existingRecord.invoiceNumber)` before activating membership or generating an invoice.
8. **Why does `createOrder` ignore the client-submitted `amount` for memberships?**
   - To prevent price tampering. For `itemType === 'membership'`, `razorpayService.js` resolves the plan server-side via `calculatePlanPricing()` and computes base price, 18% GST, and paise (`* 100`) on the backend.
9. **How does the Execution Journey work across different industries without hardcoding?**
   - `executionJourneyTemplates.js` defines configurable 7-stage templates keyed by industry, project type, and nature (`Greenfield`/`Expansion`). `executionJourneyService.js` hydrates and persists the milestone array on the project and recalculates `progressPct` while excluding `Not Applicable` steps.
10. **What happens if a promoter switches industries mid-project?**
    - `mergeJourneyTemplate()` requires explicit `confirmChange: true`, preserves already-completed milestones and uploaded documents, adds new template steps, and logs template version history.
11. **How did you optimize initial page load on the frontend?**
    - Route-level `lazyWithRetry`, below-the-fold section lazy loading in `HomePage.tsx`, `manualChunks` in `vite.config.ts` isolating `jspdf`/`docx` (`vendor-docs`) and `tesseract.js` (`vendor-ocr`), and on-demand loading of `checkout.razorpay.com/v1/checkout.js`.
12. **How did you optimize MongoDB query performance?**
    - Added targeted indexes on `Payment`, `Lead`, and `Project` (`orderId`, `userEmail`, `userId`, `status`, `industry`, `createdAt`), used `.lean()` on read-only queries, and added a 5-minute in-memory TTL cache + `Cache-Control` headers on public catalog endpoints.
13. **How do you handle `trust proxy` and rate limiting behind Render/Vercel?**
    - `app.set('trust proxy', 1)` is enabled, and `rateLimitMiddleware.js` normalizes `req.ip` and RFC 7239 `Forwarded` headers with IPv6 subnet masking (`ipKeyGenerator(clientIp, 56)`).
14. **How do you prevent accidental deployment with placeholder secrets?**
    - `env.js` runs `validateEnv()` on startup: in `NODE_ENV=production`, it throws and exits if `MONGO_URI` is invalid or if `JWT_SECRET`, `RAZORPAY_*`, or `RESEND_API_KEY` are missing or contain `dummy`/`placeholder`.
15. **What happens if MongoDB is temporarily unreachable during a request?**
    - `mongoose.set('bufferCommands', false)` ensures queries fail fast instead of hanging for 10s, and `connectDB()` throttles reconnect attempts with a 10s cooldown.

---

## Part 2: Tradeoffs, Scenarios & Pitches

- **Hardest Technical Decision:** Using MongoDB GridFS + embedded `executionJourney` subdocuments instead of S3 + normalized milestone tables. It keeps all data and binary chunks in one database with atomic project reads and zero extra storage credentials, at the cost of Atlas storage quota and no edge CDN caching for files.
- **Duplicate payment:** Idempotent `finalizeCapturedPaymentAndActivateMembership()` checks `status === 'captured' && invoiceNumber`.
- **Failed webhook:** Client calls `POST /api/payments/verify-signature` immediately in `handler()`, while Razorpay retries webhooks automatically.
- **Leaked token:** 15m access token TTL + `tokenVersion` bump on logout/password reset revokes tokens immediately.
- **Scaling to 10x traffic:** Move `cache.js` and `express-rate-limit` store to Redis, offload PDF/OCR/email to a worker queue, and front large downloads with a CDN/S3 if GridFS bandwidth grows.
- **60-Second Pitch:** *"Inisio is a full-stack MERN + TypeScript platform that helps Indian industrial promoters assess project bankability and execute projects from planning to commercial launch. Promoters complete a financial assessment to generate an industry-specific Execution Journey, upload KYC and DPR documents directly into MongoDB GridFS with magic-byte validation, and unlock CA/DPR advisor introductions via Razorpay with GST invoicing and idempotent webhook verification. The app is production-hardened with rotating HttpOnly refresh tokens, `tokenVersion` revocation, Zod validation, and code-split Vite bundles, deployed on Vercel and Render."*

---

## Part 3: Quick Reference Card

- **Stack:** React 19 + Vite + TypeScript + Tailwind v4 | Node.js + Express + MongoDB Atlas (Mongoose + GridFS) | Razorpay + Resend | Vercel (`inisio.in`) + Render (`inisio.onrender.com`)
- **Auth (5 bullets):** `bcryptjs` (12 rounds) → 15m access JWT + 7d `HttpOnly` refresh cookie → `activeRefreshPromise` single-flight refresh → `tokenVersion` check in `authenticateUser` → logout/reset bumps `tokenVersion`.
- **Razorpay (5 bullets):** Server computes plan + 18% GST in paise → client preloads `checkout.js` and calls `rzp.open()` → `verify-signature` checks `HMAC-SHA256(order_id|payment_id)` with `timingSafeEqual` → raw-body `/webhook` handles `payment.captured`/`failed` → shared idempotent finalizer activates membership.
- **Deploy Commands:** Client `npm run build` (`client/dist`) | Server `npm start` (`node src/server.js`) | Local `npm run dev`

---

## Part 4: Deployment Quick Steps

1. **Vercel (`inisio.in`):** Root `client` → Build `npm run build` → Output `dist` → set `VITE_BACKEND_URL=https://inisio.onrender.com`, `VITE_ADMIN_EMAIL`, `VITE_SUPER_ADMIN_EMAIL`, `VITE_CA_ADMIN` → attach `inisio.in`.
2. **Render (`inisio.onrender.com`):** Root `server` → Build `npm install` → Start `npm start` → Health Check `/health` → set `NODE_ENV=production`, `ALLOW_MEMORY_FALLBACK=false`, strong 32+ char `JWT_SECRET`/`JWT_REFRESH_SECRET` (no `dummy`), `CORS_ORIGIN=https://inisio.in,https://www.inisio.in,https://inisio.onrender.com`, `FRONTEND_URL=https://inisio.in`, `APP_URL=https://inisio.in`, MongoDB, Resend, Razorpay, and GridFS env vars.
3. **Connect & Test:** Add `https://inisio.onrender.com/api/payments/webhook` in Razorpay Dashboard, set `RAZORPAY_WEBHOOK_SECRET` on Render, then sign in on `https://inisio.in` and run a test checkout in **Membership Plans**.
