-- ============================================================================
--  MIQAT PLATFORM - DATABASE SCHEMA v1
--  Engine : SQLite 3 (tested on node:sqlite DatabaseSync, SQLite 3.54)
--  File   : data/miqat.db
-- ============================================================================
--  HOW TO READ THIS FILE
--  ---------------------
--  * ids          : TEXT. The application makes them, e.g. 'bkg_01J8X...'.
--  * money        : INTEGER, always in PIASTRES (1 EGP = 100 piastres).
--                   33,000 EGP is stored as 3300000. Never REAL, never floats.
--                   All tables are STRICT, so SQLite itself rejects 12.5 in an
--                   INTEGER column instead of silently storing a decimal.
--  * timestamps   : TEXT, ISO-8601 in UTC, e.g. '2026-12-06T14:14:20.000Z'.
--                   Cairo time (Africa/Cairo) is used only for business rules
--                   (working hours, SLA) and for display. It is never stored.
--  * dates        : TEXT 'YYYY-MM-DD' (a calendar day, no time zone).
--  * percentages  : stored as basis points in an *_bp column.
--                   500 bp = 5.00% , 10000 bp = 100%. Integer, so no rounding
--                   errors when you multiply by money.
--  * enums        : enforced with CHECK (col IN (...)).
--  * deletion     : financial and history tables are append-only. Nothing is
--                   hard-deleted; status columns and *_history tables keep the past.
-- ============================================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

-- ============================================================================
--  SECTION 0 - PLATFORM SETTINGS AND BUSINESS CALENDAR
-- ============================================================================

-- Key/value settings the code reads at startup (timezone, currency, SLA, workday).
CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Official holidays only (decision 10). Used to pause the 2-hour SLA.
CREATE TABLE holidays (
  id           TEXT PRIMARY KEY,
  holiday_date TEXT NOT NULL UNIQUE,
  name_ar      TEXT NOT NULL,
  name_en      TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- One row per weekday: 0 = Sunday ... 6 = Saturday. Decision 10: every day is a
-- working day, the working day is 6 hours, and there are no breaks.
CREATE TABLE working_hours (
  id             TEXT PRIMARY KEY,
  day_of_week    INTEGER NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6),
  is_working_day INTEGER NOT NULL DEFAULT 1 CHECK (is_working_day IN (0,1)),
  open_time      TEXT NOT NULL DEFAULT '09:00',
  close_time     TEXT NOT NULL DEFAULT '15:00',
  CHECK (close_time > open_time)
) STRICT;

-- ============================================================================
--  SECTION 1 - PEOPLE, LOGINS AND PERMISSIONS
-- ============================================================================

