# Miqat v2 data layer - how to install this

This zip replaces the old single-file database layer with the new schema and
repositories. Extract it **into the `Miqat-Project` folder** and let it
overwrite the files it asks about.

---

## 1. What is in here

**New files**

| File | What it does |
|---|---|
| `server/schema.sql` | The whole database design: 64 tables, 2 views, 8 triggers. |
| `server/database.js` | Opens the one database connection (WAL, foreign keys on, busy timeout), applies `schema.sql` when the database is empty. |
| `server/migrate.js` | Creates the database, applies the schema, seeds the rows, prints a count for every table. It reads `.env` itself, and if any of the account passwords are missing it says so line by line and prints a loud warning instead of finishing quietly. |
| `server/repos/identityRepo.js` | People, users, roles, sessions, password resets, audit log. |
| `server/repos/companiesRepo.js` | Companies, applications, agreements, commission rules, staff profiles. |
| `server/repos/catalogRepo.js` | Programs, trips, offers and their prices. |
| `server/repos/bookingsRepo.js` | Bookings, the frozen price snapshot, travelers, contracts, payment plans. |
| `server/repos/moneyRepo.js` | Payments, refunds, the ledger, settlements, expenses, approvals. |
| `server/repos/commissionRepo.js` | Sales commission amounts, accruals, payouts, payroll. |
| `server/repos/crmRepo.js` | Requests (customer inquiries), assignment, the two time rules, activities. |
| `server/repos/opsRepo.js` | Internal requests, notifications, tasks, activity feed. |
| `server/seed-catalog.json` | The 7 programs, moved out of the code into data. |
| `server/seed-notifications.json` | The 9 demo company notifications, moved out of the code into data. |
| `server/companyPortal.js` | The company portal's data, all of it SQL: bookings + `booking_snapshots` + `payments`, programs + trips + offers, and the company the logged-in user belongs to (through `company_users`). Money leaves this file in pounds and the database keeps piastres; the conversion happens once, here. It also renders the header date: `serverDate` is today in `Africa/Cairo`, with the Arabic and English wording, so the pages never print a fixed 10/30/2026. |
| `Miqat UI-UX/company-api-data.js` | Replaces `company-mock-data.js` on the company pages. Same names the pages already call (`getDashboardMetrics`, `getBookings`, `RAW_BOOKINGS`, `PROGRAMS`, ...), but every one of them reads `/api/company/*` with the logged-in token. |
| `server/gatewayFees.js` | The payment gateway fee. The rate for each method lives in `app_settings` (`gateway_fee_bps.card`, `.instapay`, `.vodafone_cash`, ...), in basis points, so it can be changed without touching code. The fee is always the customer's, always on top of the amount, always its own line. |
| `server/clientPortal.js` | Everything the customer can do: their own requests, bookings, schedule, payments and cancellation requests; the three payment plans previewed and written; the gateway fee line; and the ownership check that turns another customer's row into a 404. |
| `Miqat UI-UX/client-portal.js` | The "my bookings" card on `my-account.html`: bookings, the schedule with due dates, the payments with their fee line, and the cancel-request button. Reads `/api/client/*` only. |
| `server/accountsPortal.js` | The accounts portal's six money areas, all of it SQL: payments awaiting verification, refund requests, company settlements, ledger entries, payroll records and reconciliation cases. Verifying a payment allocates it against its schedule line and writes a balanced ledger group; rejecting it stores the reason and notifies the customer. A refund is prepared here and approved only by an administrator. A settlement exists only for a booking the customer has closed and paid, for exactly what they paid minus Miqat's commission. Payroll is the monthly salary from `employee_compensation` plus the sales commissions that are eligible and still unpaid. |
| `Miqat UI-UX/accounts-api-data.js` | Replaces `accounts-mock-data.js` on the refunds page. Same names the page already calls (`getRefundsList`, `getRefundsSummaryKPIs`, `getRefundRecentActivities`), but every one of them reads `/api/accounts/portal/*` with the logged-in token. It also carries the readers for the other five money areas (verification queue, settlements, ledger and balances, payroll, reconciliation) and the actions (confirm/reject a payment, prepare a refund, decide one, prepare/approve a settlement, run payroll), ready for the pages that move next. |
| `tests/run-all.js` | The whole check, one command, no setup: 579 cases over a scratch database in your temp folder. It never touches `data/miqat.db`. |

