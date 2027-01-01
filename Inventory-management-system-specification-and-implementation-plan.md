# Inventory management system: specification and implementation plan

Dec 27, 2026 · Hazrat Ali

## Overview and scope

This web app lets a small business track products, stock, purchases and sales in one place. Every stock change records who made it, when and why.

The system must meet three goals:

1. Stock on hand always matches the movement history.
2. Stock never goes below zero, even when two sales happen at once.
3. Each role can see and do only what it is allowed to.

| In version 1 | Later |
| --- | --- |
| Login and three roles | Multiple warehouses and transfers |
| Products, suppliers, stock movements | Barcode or QR scanning |
| Purchase orders and sales orders with invoices | Customer management and partial returns |
| Low-stock alerts, search, dashboard, reports | Email notifications |
| Audit log | Online payments and accounting |

| Assumption | Choice in this specification |
| --- | --- |
| Locations | One warehouse |
| Currency | One currency (BDT) |
| Quantities | Whole units only |
| Users | Internal staff, accounts created by an Admin |
| Tax and discounts | Not included in version 1 |
| Stack | Next.js, NestJS, Drizzle ORM, PostgreSQL |

## Roles and permissions

The server checks the role on every request. Hiding a button in the browser is not enough.

| Action | Admin | Manager | Staff |
| --- | --- | --- | --- |
| Manage users and roles | Yes | No | No |
| View products and stock levels | Yes | Yes | Yes |
| Add, edit, archive products and categories | Yes | Yes | No |
| See cost price and stock value | Yes | Yes | No |
| Manage suppliers | Yes | Yes | No |
| Manual stock in and stock out | Yes | Yes | Yes |
| Adjust stock after a count | Yes | Yes | No |
| Create and send purchase orders | Yes | Yes | No |
| Receive purchased goods | Yes | Yes | Yes |
| Create and confirm sales orders | Yes | Yes | Yes |
| Cancel a confirmed sale | Yes | Yes | No |
| View the low-stock list | Yes | Yes | Yes |
| Dashboard, reports, CSV export | Yes | Yes | No |
| View the audit log | Yes | No | No |

Staff see open purchase orders without costs, so they can receive goods.

## Functional requirements

Version 1 has 10 features, and each one has a test that shows it is finished.

| ID | Feature | What it must do | Done when |
| --- | --- | --- | --- |
| FR1 | Authentication and roles | Email and password login, token refresh, logout. Admin creates and deactivates users. | A Staff user gets 403 on an Admin endpoint. |
| FR2 | Products | Create, edit and archive. Fields: SKU, name, category, unit, cost, price, image. | A duplicate SKU is rejected. An archived product keeps its history. |
| FR3 | Stock | Stock in, stock out and adjustment, each with a reason. Full movement history. | Quantity equals the sum of all movements. |
| FR4 | Suppliers | Name, contact person, phone, email, address. Products supplied and last price. | A supplier page lists its products and purchase orders. |
| FR5 | Purchase orders | Draft, send, receive fully or partly, cancel, close. | Receiving 6 of 10 adds 6 and leaves 4 open. |
| FR6 | Sales orders | Draft, confirm, cancel. Printable invoice. | Two sales of the last item: only one succeeds. |
| FR7 | Low-stock alerts | Minimum level per product. Badge and list of low products. | A product appears when quantity is at or below the minimum. |
| FR8 | Search and filtering | Name, SKU, category, supplier, stock status. Sorting and pagination. | Filters combine and survive a page reload. |
| FR9 | Dashboard and reports | Stock value, low stock, recent movements, sales and purchases by date range, CSV. | CSV totals match the totals on screen. |
| FR10 | Audit log | Who did what and when, with old and new values. Filter by user, record and date. | A price change shows both prices. Nobody can edit the log. |

New products start at quantity 0. Opening stock is entered as a stock-in with the reason “opening balance”.

## Stock and order rules

Only one stock service may change quantity. In one database transaction it updates the product, inserts a movement and writes the audit entry.

**Purchase order statuses**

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

**Sales order statuses**

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Draft
    Draft --> Confirmed: confirm (stock out)
    Draft --> Cancelled: discard draft
    Confirmed --> Cancelled: cancel (stock back)
