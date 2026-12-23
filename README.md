# Pavilion — Sports Turf & Arena Booking API (Server)

Backend REST API for **Pavilion**, a multi-sport turf and arena booking platform. Built with **Node.js**, **Express 5**, **TypeScript**, **PostgreSQL**, and **Prisma**, structured in a **Modular MVC** architecture with database-level overlap protection, dual-cookie JWT authentication, Firebase Admin Google verification, and environment-driven **SSLCommerz** payments and automated refunds.

- **Live Backend API (Render):** https://pavilion-server-94tr.onrender.com
- **Live Frontend (Vercel):** https://pavilion-client.vercel.app
- **Frontend Repository:** https://github.com/jubayerCodes/pavilion-client

---

## The Problem

Sports turf booking in Bangladesh commonly relies on phone calls, manual registers, and screenshot-based payments—causing overlapping double bookings, stale availability, and slow manual refunds. Pavilion's API solves this with PostgreSQL range-overlap enforcement, server-side SSLCommerz transaction verification, automated two-phase refunds, and cryptographically signed match entry passes.

## Roles & Core Features

- **Player (`PLAYER`):** Browse/filter/sort/paginate turfs, inspect live hourly slots, hold 1–3 consecutive hours (10-min hold, 30-min lead time), pay via SSLCommerz, download PNG Entry Passes & PDF receipts, and cancel eligible bookings.
- **Turf Owner (`OWNER`):** Full CRUD on own turfs (ownership-checked, multi-image gallery), approve/decline/complete bookings for own turfs, and view real-time 14-day revenue stats.
- **Admin (`ADMIN`):** Platform-wide KPIs & charts, user management (search, change role, block/unblock with self-action protection and instant lockout), full turf/booking/payment oversight, and idempotent refund retries.

## Tech Stack

- **Runtime & Framework:** Node.js, Express 5, TypeScript
- **Database & ORM:** PostgreSQL (Neon), Prisma 6 (`btree_gist` exclusion constraint)
- **Auth & Security:** Dual `httpOnly` JWT cookies, Firebase Admin SDK (Google Sign-In), bcryptjs, Helmet, CORS, Zod, express-rate-limit
- **Payments & Passes:** Env-driven SSLCommerz (init, server-side Validation API, IPN, Refund API), HMAC-SHA256 signed Entry Passes (`crypto.timingSafeEqual`)

---

## Architecture — Modular MVC

```text
src/
├── app.ts                    # Express wiring: helmet, cors, cookies, /api/health, modules, errorHandler
├── server.ts                 # Env bootstrap, HTTP server, graceful shutdown
├── config/
│   ├── env.ts                # Zod-validated environment config (fails fast on boot)
│   ├── prisma.ts             # Singleton PrismaClient
│   ├── firebase.ts           # Modular firebase-admin Auth verification
│   └── sslcommerz.ts         # 100% env-driven SSLCommerz session, validation & refund client
├── middlewares/
│   ├── authenticate.ts       # Cookie-only JWT verification + fresh DB lookup (role & isBlocked)
│   ├── authorize.ts          # Role-based access control (RBAC)
│   ├── validate.ts           # Express 5-safe Zod validation for body, query & params
│   └── errorHandler.ts       # Central error formatter (AppError, ZodError, Prisma P2002/23P01)
├── utils/
│   ├── apiResponse.ts        # Uniform { success, statusCode, message, data?, meta?, errors? }
│   ├── AppError.ts
│   ├── asyncHandler.ts
│   ├── jwt.ts                # DRY config-driven dual-cookie JWT sign/verify/set/clear
│   ├── pass.ts               # HMAC-SHA256 Entry Pass signing & timing-safe gate verification
│   ├── time.ts               # Asia/Dhaka (+06:00) slot & 14-day revenue series helpers
│   └── bdCities.ts           # Bangladesh city metadata
└── modules/
    ├── auth/                 # Register, login, Google Sign-In, silent refresh, logout, profile
    ├── turfs/                # Full CRUD, server-side search/filter/sort/pagination, live slots
    ├── bookings/             # Transactional creation, state machine, ownership checks
    ├── payments/             # SSLCommerz init, server-side validation, IPN, automated refunds
    ├── users/                # Admin user list, role change, block/unblock (self-protected)
    └── stats/                # Real PostgreSQL aggregations & 14-day charts for all 3 roles
```

Every `*.service.ts` and `*.controller.ts` follows independent arrow-function exports consolidated into a single exported object at the bottom of the file.

---

## Where JWT Tokens Are Stored & Why

- **Storage:** Dual **`httpOnly`**, **`SameSite=Lax`**, **`Secure`** (in production) cookies:
  - `pavilion_access` — short-lived access token (duration configured via `JWT_ACCESS_EXPIRES_IN`, default `15m`).
  - `pavilion_refresh` — long-lived refresh token (duration configured via `JWT_REFRESH_EXPIRES_IN`, default `30d`), scoped to `Path=/api/auth` so it is never sent on general API calls.
- **Cookie-Only Verification (No Bearer Fallback):** `authenticate.ts` reads tokens strictly from `req.cookies.pavilion_access`. Because the frontend proxies `/api/*` as first-party, `httpOnly` cookies are protected from XSS theft and cannot be injected via spoofed `Authorization` headers.
- **Fresh DB Lookup on Every Private Request:** After verifying the JWT signature, `authenticate.ts` loads the user's current `role` and `isBlocked` status from PostgreSQL. If an admin blocks a user or changes their role, it takes effect **immediately** on their very next request—without waiting 15 minutes for the access token to expire.

---

## Key Design Decisions

