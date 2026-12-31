# Rent Management System (Rent Khata)

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-blue?style=for-the-badge&logo=react)](https://reactjs.org/)
[![Express](https://img.shields.io/badge/Express-5-lightgrey?style=for-the-badge&logo=express)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38B2AC?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com/)

A full-stack **MERN** rent management application built with **MongoDB, Express.js, React.js (Next.js App Router), and Node.js** for landlords/property owners and tenants.

---

## 1. Project Name & Problem Statement

**Rent Khata** solves a practical everyday problem for independent landlords and small property managers: tracking properties, units, tenant leases, monthly rent due dates, partial payments, late fees, and payment receipts across spreadsheets and chat messages is error-prone and hard to audit.

Rent Khata provides a single role-based web application where:
- **Property owners** manage properties, units, lease agreements, photos, tenant invitations, rent billing, payments, overdue tracking, and PDF receipts.
- **Tenants** receive and respond to unit invitations, inspect their active lease agreements and rent history, and download verified PDF receipts.

---

## 2. Features & Core User Workflows

### Owner Workflows
- **Property & Unit Management**: Create, edit, and delete properties (with required addresses, optional lease agreements, and multi-image uploads via Multer) and nested units with configurable rent amount, due day, late fee percentage, and grace period. Case-insensitive duplicate unit names within the same property are rejected.
- **Tenant Onboarding via Invites**: View unoccupied units, send invitations with deposit, move-in date (`YYYY-MM-DD`), and an optional message, or cancel pending invites. The tenant directory lists active, past, and invited tenants.
- **Automated Rent Billing & Partial Payments**: Active tenancies receive monthly rent schedules based on their move-in anniversary cycle. Owners can log full or partial payments (cash, bank transfer, UPI, card, cheque, other) with transaction IDs; overpayment and double payment of settled schedules are rejected.
- **Analytics & Filtering Dashboard**: Real-time totals for rent, collected, pending, and occupancy; per-property overview table; searchable, filterable, and sortable tenant/unit payment accordion with progress bars and status badges (`upcoming`, `pending`, `partial`, `overdue`, `paid`).
- **Cascade Deletion**: Removing a property, unit, or account cleans up dependent documents (units, tenancies, schedules, payments, invites, and image records).

### Tenant Workflows
- **Invitation Management**: Review incoming invitations showing property, owner, rent, deposit, move-in date, and message, then accept (atomically creating an active tenancy) or decline.
- **Lease & Rent History Portal**: View grouped active leases (supporting property-level default agreements and unit-level overrides), summary totals, payment status badges, and download individual PDF receipts.

### Automation, Receipts & Security
- **Scheduled Jobs (`node-cron`)**: Daily midnight job applies one-time percentage late fees after grace periods expire and sends optional email notices; daily 9 AM job sends upcoming rent reminders 2 days before due dates (timezone configured via `SCHEDULER_TIMEZONE`, default `Asia/Kolkata`).
- **PDF Payment Receipts**: Generates downloadable `INR` PDF receipts on demand via PDFKit with strict owner/tenant ownership checks.
- **Authentication & Authorization**: bcrypt password hashing, JWT tokens stored in `HttpOnly`, `SameSite=Lax` cookies (never exposed to client JavaScript via Next.js BFF routes), role-based access control (`owner` vs `tenant`), and resource ownership verification across APIs.
- **Validation, Hardening & Error Handling**: Zod v4 request schemas, centralized Express error handling (Zod, Multer, malformed JSON, Mongoose `CastError`/`ValidationError`, duplicate keys `11000`, JWT errors), JSON 404 responses, Helmet security headers, strict CORS origin check, and route-specific rate limiters.

### Core User Workflow Diagram

```mermaid
flowchart LR
    A["Owner registers & logs in"] --> B["Adds Property & Units"]
    B --> C["Sends Invite to Tenant Email"]
    C --> D["Tenant registers & logs in"]
    D --> E{"Accepts Invite?"}
    E -->|Yes| F["Active Tenancy Created"]
    E -->|No| G["Invite Marked Declined"]
    F --> H["Rent Schedule Generated"]
    H --> I["Cron Reminders & Late Fees"]
    H --> J["Owner Logs Full / Partial Payment"]
    J --> K["PDF Receipt Available to Owner & Tenant"]
```

---

## 3. Technologies Used

| Layer | Technology | Key Packages |
| :--- | :--- | :--- |
| **MongoDB** | MongoDB (Local or Atlas) | `mongoose` 9 (schemas, indexes, optional transactions) |
| **Express.js** | Express 5 REST API | `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `multer`, `zod` 4 |
| **React.js** | React 19 (Next.js 16 App Router) | TypeScript 5, Tailwind CSS 4, `swr`, `axios` |
| **Node.js** | Node.js 18+ (tested on Node 24) | `bcrypt`, `jsonwebtoken`, `node-cron`, `pdfkit`, `@sendgrid/mail`, `node-cache`, `node:test` |

---

## 4. Application Architecture

The frontend uses a **Backend-for-Frontend (BFF) proxy** inside Next.js App Router (`/api/auth/*` and `/api/proxy/[...path]`) so JWTs live exclusively in `HttpOnly` cookies on the server side while still authorizing every request to the Express API. The backend follows a modular domain architecture (`modules/<domain>/{routes,validation,controller,service}.js`).

```mermaid
flowchart TD
    Browser["Browser (React 19 UI)"] --> NextBFF["Next.js 16 App Router & BFF Proxy\n/api/auth/*  |  /api/proxy/*"]
    NextBFF -->|"Bearer JWT + Cookies"| ExpressAPI["Express 5 REST API\nHelmet · CORS · Rate Limit · Protect · Zod"]
    ExpressAPI --> Modules["Domain Modules\nauth · property · unit · tenancy\ninvite · rent · dashboard · receipt"]
    Modules --> MongoDB[("MongoDB via Mongoose 9\nusers · properties · property_images\nunits · tenancies · invites\nrent_schedules · payments")]
    ExpressAPI --> Uploads["Local / Persistent Disk\nserver/uploads/properties"]
    Cron["node-cron Scheduler\n(late fees & reminders)"] --> Modules
    Cron --> SendGrid["SendGrid Email Service\n(optional)"]
```

### Repository Structure

```text
rent-management-system/
├── client/                         # React 19 / Next.js 16 frontend
│   └── app/
│       ├── api/
│       │   ├── auth/               # Cookie-based login, register, logout, session routes
│       │   ├── db-test/            # Backend DB connectivity check proxy
│       │   └── proxy/[...path]/    # SSRF- & traversal-hardened proxy to Express API
│       ├── components/             # AuthView, HeaderNav, OwnerDashboardView, TenantDashboardView, modals, UI primitives
│       ├── lib/                    # auth helpers, SWR fetcher, date/money formatters
│       ├── tenant-directory/       # Dedicated tenant directory route
│       ├── types/                  # Shared TypeScript definitions
│       ├── globals.css
│       ├── layout.tsx
│       └── page.tsx
├── server/                         # Node.js + Express 5 backend
│   ├── src/
│   │   ├── config/db.js            # Mongoose connection + optional replica-set transactions
│   │   ├── middleware/             # auth, validate (Zod), rateLimiter, errorHandler
│   │   ├── models/                 # User, Property, PropertyImage, Unit, Tenancy, Invite, RentSchedule, Payment
│   │   ├── modules/                # auth, dashboard, invite, property, receipt, rent, tenancy, unit
│   │   ├── routes/test.route.js    # /db-test ping endpoint
│   │   ├── utils/                  # cache, cascade delete, date (TZ-safe), email, jwt, mongo helpers
│   │   ├── index.js                # Express app setup, startup checks, JSON 404 & error handler
│   │   ├── scheduler.js            # Daily late-fee and reminder cron jobs
│   │   └── seed.js                 # Sample database seeding script
│   └── tests/                      # Automated node:test suite (validations, helpers, middleware, API)
├── assets/
│   └── dashboard-mockup.png        # Conceptual dashboard mockup
├── scripts/dev.cjs                 # Concurrent client + server dev runner
├── render.yaml                     # Optional Render Blueprint deployment config
└── package.json                    # Root convenience scripts (dev, build, lint, test)
```

### API Overview

| Domain | Endpoints | Auth / Role |
| :--- | :--- | :--- |
| **Health** | `GET /`, `GET /db-test` | Public |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `DELETE /api/auth/me` | Public (register/login/logout), Protected (`me`) |
| **Properties** | `GET/POST /api/properties`, `PUT/DELETE /api/properties/:id`, `PUT /api/properties/:id/lease-agreement`, `POST /api/properties/:id/images`, `GET /api/properties/images/:filename`, `DELETE /api/properties/images/:imageId` | Owner (image file read is public by filename) |
| **Units** | `POST /api/units/:propertyId`, `GET /api/units/property/:propertyId`, `GET /api/units/:unitId/details`, `PUT/DELETE /api/units/:unitId`, `PUT /api/units/:unitId/lease-agreement` | Owner |
| **Tenancies** | `GET /api/tenancies`, `POST /api/tenancies`, `DELETE /api/tenancies/:id` | Owner |
| **Invites** | `POST /api/invites`, `GET /api/invites/sent`, `GET /api/invites/available-units`, `DELETE /api/invites/:id`, `GET /api/invites/received`, `POST /api/invites/:id/accept`, `POST /api/invites/:id/decline` | Owner (send/sent/available/cancel), Tenant (received/accept/decline) |
| **Rent & Payments** | `POST /api/rent/generate`, `POST /api/rent/pay/:id` | Owner (ownership verified) |
| **Dashboards** | `GET /api/dashboard/owner`, `GET /api/dashboard/tenant` | Owner / Tenant |
| **Receipts** | `GET /api/receipts/:id` (PDF download) | Owner or Tenant (ownership verified) |

---

## 5. Setup & Installation Instructions

### Prerequisites
- **Node.js** v18 or higher
- **MongoDB** (local MongoDB 6+ instance or a MongoDB Atlas cluster with your IP whitelisted)
- **SendGrid API key** (optional; when unset, emails are skipped and logged safely to stdout)

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/Priyanshu-1190/rent-management-system.git
cd rent-management-system

# 2. Install dependencies for root, client, and server
npm install
npm --prefix client install
npm --prefix server install
```

### Environment Configuration

Copy each `.env.example` file and update values for your environment (never commit real `.env` files):

**`server/.env`** (from `server/.env.example`):
```env
MONGODB_URI=mongodb://localhost:27017/rent_management
PORT=5000
JWT_SECRET=replace_with_a_strong_random_secret
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:3000
SENDGRID_API_KEY=
SENDGRID_FROM_EMAIL=
SCHEDULER_TIMEZONE=Asia/Kolkata
```

**`client/.env`** (from `client/.env.example`):
```env
BACKEND_URL=http://localhost:5000
```

### Optional: Seed Sample Data

With MongoDB running and `server/.env` configured:
```bash
node server/src/seed.js
```
Seeded demo accounts (password for all: `Password123`):
- Owner: `owner@example.com`
- Tenants: `alice@example.com`, `bob@example.com`, `charlie@example.com`, `diana@example.com`

---

## 6. Running & Testing the Application

### Development
```bash
# Start Express API (:5000) and Next.js client (:3000) together
npm run dev
```
Or run them individually:
```bash
npm run server
npm run client
```

### Automated Tests, Linting & Production Build
```bash
# Run backend unit & API integration tests (Node built-in test runner)
npm test

# Run frontend ESLint checks
npm run lint

# Run TypeScript type check
npx --prefix client tsc --noEmit

# Build the Next.js production bundle
npm run build
```

### Deployment (Render Blueprint)
The root `render.yaml` configures both `rent-management-api` (with a persistent disk mounted at `server/uploads`) and `rent-management-client`. Connect this GitHub repository in Render, create a Blueprint from `render.yaml`, supply `MONGODB_URI`, and optionally add `SENDGRID_API_KEY` and `SENDGRID_FROM_EMAIL`.

---

## 7. Screenshots & Demonstration

- **Conceptual Dashboard Mockup**:

![Dashboard Mockup](assets/dashboard-mockup.png)

> *Note: The image above is a conceptual mockup illustrating the dashboard layout. Replace or supplement it with live application screenshots (Owner Dashboard, Tenant Dashboard, Invites Modal, PDF Receipt) and a live demo/video link once connected to your deployed MongoDB instance.*

- **Repository URL**: https://github.com/Priyanshu-1190/rent-management-system
- **Live Demo URL**: *[Add deployed URL here, e.g., Render / Vercel link, or remove if submitting local-only]*

---

## 8. AI Development Experience (Code0 VS Code Extension)

> **ACTION REQUIRED BEFORE SUBMISSION:** The evaluation email requires you to use the **Code0 VS Code Extension** and document your real experience with it. Because this README was updated outside Code0, the section below intentionally contains placeholders so no inaccurate claims are committed. Please run or review your actual Code0 sessions and replace these placeholders with truthful details before submitting.

*[Summarize how you used Code0 VS Code Extension during development — e.g., how it helped you navigate the codebase, scaffold or refactor components/APIs, inspect Mongoose models, debug issues, or write tests — and how you stayed in control by reviewing diffs, running tests, and verifying edge cases independently.]*

---

## 9. Specific Tasks Completed Using Code0 (3–5 Activities)

> **ACTION REQUIRED BEFORE SUBMISSION:** Replace the template rows below with 3–5 genuine tasks where you used the **Code0 VS Code Extension**.

| # | Development Task | How Code0 Helped | What I Independently Verified | Final Outcome |
| :--- | :--- | :--- | :--- | :--- |
| 1 | *[e.g., Auth/RBAC & API validation review]* | *[Explain prompt & Code0 suggestion]* | *[Explain tests/manual checks run]* | *[Result / commit]* |
| 2 | *[e.g., Frontend component or modal fix]* | *[Explain prompt & Code0 suggestion]* | *[Explain browser/lint/build checks]* | *[Result / commit]* |
| 3 | *[e.g., MongoDB schema / rent calculation debugging]* | *[Explain prompt & Code0 suggestion]* | *[Explain test cases / DB checks]* | *[Result / commit]* |
| 4 | *[Optional 4th task]* | *[...]* | *[...]* | *[...]* |
| 5 | *[Optional 5th task]* | *[...]* | *[...]* | *[...]* |

---

## Bugs Identified & Fixed During Verification

During code review and automated test verification, the following concrete bugs were identified and resolved:

1. **Missing authorization on rent endpoints**: `POST /api/rent/generate` and `POST /api/rent/pay/:id` previously allowed any authenticated user to act on any tenancy or schedule. Added `owner` role checks and property-ownership verification (`assertOwnerOfTenancy` / `assertOwnerOfRentSchedule`).
2. **Unit name conflict leak before ownership check**: `editUnit` checked duplicate unit names before verifying the caller owned the unit's property. Reordered ownership verification before conflict checking.
3. **Unvalidated invite creation endpoint**: `POST /api/invites` lacked Zod middleware (and a stale pre-MongoDB `client/app/invite.validation.js` file existed in `client/`). Added `server/src/modules/invite/invite.validation.js`, wired it into `invite.routes.js`, and removed dead files (`test.ts`, `client/app/cache.service.js`, `client/app/invite.validation.js`).
4. **Month-end overflow bug in `addMonths`**: Caught by the new unit test suite — `new Date(year, month - 1 + months, day)` overflowed `2026-01-31 + 1 month` into March (`2026-03-31`) instead of clamping to February (`2026-02-28`). Fixed by anchoring on day `1` before clamping to `maxDay`.
5. **Timezone & scope issues in `autoGenerateRentSchedules`**: Switched from server-local `new Date()` to timezone-aware `todayDateString()` and scoped dashboard-triggered generation to the requesting owner/tenant's active tenancies instead of scanning the entire collection.
6. **Error-handling & Zod v4 fixes**: Fixed Zod v4 enum error configuration in `auth.validation.js`, handled Multer upload errors and malformed JSON as `400`, added a JSON `404` catch-all, standardized rate-limiter responses to `{ error }`, enforced `JWT_SECRET` at startup, honored `JWT_EXPIRES_IN`, and forwarded dashboard/receipt errors to centralized `errorHandler`.
7. **Client proxy/session/fetcher bugs & ESLint cleanup**: Cleared stale auth cookies on backend `401`/`404` in `/api/auth/session`, preserved upstream HTTP status in `/api/auth/register`, made `fetcher.ts` throw on non-2xx responses, removed unused dead `authPanel` JSX, and resolved all ESLint errors and warnings across `client/`.

---

## Known Limitations

- **Live MongoDB tests require a reachable cluster**: The included `npm test` suite covers validations, utilities, middleware, and API auth/validation/error behavior without requiring a live database. Full end-to-end persistence testing requires a local MongoDB instance or a MongoDB Atlas cluster with the current machine's IP whitelisted.
- **No automated online payment gateway**: Rent payments are manually logged by property owners (cash/UPI/bank transfer/card/cheque) rather than processed automatically through Stripe/Razorpay webhooks.
- **Local filesystem image storage**: Uploaded property images are stored under `server/uploads/properties/` (backed by a persistent disk on Render). Switching to S3/Cloudinary would be needed for horizontally scaled multi-instance deployments.
- **Property image URLs are unauthenticated**: `GET /api/properties/images/:filename` serves files by randomized filename without a session check so `<img>` tags render easily.
- **Single-process in-memory cache & cron**: `node-cache` and `node-cron` run inside the Express process; multi-replica deployments would require Redis and a dedicated worker/queue.
- **Large orchestrator page**: `client/app/page.tsx` still coordinates several owner modals and FLIP animations in one file and could be split further into custom hooks/modal components in a future refactor.
- **Optional email delivery**: Without `SENDGRID_API_KEY` and `SENDGRID_FROM_EMAIL`, reminder and late-fee email jobs skip sending and log to stdout.

---

## License

This project is licensed under the Commons Clause + GNU Affero General Public License v3.0. See [LICENSE](LICENSE) for full terms. Note: the Commons Clause places a restriction on commercial use — contact the repository owner for commercial licensing.
