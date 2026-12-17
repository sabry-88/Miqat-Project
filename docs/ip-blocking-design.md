# IP blocking: design and estimate

Status: assessment only. No code was written, no hosting or configuration was touched,
and no address is blocked anywhere. This answers the feasibility question only.

Plainly: anything described here is defence in depth. It raises the cost of repeated
automated abuse. It is not a guarantee against intrusion, and it is not a substitute for
the existing controls (authentication, capability checks, the separation-of-duties guard,
the audit log). An attacker who can reach the application at all can still attempt
anything the application allows; a block list only removes some of that traffic earlier.

## 1. What exists today (read from the source at 349cecd)

- `server/server.js` is one Express-style handler file, 7417 lines, listening on
  `127.0.0.1:7406`. It is not exposed directly: something in front terminates the
  connection. That front end is **not** described anywhere in this repository (no nginx,
  Caddy, Procfile or deployment config is checked in). Which proxy sits in front is
  therefore *not established* from the code.
- `getClientIp(req)` (server.js:36-40) returns the **first value of the
  `X-Forwarded-For` header if the header is present**, and only falls back to
  `req.socket.remoteAddress` when it is absent. Any client can send that header. So today
  the address the app believes is the client is **client-controlled**.
- Because the app listens on loopback, `remoteAddress` is almost certainly the proxy's
  address, which is presumably why the header is read at all. But nothing verifies that
  the header came from that proxy.
- Existing throttling: an in-memory `Map` (`rateLimitBuckets`, server.js:33) with a
  15-minute window, keyed per login attempt as `login:<ip>:<identifier>` (10 attempts,
  server.js:501-517), with similar buckets on register, register-company, forgot-password
  and reset-password. It returns 429 with `Retry-After` and writes a
  `LOGIN_RATE_LIMITED` audit row. It is **in-process**: it resets on restart and is not
  shared between processes.
- The audit log records `ipAddress` from the same untrusted source, so audit rows about
  an address carry the same weakness.

## 2. Two paths, and what each actually buys

### Path A - application-only block list
A table of blocked addresses plus a check early in the request handler, and an admin
surface to add and remove entries.

What it buys: blocked traffic is refused before it reaches handlers, sessions or the
database. It is visible in the app, auditable, and needs no access to the edge.

What it does not buy: the connection and the TLS handshake still happen, and Node still
accepts the socket. Under a real flood this filters work, not load. It is also **only as
good as the client address**, and today that address is forgeable (section 3). Worse, with
today's derivation an attacker can send `X-Forwarded-For: <a victim's address>` and get
that address blocked, which turns the block list into a way to deny service to a third
party. Fixing address derivation is therefore a **prerequisite**, not a detail.

### Path B - block at the trusted edge
Refuse the traffic in front of the application, where the real peer address is known and
the connection can be dropped before it costs the app anything.

What it buys: the only version that reduces load rather than just filtering work.

What it does not buy: anything at all until we know which edge is in front and who can
change it. That configuration lives outside this repository, so a rule applied there is
not traceable from the code and not reproducible from a clone. **Not established**: what
the edge is, whether we can configure it, and whether it can express a block list.

## 3. Client-address derivation (required for either path)

The rule to implement, once the edge is known:

1. The edge must **overwrite** `X-Forwarded-For` with the address it actually saw, not
   append to what the client sent. If it appends, only the hop the edge itself added is
   trustworthy.
2. The app must be told how many trusted hops sit in front of it (one, if a single proxy),
   and must take the address from that position counted from the right, not the left.
   Taking the leftmost value is exactly the current bug.
3. If the edge cannot be configured to guarantee either of the above, the app must ignore
   the header entirely and key on `req.socket.remoteAddress`. That is honest but useless
   for per-client limits behind a proxy: every request then shares the proxy's address, and
   a per-address block would block everyone.

Until (1) and (2) are answered by whoever runs the edge, any per-address limit or block is
advisory.

## 4. Estimate

Assumptions: one handler file (server.js), SQLite with the existing migration runner
(`server/migrations`, `server/migrate.js`), suite in the current style
(`tests/run-all.js`, areas 163-172), admin screens built the way `admin-system-health`
is built, and no change to any existing permission.

| Work item | Path A | Path B |
|---|---|---|
| Decide and document the edge + trusted-hop count | 1-2h (blocking dependency) | same, plus access to the edge |
| Address derivation fix + suite cases | 2-3h | 1h (mostly verification) |
| Storage for blocked entries (migration, old-row impact none: new table only) | 2h | n/a if the edge holds the list |
| Request-path check + deny response + audit row | 1-2h | n/a |
| Admin API (list, add, remove, expiry) behind an existing permission | 3-4h | n/a |
| Admin screen (follows the system-health pattern; locale keys in both languages) | 4-5h | n/a |
| Suite cases for the new surface | 2-3h | 1-2h (verification only) |
| Edge rule authoring, reload, and a written rollback step | n/a | 2-4h if it is a proxy we control; not estimable if it is a managed tunnel |
| **Total** | **15-21h (about 2-3 working days)** | **4-7h if we control the edge; not estimable otherwise** |

Path A's total assumes the edge question is answered first; without it the address work
cannot be finished correctly, and the block list stays forgeable.

## 5. Order and dependency against Phase 3

- **Fact**: the address-derivation fix is a prerequisite for any per-address logic, in
  either path. Today the limiter and the audit log already depend on a header any client
  can set.
- **Fact**: Path B cannot be scoped until the edge is identified and we know whether we
  may change it.
- **Not established**: whether either path must come before Phase 3. Nothing in Phase 3's
  scope reads or writes a client address, so there is no code dependency in either
  direction. The only ordering argument is risk: if the product is about to be reachable
  by the public, the address fix is worth doing before that, and the block list is not
  urgent in the same way.

## 6. Open question for the owner

Which front end terminates connections to the app, who can change its configuration, and
does it overwrite `X-Forwarded-For` or pass the client's own value through? That single
answer decides between Path A (2-3 days, filters work only) and Path B (hours, if we
control it), and it decides whether the address work in section 3 can be done at all.
