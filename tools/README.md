# tools/

The scripts used to prove things about this product. They are not part of the
server or the front end; nothing here runs on boot.

They need two things that the product itself does not: `puppeteer-core` and a
Chrome. Either install it (`npm i puppeteer-core`) or point at an existing copy:

```
export PUPPETEER_MODULE=/path/to/node_modules/puppeteer-core
export CHROME_PATH=/usr/bin/google-chrome
export SHOT_DIR=/tmp        # where screenshots land
```

Every script starts its own server on a random port against a scratch database
in the system temp folder. None of them touch `data/miqat.db`.

| script | what it proves |
|--------|----------------|
| `accept.js` | loads every page against an empty or seeded database and records each page's top-level blocks and their text, so an invented value shows up. Resumes where it stopped: run it repeatedly until it says done. |
| `report.js`, `md.js` | the page inventory: pages, the scripts they load, the routes their own script calls. |
| `audit2.js` | compares what a page renders against what the database holds. |
| `click4.js` | the accounts task form creates and edits a task; database read before and after. |
| `click5.js` | a refused task save leaves the form open with an error instead of a success toast. |
| `click6.js` | a real server refusal on the task form, and the completion toast when the status route fails. |
| `click9.js` | the refund money path: approve, then record the transfer. |
| `click10.js` | the trip-change page approves an additional payment against the real route. |
| `click11.js` | the settlement approve and transfer page (reports what it finds; the action buttons do not render today). |
| `click12.js` | an administrator decides an employee request, plus the server's refusal. |
| `click13.js` | an employee files a request on their own page and an administrator decides it. |
| `proof-complete.js` | the change-request completion rules at the API, branch by branch. |
| `proof-reassign.js` | Sabry's Dec 12 rule: an expired assignment moves on with nobody available, and the sweep says so when the pool is empty. |
| `verify-company-pages.js` | each Super Admin company page loads with the session cookie the server guards on, shows its own name, and draws the seeded company, program and onboarding application from the database. |
| `verify-portal-kpi.js` | the company portal's KPI values are the numbers `/api/company/dashboard` returned, and no card prints a percentage when there is nothing to divide by. |
| `proof-company-writes.js` | presses one write per company page and compares every table before and after, so a toast over an unchanged row shows up. It also records where a control cannot be reached at all. |
| `proof-settlement-chain.js` | the settlement chain in order on one booking: pay in full, sign the booking contract, close the booking, verify the payment, create the settlement, then submit, approve and execute — reporting the step that refuses. |
| `proof-refund-decision.js` | a refund on the product's own routes: a paid payment, an accounts employee requesting it, the employee refused when they try to decide their own request, and an administrator approving it, with the refund, approval and activity rows read back. |
| `proof-mark-overdue.js` | the ledger's overdue step, pressed on an instalment from a payment the product created: due becomes overdue and the route reports the row it moved. |
| `proof-payments-writes.js` | presses the first write control inside a payments or profits page's own content, fills the form it opens the way a person would, and hashes every table before and after. `node tools/proof-payments-writes.js payments|profits [filename-fragment]` to narrow it. |
| `proof-request-writes.js` | a customer files a request through /api/requests, the administrator's page shows it, and «إسناد يدوي» on the distribution page writes the assignment row. Proves the requests side has a door. |
| `trace-payments-numbers.js` | for one payments or profits page, lists the money figures it renders that appear in no payload the page received. Derived figures show up here too, so the list is for a person to read, not a verdict. `node tools/trace-payments-numbers.js payments|profits <fragment>` |
| `read-payments-numbers.js` | opens every payments and profits page as the administrator and fails any page that shows one of the prototype ids the page data files carry (CNT-501, BKG-901, CMP-NOUR and the rest), which exist nowhere in the schema. Also records the API routes each page called. |
| `read-payments-pages.js` | opens every payments and profits page as the administrator and records what each one draws, which API it calls and whether it throws, so an empty page is named rather than felt. |
| `proof-gateway-flow.js` | the customer's own checkout page: server preview, booking, deposit schedule, simulated outcome, and a payment row that ends up paid with the gateway fee on its own line. |

Two of these are known to be worth more than their output suggests: `click11.js`
currently reports a page that draws no action buttons, and `accept.js` is what
caught a package that was green in the repository and red once unpacked.
