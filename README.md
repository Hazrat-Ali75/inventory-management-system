# Inventory Management System

A full-stack small-business inventory management web application built with **Next.js 15**, **NestJS 11**, **Drizzle ORM**, and **PostgreSQL (Neon / Docker)**.

It tracks products, suppliers, immutable stock movements, purchase orders, sales orders with numbered invoices, low-stock alerts, CSV reports, role-based access control, and an immutable audit log.

## Core Guarantees

1. **Ledger accuracy:** Every product's `quantity_on_hand` always equals the sum of its `stock_movements`. Only one `StockService` mutates stock quantities, inside a database transaction alongside the movement and audit log entry.
2. **Zero overselling under concurrency:** Stock deductions use an atomic conditional update (`WHERE id = $2 AND quantity_on_hand >= $1`) with `SELECT ... FOR UPDATE` row locks on orders and ascending product-ID ordering to prevent deadlocks.
3. **Server-enforced RBAC:** Every API route enforces role checks (`admin`, `manager`, `staff`). Cost prices and valuation fields are stripped server-side for `staff` users.

---

## Architecture

### System Overview

```mermaid
flowchart LR
    Web["Next.js Web App<br/>App Router, Tailwind, TanStack Query"] -->|REST + httpOnly Cookies| Guards
    subgraph API["NestJS REST API (/api/v1)"]
        Guards["JWT Auth, Role Guards & Rate Limit"] --> Modules["Feature Modules<br/>auth, users, categories, products,<br/>suppliers, purchases, sales, reports, audit"]
        Modules --> Stock["StockService<br/>Single writer of quantity_on_hand"]
        Modules --> Audit["AuditService<br/>Transactional before/after log"]
    end
    Modules --> Images["Upload Storage<br/>Outside app root (<= 2 MB images)"]
    Modules --> DB[("PostgreSQL 16 / Neon<br/>Drizzle ORM + pg_trgm")]
    Stock --> DB
    Audit --> DB
```

### Entity-Relationship Diagram

```mermaid
erDiagram
    categories ||--o{ products : classifies
    products ||--o{ product_suppliers : supplied_via
    suppliers ||--o{ product_suppliers : supplies
    suppliers ||--o{ purchase_orders : fulfills
    purchase_orders ||--|{ purchase_order_items : contains
    purchase_orders ||--o{ goods_receipts : received_by
    products ||--o{ purchase_order_items : ordered_in
    sales_orders ||--|{ sales_order_items : contains
    products ||--o{ sales_order_items : sold_in
    products ||--o{ stock_movements : tracks
    users ||--o{ stock_movements : records
    users ||--o{ audit_logs : performs
```

### Order Lifecycles

**Purchase Orders**

```mermaid
stateDiagram-v2
    direction LR
    state "Partly received" as Partly
    [*] --> Draft
    Draft --> Ordered: send
    Draft --> Cancelled: cancel
    Ordered --> Cancelled: cancel
    Ordered --> Partly: receive some (stock in)
    Ordered --> Received: receive all (stock in)
    Partly --> Received: receive rest (stock in)
    Partly --> Closed: stop waiting
```

