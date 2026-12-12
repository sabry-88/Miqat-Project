# What a green line cannot see

`node tests/run-all.js` ends with one line: `RESULT: ALL PASSED`. Three times in
this project that line was green while the product was broken. Each failure is
now covered by something specific. If you change this suite, keep these.

## 1. Green after a restart, red on the first boot

BX: `company_cases` was created without `assigned_to_user_id`, and the ALTER that
adds the column only ran when the table already existed. So the very first boot
answered 500 and every later boot was fine. A test that restarted the server
before asserting saw nothing wrong.

What stops it now: the area **43 fresh boot routes** boots one server on an empty
database and calls every admin route before anything restarts, with three
assertions per route (admin 2xx, sales 403, anonymous 401). A new route belongs
in that list. No area may restart before it asserts on a fresh database.

## 2. Green because a leftover process answered

A run that crashes inside area 43 never reaches `freshSrv.kill()`, so its server
stays listening on PORT+7 (4298). The next run's readiness probe then succeeds
against that stale server, which is attached to a scratch database that has
already been deleted. The area either fails with something that looks like a
first-boot defect (`no such table: company_cases`) or, worse, passes against the
wrong database.

What stops it now: area 43 asserts the port is free first and fails with
"the fresh-boot port 4298 is free before this area starts". Every area that
spawns a server kills it in the same block, and `main().then()` kills the
suite's own server. An area that spawns a server must kill it on every path.

## 3. Green because the data was planted for it

The suite used to sign in as five accounts the installer invented at boot, so a
green run proved that a seeded database works and said nothing about what a fresh
install contains. When the seeding moved behind a command, every area that
assumed it broke at once — which is the signal that had been hidden.

What stops it now: area **1 fresh database** asserts a fresh install is the
administrator plus the reference data and nothing else, then loads the demo set
with `node server/seed-demo.js`; area **27 first run** asserts the demo accounts
cannot sign in until that command runs; area **47 demo data** runs the whole
lifecycle on its own database (fresh boot table by table, dry run deletes zero,
purge never touches an `is_demo = 0` row, the loader is the only writer, a
second boot brings nothing back); areas 25 and 45 call the loader by name instead
of assuming the boot wrote anything. An area that needs demo rows calls the
loader. None of them may assume the boot produced them.

## Two smaller rules from the same nights

- Assert the stored state, not the report of the step. A write that reports an
  error may still have landed, and one that reports success may not have. Read
  the row, the file or the response body back.
- A test that reads the page source proves the source, not the page. Where the
  claim is about what a person sees, render it or assert the data the page is
  handed. Area 48 does both for the no-price card: source assertions plus the
  API response the card would print.