```

| Movement type | Created by | Effect on stock |
| --- | --- | --- |
| purchase\_receipt | Receiving a purchase order | Adds |
| sale | Confirming a sales order | Removes |
| sale\_reversal | Cancelling a confirmed sale | Adds |
| manual\_in | Manual stock in | Adds |
| manual\_out | Manual stock out | Removes |
| adjustment | Correction after a count | Adds or removes |

1. Movements are never edited or deleted. A mistake is fixed with a new movement.
2. Quantity is reduced with a conditional update, so overselling is impossible:

```sql
UPDATE products
SET quantity_on_hand = quantity_on_hand - $1
WHERE id = $2 AND quantity_on_hand >= $1
RETURNING quantity_on_hand;
```

3. If no row comes back, the whole order rolls back and the API returns 409 Conflict.
4. Confirm, receive and cancel first lock the order row with `SELECT ... FOR UPDATE`, then check its status.
5. Orders with several lines update products in ascending ID order, which avoids deadlocks.
6. Each receive request carries an idempotency key, so a double click cannot receive goods twice.
7. Order lines store price and cost as they were at the time.
8. Invoice numbers come from a locked counter row, for example INV-2026-000001. A cancelled invoice is marked void and its number is never reused.
9. Archived products cannot be added to orders. A product on an open purchase order cannot be archived.

The cost price is a weighted average, recalculated whenever stock arrives with a unit cost:

```math
c_{new} = \frac{q_{old} \times c_{old} + q_{in} \times c_{in}}{q_{old} + q_{in}}
```

Stock value is quantity × average cost. A cancelled sale returns stock at the cost stored on its line.

## Architecture and tech stack

The system is a Next.js web app, a NestJS REST API and one PostgreSQL database. A single deployable API is enough for this size.

```mermaid
flowchart LR
    Web["Next.js web app<br/>Screens and forms"] -->|REST| Guards
    subgraph API["NestJS API"]
        Guards["Auth and role guards"] --> Modules["Feature modules<br/>products, orders, reports, users"]
        Modules --> Stock["Stock service<br/>only writer of quantity"]
    end
    Modules --> Images["Image storage<br/>Product photos"]
    Modules --> DB[("PostgreSQL<br/>through Drizzle ORM")]
    Stock --> DB
```

| Layer | Choice | Why |
| --- | --- | --- |
| Web app | Next.js, TypeScript, Tailwind CSS | One language across the project |
| Data fetching | TanStack Query | Handles caching and loading states |
| API | NestJS | Modules and guards keep features separate |
| Database access | Drizzle ORM | Typed queries with control over transactions and locks |
| Database | PostgreSQL | Transactions and constraints protect stock |
| Sign-in | JWT access token and rotating refresh token in httpOnly cookies | Scripts cannot read the tokens |
| API docs | Swagger (OpenAPI) | Testable reference for every endpoint |
| Tests | Jest, Supertest, Playwright | Unit, API and browser tests |
| Delivery | Docker Compose, GitHub Actions | Same setup locally and in CI |

```text
apps/
  web/                Next.js
  api/src/
    auth/  users/  categories/  products/  suppliers/
    stock/  purchases/  sales/  reports/  audit/
    common/           guards, filters, pipes
    db/               schema, migrations, seed