**Sales Orders**

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Draft
    Draft --> Confirmed: confirm (stock out + invoice #)
    Draft --> Cancelled: discard draft
    Confirmed --> Cancelled: cancel (VOID invoice + stock back)
```

---

## Workspace Structure

```text
apps/
  web/                     Next.js 15 web app (TypeScript, Tailwind CSS v4, TanStack Query)
    e2e/                   Playwright browser tests (purchase + sale end-to-end flows)
    src/app/               App Router screens (/login, /dashboard, /products, /stock,
                           /suppliers, /purchases, /sales, /reports, /users, /audit-log)
  api/                     NestJS 11 REST API
    src/
      auth/                JWT access + rotating refresh tokens in httpOnly cookies
      users/               Admin user provisioning, role updates, deactivation
      categories/          Product categories
      products/            Catalog, search/filters, image upload, archive
      suppliers/           Supplier profiles and product-supplier pricing links
      stock/               Single writer StockService, weighted average cost, ledger
      purchases/           Purchase order lifecycle & idempotent goods receiving
      sales/               Sales orders, atomic confirmation, locked invoice counters
      reports/             Dashboard KPIs, low-stock alerts, range reports, safe CSV export
      audit/               Immutable before/after audit log queries
      common/              Config parser, guards, filters, pipes, request-id middleware
      db/                  Drizzle schema, migrations, baseline seed, demo seed & reset
    test/                  Supertest API e2e & real PostgreSQL concurrency/RBAC e2e suites
```

---

## Quick Start (Local Development)

### Prerequisites

- **Node.js 20+** (tested on Node 22 and 25)
- A **PostgreSQL 16+** database — either [Neon PostgreSQL](https://neon.tech) or local Docker (`docker compose up -d postgres`)

### Steps

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Update `DATABASE_URL` (and `TEST_DATABASE_URL` if running DB e2e tests) in `.env`.

3. **Apply database migrations**

   ```bash
   npm run db:migrate
   ```

4. **Seed data**

   - For a clean starting workspace (Admin + default categories only):

     ```bash
     npm run db:seed
     ```

   - For a realistic **demo dataset** (Admin/Manager/Staff users, 4 suppliers, 11 products across in/low/out/archived states, purchase & sales orders across all statuses, reconciled movements, and audit entries):

     ```bash
     npm run db:seed:demo
     ```

5. **Start both API and Web apps**

   ```bash
   npm run dev
   ```

   - **Web App:** `http://localhost:3000`
   - **API Base URL:** `http://localhost:3001/api/v1`
   - **Health Check:** `http://localhost:3001/health`
   - **Swagger (OpenAPI):** `http://localhost:3001/api/docs`

---

## Quick Start (Full-Stack Docker Compose)

Run PostgreSQL 16, the NestJS API (auto-migrating on startup), and the Next.js Web app (proxying `/api/v1` and `/uploads` so cookies remain strictly first-party) with a single command:

```bash
docker compose up --build -d
```

Seed the demo dataset into the running stack:

```bash
docker compose exec api node dist/db/seed-demo.js
```

Open `http://localhost:3000` and sign in with one of the demo accounts below.

---

## Demo Accounts & Scheduled Reset

When seeded with `npm run db:seed:demo`, three role accounts are created:

| Role | Email | Password | Landing Route | What to Try |
| --- | --- | --- | --- | --- |
| **Admin** | `admin@inventory.local` | `Admin1234!` | `/dashboard` | Full access: users, audit log, dashboard, reports, CSV export, POs, sales |
| **Manager** | `manager@inventory.local` | `Manager1234!` | `/dashboard` | Catalog, suppliers, stock adjustments, PO creation, cancelling confirmed sales, reports |
| **Staff** | `staff@inventory.local` | `Staff1234!` | `/products` | Stock view (no costs), manual stock in/out, receiving open POs, confirming sales & printing invoices |

### Resetting the Demo Database

To wipe and re-seed a demo environment back to its clean baseline (protected by `ALLOW_DEMO_RESET=true` so production databases cannot be wiped accidentally):

```bash
ALLOW_DEMO_RESET=true npm run db:reset:demo
```

In GitHub Actions, [`.github/workflows/demo-reset.yml`](.github/workflows/demo-reset.yml) resets the live demo database automatically every day at `00:00 UTC` (and supports manual `workflow_dispatch` triggers) once the `DEMO_DATABASE_URL` repository secret is configured.

---

## Deployment Guide

### Option A: Render Blueprint + Neon PostgreSQL (Recommended)

1. Create a free [Neon PostgreSQL](https://neon.tech) database and copy its connection string (`?sslmode=require`).
2. Push this repository to GitHub and create a new **Blueprint** on [Render](https://render.com) pointing to [`render.yaml`](render.yaml).
3. Set the required secrets on `inventory-api`:
   - `DATABASE_URL` — your Neon connection string
   - `CORS_ORIGIN` — your deployed web app origin (e.g. `https://inventory-web.onrender.com`)
4. `inventory-api` automatically runs `npm run db:migrate` before starting and exposes `/health` for readiness checks.
5. `inventory-web` builds with `NEXT_PUBLIC_API_URL=/api/v1` and forwards `/api/v1/*` and `/uploads/*` to `inventory-api` via `API_PROXY_TARGET`, keeping `httpOnly` auth cookies strictly same-site (`SameSite=Lax`).
6. Run `npm run db:seed:demo` (or `npm run db:seed` for production) once against `DATABASE_URL`.
7. Add `DEMO_DATABASE_URL` to GitHub Actions secrets to enable daily demo resets.

### Option B: Vercel (Web) + Render/Railway (API) + Neon (DB)

- Deploy `apps/api` to Render or Railway with `NODE_ENV=production`, `TRUST_PROXY=true`, `COOKIE_SAME_SITE=lax`, `DATABASE_URL`, `CORS_ORIGIN`, and 32+ character `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`.
- Deploy `apps/web` to Vercel (root directory `apps/web` or monorepo build `npm run build -w apps/web`) with:
  - `NEXT_PUBLIC_API_URL=/api/v1`
  - `API_PROXY_TARGET=https://<your-api-host>`

### Backup & Recovery

- **Neon PostgreSQL:** Enable Point-in-Time Restore (PITR) / branch snapshots for instant recovery.
- **Self-hosted / Docker PostgreSQL:** Schedule daily `pg_dump` backups and test restores regularly:

  ```bash
  # Backup
  pg_dump "$DATABASE_URL" --format=custom --file="backup-$(date +%F).dump"

  # Restore to a verification database
  pg_restore --clean --if-exists --dbname="$VERIFY_DATABASE_URL" backup-YYYY-MM-DD.dump
  ```

---

## Role & Permission Matrix

| Capability | Admin | Manager | Staff |
| --- | --- | --- | --- |
| Manage users & roles | Yes | No | No |
| View audit log | Yes | No | No |
| Dashboard, reports & CSV export | Yes | Yes | No |
| Create/edit/archive products, categories & suppliers | Yes | Yes | No |
| View cost prices & stock valuation | Yes | Yes | No |
| Stock adjustments (cycle count reconciliation) | Yes | Yes | No |
| Create, edit, send, cancel, close purchase orders | Yes | Yes | No |
| Cancel a confirmed sales order (VOID + stock reversal) | Yes | Yes | No |
| View products, low-stock alerts & open POs (without cost) | Yes | Yes | Yes |
| Manual stock in / stock out | Yes | Yes | Yes |
| Receive goods against open purchase orders | Yes | Yes | Yes |
| Create/confirm sales orders & print invoices | Yes | Yes | Yes |

---

## Scripts & Testing

| Command | Description |
| --- | --- |
| `npm run dev` | Run API (`:3001`) and Web (`:3000`) concurrently in watch mode |
| `npm run build` | Production build for both `apps/api` and `apps/web` |
| `npm run lint` | Run ESLint across API and Web workspaces |
| `npm run typecheck` | Run TypeScript strict type checking across all workspaces |
| `npm run test` | Run Jest unit tests (`apps/api` and `apps/web`) |
| `npm run test:e2e` | Run NestJS Supertest foundation e2e tests |
| `npm run test:e2e:db` | Run real PostgreSQL e2e tests (RBAC, concurrency, idempotency, CSV parity) |
| `npm run test:browser` | Run Playwright browser tests (full purchase + sales order & invoice flows) |
| `npm run db:generate` | Generate a new Drizzle SQL migration from `schema.ts` |
| `npm run db:migrate` | Apply pending SQL migrations (and enable `pg_trgm`) |
| `npm run db:seed` | Idempotently seed the initial Admin user and default categories |
| `npm run db:seed:demo` | Seed rich, ledger-reconciled demo data across all 3 roles |
| `npm run db:reset:demo` | Wipe and re-seed demo data (requires `ALLOW_DEMO_RESET=true`) |

### Running Browser Tests Locally

```bash
# 1. Install Chromium once (if not already present)
npx -w apps/web playwright install chromium

# 2. Ensure DB is migrated & seeded, and apps are built
npm run db:migrate
npm run db:seed
npm run build

# 3. Run Playwright E2E tests (automatically starts API + Web servers)
npm run test:browser
```

---

## Design Trade-offs

| Decision | Choice in Version 1 | Why & When to Revisit |
| --- | --- | --- |
| **API architecture** | Single modular NestJS monolith | Keeps multi-table ACID transactions (`products` + `stock_movements` + `audit_logs`) simple and strongly consistent. Split only if independent scaling boundaries emerge. |
| **Stock concurrency control** | Single `StockService` + conditional SQL `UPDATE ... WHERE quantity_on_hand >= $1` + ascending product-ID lock order | Eliminates lost updates, overselling, and multi-line deadlocks without distributed locks. |
| **Costing method** | Weighted average cost (`numeric(12,4)`) recalculated on inbound stock with unit cost | Accurate and compact for general retail/wholesale without lot tracking overhead. Switch to FIFO lots if expiry dates or batch traceability are required. |
| **Quantities** | Whole integers (`integer`, `CHECK >= 0`) | Avoids floating-point rounding drift for discrete units (`piece`, `box`, `ream`). Switch to `numeric(12,3)` if selling by weight/volume. |
| **Warehouses & currency** | Single warehouse, single currency (`BDT`), no tax/discounts | Keeps v1 scope focused on stock integrity. Add a `warehouse_stock` join table for multi-warehouse transfers or per-line tax fields for VAT. |
| **Returns** | Full-sale cancellation only (marks invoice `VOID`, retires number, creates `sale_reversal`) | Preserves immutable invoice accounting without complex credit-note partial allocations. Add a dedicated returns module in v2 if partial returns are needed. |
| **Auth cookies across services** | `httpOnly` JWT access + rotating refresh cookies with Next.js `API_PROXY_TARGET` rewrites | Prevents XSS token theft while keeping cookies first-party `SameSite=Lax` even when Web and API run on separate hosts. |
| **Product image storage** | Local disk outside app server (`UPLOAD_DIR`), MIME + magic-byte validated, max 2 MB | Zero external infra required for v1/Docker. Swap `ProductsService` image storage adapter to S3/Cloudflare R2 for stateless multi-replica cloud deployments. |
| **CSV export security** | Formula-injection cell escaping (`=`, `+`, `-`, `@`, `\t`, `\r`) | Prevents spreadsheet macro/formula execution when staff open exported reports in Excel or Sheets. |