**Changed files**

| File | What changed |
|---|---|
| `server/db.js` | Same file, same exports, same function names, same return shapes. Inside it now talks to the new tables through `server/repos/*`. `createCompanyAccount` and `adminCreateUser` each run inside one `database.tx()`, so a half-made account cannot be left behind: either the person, the login, the role and the profile row all land, or none of them do. A seed that cannot run because a `.env` password is missing now prints `[seed] ... skipped: NAME missing in .env` instead of returning silently. The seeded sales account now also gets its `persons` row, so every login has a person behind it. |
| `server/bootstrap-admin.js` | Reads `.env` itself before opening the database, so `node server/bootstrap-admin.js` works from a plain CMD window with no variables exported. |
| `Miqat UI-UX/admin-create-wizards.js` | All four wizards now save through the API, none of them writes to localStorage any more. "Create Account & Sync" sends one request: the company wizard posts to `/api/admin/companies` and the server writes the company, its company-scope agreement and its first commission rule in one transaction; the admin, accounts and sales wizards post to `/api/admin/users` and the server writes the person, the login, the role and the role's profile row in one transaction (staff profile for accounts, sales employee record for sales, admin role for admin). Every type is checked on the server as well as in the page: password 9+ characters with a letter, a number and a symbol, and a phone, because the phone is the login. |
| `Miqat UI-UX/admin-control-center.html` | Loads the new script below. Nothing else changed. |
| `Miqat UI-UX/admin-live-companies.js` | New card at the bottom of the control center: the registered companies read from the database, each with its deposit % and an editable Miqat commission %. Save calls `PATCH /api/admin/companies/:id/commission`. |
| `server/server.js` | Only the admin screens: `GET /api/admin/companies` and `GET /api/admin/control-center` used to run raw SQL against the old columns (`users.company_name`, `requests.customer_name`, the `accounts_employees` table...). They now call `db.getAdminCompanies()` and `db.getAdminControlCenter()` and read the new tables. `POST /api/admin/users` returns 201 with the new account, 409 when the phone or email is already used, and 400 for a weak password or a missing field. One endpoint was added: `PATCH /api/admin/companies/:id/commission`, body `{ "rate_percent": 5 }` (or `{ "rate_bp": 500 }`, or `{ "commission_percent": 5 }`), changes a company's commission rate from today; a rate above 100 is refused with 400. Every `/api/company/*` route (dashboard, bookings, booking actions, financial overview, programs, notifications) now calls `server/companyPortal.js` instead of the mock file, and the hard-coded 'محمد سعيد' / license '47852' fallbacks are gone: the company details come from the `companies` row. |
| `server/mockPaymentService.js` | The price a client is charged no longer comes from a constant in this file. `VERIFIED_PROGRAM_BASE_PRICES` is deleted; the price is the program's active offer row (`offers.price_per_person_piastres`), read from the database. A program with no active offer is still refused as `PRICING_UNVERIFIED`. |
| `Miqat UI-UX/company-portal.js` | Two labels and the dates. The financial overview card under "Total Booking Value" said "N Confirmed Bookings" while the number counts all bookings; it now says "N Bookings" (Arabic: "N حجزاً"). The dashboard and financial date pickers no longer start on 30 October 2026: they take today's date from the server (`serverDate`) and the calendar's latest allowed day is today, in Cairo. |
| `Miqat UI-UX/company-*.html` (7 pages) | `company-booking-details`, `company-bookings`, `company-dashboard`, `company-financial-overview`, `company-notifications`, `company-profile`, `company-programs`: the script tag now loads `./company-api-data.js` instead of `./company-mock-data.js`. `company-dashboard.html` also loses the "+14% vs previous period" badge, which was a number nobody computed, and the staging banner now says the data is live. The two date boxes and the two date captions no longer carry a hard-coded 30 October 2026; the page fills them from the server. The two chart subtitles said "May – Oct 2026" over a chart that shows the last six months; they now say "last 6 months". |
| `Miqat UI-UX/locales/ar.json`, `Miqat UI-UX/locales/en.json` | The dashboard banner text and that badge text, in both languages. |
| `server/schema.sql` | One column added: `companies.max_installments` (default 3, 1 to 12), the ceiling the company sets on installments. Six `app_settings` rows added for the gateway fee rates. |
| `server/database.js` | `columnExists()` and `ensureColumns()`: an existing database gets `max_installments` added on load, so nobody has to delete their database to upgrade. |
| `server/repos/companiesRepo.js` | The company create and update paths carry `max_installments`. |
| `server/repos/bookingsRepo.js` | `createBooking` now also writes `booking_travelers` and a `contracts` row (with `contract_travelers`) inside the same transaction as the booking, its snapshot and its schedule. |
| `server/db.js` | `createPaymentRecord` takes `tripId`, `offerId`, `installmentsCount`, `method` and an optional `scheduleId`; it settles the first row still owed, keeps the amount and the gateway fee apart, and accepts the three plan names. |
| `server/mockPaymentService.js` | The preview and the initiate both take `method` and `installmentsCount`, read the company's own deposit percentage and installment ceiling instead of a hard-coded 30%, and return the gateway fee as its own block plus `amountDue`. |
| `server/server.js` | The `/api/client/*` routes below, and the two payment routes now pass `method` and `installments` through. |
| `Miqat UI-UX/checkout.html` | Third plan card (deposit + installments, with the company's count), a payment-method selector, and the fee and total-charged lines in both the preparation summary and the checkout breakdown. |
| `Miqat UI-UX/payments.js` | The hard-coded price list (`33000`, `62000`) is gone: the unit price is the program's active offer. The three plans, the fee line and the method selector are wired to the server. Confirm now creates the booking through `/api/client/bookings` (so travelers and the contract are written), pays the first row, then runs the same simulated outcome. |
| `Miqat UI-UX/my-account.html`, `Miqat UI-UX/client.css` | The "my bookings" card and its styles. |
| `Miqat UI-UX/locales/ar.json`, `Miqat UI-UX/locales/en.json` | The plan card and the traveler hint no longer name a fixed 30% or a fixed 5 travelers: both now read from the server. The card title, badge and description are filled with the company real default_deposit_percent, and the hint with app_settings.max_travelers_per_booking. |
| `server/salesPortal.js` | The sales portal: every read scoped to the logged-in employee (requests, opportunities, leads, customers, follow-ups, bookings, accruals), routing a request to a company (creates the booking, or moves it, or re-routes it after a company rejection into a fresh booking), the status history for each move, and the fixed-amount commission accrued against the employee term with the three condition timestamps. Another employee's row is a 404. |
| `server/server.js` | The `/api/sales/portal/*` routes: requests, opportunities, leads, customers, followups, bookings, accruals, commission-term, `POST route`, and `POST accruals/:bookingId/condition`. |
| `tests/run-all.js` | New areas 11, 12 and 13: "client portal" 77 cases, "sales portal" 41 cases, "accounts portal" 73 cases. |
| `server/server.js` | The `/api/accounts/portal/*` routes: the six read areas, `POST verification/:reference/confirm`, `POST verification/:reference/reject`, `POST refunds`, `POST refunds/:id/decision` (admin only), `POST settlements`, `POST settlements/:id/approve` and `/execute` (admin only), `GET ledger` and `GET ledger/balances`, `GET payroll`, `POST payroll/run`, `POST payroll/:id/approve` (admin only), `GET summary`. They sit next to the existing `/api/accounts/*` routes, which are unchanged. |
| `Miqat UI-UX/accounts-refunds.html` | One line: the script tag now loads `./accounts-api-data.js` instead of `./accounts-mock-data.js`. The page's own controller is untouched, so the table, the KPI cards and the activity feed now show the refunds that are actually in the database. |

**Deleted:** `server/companyMockData.js` (it was a five-line re-export of the
browser prototype file). Nothing imports it any more.

**Not touched:** every page outside the company portal, `server/salesCrmRepo.js`,
`server/salesMockData.js`, `server/env.js`, the client prototype file
`Miqat UI-UX/company-mock-data.js` (kept on disk, no page loads it now).

---

## 2. The two commands

Run them from the `Miqat-Project` folder.

**First, once:**

```
node server/migrate.js
```

That prints a list of every table with how many rows it holds. If the last lines
say `Foreign key check: clean` and `Done.`, it worked.

**Then, to start the site:**

```
node server/server.js
```

Open `http://localhost:4173`.

---

## 2b. To check everything: node tests/run-all.js

You do not have to click through the site to know it works. Run this from the
`Miqat-Project` folder:

```
node tests/run-all.js
```

No arguments, no setup, and it does not touch your `data/miqat.db`: it builds a
scratch database in your temp folder, runs every case, and deletes it at the end.
It prints one line per case and a summary:

```
PASS  [2 auth] login admin -> admin-control-center.html
PASS  [3 role matrix] GET /api/admin/control-center anonymous -> 401
PASS  [5 wizards] POST /api/admin/users accounts_employee -> 201
...
----- per area -----
1 fresh database       PASS  13   FAIL 0
2 auth                 PASS  28   FAIL 0
3 role matrix          PASS  87   FAIL 0
4 rate limit           PASS   1   FAIL 0
5 wizards              PASS  26   FAIL 0
6 commission           PASS   7   FAIL 0
7 money path           PASS  15   FAIL 0
8 html pages           PASS 142   FAIL 0
9 admin data           PASS   9   FAIL 0
10 company portal      PASS  56   FAIL 0
11 client portal       PASS  77   FAIL 0
12 sales portal        PASS  41   FAIL 0
13 accounts portal    PASS  73   FAIL 0
2 auth (restart)       PASS   4   FAIL 0

TOTAL: 579 cases, 579 PASS, 0 FAIL
RESULT: ALL PASSED
```

`RESULT: ALL PASSED` is the line to look for. If anything fails you get `FAIL`
lines naming the case and the reason, then `RESULT: FAILED` and a non-zero exit
code. Send me the `FAIL` lines and I will fix it.

It takes about ten seconds. It needs nothing but Node and the files in this
folder: it makes its own `.env` values, so a missing or different `.env` does
not change the result.

---

## 2c. The company portal now reads the database

The company pages used to draw their bookings, programs and money from
`company-mock-data.js`, a prototype file that held invented numbers in the
browser. They no longer do. Every `/api/company/*` route reads the real tables,
and the pages call those routes:

| Page | Where its numbers come from now |
|---|---|
| `company-dashboard.html` | `GET /api/company/dashboard` - bookings and `booking_snapshots` for the KPIs and the money, `payments` for what was collected, `programs` + `trips` + `offers` for the program list, `company_notifications` for the activity feed |
| `company-bookings.html` | `GET /api/company/bookings` - only rows where `bookings.company_id` is your company |
| `company-booking-details.html` | `GET /api/company/bookings/:id` - the booking, its snapshot, its payments and its timeline |
| `company-financial-overview.html` | `GET /api/company/financial-overview` - the payment ledger, platform vs branch collections |
| `company-programs.html` | `GET /api/company/programs` - your programs, their trips, their seats |
| `company-notifications.html` | `GET /api/company/notifications` |

Three things this fixes:

- **A company only sees its own rows.** The company is taken from
  `company_users` for the logged-in user, not from a request parameter. Asking
  for another company's booking id returns 404.
- **The price is the database price.** The program card, the booking and the
  payment preview all use `offers.price_per_person_piastres`. The old constant
  `VERIFIED_PROGRAM_BASE_PRICES` in `server/mockPaymentService.js` is gone. If
  you change a program's price, the new offer row is written, the old one is
  withdrawn, the old price is kept in `offer_price_history`, and the next
  booking or payment preview uses the new number.
- **The dashboard counters are counted in SQL.** Active programs, bookings,
  collected and remaining money are sums over the rows, not fixed numbers.

On a database that has just been created by `migrate.js` there are no bookings
yet, so the portal shows zeros and an empty bookings table. That is the honest
number: the first real booking shows up there as soon as it exists.

**What was left alone, plainly:** `company-mock-data.js` is still in the
`Miqat UI-UX` folder, but no page loads it any more - you can delete it. The
pages ask the server while they draw, which means a page waits for the server
for a moment before it appears; that is the one cost of not rewriting the
drawing code. `admin-companies-data.js` and `admin-company-profile.html` are
still the prototype versions from before, as noted at the end of section 6.

---

## 2d. The accounts portal: the six money areas, from the database

`server/accountsPortal.js` is the accounts role's own layer. Every read comes
from the database; there is no prototype data file behind any of the six areas.

| Area | Where it reads | What it does |
|---|---|---|
| Payments awaiting verification | `payments` where `verification_status = 'pending_review'`, with the booking, the company, the customer and the schedule total | Confirm or reject |
| Refund requests | `refunds` + `approvals` | Prepare a refund; the administrator decides it |
| Company settlements | `company_settlements` + `bookings` + `companies` | Prepare a settlement; the administrator approves it |
| Ledger entries | `ledger_entries` + `ledger_accounts` | Read only, with the balance proof |
| Payroll records | `payroll_records` + `employee_compensation` + `sales_commission_accruals` | Run a month, then approve it |
| Reconciliation cases | `reconciliation_cases` | Read only |

**The money rules, as the database enforces them:**

- **Confirming a payment** marks it paid and verified, allocates the amount
  against the booking's next unpaid schedule line, and writes one balanced
  ledger group: the cash or gateway account is debited with the amount plus the
  gateway fee, `company_payable` is credited with the amount, and
  `gateway_clearing` is credited with the fee. **Rejecting** one needs a written
  reason, stores it on the payment, and sends the customer a notification.
- **A refund is full by default**, and full means what the customer actually
  paid, fee included. A partial refund is only accepted when the customer paid
  at least 10,000 EGP, and it always needs an administrator. The accounts
  employee can prepare a refund but cannot approve one, and the employee who
  prepared it can never approve it, administrator or not. Approving writes the
  approval row, the refund row, one balanced ledger group, and moves the
  payment (and the booking, for a full refund) to `refunded`.
- **A settlement** is created only for a booking the customer has closed
  (`bookings.status = 'completed'`) and paid in full, for exactly what they paid
  minus Miqat's commission. The table's own CHECK refuses any other amount, and
  the test proves the refusal with a deliberately wrong insert.
- **The ledger is append-only.** `trg_ledger_no_update` and
  `trg_ledger_no_delete` refuse both an UPDATE and a DELETE; the test tries both
  and then reads the row back unchanged.
- **Payroll** for a month is each employee's `employee_compensation` salary in
  force that month, plus the sales commissions that are eligible and still
  unpaid, minus deductions. `net = salary + bonus - deductions` is a table
  CHECK. Only an administrator approves a payroll record, and approving it posts
  the expense.

**Endpoints** (all need the accounts role, except the ones marked admin):

```
GET  /api/accounts/portal/summary
GET  /api/accounts/portal/verification
POST /api/accounts/portal/verification/:reference/confirm
POST /api/accounts/portal/verification/:reference/reject      body { note }
GET  /api/accounts/portal/refunds
POST /api/accounts/portal/refunds                              body { paymentReference, reason, refundType?, amountPiastres? }
POST /api/accounts/portal/refunds/:id/decision                  admin only   body { approved, note? }
GET  /api/accounts/portal/settlements
POST /api/accounts/portal/settlements                          body { bookingId }
POST /api/accounts/portal/settlements/:id/approve               admin only
POST /api/accounts/portal/settlements/:id/execute               admin only   body { bankReference? }
GET  /api/accounts/portal/ledger?bookingId=&accountCode=
GET  /api/accounts/portal/ledger/balances
GET  /api/accounts/portal/payroll?year=&month=
POST /api/accounts/portal/payroll/run                          body { year, month }
POST /api/accounts/portal/payroll/:id/approve                   admin only
GET  /api/accounts/portal/reconciliation
```

**Which accounts pages read the database, and which do not yet.** One page is
moved and checked on screen: `accounts-refunds.html` now loads
`accounts-api-data.js`, and the refunds it shows, the KPI totals and the
activity feed match the `refunds` rows (two refunds, 25,000 EGP requested,
20,000 EGP refunded, one waiting for admin approval). Its controller file is
untouched.

The other five areas still load `accounts-mock-data.js` and I did not half-swap
them, because each is a page whose controller is written against the prototype
shape end to end:

| Area | Page | Why it is not moved yet |
|---|---|---|
| Payments awaiting verification | `accounts-dashboard.html` | The cards are drawn by the shared shell `accounts-workspace.js` (2,087 lines), which also draws customers, transactions and collections that are outside the six areas and have no API yet. Moving it means moving the shell, not one page. |
| Company settlements | `accounts-collections.html`, `accounts-collection-details.html` | The collections controller makes 17 calls into the prototype, including company and trip data that has no accounts endpoint yet. |
| Refund details | `accounts-refund-details.html` | The detail controller reads the prototype refund shape field by field; it is the next page in this area after the list. |
| Ledger entries | `accounts-reports-backup.html`, `accounts-report-details.html` | There is no ledger page in the prototype at all; the ledger is readable through `GET /api/accounts/portal/ledger` today, and it needs a page built on it. |
| Payroll | (no page) | The prototype has no payroll page. `GET /api/accounts/portal/payroll` and `POST /payroll/run` exist and are tested; the page is new work. |
| Reconciliation cases | (no page) | Same: `GET /api/accounts/portal/reconciliation` is live and tested, no prototype page exists. |

The existing `/api/accounts/*` routes and the pages that use them are untouched,
and `accounts-mock-data.js` is still on disk because those pages still load it.

---

## 3. Before you run it: the six accounts

The old `data/miqat.db` is **not deleted**. The first time the new code runs it
copies the old file to `data/miqat-legacy-<date>.db` and starts a fresh
database, because the old tables cannot be upgraded in place.

The six test accounts are re-created from your `.env` file, so these lines must
be in `.env` before the first run (fill in the passwords you already use):

```
TEST_CUSTOMER_PASSWORD=...
TEST_COMPANY_PASSWORD=...
TEST_NEW_COMPANY_PASSWORD=...
TEST_ACCOUNTS_EMPLOYEE_PASSWORD=...
MIQAT_SALES_PASSWORD=...
MIQAT_ADMIN_PHONE=01156379995
MIQAT_ADMIN_PASSWORD=...
```

The admin account is still created by its own script, like before:

```
node server/bootstrap-admin.js
```

If you do not remember one of those passwords, put a new one in `.env` before
running `migrate.js` - the account is created with whatever is in `.env`.

`node server/migrate.js` reads `.env` by itself. If a password is missing it
prints one line per account that was skipped, then a block that starts with
`WARNING: NO USER ACCOUNTS WERE CREATED` and lists the exact `.env` lines to
add. If you see that block, the fix is always the same: fill in `.env` and run
the command again.

---

## 4. If something breaks, this is how to go back

Everything is reversible, and nothing is deleted:

1. Stop the server (Ctrl + C).
2. Delete the new database file: `data/miqat.db`
3. Copy the old one back: find `data/miqat-legacy-YYYYMMDD.db` and rename it to
   `miqat.db`.
4. Start the server again: `node server/server.js`

If you also want the old code back, replace `server/db.js` with the copy from
your git history (`git checkout -- server/db.js`). The schema file and the
repositories are new files, so they can stay there unused.

To undo only this zip (the accounts portal), extract the previous zip,
`miqat-v2-phase-g.zip`, over the folder again. That puts back
`server/server.js` and `tests/run-all.js`, and you then delete the one new
file `server/accountsPortal.js` and `Miqat UI-UX/accounts-api-data.js`, and put
`Miqat UI-UX/accounts-refunds.html` back the way it was (one script tag:
`accounts-mock-data.js` instead of `accounts-api-data.js`). The database needs
nothing: no table, column or trigger changed in this zip.

To undo only the client portal zip, extract `miqat-v2-phase-e.zip`, the one before that,
`miqat-v2-phase-e.zip`, over the folder again. That puts back
`server/server.js`, `server/db.js`, `server/mockPaymentService.js`,
`server/schema.sql`, `server/database.js`, the two repositories,
`tests/run-all.js`, `checkout.html`, `payments.js` and `my-account.html`, and
you then delete the three new files `server/gatewayFees.js`,
`server/clientPortal.js` and `Miqat UI-UX/client-portal.js`. The database needs
nothing: `companies.max_installments` is only read, never required, and an old
database keeps working.

To undo the company portal instead, the shortest way is to extract the
previous zip, `miqat-v2-phase-d.zip`, over the folder again: it puts back
`server/server.js`, `server/mockPaymentService.js`, the company pages and the
old `server/companyMockData.js`, and it leaves the database untouched. If you
prefer git, `git checkout -- server/server.js server/mockPaymentService.js
"Miqat UI-UX/company-portal.js" "Miqat UI-UX/locales/ar.json"
"Miqat UI-UX/locales/en.json" "Miqat UI-UX/company-*.html"` does the same, and
then delete the two new files `server/companyPortal.js` and
`Miqat UI-UX/company-api-data.js`.

---

## 5. Two things you can call straight away

```
POST /api/admin/companies
{ "name_ar": "...", "phone": "...", "password": "...", "commission_percent": 5 }
```

Creates a company account: person, company login, company, company-scope
agreement and the first commission rule, all in one transaction. Returns 201
with the company, the agreement number and the rate.

```
PATCH /api/admin/companies/comp_aldorra_01/commission
{ "rate_percent": 6 }
```

Changes the company commission from today. Bookings already made keep the rate
they were priced with, because it is copied into `booking_snapshots`.

```
GET /api/admin/control-center
```

Returns companies (with their commission rate), requests, sales and accounts
employees, the payments summary in pounds and in piastres, and the last 15
audit rows.

## 5b. The client portal: what a customer sees and what they can do

A logged-in customer only ever sees their own rows. Every read goes through
`/api/client/*`, which looks the person up from the session and filters by
`bookings.person_id` / `payments.payer_person_id`. Asking for somebody else's
booking, payment or request id returns **404**, not 403, so nothing is even
confirmed to exist.

| What | Where |
|---|---|
| Their requests | `GET /api/client/requests` |
| Their bookings | `GET /api/client/bookings` |
| One booking, with snapshot, schedule, payments, travelers, contract, status history | `GET /api/client/bookings/:id` |
| Their payments | `GET /api/client/payments`, `GET /api/client/payments/:reference` |
| A price and plan preview before anything is written | `POST /api/client/bookings/preview` |
| Create a booking | `POST /api/client/bookings` |
| Pay one row of the plan | `POST /api/client/bookings/:id/pay` |
| Ask to cancel (a refund request) | `POST /api/client/bookings/:id/cancel` |
| Their summary: paid, owed, fees | `GET /api/client/summary` |

**Creating a booking writes five things in one transaction:** the `bookings`
row, its `booking_snapshots` row (the price at that moment), its
`booking_travelers`, a `contracts` row with `contract_travelers`, and the
`payment_plans` + `payment_schedule` rows for the chosen plan. If any of them
fails, none of them land.

**The three plans**, all priced from the program's active offer:

| Plan | What is written to `payment_schedule` |
|---|---|
| `full` | one `balance` row for the whole amount, due today |
| `deposit_balance` | a `deposit` row today (the company's `default_deposit_percent`, 30 by default) and a `balance` row one month later |
| `deposit_installments` | a `deposit` row today and N `installment` rows, one per month, where N is chosen by the customer and capped by the company's `max_installments` |

The installments are whole piastres and always add up to the balance exactly:
the last one carries the remainder.

**The gateway fee is the customer's, and it is its own line.** It is never added
to the package price and never added to what the company or Miqat is owed for
the trip. `payments.gateway_fee_piastres` holds it and
`payments.fee_charged_to = 'customer'` says who paid it. Rates live in
`app_settings` as basis points:

```
gateway_fee_bps.card           = 250   (2.5%)
gateway_fee_bps.instapay       = 100   (1%)
gateway_fee_bps.vodafone_cash  = 100   (1%)
gateway_fee_bps.wallet         = 150   (1.5%)
gateway_fee_bps.bank_transfer  = 0
gateway_fee_bps.cash           = 0
```

Change a row and every preview and every payment uses the new rate. The fee is
rounded to the whole piastre.

**A cancellation is a refund request.** The customer creates it
(`booking_cancellations.status = 'requested'`, plus an `internal_requests` row of
kind `booking_cancellation`, so it shows up in the admin queue with the 2-hour
clock). The booking itself stays as it is until an admin decides. There is no
penalty line anywhere in this flow, and `booking_cancellations` has no penalty
column.

**A price change after a booking never touches that booking.** The company can
raise the offer price; the customer's snapshot keeps the old unit price and the
old total. The booking detail even reports both numbers, so the difference is
visible rather than silent.

**Two numbers on the page come from the server, not from the page.** The plan
card says the company's real deposit percentage (`30% Deposit + Balance` for a
30% company, `25% Deposit + Balance` for a 25% one, in both languages), and the
traveler dropdown is built up to `app_settings.max_travelers_per_booking`
(10 by default) with the hint reading the same number. Change either setting
and the page follows.

**The sales portal reads the database.** `/api/sales/portal/*` scopes every
read to the employee behind the session; another employee's request, booking or
accrual is a 404. Routing a request picks the company and writes the booking
with its history; a company rejection leaves the booking cancelled with its
history intact and sales can route the request again into a fresh booking. The
sales commission is a FIXED amount per booking from `sales_commission_terms`,
frozen on `sales_commission_accruals` at routing time (so a later change to the
employee's amount never rewrites an old accrual), and a booking with no sales
employee accrues nothing. The three conditions each keep their own timestamp:
`booking_completed_at`, `miqat_commission_received_at`,
`company_transfer_completed_at`, with `eligible_at` written when the last one
lands.

**What still draws from a prototype file:** nothing on the client side. The
client pages (`checkout.html`, `my-account.html`, `transactions.html`) read the
API only; there is no client mock module on disk. The admin pages that still
draw from `admin-*-data.js` are untouched by this zip and listed in section 6.

## 6. Where the wizards save now

Open `admin-create-account.html`, choose one of the four wizards, fill the steps
and press "Create Account & Sync". The button posts to the server; the success
card shows the reference that was written. Nothing is kept in the browser, so
the account is there after a reload, on any machine.

| Wizard | What the server writes, in one transaction |
|---|---|
| Company | person, company login, company, company-scope agreement, first commission rule |
| Admin | person, login, `admin` role |
| Accounts employee | person, login, `accounts_employee` role, staff profile (employee code `EMP-2026-001`, `EMP-2026-002`, ...) |
| Sales employee | person, login, `sales_employee` role, sales employee record (employee code `SLS-...`) |

The commission rate can be changed afterwards on `admin-control-center.html`, in
the "Registered companies & Miqat commission" card at the bottom: type the new
percentage and press Save. Only one rate covers any given day: when you change
it, the previous rule is closed the day before the new one starts, so the
history stays readable and an old booking keeps the rate it was priced with.

`admin-company-profile.html` was left alone. It is drawn from the prototype data
in `admin-companies-data.js` (a fixed list in localStorage), not from the
database, so a live rate box there would have shown a number that is not the one
the server holds. The rate lives in the control center card until that page is
moved onto the API as its own step.

## 7. What to look at first

- `server/schema.sql` - read the section headers. Each one names the business
  rule it enforces.
- `server/db.js` - one function per thing the pages need, each a few lines long.
  This is the file to copy the style from for the next features.

## 8. Two rules this code follows

- **Money is piastres (integers) in the database.** The old pages still speak
  in whole pounds, so `server/db.js` converts once on the way in and once on the
  way out (`toPiastres` / `toEgp` at the top of the file). New code should use
  the `*_piastres` fields and format once in the page.
- **A booking freezes its price.** `booking_snapshots` keeps the price, the
  company commission rate and the sales commission amount from the moment the
  booking was made. Changing a program price later never rewrites an old
  booking.
