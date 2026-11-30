# Inisio — Pre-Launch Multi-Dashboard Testing Guide

> **Pre-Launch Reminder:** Before opening the platform to live public traffic:
> 1. Run `--cleanup` (below) to remove all seeded dummy accounts and test records.
> 2. Ensure `NODE_ENV=production` is set on Render so testing fallback passwords are disabled.
> 3. Rotate any database or third-party API credentials previously shared during development.

---

## 1. Seeded Dummy Portal Accounts

All four test portal accounts below are created idempotently by `Backend/data/seedDummyWorkflow.js` with verified status (`isVerified: true`).

- **Default Dummy Password:** `InisioTest@2026` *(or custom value passed via `DUMMY_TEST_PASSWORD` env var)*
- **Production Backend API:** `https://inisio.onrender.com/api`

| Role | Dashboard | Email | Password | Seeded Visibility / Records |
| :--- | :--- | :--- | :--- | :--- |
| `user` | **User / Promoter Dashboard** (`/user-dashboard`) | `dummyuser@gmail.com` | `InisioTest@2026` | 3 Projects (`Pending Audit`, `CA Approved`, `Draft`), 3 Assessments, 3 Documents, 2 Payments (`Promoter Boost` active), 2 Introductions |
| `ca` | **CA Dashboard** (Sign In via Home / CA Portal) | `dummyca@gmail.com` | `InisioTest@2026` | 3 assigned Leads (`INISIO-DUMMY-PRJ-01`, `02`, `04` incl. CA-sourced lead) & linked `activated` `CaProfile` |
| `dpr` | **DPR Consultant Dashboard** (DPR Portal) | `dummydpr@gmail.com` | `InisioTest@2026` | 3 DPR-assigned project leads (`INISIO-DUMMY-PRJ-01`, `02`, `04`) |
| `prosync` | **ProSync Dashboard** (ProSync Portal) | `dummyprosync@gmail.com` | `InisioTest@2026` | 3 Syndication leads (`INISIO-DUMMY-PRJ-01`, `02`, `04`) & Consultations Desk entries |

---

## 2. Allowlisted Administrative Portals

Admin portals strictly validate allowlisted emails configured in `Backend/config/env.js`:

| Role | Dashboard | Allowlisted Email | Authentication Notes |
| :--- | :--- | :--- | :--- |
| `admin` | **Admin Panel** (`/admin` or `#admin`) | `pradeep.tanuku@gmail.com` | Uses your configured strong password (or `ADMIN_TEST_PASSWORD` only when `NODE_ENV !== 'production'`). |
| `superadmin` | **Super Admin View** (`/admin`) | `urbanicoapp@gmail.com` | Uses your configured strong password (or `ADMIN_TEST_PASSWORD` only when `NODE_ENV !== 'production'`). |
| `ca_admin` | **CA Admin Dashboard** (`/ca-admin`) | `caadmin@gmail.com` | Dedicated CA Network admin panel with 4 seeded `CaProfile` states (`pending`, `invited`, `claimed`, `activated`). |

---

## 3. Seeded Workflow Records (`INISIO_DUMMY_SEED_V1`)

| Collection | Seeded Records | Purpose |
| :--- | :--- | :--- |
| **Projects** | `INISIO-DUMMY-PRJ-01` (Manufacturing, ₹18.5 Cr, `Pending Audit`), `02` (Solar 5MW, ₹24 Cr, `CA Approved`), `03` (Healthcare, ₹9.8 Cr, `Draft`) | Promoter project lifecycle & tracking |
| **Assessments** | Matching `INISIO-DUMMY-PRJ-01..03` | Bankability scores (`84`, `90`, `76`), grades (`A`, `A+`, `B+`), DSCR estimates |
| **Leads** | `INISIO-DUMMY-PRJ-01..04` | Assigned across `dummyca@gmail.com`, `dummydpr@gmail.com`, and `dummyprosync@gmail.com` |
| **Documents** | 3 metadata records (`Company KYC`, `DPR`, `Financial Model`) | Linked to `dummyuser@gmail.com` projects |
| **Payments** | `order_dummy_inisio_001` (`captured`, ₹899), `002` (`created`, ₹499) | Membership & assessment pack billing history |
| **Consultations** | 2 bookings (`confirmed` & `pending`) | ProSync Consultations Desk & Admin review |
| **Contact Enquiries & Messages** | 1 `ContactEnquiry` + 1 `ContactMessage` | Admin Leads / Support queue testing |
| **Introduction Requests** | 2 requests (`dummyuser` ↔ `dummyca`, `dummyuser` ↔ `ProSync`) | Promoter-to-advisor connection workflow |
| **CA Profiles** | 4 profiles under `sourceTag: DUMMY-SEED-2026` | Covers `activated`, `claimed`, `invited`, and `pending` stages in `/ca-admin` |
| **Notifications** | 3 unread/read notifications | Bell/activity feed verification |

---

## 4. Suggested End-to-End Testing Flow

1. **Public Site Check:** Browse Home, Sectors carousel, Industries, Testimonials, Blogs, and FAQs. Run a test Project Assessment and verify scores/teaser export.
2. **User Dashboard (`/user-dashboard`):** Sign in as `dummyuser@gmail.com` → inspect the 3 seeded projects, payment receipt history, and introduction requests.
3. **CA Dashboard:** Sign in as `dummyca@gmail.com` → inspect Inisio-assigned leads, CA-sourced lead (`INISIO-DUMMY-PRJ-04`), and update review/status.
4. **DPR Consultant Dashboard:** Sign in as `dummydpr@gmail.com` → inspect `DPR Drafting` leads and generate a DPR executive summary PDF preview.
5. **ProSync Dashboard:** Sign in as `dummyprosync@gmail.com` → check `Syndication Pipeline` and update consultation status in `Consultations Desk`.
6. **CA Admin Dashboard (`/ca-admin`):** Sign in as `caadmin@gmail.com` → test visiting card cropping/OCR and review the 4 seeded CA profiles (`pending`, `invited`, `claimed`, `activated`).
7. **Admin / Super Admin (`/admin`):** Sign in with `pradeep.tanuku@gmail.com` or `urbanicoapp@gmail.com` → inspect users, leads, consultations, enquiries, payments, and role assignments across the full system.

---

## 5. Re-Seeding & Pre-Launch Cleanup Commands

Always pass `MONGO_URI` via environment variables in your terminal (never hardcode database credentials inside tracked files):

**Re-seed / Reset Dummy Data:**
```powershell
$env:MONGO_URI="<your-mongodb-atlas-uri>"
node Backend/data/seedDummyWorkflow.js --seed
```

**Remove All Dummy Accounts & Dummy Workflow Records Before Launch:**
```powershell
$env:MONGO_URI="<your-mongodb-atlas-uri>"
node Backend/data/seedDummyWorkflow.js --cleanup
```