-- A real human being. This is the identity anchor for customers and leads.
-- Decision 11: no national ID is stored anywhere in this database.
-- Phone is the de-duplication key: one phone = one person.
CREATE TABLE persons (
  id         TEXT PRIMARY KEY,
  full_name  TEXT NOT NULL,
  phone      TEXT NOT NULL UNIQUE,          -- E.164, e.g. '+201099841660'
  phone_raw  TEXT,                          -- exactly what the person typed
  email      TEXT,
  governorate TEXT,
  notes      TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Role catalog. permissions_json is a JSON array, e.g. '["sales:customers"]'.
CREATE TABLE roles (
  id               TEXT PRIMARY KEY,
  title_ar         TEXT NOT NULL,
  title_en         TEXT NOT NULL,
  workspace        TEXT NOT NULL,           -- customer | company | sales | accounts | admin
  permissions_json TEXT NOT NULL DEFAULT '[]',
  is_system        INTEGER NOT NULL DEFAULT 1 CHECK (is_system IN (0,1)),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- A login account. Person != login: one person can own several logins
-- (e.g. a customer who is also a company representative). person_id is NULL
-- only for shared company mailboxes that have no named human behind them.
-- name, name_en and governorate are a cached copy of the person row, kept because
-- the login screen and the older code paths read them straight from users.
-- persons stays the source of truth for who the human is.
CREATE TABLE users (
  id                   TEXT PRIMARY KEY,
  person_id            TEXT REFERENCES persons(id) ON DELETE SET NULL,
  name                 TEXT NOT NULL,
  name_en              TEXT,
  phone                TEXT NOT NULL UNIQUE,
  email                TEXT,
  governorate          TEXT,
  role                 TEXT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  status               TEXT NOT NULL DEFAULT 'active'
                       CHECK (status IN ('active','pending_review','restricted','suspended','disabled','blocked','rejected')),
  password_salt        TEXT NOT NULL,
  password_hash        TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1)),
  -- Sabry's rule: creating an account is an explicit grant, not a default. The
  -- Super Admin sets it per administrator; no flag means no creation, whatever
  -- else that administrator may do. The Super Admin tier needs no flag.
  can_create_accounts  INTEGER NOT NULL DEFAULT 0 CHECK (can_create_accounts IN (0,1)),
  last_login_at        TEXT,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_users_role   ON users(role);
CREATE INDEX idx_users_person ON users(person_id);

-- Login sessions. expires_at is a Unix epoch in seconds (INTEGER).
CREATE TABLE sessions (
  token        TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at   INTEGER NOT NULL,
  ip_address   TEXT,
  user_agent   TEXT,
  last_seen_at TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_sessions_user ON sessions(user_id, expires_at);

CREATE TABLE password_resets (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  channel    TEXT NOT NULL DEFAULT 'internal',
  expires_at INTEGER NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- One audit trail for the whole platform. Append-only (triggers at the bottom).
-- before_json / after_json hold the changed row so "who changed what" is answerable.
CREATE TABLE audit_log (
  id            TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_role    TEXT,
  action        TEXT NOT NULL,              -- e.g. 'payment.verify', 'booking.cancel'
  entity_type   TEXT NOT NULL,
  entity_id     TEXT,
  before_json   TEXT,
  after_json    TEXT,
  reason        TEXT,
  ip_address    TEXT,
  user_agent    TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id, created_at);
CREATE INDEX idx_audit_actor  ON audit_log(actor_user_id, created_at);

-- ============================================================================
--  SECTION 2 - COMPANIES AND COMPANY APPLICATIONS
-- ============================================================================

-- The company itself (one row, forever). Application != company: an application
-- that is approved points at this row, it does not create a second identity.
CREATE TABLE companies (
  id                  TEXT PRIMARY KEY,
  name_ar             TEXT NOT NULL,
  name_en             TEXT,
  license_number      TEXT UNIQUE,
  license_expires_on  TEXT,
  commercial_registry TEXT,
  responsible_person  TEXT,
  phone               TEXT,
  email               TEXT,
  whatsapp            TEXT,
  governorate         TEXT,
  address             TEXT,
  status              TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','suspended','restricted','inactive')),
  -- Booking deposit for this company: 30% unless the agreement says otherwise.
  default_deposit_percent INTEGER NOT NULL DEFAULT 30
                      CHECK (default_deposit_percent BETWEEN 0 AND 100),
  -- How many installments the balance may be split into when a customer picks
  -- the "deposit + installments" plan. The company decides this number.
  max_installments   INTEGER NOT NULL DEFAULT 3
                     CHECK (max_installments BETWEEN 1 AND 12),
  partnership_level   TEXT NOT NULL DEFAULT 'standard',
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- A company's onboarding request. company_id stays NULL until approval.
CREATE TABLE company_applications (
  id                 TEXT PRIMARY KEY,
  applicant_person_id TEXT NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
  company_id         TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  proposed_name_ar   TEXT NOT NULL,
  proposed_name_en   TEXT,
  license_number     TEXT,
  commercial_registry TEXT,
  responsible_person TEXT,
  phone              TEXT,
  email              TEXT,
  status             TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','submitted','under_review','needs_information',
                                       'resubmitted','approved','rejected','withdrawn','license_review')),
  submitted_at       TEXT,
  reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at        TEXT,
  notes              TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_company_app_status ON company_applications(status);

CREATE TABLE company_application_history (
  id             TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES company_applications(id) ON DELETE CASCADE,
  from_status    TEXT,
  to_status      TEXT NOT NULL,
  actor_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  note           TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Which logins belong to which company, and in what role. Company data isolation
-- (each company sees only its own rows) is built on this table.
CREATE TABLE company_users (
  id              TEXT PRIMARY KEY,
  company_id      TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_in_company TEXT NOT NULL DEFAULT 'viewer'
                  CHECK (role_in_company IN ('owner','manager','finance','viewer')),
  is_primary      INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  is_demo         INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (company_id, user_id)
) STRICT;

-- Metadata for every uploaded file (licences, passports, contracts, receipts).
-- The bytes live on disk; this table says who owns them and what they are.
CREATE TABLE documents (
  id                 TEXT PRIMARY KEY,
  owner_type         TEXT NOT NULL CHECK (owner_type IN
                     ('company','company_application','program','booking','contract',
                      'traveler','payment','refund','expense','settlement','internal_request')),
  owner_id           TEXT NOT NULL,
  kind               TEXT NOT NULL CHECK (kind IN
                     ('license','commercial_registry','passport','visa','contract','receipt',
                      'transfer_proof','expense_invoice','program_document','other')),
  file_path          TEXT NOT NULL,
  mime_type          TEXT,
  byte_size          INTEGER,
  uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  -- A company's upload waits for the administrator. The administrator's own
  -- uploads are approved when they land, because he is the one who approves.
  review_status      TEXT NOT NULL DEFAULT 'approved'
                     CHECK (review_status IN ('pending','approved')),
  reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at        TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_documents_owner ON documents(owner_type, owner_id);

-- A bonus the administrator decides on the overtime hours of one shift.
-- Not payroll: a sales person has no salary here, only commission on the
-- customers who book and close. This table records the decision, nothing else.
CREATE TABLE shift_bonuses (
  id                 TEXT PRIMARY KEY,
  work_session_id    TEXT NOT NULL REFERENCES sales_work_sessions(id) ON DELETE CASCADE,
  employee_id        TEXT NOT NULL REFERENCES sales_employees(id) ON DELETE CASCADE,
  overtime_seconds   INTEGER NOT NULL CHECK (overtime_seconds > 0),
  amount_piastres    INTEGER NOT NULL CHECK (amount_piastres > 0),
  note               TEXT,
  decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_shift_bonuses_session ON shift_bonuses(work_session_id);

-- A second shift in the same day is refused unless the administrator has
-- approved this employee for this day.
CREATE TABLE shift_exceptions (
  id                 TEXT PRIMARY KEY,
  employee_id        TEXT NOT NULL REFERENCES sales_employees(id) ON DELETE CASCADE,
  work_date          TEXT NOT NULL,
  reason             TEXT,
  granted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  granted_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at         TEXT,
  revoked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
) STRICT;

CREATE INDEX idx_shift_exceptions_day ON shift_exceptions(employee_id, work_date);

-- ============================================================================
--  SECTION 3 - AGREEMENTS AND COMMISSION RULES (decision 1 and decision 2)
-- ============================================================================
--  Every commercial agreement is one row. scope says how wide it is:
--    company  - the master agreement with the company
--    program  - an agreement about one program
--    trip     - an agreement about one scheduled trip
--    offer    - an agreement about one priced offer
--  Precedence when two agreements could both apply to a booking (decision 2):
--    offer  >  trip  >  program  >  company
--  The triggers at the bottom of this file refuse to create a second ACTIVE
--  agreement that overlaps in time with another active agreement of the same
--  scope on the same target. That is what "rules that prevent overlapping
--  agreements" means in the database.
CREATE TABLE agreements (
  id                 TEXT PRIMARY KEY,
  company_id         TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  scope              TEXT NOT NULL CHECK (scope IN ('offer','trip','program','company')),
  program_id         TEXT REFERENCES programs(id) ON DELETE RESTRICT,
  trip_id            TEXT REFERENCES trips(id) ON DELETE RESTRICT,
  offer_id           TEXT REFERENCES offers(id) ON DELETE RESTRICT,
  title              TEXT NOT NULL,
  contract_number    TEXT,
  status             TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','active','expired','terminated')),
  effective_from     TEXT NOT NULL,
  effective_to       TEXT,
  signed_at          TEXT,
  document_path      TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (
        (scope = 'company' AND program_id IS NULL     AND trip_id IS NULL     AND offer_id IS NULL)
     OR (scope = 'program' AND program_id IS NOT NULL AND trip_id IS NULL     AND offer_id IS NULL)
     OR (scope = 'trip'    AND trip_id IS NOT NULL    AND offer_id IS NULL)
     OR (scope = 'offer'   AND offer_id IS NOT NULL)
  ),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
) STRICT;

CREATE INDEX idx_agreements_company ON agreements(company_id, status);
CREATE INDEX idx_agreements_scope   ON agreements(scope, status);

-- The commission rate of an agreement, versioned by date. A rate change is a new
-- row, never an edit, so an old booking can still be explained.
-- Decision 1: the rate is a percentage of the booking value, different per company,
-- set when the admin creates the company account (the first row here).
CREATE TABLE agreement_commission_rules (
  id                 TEXT PRIMARY KEY,
  agreement_id       TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  rate_bp            INTEGER NOT NULL CHECK (rate_bp BETWEEN 0 AND 10000),
  base               TEXT NOT NULL DEFAULT 'booking_value'
                     CHECK (base IN ('booking_value')),
  min_piastres       INTEGER CHECK (min_piastres IS NULL OR min_piastres >= 0),
  max_piastres       INTEGER CHECK (max_piastres IS NULL OR max_piastres >= 0),
  effective_from     TEXT NOT NULL,
  effective_to       TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
) STRICT;

CREATE INDEX idx_agreement_rules ON agreement_commission_rules(agreement_id, effective_from);

CREATE TABLE agreement_history (
  id            TEXT PRIMARY KEY,
  agreement_id  TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  action        TEXT NOT NULL CHECK (action IN ('created','activated','rate_changed','terminated','expired')),
  from_status   TEXT,
  to_status     TEXT,
  old_rate_bp   INTEGER,
  new_rate_bp   INTEGER,
  note          TEXT,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  is_demo       INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- ============================================================================
--  SECTION 4 - CATALOG: PROGRAMS -> TRIPS -> OFFERS
-- ============================================================================
--  Program = what the trip is (Umrah economy, Hajj VIP...).
--  Trip    = a scheduled departure of that program with dates and seats.
--  Offer   = the price of that trip, valid for a period. Prices change, so an
--            offer is versioned and every booking freezes the price it used.
CREATE TABLE programs (
  id                 TEXT PRIMARY KEY,
  company_id         TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  category           TEXT NOT NULL CHECK (category IN ('umrah','hajj')),
  tier               TEXT NOT NULL DEFAULT 'standard'
                     CHECK (tier IN ('economy','standard','premium','vip')),
  title_ar           TEXT NOT NULL,
  title_en           TEXT,
  description_ar     TEXT,
  description_en     TEXT,
  duration_days      INTEGER CHECK (duration_days IS NULL OR duration_days > 0),
  hotel_tier         TEXT,
  distance_to_haram_m INTEGER,
  transport          TEXT,
  includes_json      TEXT NOT NULL DEFAULT '[]',
  image_url          TEXT,
  badge_ar           TEXT,
  badge_en           TEXT,
  sort_order         INTEGER NOT NULL DEFAULT 0,
  details_json       TEXT NOT NULL DEFAULT '{}',
  status             TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','active','archived')),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_programs_company ON programs(company_id, status);

CREATE TABLE trips (
  id              TEXT PRIMARY KEY,
  program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE RESTRICT,
  code            TEXT UNIQUE,
  departure_date  TEXT NOT NULL,
  return_date     TEXT NOT NULL,
  capacity        INTEGER CHECK (capacity IS NULL OR capacity > 0),
  seats_reserved  INTEGER NOT NULL DEFAULT 0 CHECK (seats_reserved >= 0),
  status          TEXT NOT NULL DEFAULT 'planned'
                  CHECK (status IN ('planned','open','full','departed','completed','cancelled')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (return_date >= departure_date),
  CHECK (capacity IS NULL OR seats_reserved <= capacity)
) STRICT;

CREATE INDEX idx_trips_program ON trips(program_id, departure_date);
CREATE INDEX idx_trips_status  ON trips(status, departure_date);

CREATE TABLE offers (
  id                      TEXT PRIMARY KEY,
  trip_id                 TEXT NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
  price_per_person_piastres INTEGER NOT NULL CHECK (price_per_person_piastres >= 0),
  currency                TEXT NOT NULL DEFAULT 'EGP',
  valid_from              TEXT NOT NULL,
  valid_to                TEXT,
  status                  TEXT NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft','active','expired','withdrawn')),
  version                 INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
) STRICT;

CREATE INDEX idx_offers_trip ON offers(trip_id, status);

-- Every price change, so "the price when this booking happened" is provable.
CREATE TABLE offer_price_history (
  id                        TEXT PRIMARY KEY,
  offer_id                  TEXT NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  old_price_per_person_piastres INTEGER,
  new_price_per_person_piastres INTEGER NOT NULL,
  changed_by_user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason                    TEXT,
  changed_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- ============================================================================
--  SECTION 5 - ACQUISITION, LEADS, REQUESTS AND SALES CRM
-- ============================================================================

CREATE TABLE channels (
  id      TEXT PRIMARY KEY,
  code    TEXT NOT NULL UNIQUE,             -- 'facebook','instagram','google','direct','referral'
  name_ar TEXT NOT NULL,
  name_en TEXT,
  kind    TEXT NOT NULL DEFAULT 'paid'
          CHECK (kind IN ('paid','organic','direct','referral','offline'))
) STRICT;

CREATE TABLE campaigns (
  id             TEXT PRIMARY KEY,
  channel_id     TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
  name           TEXT NOT NULL,
  external_id    TEXT,                      -- id in Meta/Google/TikTok
  budget_piastres INTEGER CHECK (budget_piastres IS NULL OR budget_piastres >= 0),
  starts_on      TEXT,
  ends_on        TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- A lead may exist before a person is verified (someone who filled a form).
-- First-touch attribution is never overwritten; every touch is a new row below.
CREATE TABLE leads (
  id          TEXT PRIMARY KEY,
  person_id   TEXT REFERENCES persons(id) ON DELETE SET NULL,
  full_name   TEXT,
  phone       TEXT,
  email       TEXT,
  channel_id  TEXT REFERENCES channels(id) ON DELETE SET NULL,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'new'
              CHECK (status IN ('new','contacted','qualified','converted','lost')),
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_leads_phone ON leads(phone);
CREATE INDEX idx_leads_status ON leads(status, created_at);

CREATE TABLE lead_attribution (
  id          TEXT PRIMARY KEY,
  lead_id     TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  channel_id  TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  touch_type  TEXT NOT NULL DEFAULT 'first'
              CHECK (touch_type IN ('first','last','multi')),
  touched_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- A customer inquiry about a program. The reference keeps the existing format
-- MQT-REQ-YYYYMMDD-XXXX that the current app already prints.
CREATE TABLE requests (
  id                 TEXT PRIMARY KEY,
  reference          TEXT NOT NULL UNIQUE,
  person_id          TEXT NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
  lead_id            TEXT REFERENCES leads(id) ON DELETE SET NULL,
  program_id         TEXT REFERENCES programs(id) ON DELETE SET NULL,
  trip_id            TEXT REFERENCES trips(id) ON DELETE SET NULL,
  travelers_count    INTEGER NOT NULL DEFAULT 1 CHECK (travelers_count >= 1),
  preferred_departure TEXT,
  notes              TEXT,
  whatsapp_status    TEXT NOT NULL DEFAULT 'ready_to_send'
                     CHECK (whatsapp_status IN ('ready_to_send','link_opened','sent','failed')),
  whatsapp_recipient TEXT,
  status             TEXT NOT NULL DEFAULT 'new'
                     CHECK (status IN ('new','assigned','contacted','qualified','opportunity',
                                       'booking_in_progress','booked','completed','lost','cancelled')),
  -- The request's own due date: two calendar days after creation, and an admin may
  -- edit it. It is not the first-response deadline and not the reassignment one.
  due_at             TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_requests_status ON requests(status, created_at);
CREATE INDEX idx_requests_person ON requests(person_id);

CREATE TABLE request_status_history (
  id            TEXT PRIMARY KEY,
  request_id    TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- The two time rules, kept as separate rows on purpose because they are different
-- rules (2 working hours to make a qualifying contact, 12 clock hours before the
-- lead can be reassigned). Pausing for off-hours and holidays is stored in
-- paused_seconds so the deadline stays auditable.
CREATE TABLE request_sla (
  id             TEXT PRIMARY KEY,
  request_id     TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  rule           TEXT NOT NULL CHECK (rule IN ('first_response_2h','reassignment_12h')),
  started_at     TEXT NOT NULL,
  due_at         TEXT NOT NULL,
  paused_seconds INTEGER NOT NULL DEFAULT 0 CHECK (paused_seconds >= 0),
  completed_at   TEXT,
  status         TEXT NOT NULL DEFAULT 'running'
                 CHECK (status IN ('running','paused','met','breached','cancelled')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (request_id, rule)
) STRICT;

CREATE INDEX idx_request_sla_due ON request_sla(status, due_at);

-- A request that a sales employee has qualified into a commercial opportunity.
CREATE TABLE opportunities (
  id            TEXT PRIMARY KEY,
  request_id    TEXT NOT NULL UNIQUE REFERENCES requests(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  stage         TEXT NOT NULL DEFAULT 'qualified'
                CHECK (stage IN ('qualified','opportunity','follow_up','booking_in_progress',
                                 'booked','completed','lost')),
  value_piastres INTEGER CHECK (value_piastres IS NULL OR value_piastres >= 0),
  lost_reason   TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_opportunities_owner ON opportunities(owner_user_id, stage);

-- Who owned the lead and when. A reassignment closes one row and opens the next,
-- so the 12-hour rule and the reclaim history stay readable.
CREATE TABLE lead_assignments (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  employee_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at       TEXT NOT NULL,
  unassigned_at     TEXT,
  assigned_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason            TEXT,
  -- What the transfer decision saw, so the notice can cite it instead of
  -- asserting it: how long the former assignee held the request, whether the
  -- contact check ran, and the last qualifying contact it found. A null
  -- last_contact_at with contact_checked = 1 means there was none.
  hours_held_minutes INTEGER,
  -- 'not_run' when the check never happened, 'found' when last_contact_at is the
  -- contact it saw, 'none' when it ran and found nothing. An explicit 'none'
  -- rather than a null, because null reads as "we did not look".
  contact_check      TEXT NOT NULL DEFAULT 'not_run' CHECK (contact_check IN ('not_run','found','none')),
  last_contact_at    TEXT,
  CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
) STRICT;

CREATE INDEX idx_lead_assignments_emp ON lead_assignments(employee_user_id, assigned_at);

-- Every logged interaction. A logged call or message is what satisfies the
-- 2-hour SLA; opening the page is not an action and writes no row here.
CREATE TABLE crm_activities (
  id              TEXT PRIMARY KEY,
  request_id      TEXT REFERENCES requests(id) ON DELETE CASCADE,
  opportunity_id  TEXT REFERENCES opportunities(id) ON DELETE CASCADE,
  employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind            TEXT NOT NULL CHECK (kind IN ('call','message','whatsapp','note','meeting','status_change')),
  direction       TEXT NOT NULL DEFAULT 'outbound'
                  CHECK (direction IN ('inbound','outbound','internal')),
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  outcome         TEXT,
  notes           TEXT,
  occurred_at     TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (request_id IS NOT NULL OR opportunity_id IS NOT NULL)
) STRICT;

CREATE INDEX idx_crm_activities_emp ON crm_activities(employee_user_id, occurred_at);
CREATE INDEX idx_crm_activities_req ON crm_activities(request_id, occurred_at);

CREATE TABLE crm_followups (
  id              TEXT PRIMARY KEY,
  opportunity_id  TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  employee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  due_at          TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','completed','cancelled','overdue')),
  purpose         TEXT,
  notes           TEXT,
  completed_at    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_crm_followups_due ON crm_followups(status, due_at);

-- ============================================================================
--  SECTION 6 - BOOKINGS, TRAVELERS, CONTRACTS
-- ============================================================================

-- The core commercial row: a customer, a company, a program/trip/offer and the
-- sales employee who closed it. Status follows the real journey:
--   draft -> reserved -> pending_company -> confirmed -> contract_pending ->
--   contract_signed -> travelling -> completed        (or cancelled / refunded)
CREATE TABLE bookings (
  id              TEXT PRIMARY KEY,
  reference       TEXT NOT NULL UNIQUE,     -- MQT-BKG-YYYYMMDD-XXXX
  person_id       TEXT NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
  request_id      TEXT REFERENCES requests(id) ON DELETE SET NULL,
  opportunity_id  TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
  company_id      TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE RESTRICT,
  trip_id         TEXT NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
  offer_id        TEXT NOT NULL REFERENCES offers(id) ON DELETE RESTRICT,
  sales_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','reserved','pending_company','confirmed',
                                    'contract_pending','contract_signed','travelling',
                                    'completed','cancelled','refunded','disputed')),
  travelers_count INTEGER NOT NULL DEFAULT 1 CHECK (travelers_count >= 1),
  currency        TEXT NOT NULL DEFAULT 'EGP',
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  confirmed_at    TEXT,
  completed_at    TEXT,
  cancelled_at    TEXT
) STRICT;

CREATE INDEX idx_bookings_person  ON bookings(person_id, created_at);
CREATE INDEX idx_bookings_company ON bookings(company_id, status);
CREATE INDEX idx_bookings_sales   ON bookings(sales_user_id, created_at);
CREATE INDEX idx_bookings_status  ON bookings(status, created_at);

-- The frozen commercial terms of one booking. This is the table that answers
-- "what was the price, the company rate and the sales amount when this booking
-- happened", forever, even after prices and agreements change.
-- One row per booking (UNIQUE booking_id).
CREATE TABLE booking_snapshots (
  id                       TEXT PRIMARY KEY,
  booking_id               TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  offer_price_piastres     INTEGER NOT NULL CHECK (offer_price_piastres >= 0),
  travelers_count          INTEGER NOT NULL CHECK (travelers_count >= 1),
  booking_value_piastres   INTEGER NOT NULL CHECK (booking_value_piastres >= 0),
  company_agreement_id     TEXT REFERENCES agreements(id) ON DELETE RESTRICT,
  company_rule_id          TEXT REFERENCES agreement_commission_rules(id) ON DELETE RESTRICT,
  company_commission_rate_bp INTEGER CHECK (company_commission_rate_bp BETWEEN 0 AND 10000),
  company_commission_piastres INTEGER NOT NULL DEFAULT 0 CHECK (company_commission_piastres >= 0),
  sales_commission_term_id TEXT REFERENCES sales_commission_terms(id) ON DELETE RESTRICT,
  sales_commission_piastres INTEGER NOT NULL DEFAULT 0 CHECK (sales_commission_piastres >= 0),
  payment_plan_type        TEXT NOT NULL DEFAULT 'full'
                           CHECK (payment_plan_type IN ('full','deposit_balance','deposit_installments')),
  deposit_piastres         INTEGER NOT NULL DEFAULT 0 CHECK (deposit_piastres >= 0),
  balance_piastres         INTEGER NOT NULL DEFAULT 0 CHECK (balance_piastres >= 0),
  installments_count       INTEGER NOT NULL DEFAULT 0 CHECK (installments_count >= 0),
  snapshot_json            TEXT,            -- the full offer + agreement as JSON, for the contract
  created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (booking_value_piastres = offer_price_piastres * travelers_count)
) STRICT;

-- One, two, or a group of travelers (decision 5). For a group the company's
-- program requires a name, a passport and a visa for every person, so those
-- columns are what the booking form must collect. The CHECK below refuses to
-- store a visa as issued without a passport number.
CREATE TABLE booking_travelers (
  id               TEXT PRIMARY KEY,
  booking_id       TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  full_name        TEXT NOT NULL,
  relation         TEXT NOT NULL DEFAULT 'self'
                   CHECK (relation IN ('self','spouse','child','parent','sibling','other')),
  birth_date       TEXT,
  passport_number  TEXT,
  passport_country TEXT,
  passport_expiry  TEXT,
  visa_status      TEXT NOT NULL DEFAULT 'not_required'
                   CHECK (visa_status IN ('not_required','pending','issued','rejected')),
  visa_number      TEXT,
  is_primary       INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (visa_status <> 'issued' OR passport_number IS NOT NULL)
) STRICT;

CREATE INDEX idx_booking_travelers ON booking_travelers(booking_id);
CREATE INDEX idx_travelers_passport ON booking_travelers(passport_number);

CREATE TABLE booking_status_history (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason        TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_booking_history ON booking_status_history(booking_id, created_at);

-- Decision 4: exactly ONE contract per booking. A family travelling together is
-- still one contract, and the family members are listed in contract_travelers.
CREATE TABLE contracts (
  id              TEXT PRIMARY KEY,
  booking_id      TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  contract_number TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','sent','signed','cancelled')),
  signed_at       TEXT,
  -- Both ways are allowed (decision 6): an uploaded signed scan, or an
  -- electronic signature inside the app.
  signature_method TEXT CHECK (signature_method IN ('scanned_upload','electronic')),
  -- The account that signed, not only the name typed into the box. A signature the
  -- platform cannot attribute to a user is a signature it cannot stand behind.
  signed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  document_path   TEXT,
  terms_json      TEXT,                     -- the terms as printed on this contract
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- The traveler names as written on the signed contract (a snapshot, because
-- travelers can be corrected later but a signed paper cannot).
CREATE TABLE contract_travelers (
  id              TEXT PRIMARY KEY,
  contract_id     TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  full_name       TEXT NOT NULL,
  passport_number TEXT,
  position        INTEGER NOT NULL DEFAULT 1 CHECK (position >= 1),
  UNIQUE (contract_id, position)
) STRICT;

CREATE TABLE contract_versions (
  id            TEXT PRIMARY KEY,
  contract_id   TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  version       INTEGER NOT NULL CHECK (version >= 1),
  document_path TEXT,
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (contract_id, version)
) STRICT;

-- A cancellation requested by the company (or by the customer through sales).
-- Decision 6: the company may cancel, the request goes to the admin, and the
-- admin's approval is what turns it into a refund.
-- Decision 8: there is NO cancellation penalty. No penalty column exists here
-- on purpose; a refund is the money the customer actually paid.
CREATE TABLE booking_cancellations (
  id                 TEXT PRIMARY KEY,
  booking_id         TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  internal_request_id TEXT REFERENCES internal_requests(id) ON DELETE SET NULL,
  reason             TEXT NOT NULL,
  -- Why a reviewer turned the cancellation down. Separate from `reason`, which
  -- is the customer's own reason for cancelling.
  rejection_reason   TEXT,
  requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  status             TEXT NOT NULL DEFAULT 'requested'
                     CHECK (status IN ('requested','approved','rejected','refunded')),
  reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at        TEXT,
  refund_id          TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_cancellations_status ON booking_cancellations(status, created_at);

-- ============================================================================
--  SECTION 7 - MONEY IN: PAYMENT PLANS AND CUSTOMER PAYMENTS
-- ============================================================================
--  Decision 6: the customer ALWAYS pays Miqat. The company never receives money
--  from the customer, so there is no "paid to company" column anywhere.
--  Decision 7: currency is EGP, and "taxes and fees" means the payment gateway
--  fee (InstaPay / Vodafone Cash / card), stored as gateway_fee_piastres.
--  Decision 9: three plans - pay in full, deposit + balance, deposit + installments.

-- The plan chosen for a booking. The company decides how many installments.
CREATE TABLE payment_plans (
  id                 TEXT PRIMARY KEY,
  booking_id         TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  plan_type          TEXT NOT NULL CHECK (plan_type IN ('full','deposit_balance','deposit_installments')),
  currency           TEXT NOT NULL DEFAULT 'EGP',
  deposit_piastres   INTEGER NOT NULL DEFAULT 0 CHECK (deposit_piastres >= 0),
  balance_piastres   INTEGER NOT NULL DEFAULT 0 CHECK (balance_piastres >= 0),
  installments_count INTEGER NOT NULL DEFAULT 0 CHECK (installments_count >= 0),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (
        (plan_type = 'full'                AND deposit_piastres = 0 AND installments_count = 0)
     OR (plan_type = 'deposit_balance'     AND deposit_piastres > 0 AND installments_count = 0)
     OR (plan_type = 'deposit_installments' AND deposit_piastres > 0 AND installments_count >= 1)
  )
) STRICT;

-- What is due, when. One row for the deposit, one for the balance or one per
-- installment. paid_piastres is updated as money arrives, so a partly paid
-- installment is visible without guessing.
CREATE TABLE payment_schedule (
  id               TEXT PRIMARY KEY,
  payment_plan_id  TEXT NOT NULL REFERENCES payment_plans(id) ON DELETE CASCADE,
  sequence         INTEGER NOT NULL CHECK (sequence >= 1),
  kind             TEXT NOT NULL CHECK (kind IN ('deposit','balance','installment')),
  due_date         TEXT,
  amount_piastres  INTEGER NOT NULL CHECK (amount_piastres > 0),
  paid_piastres    INTEGER NOT NULL DEFAULT 0 CHECK (paid_piastres >= 0),
  status           TEXT NOT NULL DEFAULT 'due'
                   CHECK (status IN ('due','partially_paid','paid','overdue','waived','cancelled')),
  -- When the status last moved, so «متأخر» carries the date it became true
  -- instead of only the state. Written by moneyRepo.markOverdueInstalments.
  status_changed_at TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (payment_plan_id, sequence),
  CHECK (paid_piastres <= amount_piastres)
) STRICT;

CREATE INDEX idx_schedule_due ON payment_schedule(status, due_date);

-- One attempt at collecting money from the customer. reference keeps the
-- existing format MQT-PAY-YYYYMMDD-XXXXX. idempotency_key stops a double click
-- from charging twice.
CREATE TABLE payments (
  id                  TEXT PRIMARY KEY,
  reference           TEXT NOT NULL UNIQUE,
  booking_id          TEXT NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  schedule_id         TEXT REFERENCES payment_schedule(id) ON DELETE SET NULL,
  payer_person_id     TEXT NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
  -- The channels Miqat offers, kept apart by kind: a card or Fawry is a direct
  -- merchant channel, a wallet or a transfer only looks like one. 'wallet' stays
  -- for rows written before the named wallets existed.
  --
  -- InstaPay is stored but not confirmed: no gateway has said in writing that it
  -- covers it, so nothing may present it as covered.
  method              TEXT NOT NULL CHECK (method IN
                      ('card','fawry','instapay','vodafone_cash','etisalat_cash',
                       'bank_transfer','cash','wallet')),
  amount_piastres     INTEGER NOT NULL CHECK (amount_piastres > 0),
  gateway_fee_piastres INTEGER NOT NULL DEFAULT 0 CHECK (gateway_fee_piastres >= 0),
  currency            TEXT NOT NULL DEFAULT 'EGP',
  status              TEXT NOT NULL DEFAULT 'initiated'
                      CHECK (status IN ('initiated','pending','paid','failed','cancelled',
                                        'refunded','partially_refunded')),
  external_reference  TEXT,                 -- gateway transaction id
  idempotency_key     TEXT UNIQUE,
  -- The gateway fee is charged to the customer on top of the amount (decision 7).
  fee_charged_to      TEXT NOT NULL DEFAULT 'customer'
                      CHECK (fee_charged_to IN ('customer','miqat')),
  verification_status TEXT NOT NULL DEFAULT 'pending_review'
                      CHECK (verification_status IN ('pending_review','verified','flagged')),
  verification_notes  TEXT,
  received_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at         TEXT,
  paid_at             TEXT,
  failure_reason      TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_payments_booking ON payments(booking_id, status);
CREATE INDEX idx_payments_status  ON payments(status, created_at);
CREATE INDEX idx_payments_payer   ON payments(payer_person_id);

-- A single payment can cover more than one schedule line (deposit + first
-- installment). This table says how much of the payment went where.
CREATE TABLE payment_allocations (
  id              TEXT PRIMARY KEY,
  payment_id      TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  schedule_id     TEXT NOT NULL REFERENCES payment_schedule(id) ON DELETE RESTRICT,
  amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (payment_id, schedule_id)
) STRICT;

-- A correction is a NEW record linked to the payment it corrects; the payment
-- row itself is never edited, because the ledger is append-only and the original
-- amount has to stay readable beside the corrected one. The reason is mandatory:
-- a corrected figure with no stated reason is an amount nobody can explain later.
CREATE TABLE payment_corrections (
  id                        TEXT PRIMARY KEY,
  payment_id                TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  corrected_amount_piastres INTEGER NOT NULL CHECK (corrected_amount_piastres > 0),
  reason                    TEXT NOT NULL,
  created_by_user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_payment_corrections_payment ON payment_corrections(payment_id, created_at);

-- A refund is a NEW record linked to the payment it reverses; the original
-- payment is never edited away. Decision 6: only the admin approves it.
-- Decision 8: no penalty is subtracted.
CREATE TABLE refunds (
  id                   TEXT PRIMARY KEY,
  reference            TEXT NOT NULL UNIQUE,   -- MQT-REF-YYYYMMDD-XXXX
  booking_id           TEXT NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  payment_id           TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  amount_piastres      INTEGER NOT NULL CHECK (amount_piastres > 0),
  currency             TEXT NOT NULL DEFAULT 'EGP',
  -- Full is the normal path. Partial exists for amounts a bank cannot return in
  -- one transfer. Both need admin approval (decision 3).
  refund_type          TEXT NOT NULL DEFAULT 'full' CHECK (refund_type IN ('full','partial')),
  reason               TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'requested'
                       CHECK (status IN ('requested','approved','rejected','paid')),
  requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at          TEXT,
  executed_at          TEXT,
  -- "we sent it" and "they got it" are two different facts.
  transferred_at       TEXT,
  transfer_reference   TEXT,
  customer_confirmed_at TEXT,
  -- a scheduled chase: when, and who it is waiting on.
  reminder_due_at      TEXT,
  reminder_waiting_on  TEXT,
  -- A wire can bounce. "the bank refused it" is its own fact, kept apart from
  -- the approval that sent it: failed_at + failure_reason, cleared on a retry.
  failed_at            TEXT,
  failure_reason       TEXT,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- One row per actual transfer against a refund request. A request can be paid in
-- parts: the request is closed when the sum of its non-failed executions reaches
-- the amount the request approved. The row is append-only in spirit: a failed
-- execution keeps its row and gains failed_at, it is never deleted.
CREATE TABLE IF NOT EXISTS refund_executions (
  id                  TEXT PRIMARY KEY,
  refund_id           TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  amount_piastres     INTEGER NOT NULL CHECK (amount_piastres > 0),
  -- Who recorded this transfer. NULL only on rows backfilled from a refund that
  -- was already marked paid before executions existed: nothing recorded the
  -- actor then, and inventing one would be a lie in an audit trail.
  executed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  executed_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  bank_reference      TEXT,
  method              TEXT,
  -- What the caller sent, so a double press records one execution and not two.
  idempotency_key     TEXT,
  failed_at           TEXT,
  failure_reason      TEXT,
  -- operator: entered by a person on the refund page. backfill: reconstructed
  -- from a refund row that was already paid before this table existed.
  source              TEXT NOT NULL DEFAULT 'operator',
  note                TEXT,
  UNIQUE (refund_id, idempotency_key)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_refund_executions_refund ON refund_executions(refund_id, executed_at);

-- Internal notes on a refund: append-only, who wrote it and when.
CREATE TABLE IF NOT EXISTS refund_notes (
  id             TEXT PRIMARY KEY,
  refund_id      TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  body           TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Changing the amount a customer is owed is a money move, so it goes through
-- the admin approval path and the previous amount stays on the row.
CREATE TABLE IF NOT EXISTS refund_adjustments (
  id                       TEXT PRIMARY KEY,
  refund_id                TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  previous_amount_piastres INTEGER NOT NULL CHECK (previous_amount_piastres > 0),
  new_amount_piastres      INTEGER NOT NULL CHECK (new_amount_piastres > 0),
  reason                   TEXT NOT NULL,
  status                   TEXT NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending','approved','rejected','superseded')),
  requested_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  approval_id              TEXT REFERENCES approvals(id) ON DELETE SET NULL,
  created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at               TEXT
) STRICT;

-- A dispute is a state on the refund: while one is open the refund cannot be
-- approved.
CREATE TABLE IF NOT EXISTS refund_disputes (
  id                  TEXT PRIMARY KEY,
  refund_id           TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  reason              TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution          TEXT,
  opened_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  opened_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at         TEXT
) STRICT;

CREATE INDEX idx_refunds_status ON refunds(status, created_at);

-- ============================================================================
--  SECTION 8 - THE LEDGER, COMPANY SETTLEMENTS, EXPENSES, APPROVALS
-- ============================================================================
--  The ledger is the book of record. Every row is one debit or one credit.
--  Rows are append-only: the triggers at the bottom refuse UPDATE and DELETE.
--  Totals on dashboards are computed from here; nothing is stored twice.

CREATE TABLE ledger_accounts (
  code    TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  kind    TEXT NOT NULL CHECK (kind IN ('asset','liability','income','expense','equity'))
) STRICT;

CREATE TABLE ledger_entries (
  id              TEXT PRIMARY KEY,
  entry_group_id  TEXT NOT NULL,            -- rows of one balanced entry share this
  account_code    TEXT NOT NULL REFERENCES ledger_accounts(code) ON DELETE RESTRICT,
  direction       TEXT NOT NULL CHECK (direction IN ('debit','credit')),
  amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0),
  currency        TEXT NOT NULL DEFAULT 'EGP',
  booking_id      TEXT REFERENCES bookings(id) ON DELETE RESTRICT,
  payment_id      TEXT REFERENCES payments(id) ON DELETE RESTRICT,
  refund_id       TEXT REFERENCES refunds(id) ON DELETE RESTRICT,
  settlement_id   TEXT REFERENCES company_settlements(id) ON DELETE RESTRICT,
  expense_id      TEXT REFERENCES expenses(id) ON DELETE RESTRICT,
  payroll_id      TEXT REFERENCES payroll_records(id) ON DELETE RESTRICT,
  payout_id       TEXT REFERENCES commission_payouts(id) ON DELETE RESTRICT,
  description     TEXT,
  occurred_at     TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_ledger_group   ON ledger_entries(entry_group_id);
CREATE INDEX idx_ledger_booking ON ledger_entries(booking_id, occurred_at);
CREATE INDEX idx_ledger_account ON ledger_entries(account_code, occurred_at);

-- Miqat pays the company AFTER the customer has closed the booking and paid.
-- One settlement per booking: the money Miqat holds for that company, minus
-- Miqat's own commission. A later top-up payment is a second row (sequence 2).
CREATE TABLE company_settlements (
  id                      TEXT PRIMARY KEY,
  reference               TEXT NOT NULL UNIQUE,   -- MQT-SET-YYYYMMDD-XXXX
  company_id              TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  booking_id              TEXT NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  sequence                INTEGER NOT NULL DEFAULT 1 CHECK (sequence >= 1),
  customer_paid_piastres  INTEGER NOT NULL CHECK (customer_paid_piastres >= 0),
  miqat_commission_piastres INTEGER NOT NULL CHECK (miqat_commission_piastres >= 0),
  amount_piastres         INTEGER NOT NULL CHECK (amount_piastres >= 0),
  currency                TEXT NOT NULL DEFAULT 'EGP',
  -- The ladder the screen shows: eligible (مؤهلة للمراجعة) sits after a
  -- settlement is prepared and before admin approval, returned (معادة للتعديل)
  -- is the bounce back to the preparer. Neither changes the four cards, which
  -- count prepared / approved / executed / confirmed only.
  status                  TEXT NOT NULL DEFAULT 'prepared'
                          CHECK (status IN ('eligible','prepared','returned','approved','executed','confirmed','cancelled')),
  prepared_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  executed_at             TEXT,
  bank_reference          TEXT,
  -- The last rung: the company saying it received the money. Recorded when the
  -- desk hears from the company, with who recorded it and when, because the
  -- confirmation is what closes the settlement and nothing else moves it.
  confirmed_at            TEXT,
  confirmed_by_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  confirmation_note       TEXT,
  notes                   TEXT,
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (booking_id, sequence),
  CHECK (amount_piastres = customer_paid_piastres - miqat_commission_piastres)
) STRICT;

CREATE INDEX idx_settlements_company ON company_settlements(company_id, status);
CREATE INDEX idx_settlements_booking ON company_settlements(booking_id);

-- ============================================================================
--  SECTION 8b - REPORTS AND BACKUPS
--  Both are records of something that really ran. A report row is written when
--  a report file was produced and its size counted on disk; a backup row is
--  written when a copy of the database was made and hashed. Nothing here is
--  seeded: an empty table means nothing has run yet.
-- ============================================================================

CREATE TABLE report_templates (
  id                 TEXT PRIMARY KEY,
  reference          TEXT NOT NULL UNIQUE,
  kind               TEXT NOT NULL,
  title_ar           TEXT NOT NULL,
  title_en           TEXT,
  frequency          TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
  recipients         TEXT NOT NULL,
  format             TEXT NOT NULL DEFAULT 'xlsx',
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')),
  next_run_at        TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE report_runs (
  id                 TEXT PRIMARY KEY,
  reference          TEXT NOT NULL UNIQUE,
  kind               TEXT NOT NULL,
  title_ar           TEXT NOT NULL,
  title_en           TEXT,
  period_from        TEXT,
  period_to          TEXT,
  scope              TEXT NOT NULL DEFAULT 'internal',
  row_count          INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  size_bytes         INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  format             TEXT NOT NULL DEFAULT 'xlsx',
  file_path          TEXT,
  status             TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','failed')),
  failure_reason     TEXT,
  template_id        TEXT REFERENCES report_templates(id) ON DELETE SET NULL,
  generated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_report_runs_kind ON report_runs(kind, created_at);

CREATE TABLE backup_runs (
  id                 TEXT PRIMARY KEY,
  reference          TEXT NOT NULL UNIQUE,
  kind               TEXT NOT NULL CHECK (kind IN ('backup','restore')),
  trigger_source     TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_source IN ('manual','scheduled')),
  scope              TEXT NOT NULL DEFAULT 'full',
  file_path          TEXT,
  size_bytes         INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  sha256             TEXT,
  integrity          TEXT NOT NULL DEFAULT 'pending' CHECK (integrity IN ('verified','mismatch','pending')),
  status             TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','success','failed')),
  failure_reason     TEXT,
  restored_from_id   TEXT REFERENCES backup_runs(id) ON DELETE SET NULL,
  live_swap          INTEGER NOT NULL DEFAULT 0 CHECK (live_swap IN (0,1)),
  note               TEXT,
  started_at         TEXT NOT NULL,
  finished_at        TEXT,
  duration_ms        INTEGER,
  actor_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_backup_runs_kind ON backup_runs(kind, created_at);

CREATE TABLE expenses (
  id                  TEXT PRIMARY KEY,
  category            TEXT NOT NULL,
  description         TEXT NOT NULL,
  amount_piastres     INTEGER NOT NULL CHECK (amount_piastres > 0),
  currency            TEXT NOT NULL DEFAULT 'EGP',
  spent_on            TEXT NOT NULL,
  paid_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  status              TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','pending_approval','approved','rejected','paid')),
  approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at         TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- One approval mechanism for every sensitive action (refund, expense, settlement,
-- correction, account creation). The target is named by type + id.
CREATE TABLE approvals (
  id                  TEXT PRIMARY KEY,
  target_type         TEXT NOT NULL CHECK (target_type IN
                      ('refund','expense','settlement','financial_correction',
                       'account_creation','permission_change')),
  target_id           TEXT NOT NULL,
  requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','approved','rejected')),
  decided_at          TEXT,
  note                TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_approvals_target ON approvals(target_type, target_id, status);

CREATE TABLE reconciliation_cases (
  id                 TEXT PRIMARY KEY,
  kind               TEXT NOT NULL CHECK (kind IN ('booking','payment','transfer','refund','expense','payroll')),
  booking_id         TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  payment_id         TEXT REFERENCES payments(id) ON DELETE SET NULL,
  settlement_id      TEXT REFERENCES company_settlements(id) ON DELETE SET NULL,
  difference_piastres INTEGER NOT NULL,
  explanation        TEXT,
  status             TEXT NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open','investigating','resolved','written_off')),
  owner_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  -- Who opened the case, beside who owns it now: the owner can change hands, the
  -- person who opened it cannot.
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolved_at        TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- ============================================================================
--  SECTION 9 - SALES COMMISSIONS AND PAYROLL
-- ============================================================================
--  Sales commission is a FIXED AMOUNT PER BOOKING (200-250 EGP), not a percentage.
--  The admin sets the amount when creating the employee's account, and can change
--  it later; each value is a dated row here, so an old booking keeps the amount
--  it was sold under. The booking snapshot copies the amount it used.
CREATE TABLE sales_commission_terms (
  id                 TEXT PRIMARY KEY,
  employee_user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount_piastres    INTEGER NOT NULL CHECK (amount_piastres >= 0),
  currency           TEXT NOT NULL DEFAULT 'EGP',
  effective_from     TEXT NOT NULL,
  effective_to       TEXT,
  note               TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
) STRICT;

CREATE INDEX idx_commission_terms_emp ON sales_commission_terms(employee_user_id, effective_from);

-- One row per booking per sales employee. status is the three-condition ladder
-- from the business rules; the three timestamps are the evidence for each
-- condition, filled by the financial engine from real records, never by hand:
--   pending_booking_completion -> bookings.completed_at
--   pending_miqat_commission   -> the ledger showing Miqat's commission received
--   pending_company_transfer   -> company_settlements.status = 'executed'
--   eligible -> awaiting_approval -> approved -> paid
CREATE TABLE sales_commission_accruals (
  id                         TEXT PRIMARY KEY,
  booking_id                 TEXT NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  sales_user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  term_id                    TEXT REFERENCES sales_commission_terms(id) ON DELETE RESTRICT,
  amount_piastres            INTEGER NOT NULL CHECK (amount_piastres >= 0),
  currency                   TEXT NOT NULL DEFAULT 'EGP',
  status                     TEXT NOT NULL DEFAULT 'pending_booking_completion'
                             CHECK (status IN ('pending_booking_completion','pending_miqat_commission',
                                               'pending_company_transfer','eligible','awaiting_approval',
                                               'approved','paid','reversed')),
  booking_completed_at       TEXT,
  miqat_commission_received_at TEXT,
  company_transfer_completed_at TEXT,
  eligible_at                TEXT,
  approved_by_user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at                TEXT,
  paid_at                    TEXT,
  created_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (booking_id, sales_user_id)
) STRICT;

CREATE INDEX idx_accruals_status ON sales_commission_accruals(status, sales_user_id);

-- A payout run per employee (usually monthly). Items point at the accruals paid.
CREATE TABLE commission_payouts (
  id                  TEXT PRIMARY KEY,
  employee_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  period_start        TEXT NOT NULL,
  period_end          TEXT NOT NULL,
  total_piastres      INTEGER NOT NULL DEFAULT 0 CHECK (total_piastres >= 0),
  status              TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','approved','paid')),
  approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  paid_at             TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (period_end >= period_start)
) STRICT;

-- One accrual may be paid in more than one entry: a commission can be paid in
-- parts. The unique index that used to sit on accrual_id is gone; the rule that
-- protects the money (the sum of items against an accrual never exceeds the
-- accrual's amount) is enforced in commissionRepo, which every writer goes
-- through, and refused by the route with the remaining amount named.
CREATE TABLE commission_payout_items (
  id              TEXT PRIMARY KEY,
  payout_id       TEXT NOT NULL REFERENCES commission_payouts(id) ON DELETE CASCADE,
  accrual_id      TEXT NOT NULL REFERENCES sales_commission_accruals(id) ON DELETE RESTRICT,
  amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_payout_items_accrual ON commission_payout_items(accrual_id);

-- Accounts employees earn a fixed monthly salary (5,000 EGP today) plus bonuses,
-- and never a sales commission. Same dated-row pattern as commission terms.
CREATE TABLE employee_compensation (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  monthly_salary_piastres INTEGER NOT NULL CHECK (monthly_salary_piastres >= 0),
  currency               TEXT NOT NULL DEFAULT 'EGP',
  effective_from         TEXT NOT NULL,
  effective_to           TEXT,
  created_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
) STRICT;

CREATE INDEX idx_compensation_user ON employee_compensation(user_id, effective_from);

CREATE TABLE payroll_records (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  period_year          INTEGER NOT NULL CHECK (period_year BETWEEN 2000 AND 2100),
  period_month         INTEGER NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  salary_piastres      INTEGER NOT NULL CHECK (salary_piastres >= 0),
  bonus_piastres       INTEGER NOT NULL DEFAULT 0 CHECK (bonus_piastres >= 0),
  deductions_piastres  INTEGER NOT NULL DEFAULT 0 CHECK (deductions_piastres >= 0),
  net_piastres         INTEGER NOT NULL CHECK (net_piastres >= 0),
  status               TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','approved','paid')),
  approved_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  paid_at              TEXT,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, period_year, period_month),
  CHECK (net_piastres = salary_piastres + bonus_piastres - deductions_piastres)
) STRICT;

-- ============================================================================
--  SECTION 10 - INTERNAL REQUESTS (2-hour SLA), NOTIFICATIONS, TASKS
-- ============================================================================

-- Every request that travels between parties inside the platform and carries the
-- 2-working-hour SLA (decision 10): the company asks to change a program or a
-- trip, the company cancels a booking, sales asks a company something, accounts
-- asks for a missing document.
CREATE TABLE internal_requests (
  id                  TEXT PRIMARY KEY,
  reference           TEXT NOT NULL UNIQUE,   -- MQT-INT-YYYYMMDD-XXXX
  kind                TEXT NOT NULL CHECK (kind IN
                      ('program_change','trip_change','booking_cancellation','document_request',
                       'sales_to_company','accounts_query','other')),
  company_id          TEXT REFERENCES companies(id) ON DELETE SET NULL,
  booking_id          TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  program_id          TEXT REFERENCES programs(id) ON DELETE SET NULL,
  trip_id             TEXT REFERENCES trips(id) ON DELETE SET NULL,
  requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_to_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  title               TEXT NOT NULL,
  details             TEXT,
  payload_json        TEXT,                   -- the exact change that was asked for
  -- executed and rejected are the two states that mean the request is finished:
  -- the screens print them as «منفّذ» and «مرفوض». Everything else is still open
  -- work, including answered and overdue.
  status              TEXT NOT NULL DEFAULT 'open'
                      CHECK (status IN ('open','in_progress','answered','closed','cancelled','overdue','executed','rejected')),
  sla_due_at          TEXT,
  first_response_at   TEXT,
  closed_at           TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_internal_requests_status ON internal_requests(status, sla_due_at);
CREATE INDEX idx_internal_requests_company ON internal_requests(company_id, created_at);

-- What a user is told. A notification never grants access: it links to a record
-- the recipient must still be allowed to open.
CREATE TABLE notifications (
  id                TEXT PRIMARY KEY,
  recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  portal            TEXT NOT NULL CHECK (portal IN ('customer','company','sales','accounts','admin')),
  category          TEXT NOT NULL,
  title_ar          TEXT NOT NULL,
  title_en          TEXT,
  body_ar           TEXT,
  body_en           TEXT,
  entity_type       TEXT,
  entity_id         TEXT,
  action_url        TEXT,
  priority          TEXT NOT NULL DEFAULT 'normal'
                    CHECK (priority IN ('low','normal','high','urgent')),
  requires_action   INTEGER NOT NULL DEFAULT 0 CHECK (requires_action IN (0,1)),
  is_read           INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  read_at           TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_notifications_user ON notifications(recipient_user_id, is_read, created_at);

-- Page 10 task list. Completing a task never approves the underlying financial
-- operation; that needs an approval row.
CREATE TABLE tasks (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL,
  description        TEXT,
  source_module      TEXT NOT NULL,
  department         TEXT NOT NULL CHECK (department IN ('accounts','admin','company','sales')),
  assigned_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  entity_type        TEXT,
  entity_id          TEXT,
  priority           TEXT NOT NULL DEFAULT 'normal'
                     CHECK (priority IN ('low','normal','high','urgent')),
  status             TEXT NOT NULL DEFAULT 'new'
                     CHECK (status IN ('new','pending','in_progress','waiting_information',
                                       'waiting_approval','completed','cancelled','reopened')),
  due_at             TEXT,
  notes              TEXT,
  completed_at       TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_tasks_assignee ON tasks(assigned_user_id, status, due_at);
CREATE INDEX idx_tasks_department ON tasks(department, status);

CREATE TABLE task_status_history (
  id            TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- The chronological "what happened" feed used by every dashboard.
-- What one person must not see in the interface: a whole page, or one element
-- inside a page. Everything is visible by default; a row here is the exception.
-- Un-hiding clears shown_at and keeps the row as history.
CREATE TABLE hidden_ui_items (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN ('page','element')),
  -- A page route ('/admin-daily-requests.html') or an element selector
  -- ('#perm-source', '[data-perm-approve]').
  target            TEXT NOT NULL,
  -- For an element, the page it lives on; NULL for a page.
  page_route        TEXT,
  reason            TEXT,
  -- The server-side capability this hidden thing denies. NULL means the hiding
  -- is display only. A capability is what the route checks, so hiding a button
  -- and refusing the action behind it are the same decision recorded once.
  capability        TEXT,
  -- A row-level denial names the row it covers (for example one request id);
  -- NULL or '*' means the capability is denied outright.
  capability_scope  TEXT,
  hidden_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  hidden_at         TEXT NOT NULL,
  shown_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  shown_at          TEXT
) STRICT;

CREATE INDEX idx_hidden_ui_user ON hidden_ui_items(user_id, kind);
-- One active row per thing per person; the history rows keep their own ids.
CREATE UNIQUE INDEX idx_hidden_ui_active
  ON hidden_ui_items(user_id, kind, target, COALESCE(page_route,''))
  WHERE shown_at IS NULL;

CREATE TABLE activity_events (
  id            TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  entity_type   TEXT NOT NULL,
  entity_id     TEXT,
  action        TEXT NOT NULL,
  description   TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_activity_entity ON activity_events(entity_type, entity_id, created_at);

-- ============================================================================
--  SECTION 10B - STAFF PROFILES AND COMPANY NOTIFICATIONS
-- ============================================================================

-- The employee details a portal shows next to a login: employee code,
-- department and job title. The login itself stays in users.
-- A permission an employee asks the administration to grant. The employee's
-- role permissions live in roles.permissions_json; this is the request to widen
-- them, kept with its reason and the decision made on it.
-- One row per bulk import run, and one row per rejected line inside it. The
-- counts on the batch are the numbers the screen prints; the error rows are what
-- a person reads when a file does not load.
CREATE TABLE IF NOT EXISTS import_batches (
  id                TEXT PRIMARY KEY,
  reference         TEXT NOT NULL UNIQUE,
  file_name         TEXT NOT NULL,
  total_rows        INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  valid_rows        INTEGER NOT NULL DEFAULT 0 CHECK (valid_rows >= 0),
  duplicate_rows    INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  error_rows        INTEGER NOT NULL DEFAULT 0 CHECK (error_rows >= 0),
  status            TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','validated','committed','failed')),
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  committed_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_import_batches_status ON import_batches(status, created_at);

CREATE TABLE IF NOT EXISTS import_batch_errors (
  id           TEXT PRIMARY KEY,
  batch_id     TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number   INTEGER NOT NULL CHECK (row_number >= 1),
  column_name  TEXT,
  message      TEXT NOT NULL,
  raw_line     TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_import_batch_errors ON import_batch_errors(batch_id, row_number);

-- An invitation to create an account. One open invitation per phone number, so a
-- second invite to the same number cannot sit beside the first.
CREATE TABLE IF NOT EXISTS invitations (
  id                 TEXT PRIMARY KEY,
  reference          TEXT NOT NULL UNIQUE,
  phone              TEXT NOT NULL,
  email              TEXT,
  role               TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','sent','accepted','expired','revoked')),
  invited_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  accepted_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  expires_at         TEXT NOT NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_open_phone ON invitations(phone)
  WHERE status IN ('pending','sent');
CREATE INDEX IF NOT EXISTS idx_invitations_status ON invitations(status, expires_at);

CREATE TABLE permission_requests (
  id             TEXT PRIMARY KEY,
  reference      TEXT NOT NULL UNIQUE,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Which workspace the employee filed it from. The administration reads both
  -- in one queue; the source only says where it came from.
  source         TEXT NOT NULL DEFAULT 'accounts'
                 CHECK (source IN ('accounts','sales')),
  -- The sales employee row when the request came from the sales workspace.
  sales_employee_id TEXT,
  -- The wording the requesting screen uses for the permission, when it has one.
  permission_label_ar TEXT,
  permission_label_en TEXT,
  permission_key TEXT NOT NULL,
  reason         TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open','approved','rejected')),
  decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  decided_at     TEXT,
  -- What the administrator wrote when deciding: the rejection reason, or a note
  -- on an approval. NULL while the request is still open.
  decision_note  TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_permission_requests_user ON permission_requests(user_id, created_at);

-- A permission granted to one employee on top of their role. Approving a
-- permission request writes one of these; revoking it stamps revoked_at and
-- leaves the record in place. The effective permission set is the role's
-- roles.permissions_json plus this employee's active grants.
CREATE TABLE employee_permission_grants (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key     TEXT NOT NULL,
  request_id         TEXT REFERENCES permission_requests(id) ON DELETE SET NULL,
  granted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  granted_at         TEXT NOT NULL,
  revoked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at         TEXT,
  revoke_note        TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_permission_grants_user ON employee_permission_grants(user_id, permission_key);
CREATE UNIQUE INDEX idx_permission_grants_active
  ON employee_permission_grants(user_id, permission_key) WHERE revoked_at IS NULL;

CREATE TABLE staff_profiles (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  employee_code   TEXT NOT NULL UNIQUE,
  department_ar   TEXT,
  department_en   TEXT,
  role_title_ar   TEXT,
  role_title_en   TEXT,
  whatsapp        TEXT,
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','inactive')),
  -- The desk's own availability flag, set from the program-changes page.
  presence        TEXT NOT NULL DEFAULT 'offline',
  -- Per-employee settings saved from the workspace: notification preferences and
  -- display preferences, as JSON. NULL means the employee never saved any.
  notification_prefs TEXT,
  display_prefs      TEXT,
  -- The employee's own new-login alert switch: 1 on, 0 off, NULL never saved.
  -- Kept apart from notification_prefs so the notification settings page and
  -- this switch never overwrite each other.
  security_alerts    INTEGER CHECK (security_alerts IN (0,1))
                  CHECK (presence IN ('online_available','online_busy','offline')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- What the platform tells a company: a new booking, a reported payment, a
-- program change. Addressed to the company, so every company user sees it.
CREATE TABLE company_notifications (
  id                 TEXT PRIMARY KEY,
  company_id         TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  type               TEXT NOT NULL,
  title_ar           TEXT NOT NULL,
  title_en           TEXT,
  message_ar         TEXT NOT NULL,
  message_en         TEXT,
  unread             INTEGER NOT NULL DEFAULT 1 CHECK (unread IN (0,1)),
  booking_id         TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  booking_reference  TEXT,
  customer_name_ar   TEXT,
  customer_name_en   TEXT,
  program_title_ar   TEXT,
  program_title_en   TEXT,
  amount_piastres    INTEGER,
  currency           TEXT NOT NULL DEFAULT 'EGP',
  admin_notice_json  TEXT,
  action_url         TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_company_notifications ON company_notifications(company_id, unread, created_at);

-- ============================================================================
--  SECTION 11 - TRIGGERS (the rules SQLite enforces by itself)
-- ============================================================================

-- 11.1 Agreements of the same scope may not overlap in time (decision 2).
CREATE TRIGGER trg_agreements_no_overlap_insert
BEFORE INSERT ON agreements
WHEN NEW.status = 'active'
BEGIN
  SELECT RAISE(ABORT, 'overlapping active agreement for the same scope')
  WHERE EXISTS (
    SELECT 1 FROM agreements a
    WHERE a.status = 'active'
      AND a.scope = NEW.scope
      AND IFNULL(a.company_id, '') = IFNULL(NEW.company_id, '')
      AND IFNULL(a.program_id, '') = IFNULL(NEW.program_id, '')
      AND IFNULL(a.trip_id, '')    = IFNULL(NEW.trip_id, '')
      AND IFNULL(a.offer_id, '')   = IFNULL(NEW.offer_id, '')
      AND a.effective_from <= IFNULL(NEW.effective_to, '9999-12-31')
      AND IFNULL(a.effective_to, '9999-12-31') >= NEW.effective_from
  );
END;

CREATE TRIGGER trg_agreements_no_overlap_update
BEFORE UPDATE OF scope, company_id, program_id, trip_id, offer_id, effective_from, effective_to, status ON agreements
WHEN NEW.status = 'active'
BEGIN
  SELECT RAISE(ABORT, 'overlapping active agreement for the same scope')
  WHERE EXISTS (
    SELECT 1 FROM agreements a
    WHERE a.status = 'active'
      AND a.id <> NEW.id
      AND a.scope = NEW.scope
      AND IFNULL(a.company_id, '') = IFNULL(NEW.company_id, '')
      AND IFNULL(a.program_id, '') = IFNULL(NEW.program_id, '')
      AND IFNULL(a.trip_id, '')    = IFNULL(NEW.trip_id, '')
      AND IFNULL(a.offer_id, '')   = IFNULL(NEW.offer_id, '')
      AND a.effective_from <= IFNULL(NEW.effective_to, '9999-12-31')
      AND IFNULL(a.effective_to, '9999-12-31') >= NEW.effective_from
  );
END;

-- 11.2 A sales employee has one commission amount at a time.
CREATE TRIGGER trg_commission_terms_no_overlap
BEFORE INSERT ON sales_commission_terms
BEGIN
  SELECT RAISE(ABORT, 'overlapping commission term for this employee')
  WHERE EXISTS (
    SELECT 1 FROM sales_commission_terms t
    WHERE t.employee_user_id = NEW.employee_user_id
      AND t.effective_from <= IFNULL(NEW.effective_to, '9999-12-31')
      AND IFNULL(t.effective_to, '9999-12-31') >= NEW.effective_from
  );
END;

-- 11.3 The ledger and the audit log are append-only: corrections are new rows.
CREATE TRIGGER trg_ledger_no_update
BEFORE UPDATE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries is append-only: post a correcting entry instead');
END;

CREATE TRIGGER trg_ledger_no_delete
BEFORE DELETE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries is append-only: post a correcting entry instead');
END;

CREATE TRIGGER trg_audit_no_update
BEFORE UPDATE ON audit_log
WHEN NEW.id <> OLD.id
  OR NEW.action <> OLD.action
  OR IFNULL(NEW.entity_id, '') <> IFNULL(OLD.entity_id, '')
  OR IFNULL(NEW.reason, '') <> IFNULL(OLD.reason, '')
  OR NEW.created_at <> OLD.created_at
  OR NOT (OLD.actor_user_id IS NOT NULL AND NEW.actor_user_id IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER trg_audit_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;

-- 11.4 A paid payment cannot silently change its amount.
CREATE TRIGGER trg_payment_amount_frozen
BEFORE UPDATE OF amount_piastres ON payments
WHEN OLD.status = 'paid' AND NEW.amount_piastres <> OLD.amount_piastres
BEGIN
  SELECT RAISE(ABORT, 'a paid payment cannot change amount: refund it instead');
END;

-- ============================================================================
--  SECTION 12 - VIEWS (read-only shortcuts for the dashboards)
-- ============================================================================

CREATE VIEW v_booking_money AS
SELECT
  b.id                                   AS booking_id,
  b.reference                            AS booking_reference,
  b.status                               AS booking_status,
  b.company_id                           AS company_id,
  s.booking_value_piastres               AS booking_value_piastres,
  s.company_commission_piastres          AS miqat_commission_piastres,
  IFNULL((SELECT SUM(p.amount_piastres) FROM payments p
          WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS customer_paid_piastres,
  IFNULL((SELECT SUM(r.amount_piastres) FROM refunds r
          WHERE r.booking_id = b.id AND r.status = 'paid'), 0) AS refunded_piastres,
  IFNULL((SELECT SUM(cs.amount_piastres) FROM company_settlements cs
          WHERE cs.booking_id = b.id AND cs.status IN ('executed','confirmed')), 0) AS transferred_to_company_piastres
FROM bookings b
JOIN booking_snapshots s ON s.booking_id = b.id;

CREATE VIEW v_sales_commission_queue AS
SELECT
  a.id                AS accrual_id,
  a.status            AS status,
  a.amount_piastres   AS amount_piastres,
  a.sales_user_id     AS sales_user_id,
  b.reference         AS booking_reference,
  a.booking_completed_at,
  a.miqat_commission_received_at,
  a.company_transfer_completed_at
FROM sales_commission_accruals a
JOIN bookings b ON b.id = a.booking_id;

-- ============================================================================
--  SECTION 13 - SEED DATA (rows the application depends on)
-- ============================================================================

INSERT OR IGNORE INTO app_settings (key, value, description) VALUES
  ('shift_morning_window',          '06:00-18:00',  'The morning shift window as HH:MM-HH:MM. Everything outside it is evening. Empty = the rule is not active.'),
  ('timezone',                     'Africa/Cairo', 'Official business time zone (decision 10)'),
  ('currency',                     'EGP',          'Only currency in use for now (decision 7)'),
  ('workday_hours',                '6',            'Working day length, no breaks (decision 10)'),
  ('internal_request_sla_minutes', '120',          '2 working hours for internal requests (decision 10)'),
  ('reassignment_hours',           '12',           'Clock hours before a lead can be reassigned'),
  ('employee_review_window_days',  '30',           'Days the employee panel counts over. Read on every call; no period is hardcoded in the code.'),
  ('deposit_percent',              '30',           'Default deposit percentage; confirm per company'),
  ('gateway_fee_bps.card',          '250',          'Card gateway fee in basis points (100 = 1%); paid by the customer on top'),
  ('gateway_fee_bps.instapay',      '100',          'InstaPay gateway fee in basis points; paid by the customer on top'),
  ('gateway_fee_bps.vodafone_cash', '100',          'Vodafone Cash gateway fee in basis points; paid by the customer on top'),
  ('gateway_fee_bps.wallet',        '150',          'Digital wallet gateway fee in basis points; paid by the customer on top'),
  ('gateway_fee_bps.bank_transfer', '0',            'Bank transfer fee in basis points; paid by the customer on top'),
  ('gateway_fee_bps.cash',          '0',            'Cash at the office fee in basis points; paid by the customer on top'),
  ('partial_refund_min_piastres',   '1000000',      'A partial refund is only allowed when the customer paid at least this much, in piastres (1000000 = 10,000 EGP)'),
  ('max_travelers_per_booking',     '10',           'Most travelers one booking may carry; the checkout dropdown is built from this');

INSERT OR IGNORE INTO ledger_accounts (code, name_ar, name_en, kind) VALUES
  ('cash_miqat',               'النقدية لدى ميقات',         'Cash at Miqat',               'asset'),
  ('bank_miqat',               'البنك لدى ميقات',           'Bank at Miqat',               'asset'),
  ('gateway_clearing',         'حساب بوابة الدفع',          'Payment gateway clearing',    'asset'),
  ('company_payable',          'مستحقات الشركات',           'Company payable',             'liability'),
  ('customer_refund_payable',  'مستحقات الاسترداد للعملاء', 'Customer refund payable',     'liability'),
  ('miqat_commission_income',  'إيراد عمولة ميقات',         'Miqat commission income',     'income'),
  ('sales_commission_expense', 'مصروف عمولات المبيعات',     'Sales commission expense',    'expense'),
  ('salary_expense',           'مصروف الرواتب',             'Salary expense',              'expense'),
  ('gateway_fee_expense',      'مصروف رسوم بوابة الدفع',    'Payment gateway fee expense', 'expense'),
  ('operating_expense',        'مصروفات تشغيلية',           'Operating expense',           'expense'),
  ('owner_equity',             'حقوق الملكية',              'Owner equity',                'equity');

INSERT OR IGNORE INTO channels (id, code, name_ar, name_en, kind) VALUES
  ('chn_direct',    'direct',    'مباشر',        'Direct',    'direct'),
  ('chn_facebook',  'facebook',  'فيسبوك',       'Facebook',  'paid'),
  ('chn_instagram', 'instagram', 'إنستجرام',     'Instagram', 'paid'),
  ('chn_google',    'google',    'جوجل',         'Google',    'paid'),
  ('chn_tiktok',    'tiktok',    'تيك توك',      'TikTok',    'paid'),
  ('chn_whatsapp',  'whatsapp',  'واتساب',       'WhatsApp',  'organic'),
  ('chn_referral',  'referral',  'ترشيح',        'Referral',  'referral'),
  ('chn_offline',   'offline',   'مكتب / زيارة', 'Offline',   'offline');

INSERT OR IGNORE INTO roles (id, title_ar, title_en, workspace, permissions_json) VALUES
  ('customer',          'عميل المنصة',        'Customer',          'customer', '["programs:read","requests:create","bookings:read_own","payments:create","account:read_own"]'),
  ('company',           'شركة سياحة معتمدة',  'Partner Company',   'company',  '["company:programs","company:trips","company:offers","company:bookings","company:settlements","company:profile"]'),
  ('partner_company',   'شركة سياحة شريكة',   'Partner Company',   'company',  '["company:programs","company:trips","company:offers","company:bookings","company:settlements","company:profile"]'),
  ('new_company',       'شركة تحت التقديم',   'Company Applicant', 'company',  '["company:apply","company:profile"]'),
  -- One role per job. The permissions are the union of the pair each one
  -- replaced: sales_employee absorbed sales_agent, accounts_employee absorbed
  -- accountant. Both retired keys still resolve to the surviving role through
  -- ROLE_ALIASES in repos/identityRepo.js, so a row that already stores one
  -- keeps working and is never rewritten.
  ('sales_employee',    'موظف مبيعات',        'Sales Employee',    'sales',    '["sales:leads","sales:customers","sales:bookings","sales:followups"]'),
  ('sales_admin',       'مدير مبيعات',        'Sales Admin',       'sales',    '["sales:leads","sales:customers","sales:bookings","sales:followups","sales:reassign","sales:reports"]'),
  ('accounts_employee', 'موظف حسابات',        'Accounts Employee', 'accounts', '["accounts:payments","accounts:refunds","accounts:settlements","accounts:payroll","accounts:reports"]'),
  ('admin',             'مدير النظام',        'Admin',             'admin',    '["admin:core"]'),
  ('super_admin',       'مدير النظام الأعلى', 'Super Admin',       'admin',    '["admin:*","accounts:create","permissions:manage","approvals:final"]');

-- The desk calendar. Its hours are under review by the owner: nothing here has
-- been confirmed as a change, so the rows stay as they were. The two SLA timers
-- count against these hours; the hours are not the timers' length.
INSERT OR IGNORE INTO working_hours (id, day_of_week, is_working_day, open_time, close_time) VALUES
  ('wh_0', 0, 1, '09:00', '15:00'),
  ('wh_1', 1, 1, '09:00', '15:00'),
  ('wh_2', 2, 1, '09:00', '15:00'),
  ('wh_3', 3, 1, '09:00', '15:00'),
  ('wh_4', 4, 1, '09:00', '15:00'),
  ('wh_5', 5, 1, '09:00', '15:00'),
  ('wh_6', 6, 1, '09:00', '15:00');

-- Employee requests: the queue the admin sales workspace shows
-- (leave, shift swap, commission objection, data update). The front end shows a
-- list with Approve / Reject and nothing else, so that is all this table and its
-- routes carry. Who may approve, and how many days a leave may run, are not
-- decided yet and are deliberately not encoded here.
CREATE TABLE IF NOT EXISTS employee_requests (
  id                 TEXT PRIMARY KEY,
  employee_id        TEXT NOT NULL REFERENCES sales_employees(id) ON DELETE RESTRICT,
  kind               TEXT NOT NULL CHECK (kind IN ('leave','shift_swap','commission_objection','data_update')),
  title_ar           TEXT NOT NULL,
  title_en           TEXT,
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  decided_at         TEXT,
  decision_note      TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_employee_requests_queue ON employee_requests(status, created_at);

-- Scheduled shift windows per employee. One row per employee per weekday; an
-- employee with no row has no scheduled window and the team card says so.
CREATE TABLE IF NOT EXISTS staff_shift_windows (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, weekday)
);
CREATE INDEX IF NOT EXISTS idx_shift_windows_user ON staff_shift_windows(user_id, weekday);

-- Presence samples written by the employee's own screen: the counts of pointer
-- movement, typing, scrolling, clicks and page navigations seen in one sample
-- window. A session with no row here has no measured time, so the pages read
-- "no signals recorded" instead of computing idle minutes from the gaps.
CREATE TABLE IF NOT EXISTS activity_samples (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id    TEXT,
  sampled_at    TEXT NOT NULL,
  interval_ms   INTEGER NOT NULL CHECK (interval_ms BETWEEN 1000 AND 600000),
  pointer_moves INTEGER NOT NULL DEFAULT 0 CHECK (pointer_moves >= 0),
  key_presses   INTEGER NOT NULL DEFAULT 0 CHECK (key_presses >= 0),
  scroll_events INTEGER NOT NULL DEFAULT 0 CHECK (scroll_events >= 0),
  clicks        INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  navigations   INTEGER NOT NULL DEFAULT 0 CHECK (navigations >= 0),
  visible       INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_activity_samples_user ON activity_samples(user_id, sampled_at);

-- The accounts operations queue: collections, refunds, settlements,
-- reconciliations and adjustments waiting for an accounts employee.
CREATE TABLE IF NOT EXISTS accounts_operations (
  id              TEXT PRIMARY KEY,
  reference       TEXT NOT NULL UNIQUE,
  kind            TEXT NOT NULL CHECK (kind IN ('collection','refund','settlement','reconciliation','adjustment','booking','contract','trip_change','payment')),
  title_ar        TEXT NOT NULL,
  title_en        TEXT,
  customer_name   TEXT,
  company_id      TEXT REFERENCES companies(id) ON DELETE SET NULL,
  amount_piastres INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','approved','rejected','completed')),
  assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  sla_due_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_accounts_ops_queue ON accounts_operations(status, created_at);
CREATE INDEX IF NOT EXISTS idx_accounts_ops_assignee ON accounts_operations(assigned_user_id, status);

-- One row per finished piece of work, which is what the per-employee execution
-- timings on the accounts team card are averaged from.
CREATE TABLE IF NOT EXISTS staff_task_timings (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_id     TEXT REFERENCES accounts_operations(id) ON DELETE SET NULL,
  operation_kind   TEXT NOT NULL,
  started_at       TEXT NOT NULL,
  finished_at      TEXT,
  duration_seconds INTEGER,
  sla_due_at       TEXT,
  outcome          TEXT CHECK (outcome IN ('completed','rejected','error')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_task_timings_user ON staff_task_timings(user_id, finished_at);

-- ============================================================================
--  SECTION: COMPLAINTS
--  A complaint is filed by a customer or a company, or recorded on their
--  behalf by an administrator or a sales employee. The topic may be a booking,
--  a company, an employee or unspecified, and the booking and payment links are
--  optional. Only an administrator closes one, and the closure is where the
--  fault decision against the company is recorded. The first response is due
--  three calendar days after the complaint was filed; a breach counts against
--  the desk, never against the company.
-- ============================================================================
CREATE TABLE complaints (
  id                      TEXT PRIMARY KEY,
  reference               TEXT NOT NULL UNIQUE,
  submitter_kind          TEXT NOT NULL CHECK (submitter_kind IN ('customer','company')),
  submitted_by_person_id  TEXT REFERENCES persons(id) ON DELETE SET NULL,
  submitted_by_company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  recorded_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  on_behalf               INTEGER NOT NULL DEFAULT 0 CHECK (on_behalf IN (0,1)),
  topic                   TEXT NOT NULL DEFAULT 'unspecified'
                          CHECK (topic IN ('booking','company','employee','unspecified')),
  category                TEXT NOT NULL
                          CHECK (category IN ('service','payment','delay','conduct','other')),
  details                 TEXT NOT NULL,
  booking_id              TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  payment_id              TEXT REFERENCES payments(id) ON DELETE SET NULL,
  subject_company_id      TEXT REFERENCES companies(id) ON DELETE SET NULL,
  subject_employee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  status                  TEXT NOT NULL DEFAULT 'new'
                          CHECK (status IN ('new','under_review','resolved','rejected')),
  first_response_due_at   TEXT NOT NULL,
  first_response_at       TEXT,
  company_at_fault        INTEGER CHECK (company_at_fault IS NULL OR company_at_fault IN (0,1)),
  fault_recorded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  fault_recorded_at       TEXT,
  closed_by_user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  closed_at               TEXT,
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_complaints_status ON complaints(status, created_at);
CREATE INDEX idx_complaints_company ON complaints(subject_company_id, status);
CREATE INDEX idx_complaints_due ON complaints(first_response_due_at);

CREATE TABLE complaint_history (
  id             TEXT PRIMARY KEY,
  complaint_id   TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  from_status    TEXT,
  to_status      TEXT NOT NULL,
  company_at_fault INTEGER,
  actor_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  note           TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE INDEX idx_complaint_history_complaint ON complaint_history(complaint_id, created_at);

-- ---------------------------------------------------------------------------
-- THE POSITIVE GRANT STORE
--
-- Sabry's rule: a new regular administrator starts with no administrative
-- permissions and receives explicit grants from the Super Admin. A capability is
-- therefore allowed only where a row here says so; the denial list
-- (hidden_ui_items) stays as a second, subtractive filter on top. A Super Admin
-- holds every capability by tier and needs no row.
--
-- The standard sets are rows, not code, because a set that only exists in code is
-- a permission nobody can review. A set names a role and the capabilities a
-- person in that role needs; the Super Admin applies one set to one account, one
-- press per person, and every application writes its audit row.
-- ---------------------------------------------------------------------------
CREATE TABLE permission_grants (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  capability           TEXT NOT NULL,
  -- NULL means the grant covers every row; a value narrows it, the way a denial
  -- names the row it covers.
  capability_scope     TEXT,
  granted_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  granted_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- A revoked grant keeps its row: who took it away and when is part of the record.
  revoked_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at           TEXT,
  -- The set this grant came from, when it came from one, so a review can see why.
  source_set_id        TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_permission_grants_user ON permission_grants(user_id, capability);

CREATE TABLE role_grant_sets (
  id                 TEXT PRIMARY KEY,
  role_id            TEXT NOT NULL,
  title_ar           TEXT NOT NULL,
  title_en           TEXT NOT NULL,
  -- Which capabilities this set carries, one row per capability.
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE role_grant_set_items (
  id                 TEXT PRIMARY KEY,
  set_id             TEXT NOT NULL REFERENCES role_grant_sets(id) ON DELETE CASCADE,
  capability         TEXT NOT NULL,
  UNIQUE (set_id, capability)
) STRICT;

-- One row per block decision about one client address. Nothing is deleted: lifting a
-- block writes the lift onto the same row, so "was this address ever blocked, by whom,
-- why, and who lifted it" is answerable from one table. Whether a row here is actually
-- enforced depends on the client-address source being configured (server/clientAddress.js);
-- a row on its own records a decision, not a working block.
CREATE TABLE ip_blocks (
  id                 TEXT PRIMARY KEY,
  address            TEXT NOT NULL,
  family             TEXT NOT NULL CHECK (family IN ('v4','v6')),
  reason             TEXT NOT NULL,
  blocked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  blocked_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  lifted_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  lifted_at          TEXT,
  lift_reason        TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_ip_blocks_active ON ip_blocks(address, lifted_at);