```

Services call the audit service inside their own transaction. A change and its log entry are then saved together or not at all.

## Database design

The database has `products` at the centre and `stock_movements` as its history. IDs are UUIDs and times are `timestamptz`.

```mermaid
erDiagram
    categories ||--o{ products : has
    products ||--o{ product_suppliers : "supplied as"
    suppliers ||--o{ product_suppliers : supplies
    suppliers ||--o{ purchase_orders : receives
    purchase_orders ||--|{ purchase_order_items : contains
    purchase_orders ||--o{ goods_receipts : "received through"
    products ||--o{ purchase_order_items : "ordered in"
    sales_orders ||--|{ sales_order_items : contains
    products ||--o{ sales_order_items : "sold in"
    products ||--o{ stock_movements : has
    users ||--o{ stock_movements : records
    users ||--o{ audit_logs : performs
```

Some links to users are left out of this diagram.

The `products` table in detail:

| Column | Type | Meaning and rule |
| --- | --- | --- |
| sku | varchar | Product code, unique ignoring letter case |
| name | varchar | Product name, required |
| category\_id | uuid | References categories |
| unit | varchar | For example piece or box |
| average\_cost | numeric(12,4) | Weighted average cost |
| selling\_price | numeric(12,2) | Default price on sales lines |
| quantity\_on\_hand | integer | Current stock, CHECK >= 0 |
| min\_stock\_level | integer | Low-stock threshold |
| image\_url | text | Optional photo |
| archived\_at | timestamptz | Empty while the product is active |

The other tables:

| Table | Key columns | Rules |
| --- | --- | --- |
| users | name, email, password\_hash, role, is\_active | Email unique; deactivate, never delete |
| refresh\_tokens | user\_id, token\_hash, expires\_at, revoked\_at | Only the hash is stored |
| categories | name | Name unique |
| suppliers | name, contact\_person, phone, email, address, archived\_at | Name required |
| product\_suppliers | product\_id, supplier\_id, last\_unit\_cost | One row per pair |
| purchase\_orders | number, supplier\_id, status, created\_by, ordered\_at | Number unique |
| purchase\_order\_items | purchase\_order\_id, product\_id, quantity, received\_quantity, unit\_cost | Received never exceeds ordered |
| goods\_receipts | purchase\_order\_id, idempotency\_key, received\_by, created\_at | Key unique |
| sales\_orders | invoice\_number, customer\_name, customer\_phone, status, total, created\_by, confirmed\_at | Invoice number unique |
| sales\_order\_items | sales\_order\_id, product\_id, quantity, unit\_price, unit\_cost | Quantity above 0 |
| stock\_movements | product\_id, type, quantity, quantity\_after, reference\_type, reference\_id, reason, user\_id, created\_at | Signed quantity, never 0; insert only |
| audit\_logs | user\_id, action, entity\_type, entity\_id, before, after, ip, created\_at | before and after are jsonb; insert only |
| invoice\_counters | year, last\_number | Locked while numbering |

Add these indexes:

- `products(category_id)`, plus a `pg_trgm` index on name and SKU for search
- `stock_movements(product_id, created_at)`
- `sales_orders(status, confirmed_at)`
- `audit_logs(entity_type, entity_id)` and `audit_logs(created_at)`

## API design

All endpoints sit under `/api/v1`, use JSON and require sign-in, except login and refresh.

| Area | Endpoints | Who |
| --- | --- | --- |
| Auth | POST /auth/login, /auth/refresh, /auth/logout; GET /auth/me | Everyone |
| Users | GET, POST /users; PATCH /users/:id | Admin |
| Categories | GET, POST /categories; PATCH /categories/:id | Read: all. Write: Admin, Manager |
| Products | GET, POST /products; GET, PATCH /products/:id; POST /products/:id/image, /archive | Read: all. Write: Admin, Manager |
| Stock | GET, POST /stock-movements | All; adjustment type: Admin, Manager |
| Suppliers | GET, POST /suppliers; GET, PATCH /suppliers/:id; PUT /suppliers/:id/products/:productId; POST /suppliers/:id/archive | Admin, Manager |
| Purchases | GET, POST /purchase-orders; GET, PATCH /purchase-orders/:id; POST /:id/order, /:id/cancel, /:id/close | Admin, Manager (Staff can read) |
| Receiving | POST /purchase-orders/:id/receive | All |
| Sales | GET, POST /sales-orders; GET, PATCH /sales-orders/:id; POST /:id/confirm; GET /:id/invoice | All |
| Sales cancel | POST /sales-orders/:id/cancel | Drafts: all. Confirmed: Admin, Manager |
| Low stock | GET /reports/low-stock | All |
| Reports | GET /reports/dashboard, /stock-value, /sales, /purchases | Admin, Manager |
| Audit | GET /audit-logs | Admin |

The product list accepts these parameters:

| Parameter | Meaning |
| --- | --- |
| q | Matches name or SKU |
| categoryId, supplierId | Filter by category or supplier |
| stockStatus | in, low or out |
| sort | For example name or -quantity |
| page, limit | Pagination, limit 100 at most |

Lists return `{ data, meta: { page, limit, total } }`. Errors return `{ statusCode, code, message, details }`, using 400, 401, 403, 404 and 409. Report endpoints accept `format=csv`.

## Frontend screens

The web app has a sidebar layout and shows only the menu items the role allows.

| Screen | Route | Shows |
| --- | --- | --- |
| Login | /login | Email and password |
| Dashboard | /dashboard | Stock value, low-stock items, recent movements, summaries |
| Products | /products | Table with search, filters and pagination |
| Product detail | /products/\[id\] | Fields, suppliers, movement history, edit |
| Stock | /stock | Movement list; stock in, out and adjust forms |
| Suppliers | /suppliers, /suppliers/\[id\] | Profile, products supplied, past orders |
| Purchases | /purchases, /purchases/\[id\] | Order form, receiving |
| Sales | /sales, /sales/\[id\] | Order form, confirm, printable invoice |
| Reports | /reports | Date range, tables, CSV download |
| Users | /users | Create, change role, deactivate |
| Audit log | /audit-log | Filters and before and after values |

Staff land on `/products` after login. Every screen needs loading, empty and error states. Confirm, cancel and archive actions ask for confirmation first.

## Non-functional requirements and testing

The tests that matter most prove that stock stays correct.

| Area | Requirement |
| --- | --- |
| Passwords and login | Argon2 hashing, rate limit on login, no public sign-up |
| Sessions | Short access token; refresh tokens revoked on logout or deactivation |
| Input | DTO validation that rejects unknown fields |
| Browser security | Helmet, restricted CORS, SameSite cookies with web and API on one site |
| Uploads | Images only, 2 MB at most, kept outside the app server |
| CSV export | Escape cells starting with =, +, - or @ to block formula injection |
| Performance target | List pages under 500 ms with 10,000 products and 100,000 movements |
| Recovery | Daily database backup, with one restore tested |
| Monitoring | Structured logs with request IDs and a /health endpoint |

| Test case | Expected result |
| --- | --- |
| Two confirms at once for the last unit | One succeeds, one gets 409, quantity is 0 |
| One of three sales lines lacks stock | Nothing changes |
| Same receipt key sent twice | Goods are received once |
| Receive more than was ordered | Request is rejected |
| Cancel a confirmed sale twice | Stock returns once |
| Staff calls the adjustment endpoint | 403 |
| Staff reads a product | No cost field in the response |
| Any sequence of stock actions | Quantity equals the sum of movements |

Run these against a real PostgreSQL database in Docker. A mocked database cannot show locking problems.

## Implementation plan

The build takes about 10 weeks at roughly 15 hours a week. This is a rough estimate, so adjust it after phase 2.

| Phase | Week |
| --- | --- |
| 1. Project setup | 1 |
| 2. Auth, roles, audit | 2 |
| 3. Products and suppliers | 3 |
| 4. Stock service | 4 |
| 5. Purchase orders | 5-6 |
| 6. Sales and invoices | 7-8 |
| 7. Alerts and reports | 9 |
| 8. Testing and release | 10 |

Finish each phase, with its check passing, before starting the next.

### Phase 1: Project setup

- [ ] Create the repository with `apps/web` and `apps/api`
- [ ] Run PostgreSQL with Docker Compose
- [ ] Write the Drizzle schema, first migration and seed script
- [ ] Add config, validation pipe, error filter and Swagger
- [ ] Set up CI for lint and tests

Done when the app starts locally from documented commands and CI passes.

### Phase 2: Authentication, roles and audit

- [ ] Seed the first Admin
- [ ] Build login, refresh and logout
- [ ] Add auth and role guards
- [ ] Build the audit service
- [ ] Build the login and user management screens

Done when API tests pass for all three roles.

### Phase 3: Products and suppliers

- [ ] Build categories and products, including image upload and archive
- [ ] Build suppliers and product links
- [ ] Add search, filters, sorting and pagination
- [ ] Build the product and supplier screens

Done when combined filters work on 1,000 seeded products.

### Phase 4: Stock service

- [ ] Write the stock service as the only writer of quantity
- [ ] Add stock in, stock out and adjustment
- [ ] Calculate average cost
- [ ] Show movement history
- [ ] Write the concurrency test

Done when two simultaneous stock-outs cannot go below zero.

### Phase 5: Purchase orders

- [ ] Draft, send, cancel and close orders
- [ ] Receive fully and partly, with an idempotency key
- [ ] Build the order and receiving screens

Done when a repeated receive request adds stock only once.

### Phase 6: Sales orders and invoices

- [ ] Draft, confirm and cancel orders
- [ ] Number invoices from the counter table
- [ ] Build the order screen and a printable invoice

Done when an order with one short line changes nothing.

### Phase 7: Alerts, dashboard and reports

- [ ] Add the low-stock query and badge
- [ ] Build dashboard and report endpoints
- [ ] Add CSV export with cell escaping
- [ ] Build the dashboard, reports and audit log screens

Done when CSV totals match the screens.

### Phase 8: Testing and release

- [ ] Add browser tests for one purchase and one sale
- [ ] Deploy the web app, API and database
- [ ] Write the README with setup, diagrams and design trade-offs
- [ ] Seed a demo with sample data and reset it regularly

Done when someone else can try the live demo and run the project from the README.

## Risks and open decisions

Settle these five choices before phase 1, because they shape the database.

| Decision | Default here | Change it if |
| --- | --- | --- |
| Quantities | Whole units | You sell by kg or litre: use numeric(12,3) |
| Costing | Weighted average | You track batches or expiry dates: use FIFO with lots |
| Tax and discounts | None | Invoices need VAT: add a rate on each line |
| Warehouses | One | You need more: move quantity to a table per product and warehouse |
| Returns | Cancel the whole sale only | Customers return single items: add a returns module |

| Risk | How to limit it |
| --- | --- |
| Scope grows | Start optional features only after phase 8 |
| Stock drifts from history | One stock service and a test that reconciles totals |
| Schedule slips | Cut screen polish first; keep stock rules and tests |
