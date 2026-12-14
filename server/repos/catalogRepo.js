/**
 * CATALOG REPOSITORY - programs, trips and offers (the priced catalog).
 * Program = what the trip is. Trip = a dated departure. Offer = its price.
 */
const { db, nowIso, newId } = require('../database');

function createProgram({ id = null, companyId, category, tier = 'standard', titleAr, titleEn = null,
                         descriptionAr = null, descriptionEn = null, durationDays = null, hotelTier = null,
                         distanceToHaramM = null, transport = null, includes = [], status = 'active',
                         imageUrl = null, badgeAr = null, badgeEn = null, sortOrder = 0, details = {} }) {
  const pid = id || newId('prg');
  db.prepare(`
    INSERT INTO programs (id, company_id, category, tier, title_ar, title_en, description_ar, description_en,
                          duration_days, hotel_tier, distance_to_haram_m, transport, includes_json, image_url,
                          badge_ar, badge_en, sort_order, details_json, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(pid, companyId, category, tier, titleAr, titleEn, descriptionAr, descriptionEn, durationDays,
         hotelTier, distanceToHaramM, transport, JSON.stringify(includes || []), imageUrl, badgeAr, badgeEn,
         sortOrder, JSON.stringify(details || {}), status, nowIso(), nowIso());
  return getProgram(pid);
}

function getProgram(id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM programs WHERE id = ?').get(id);
  return row ? decorate(row) : null;
}

function decorate(row) {
  let includes = [];
  let details = {};
  try { includes = JSON.parse(row.includes_json || '[]'); } catch (_) {}
  try { details = JSON.parse(row.details_json || '{}'); } catch (_) {}
  return Object.assign({}, row, { includes, details });
}

function listPrograms({ category = null, tripType = null, companyId = null, status = null } = {}) {
  let sql = 'SELECT * FROM programs WHERE 1=1';
  const params = [];
  if (category) { sql += ' AND category = ?'; params.push(category); }
  if (companyId) { sql += ' AND company_id = ?'; params.push(companyId); }
  if (status) { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY sort_order ASC, created_at ASC';
  return db.prepare(sql).all(...params).map(decorate);
}

function updateProgram(id, fields = {}) {
  const map = {
    titleAr: 'title_ar', titleEn: 'title_en', descriptionAr: 'description_ar', descriptionEn: 'description_en',
    durationDays: 'duration_days', hotelTier: 'hotel_tier', transport: 'transport', status: 'status',
    imageUrl: 'image_url', badgeAr: 'badge_ar', badgeEn: 'badge_en', sortOrder: 'sort_order', tier: 'tier'
  };
  const sets = [];
  const values = [];
  for (const key of Object.keys(map)) {
    if (fields[key] !== undefined) { sets.push(map[key] + ' = ?'); values.push(fields[key]); }
  }
  if (!sets.length) return getProgram(id);
  sets.push('updated_at = ?');
  values.push(nowIso());
  values.push(id);
  db.prepare('UPDATE programs SET ' + sets.join(', ') + ' WHERE id = ?').run(...values);
  return getProgram(id);
}

function createTrip({ id = null, programId, code = null, departureDate, returnDate, capacity = null, status = 'open' }) {
  const tid = id || newId('trp');
  db.prepare(`
    INSERT INTO trips (id, program_id, code, departure_date, return_date, capacity, seats_reserved, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(tid, programId, code, departureDate, returnDate, capacity, status, nowIso(), nowIso());
  return getTrip(tid);
}

/**
 * Approve a program: draft -> active, and nothing else.
 *
 * The page used to set the row's status in localStorage and say the program was
 * approved. The rule belongs here: a program that is not a draft is not waiting
 * for approval, and the caller is told so rather than overwriting it.
 */
function setProgramStatus(id, status, { actorUserId = null } = {}) {
  const row = getProgram(id);
  if (!row) return { error: 'PROGRAM_NOT_FOUND' };
  if (['draft', 'active', 'archived'].indexOf(status) === -1) return { error: 'INVALID_STATUS' };
  // Approving is only ever draft -> active. A program already active, archived
  // or anything else is not waiting for approval, and saying so is more use than
  // "unchanged".
  if (status === 'active' && row.status !== 'draft') return { error: 'PROGRAM_NOT_AWAITING_APPROVAL', program: row };
  if (row.status === status) return { error: 'STATUS_UNCHANGED', program: row };
  db.prepare('UPDATE programs SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), id);
  return { program: getProgram(id) };
}

/**
 * Reserve seats on a trip. The trips table already forbids seats_reserved >
 * capacity, so an oversell is refused by the database as well as by this check;
 * the check is what turns it into an answer the page can read.
 */
function reserveTripSeats(tripId, seats) {
  const n = Number(seats);
  if (!Number.isInteger(n) || n <= 0) return { error: 'INVALID_SEATS' };
  const trip = getTrip(tripId);
  if (!trip) return { error: 'TRIP_NOT_FOUND' };
  if (trip.capacity === null || trip.capacity === undefined) return { error: 'TRIP_HAS_NO_CAPACITY' };
  const available = trip.capacity - trip.seats_reserved;
  if (n > available) return { error: 'OVERSELLING_PREVENTED', available, capacity: trip.capacity, reserved: trip.seats_reserved };
  const next = trip.seats_reserved + n;
  const status = next >= trip.capacity ? 'full' : trip.status;
  db.prepare('UPDATE trips SET seats_reserved = ?, status = ?, updated_at = ? WHERE id = ?').run(next, status, nowIso(), tripId);
  return { trip: getTrip(tripId), seats_added: n };
}

function getTrip(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM trips WHERE id = ?').get(id) || null;
}

function listTrips(programId) {
  return db.prepare('SELECT * FROM trips WHERE program_id = ? ORDER BY departure_date ASC').all(programId);
}

function createOffer({ id = null, tripId, pricePerPersonPiastres, currency = 'EGP', validFrom, validTo = null,
                       status = 'active', version = 1, createdByUserId = null }) {
  const oid = id || newId('off');
  db.prepare(`
    INSERT INTO offers (id, trip_id, price_per_person_piastres, currency, valid_from, valid_to, status,
                        version, created_by_user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(oid, tripId, pricePerPersonPiastres, currency, validFrom, validTo, status, version, createdByUserId, nowIso(), nowIso());
  return getOffer(oid);
}

function getOffer(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM offers WHERE id = ?').get(id) || null;
}

function getActiveOfferForTrip(tripId, onDate = null) {
  const day = String(onDate || nowIso()).slice(0, 10);
  return db.prepare(`
    SELECT * FROM offers WHERE trip_id = ? AND status = 'active'
      AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)
    ORDER BY version DESC LIMIT 1
  `).get(tripId, day, day) || null;
}

function listOffers(tripId) {
  return db.prepare('SELECT * FROM offers WHERE trip_id = ? ORDER BY version DESC').all(tripId);
}

function changeOfferPrice(offerId, newPricePiastres, { userId = null, reason = null } = {}) {
  const offer = getOffer(offerId);
  if (!offer) return null;
  db.prepare('UPDATE offers SET price_per_person_piastres = ?, version = version + 1, updated_at = ? WHERE id = ?')
    .run(newPricePiastres, nowIso(), offerId);
  db.prepare(`
    INSERT INTO offer_price_history (id, offer_id, old_price_per_person_piastres, new_price_per_person_piastres,
                                     changed_by_user_id, reason, changed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('oph'), offerId, offer.price_per_person_piastres, newPricePiastres, userId, reason, nowIso());
  return getOffer(offerId);
}

/** The price a new booking would use right now, for one program. */
function getCurrentPricing(programId, onDate = null) {
  const trips = listTrips(programId);
  for (const trip of trips) {
    const offer = getActiveOfferForTrip(trip.id, onDate);
    if (offer) return { trip, offer };
  }
  return null;
}

module.exports = {
  createProgram, getProgram, listPrograms, updateProgram, setProgramStatus,
  createTrip, getTrip, listTrips, reserveTripSeats,
  createOffer, getOffer, getActiveOfferForTrip, listOffers, changeOfferPrice, getCurrentPricing
};