### 1. Database-Level Double-Booking Prevention (`btree_gist` Exclusion Constraint)
Bookings store UTC `TIMESTAMPTZ(3)` timestamps (`startsAt`, `endsAt`) alongside a `CHECK (hours BETWEEN 1 AND 3)` constraint and a PostgreSQL `EXCLUDE USING gist` constraint:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Booking"
  ADD CONSTRAINT no_overlapping_active_bookings
  EXCLUDE USING gist (
    "turfId" WITH =,
    tstzrange("startsAt", "endsAt") WITH &&
  ) WHERE ("status" <> 'CANCELLED');
```

Because `tstzrange` is half-open `[start, end)`, back-to-back bookings (`18:00–20:00` and `20:00–21:00`) are allowed while any overlapping range (`19:00–21:00`) is atomically rejected by PostgreSQL with error `23P01`, which the service maps to **`409 Conflict`**.

### 2. 30-Minute Lead Time, 10-Minute Hold & Late-Payment Fallback
- **30-minute minimum lead time:** Prevents a player from holding a slot minutes before kickoff and abandoning payment.
- **10-minute checkout hold + lazy expiry:** Unpaid `PENDING` bookings expire automatically on read/write (no brittle cron job needed).
- **Late-payment rule:** If a player completes SSLCommerz payment right after their 10-minute hold expired, the server checks if the slot is still free—reactivating the booking if available, or triggering an automatic refund if another player booked the slot.

### 3. Two-Phase Cancellation & Automated Refunds
1. **Phase 1 (Atomic DB Transaction):** Marks booking `CANCELLED` and payment `REFUND_PENDING` together, freeing the turf slot immediately.
2. **Phase 2 (External API Call Outside Transaction):** Calls the SSLCommerz Refund API using the saved `bankTranId`. On success, updates payment to `REFUNDED`; on failure, marks `REFUND_FAILED` with the reason so an Admin can retry idempotently via `POST /api/payments/:id/retry-refund`.

### 4. 100% Environment-Driven SSLCommerz Config
All SSLCommerz endpoints (`SSL_PAYMENT_API`, `SSL_VALIDATION_API`, `SSL_IPN_URL`, optional `SSL_REFUND_API`) and credentials (`SSL_STORE_ID`, `SSL_STORE_PASS`) live in environment variables—no hardcoded sandbox/live switches in source code.

---

## API Surface (`/api`)

All responses use a uniform envelope:
- Success: `{ success: true, statusCode, message, data, meta? }`
- Error: `{ success: false, statusCode, message, errors? }`

| Module | Endpoints | Access |
|---|---|---|
| **Health** | `GET /api/health` | Public |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/profile` | Public / Authenticated |
| **Turfs** | `GET /turfs` (search/filter/sort/pagination), `GET /turfs/meta`, `GET /turfs/:id`, `GET /turfs/:id/slots?date=`, `GET /turfs/mine`, `GET /turfs/admin/all`, `POST /turfs`, `PATCH /turfs/:id`, `DELETE /turfs/:id` | Public read; `OWNER`/`ADMIN` write (ownership checked) |
| **Bookings** | `POST /bookings`, `GET /bookings/me`, `GET /bookings/owner`, `GET /bookings` (admin), `GET /bookings/:id`, `GET /bookings/:id/pass`, `GET /bookings/:id/verify-pass?sig=`, `PATCH /bookings/:id` (notes), `PATCH /bookings/:id/status`, `DELETE /bookings/:id` | Authenticated + Role & Ownership checked (`verify-pass` public, HMAC-verified) |
| **Payments** | `POST /payments/init`, `POST /payments/success\|fail\|cancel\|ipn`, `GET /payments/status/:tranId`, `GET /payments/me`, `GET /payments` (admin), `POST /payments/:id/retry-refund` (admin) | Gateway callbacks public (server-verified); ledger protected |
| **Users** | `GET /users`, `PATCH /users/:id/role`, `PATCH /users/:id/block` | `ADMIN` only (self-action blocked with `400`) |
| **Stats** | `GET /stats/player`, `GET /stats/owner`, `GET /stats/admin` | Role-matched (`PLAYER`/`OWNER`/`ADMIN`) |

---

## Local Setup

```bash
# 1. Install dependencies (runs `prisma generate` via postinstall)
npm install

# 2. Configure environment variables
cp .env.example .env
# Fill in DATABASE_URL, JWT secrets, Firebase Admin credentials, and SSLCommerz keys

# 3. Run database migrations & seed demo data
npm run prisma:deploy
npm run prisma:seed

# 4. Start development server
npm run dev
```

### Demo Admin Credentials (Seeded)
- **Email:** `admin@pavilion.com`
- **Password:** `Pavilion123!`

---

## Deploying to Render

1. Create a new **Web Service** on Render connected to `jubayerCodes/pavilion-server`.
2. **Build Command:** `npm install && npm run build`
3. **Start Command:** `npm run start:prod` *(runs `prisma migrate deploy && node dist/server.js`)*
4. Set all environment variables from `.env.example`:
   - `NODE_ENV=production`
   - `CLIENT_URL=https://<your-vercel-domain>`
   - `SERVER_URL=https://<your-render-domain>`
   - `DATABASE_URL=<your-neon-postgres-url>`
   - `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN=15m`, `JWT_REFRESH_EXPIRES_IN=30d`
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
   - `SSL_STORE_ID`, `SSL_STORE_PASS`, `SSL_PAYMENT_API`, `SSL_VALIDATION_API`, `SSL_IPN_URL=https://<your-render-domain>/api/payments/ipn`
5. Verify `GET https://<your-render-domain>/api/health` returns `{ "success": true, "data": { "status": "ok", "database": "connected" } }`.
