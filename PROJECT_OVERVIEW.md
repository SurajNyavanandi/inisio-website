# Project Overview — Inisio Capital Advisory Platform

## 1. Project Name & Purpose
**Inisio** is a greenfield project feasibility assessment, financial structuring, and professional advisory platform built for Indian entrepreneurs and MSMEs planning capital-intensive projects. It lets promoters estimate Debt Service Coverage Ratio (DSCR), debt-to-equity balance, and bankability readiness, export editable project teasers (PDF/DOCX), and collaborate across role-based workflows with CAs, DPR consultants, and banking advisory teams.

---

## 2. Project Type & Why
- **Type:** **DYNAMIC** (React + TypeScript + Vite client connected to an Express + MongoDB REST API).
- **Why:** Inisio handles multi-role authentication (`user`, `ca`, `dpr`, `prosync`, `ca_admin`, `admin`, `superadmin`), persistent project appraisals, private document uploads, consultation bookings, Razorpay billing, and dynamic benchmark catalogs stored in MongoDB.

---

## 3. Full Tech Stack

### Frontend (`client/`)
- `react` / `react-dom`: Component UI rendering and state management.
- `react-router-dom`: Declarative multi-page & role-dashboard routing.
- `typescript` & `vite`: Fast bundling, HMR, and strict compile-time type safety.
- `tailwindcss`: Responsive utility-first styling.
- `motion`: Accessible smooth animations and infinite sector marquee.
- `lucide-react` & `@radix-ui/*`: Crisp iconography and accessible modals/selects/toasts.
- `jspdf`, `docx`, `file-saver`: In-browser generation of PDF appraisals and editable DOCX teasers.
- `tesseract.js` & `jsqr`: Client-side visiting card OCR and QR scanning for CA onboarding.

### Backend (`server/`)
- `express`: REST API server, routing, and static asset serving.
- `mongoose`: MongoDB data modeling, schema validation, and indexed queries.
- `bcryptjs`, `jsonwebtoken`, `cookie-parser`: Password hashing and JWT + refresh token session rotation.
- `zod`, `validator`, `libphonenumber-js`: Request validation, sanitization, and Indian phone verification.
- `helmet`, `cors`, `hpp`, `express-mongo-sanitize`, `express-rate-limit`, `compression`: Security hardening, rate limiting, and response compression.
- `multer`, `file-type`, `@aws-sdk/client-s3`: Magic-byte-checked private uploads to S3 or local disk.
- `razorpay` & `resend`: Payment order/webhook processing and transactional emails.
- `pino` & `pino-http`: Structured production logging.

---

## 4. Where Data Is Stored
- **Primary Database:** MongoDB Atlas (`inisio_new_db`) storing users, projects, assessments, leads, documents metadata, CA profiles, payments, consultations, notifications, blogs, FAQs, and industry benchmarks.
- **Media Assets:** Optimized website imagery hosted on Cloudinary (`Inisio26` folder) and served via `f_auto,q_auto` CDN URLs.
- **Uploaded Documents:** Stored privately in S3-compatible object storage (when configured) or `server/storage/private` (never exposed directly over public URLs).

---

## 5. Folder Structure
```text
inisio-website/
├── client/                  # React + TypeScript + Vite frontend
│   ├── public/              # Static favicon, SEO files, backup images
│   └── src/
│       ├── api/             # HTTP client & OTP API helpers
│       ├── assets/          # Global CSS & styles
│       ├── components/
│       │   ├── common/      # Shared UI primitives, modals, error boundary, SEOHead
│       │   ├── layout/      # Navbar, Footer, DashboardLayout
│       │   └── sections/    # Home landing sections (Hero, Industries, FAQ, etc.)
│       ├── constants/       # Route paths, role guards, admin access constants
│       ├── context/         # Reserved for React Context providers (.gitkeep)
│       ├── data/            # Reserved for static fixtures (.gitkeep)
│       ├── hooks/           # Reserved for custom React hooks (.gitkeep)
│       ├── pages/           # Route-level pages & role dashboards
│       ├── routes/          # React Router setup (AppRoutes.tsx)
│       └── utils/           # Scoring, PDF/DOCX export, OCR, validation helpers
├── server/                  # Node.js + Express + MongoDB backend
│   └── src/
│       ├── config/          # DB connection, env schema validation, Razorpay client
│       ├── controllers/     # HTTP request/response layer
│       ├── data/            # Default public seeders & workflow dummy seeder
│       ├── middlewares/     # Auth/RBAC, rate limits, file uploads, error handling
│       ├── models/          # Mongoose schemas & indexes
│       ├── routes/          # Modular /api/* endpoints
│       ├── scripts/         # Administrative CLI scripts
│       ├── services/        # Business logic & database queries
│       ├── templates/       # Email HTML templates
│       ├── utils/           # Storage, JWT, logger, email, WhatsApp, scorer helpers
│       └── validators/      # Zod request validation schemas
├── docs/                    # Extra documentation & testing guides
├── README.md                # Client-server connection & quickstart guide
└── PROJECT_OVERVIEW.md      # Beginner-friendly architecture & deployment overview
```

---

## 6. Setup & Deployment Options
- **Local Development:** Run `npm install` then `npm run dev` (starts `server/src/server.js` on `:5000` and `client/` Vite dev server on `:5173`).
- **Deployment:**
  - **Client (`client/`):** Deploy to **Vercel** (set Vercel Root Directory to `client`; `vercel.json` handles SPA rewrites and `/api` proxy).
  - **Server (`server/`):** Deploy to **Render** (set Render Root Directory to `server`, Build Command `npm install`, Start Command `npm start`, and configure production env vars from `server/.env.example`).
