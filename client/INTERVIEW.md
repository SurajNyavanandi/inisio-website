# Inisio Client — Frontend Interview Guide

## 1. What the App Does
The **Inisio Client** (`client/`) is a React + TypeScript + Vite single-page application for India-focused greenfield project financial assessment, project teaser generation, and advisor matchmaking. Promoters can evaluate project cost, debt-to-equity, DSCR, and indicative bankability scores, download editable project teasers, manage documents, and collaborate with independent Chartered Accountants (CAs), DPR/TEV consultants, and banking advisory teams across dedicated role-based dashboards.

---

## 2. Libraries Used & Why
| Library | Why It Is Used |
| :--- | :--- |
| `react` & `react-dom` | Core UI component library and DOM rendering engine. |
| `react-router-dom` | Declarative client-side URL routing (`/assessment`, `/dashboard`, `/ca-dashboard`, `/blogs/:slug`, etc.). |
| `lucide-react` | Clean, lightweight vector icons across landing sections and dashboards. |
| `motion` | Smooth hero transitions, reveal animations, and marquee motion with reduced-motion support. |
| `@radix-ui/react-accordion`, `react-checkbox`, `react-dialog`, `react-select`, `react-toast` | Accessible, keyboard-friendly headless UI primitives (modals, dropdowns, toasts, FAQs). |
| `clsx` & `tailwind-merge` | Clean conditional Tailwind CSS class merging via `utils/cn.ts`. |
| `tailwindcss` (`@tailwindcss/vite`) | Utility-first styling system compiled cleanly by Vite. |
| `jspdf` | Client-side generation of bankability appraisal & DPR summary PDF previews/downloads. |
| `docx` & `file-saver` | Client-side generation and download of editable `.docx` preliminary project teasers. |
| `tesseract.js` & `jsqr` | In-browser visiting card OCR text extraction and QR decoding inside CA Admin onboarding. |

---

## 3. Folder Structure Explained
- `public/`: Static assets served directly (`favicon.svg`, `robots.txt`, `sitemap.xml`).
- `src/api/`: HTTP request client (`apiClient.ts`) with JWT/refresh token handling and OTP API helpers (`otpService.ts`).
- `src/assets/`: Global Tailwind stylesheet (`index.css`) and marquee/grid CSS utilities.
- `src/components/common/`: Reusable shared widgets, modals (`AuthModal`, `ConsultationModal`, `MembershipPlansModal`), error boundary, SEO head, visiting card cropper, and accessible `ui/` primitives.
- `src/components/layout/`: Persistent shell layout (`Navbar`, `Footer`, `DashboardLayout`, `DashboardPrimitives`).
- `src/components/sections/`: Landing-page sections (`Hero`, `HowItWorks`, `WhyChooseInisio`, `IndustriesSection`, `Testimonials`, `FAQSection`, `ContactSection`, `MembershipSection`, `LatestBlogs`, `FinalCTA`).
- `src/pages/`: Top-level route views and role dashboards (`HomePage`, `ProjectAssessmentPage`, `BlogsPage`, `PortalLoginPage`, `UserDashboardPage`, `CaDashboardPage`, `CaAdminDashboardPage`, `DprDashboardPage`, `ProsyncDashboardPage`, `AdminDashboardPage`).
- `src/routes/`: Central `AppRoutes.tsx` mapping every URL path and enforcing role checks.
- `src/constants/`: Fixed route maps, role helpers (`routes.ts`), and admin access allowlist display config (`adminAccess.ts`).
- `src/utils/`: Focused helpers for financial/DSCR calculations, underwriting scoring, PDF/DOCX export, client-side OCR, validation, and privacy masking.
- `src/context/`, `src/hooks/`, `src/data/`: Master slots kept ready with `.gitkeep` for React Context providers, custom hooks, and local static fixtures.

---

## 4. How Routing & Data Display Work
1. `src/main.tsx` wraps `<App />` inside `<BrowserRouter>` and `<ToastProvider>`.
2. `src/routes/AppRoutes.tsx` maps public routes (`/`, `/assessment`, `/blogs/:slug`, `/industries`, `/pricing`, `/contact`) and role dashboards (`/dashboard`, `/ca-dashboard`, `/dpr-dashboard`, `/prosync-dashboard`, `/ca-admin`, `/admin-dashboard`) using `React.lazy` code-splitting.
3. Protected dashboards check `isRoleAuthorizedForDashboard(user.role, tab)` from `src/constants/routes.ts` and render `PortalLoginPage` or `ForbiddenPage` if unauthorized.
4. Components fetch live MongoDB-backed data via `src/api/apiClient.ts`, attaching JWT `Authorization` headers automatically and transparently refreshing expired access tokens via `/api/auth/refresh`.

---

## 5. Likely Interview Questions & Short Answers
1. **Why did you split `AppRoutes.tsx` and `pages/` instead of keeping everything in `App.tsx`?**
   So each route and dashboard loads lazily on demand (`React.lazy`), keeping initial bundle size fast and routing logic isolated from modal/layout state.
2. **How do you prevent oversized bundles from PDF, DOCX, and OCR libraries?**
   Heavy generators (`pdfGenerator.ts`, `docxGenerator.ts`, `cardOcrScanner.ts`) are dynamically imported only when triggered, and Vite `manualChunks` splits vendor bundles for long-term browser caching.
3. **How does the client know which backend URL to call in development vs production?**
   `getApiBaseUrl()` in `src/api/apiClient.ts` uses Vite proxy `/api` or local `VITE_BACKEND_URL` during development, and automatically rejects localhost URLs in production builds to target the deployed backend (`https://inisio.onrender.com/api`).
4. **How does visiting card cropping + OCR work without server upload costs?**
   `VisitingCardCropper.tsx` crops/rotates on an HTML5 `<canvas>`, then `cardOcrScanner.ts` enhances contrast, reads QR codes via `jsqr`, and runs client-side `tesseract.js` OCR to pre-fill CA details.
5. **How are different user roles restricted on the frontend?**
   `AppRoutes.tsx` checks the authenticated user's role against `isRoleAuthorizedForDashboard`, while the Express backend enforces authoritative JWT + role checks on every API call.

---

## 6. How to Run It
```bash
# From repository root
npm install
npm run dev:client
# Runs Vite dev server on http://localhost:5173 (proxies /api -> http://127.0.0.1:5000)
```
