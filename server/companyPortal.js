/**
 * MIQAT PLATFORM - PARTNER COMPANY PORTAL (database backed)
 *
 * Every number the company portal shows comes from SQL:
 *   bookings + booking_snapshots  -> the booking list, the KPIs, the money
 *   payments                      -> what was actually collected
 *   programs + trips + offers     -> the company's own programs and the price
 *                                    a client will be charged (offers.price_per_person_piastres)
 *   companies + company_users     -> which company the logged-in user belongs to
 *
 * The response shapes are the ones the existing pages already render, so the
 * pages did not have to be rewritten. Money crosses this boundary in EGP
 * pounds (the pages speak pounds); the database keeps integer piastres and the
 * conversion happens once, here.
 */
'use strict';

const { db, nowIso, newId, tx } = require('./database');
const companiesRepo = require('./repos/companiesRepo');
const opsRepo = require('./repos/opsRepo');

const POUND = 100;
const egp = (p) => Math.round(Number(p || 0)) / POUND;
const piastres = (pounds) => Math.round(Number(pounds || 0) * POUND);

function safeJson(text, fallback) {
  try {
    const value = JSON.parse(text);
    return value == null ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

function today() {
  return nowIso().slice(0, 10);
}

// --- the server's own calendar date, in Cairo ------------------------------
// The dashboard header used to print a fixed "Friday, October 30, 2026". The
// date the company sees is the platform's date in Africa/Cairo, rendered here
// once so the page never has to guess a timezone.
const CAIRO_TZ = 'Africa/Cairo';
const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function serverDate(when = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: CAIRO_TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(when);
  const pick = (type) => Number((parts.find((p) => p.type === type) || {}).value);
  const y = pick('year');
  const m = pick('month');
  const d = pick('day');
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return {
    iso: y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'),
    timezone: CAIRO_TZ,
    weekday_ar: AR_WEEKDAYS[wd],
    weekday_en: EN_WEEKDAYS[wd],
    long_ar: AR_WEEKDAYS[wd] + '، ' + d + ' ' + AR_MONTHS[m - 1] + ' ' + y,
    long_en: EN_WEEKDAYS[wd] + ', ' + EN_MONTHS[m - 1] + ' ' + d + ', ' + y
  };
}

/** The company a logged-in portal user acts for. */
function companyIdForUser(user) {
  if (!user) return null;
  const link = db.prepare(
    'SELECT company_id FROM company_users WHERE user_id = ? ORDER BY is_primary DESC LIMIT 1'
  ).get(user.id);
  if (link && link.company_id) return link.company_id;
  if (user.company_id) return user.company_id;
  const company = companiesRepo.getCompanyOfUser(user.id);
  return company ? company.id : null;
}

// --- booking status vocabulary --------------------------------------------
// The database has the full lifecycle; the pages speak four states.
const STATUS_TOKEN = {
  draft: 'new',
  reserved: 'new',
  pending_company: 'under_review',
  contract_pending: 'under_review',
  contract_signed: 'under_review',
  confirmed: 'confirmed',
  travelling: 'confirmed',
  completed: 'confirmed',
  cancelled: 'rejected',
  refunded: 'rejected',
  disputed: 'rejected'
};
const STATUS_LABEL = { new: 'New', under_review: 'Pending', confirmed: 'Confirmed', rejected: 'Rejected' };

const METHOD_INFO = {
  card: { key: 'electronic_card', ar: 'بطاقة بنكية (مدى / فيزا)', en: 'Bank Card (Visa / Mada)', source: 'platform' },
  bank_transfer: { key: 'bank_transfer', ar: 'تحويل بنكي رسمي', en: 'Official Bank Transfer', source: 'platform' },
  instapay: { key: 'instapay', ar: 'إنستاباي', en: 'InstaPay', source: 'platform' },
  vodafone_cash: { key: 'vodafone_cash', ar: 'فودافون كاش', en: 'Vodafone Cash', source: 'platform' },
  wallet: { key: 'wallet', ar: 'محفظة إلكترونية', en: 'Digital Wallet', source: 'platform' },
  cash: { key: 'cash_office', ar: 'نقداً بمقر الشركة', en: 'Cash at Branch Office', source: 'company' }
};

// --- the booking row ------------------------------------------------------
const BOOKING_SELECT = `
  SELECT b.id, b.reference, b.status, b.travelers_count, b.created_at, b.confirmed_at, b.cancelled_at,
         b.currency, b.program_id, b.trip_id, b.offer_id,
         p.full_name, p.phone AS customer_phone, p.email AS customer_email,
         p.governorate AS customer_governorate,
         pr.title_ar, pr.title_en, pr.category, pr.hotel_tier, pr.transport, pr.details_json, pr.image_url,
         t.code AS trip_code, t.departure_date, t.return_date, t.capacity, t.seats_reserved,
         o.price_per_person_piastres,
         s.booking_value_piastres, s.deposit_piastres, s.balance_piastres,
         s.company_commission_rate_bp, s.company_commission_piastres, s.payment_plan_type,
         COALESCE((SELECT SUM(pm.amount_piastres) FROM payments pm
                    WHERE pm.booking_id = b.id AND pm.status = 'paid'), 0) AS paid_piastres
    FROM bookings b
    JOIN persons p    ON p.id = b.person_id
    JOIN programs pr  ON pr.id = b.program_id
    JOIN trips t      ON t.id = b.trip_id
    JOIN offers o     ON o.id = b.offer_id
    LEFT JOIN booking_snapshots s ON s.booking_id = b.id
   WHERE b.company_id = ?`;

function paymentsOf(bookingId) {
  const rows = db.prepare(`
    SELECT id, reference, method, amount_piastres, status, verification_status, external_reference,
           paid_at, created_at
      FROM payments WHERE booking_id = ? ORDER BY created_at
  `).all(bookingId);

  return rows.map((row) => {
    const info = METHOD_INFO[row.method] || METHOD_INFO.card;
    const verified = row.verification_status === 'verified';
    const when = String(row.paid_at || row.created_at || '');
    return {
      id: row.id,
      reference: row.reference,
      date: when.slice(0, 16).replace('T', ' '),
      amount: egp(row.amount_piastres),
      source: info.source,
      method_key: info.key,
      method_ar: info.ar,
      method_en: info.en,
      status_key: verified ? 'verified' : 'company_reported',
      status_ar: verified ? 'معتمد وموثق' : 'مسجل (قيد تدقيق ميقات)',
      status_en: verified ? 'Verified by Miqat' : 'Recorded (Pending Miqat)',
      verifiedByMiqat: verified,
      recordedBy_ar: info.source === 'company' ? 'الشركة الشريكة' : 'بوابة الدفع الإلكتروني — ميقات',
      recordedBy_en: info.source === 'company' ? 'Partner Company' : 'Miqat Payment Gateway',
      transactionRef: row.external_reference || row.reference,
      notes_ar: verified ? 'دفعة معتمدة من مالية ميقات' : 'دفعة مسجلة بانتظار اعتماد مالية ميقات',
      notes_en: verified ? 'Payment verified by Miqat finance' : 'Payment recorded, awaiting Miqat finance verification'
    };
  });
}

function timelineOf(row, payments) {
  const items = [];
  const stamp = (value) => String(value || '').slice(0, 16).replace('T', ' ');

  items.push({
    type: 'created',
    actor: 'customer',
    timestamp: stamp(row.created_at),
    title_ar: 'إنشاء الحجز',
    title_en: 'Booking created',
    description_ar: 'تم تسجيل الحجز على البرنامج ' + (row.title_ar || ''),
    description_en: 'Booking recorded on ' + (row.title_en || row.title_ar || '')
  });

  payments.forEach((payment) => {
    items.push({
      type: 'payment',
      actor: payment.source === 'company' ? 'company' : 'miqat_gateway',
      timestamp: payment.date,
      title_ar: 'دفعة بمبلغ ' + payment.amount,
      title_en: 'Payment of ' + payment.amount,
      description_ar: payment.notes_ar,
      description_en: payment.notes_en
    });
  });

  if (row.confirmed_at) {
    items.push({
      type: 'confirmed',
      actor: 'company',
      timestamp: stamp(row.confirmed_at),
      title_ar: 'تأكيد الحجز',
      title_en: 'Booking confirmed',
      description_ar: 'اعتمدت الشركة الحجز وأصبح سارياً',
      description_en: 'The company confirmed the booking'
    });
  }

  if (row.cancelled_at) {
    items.push({
      type: 'rejected',
      actor: 'company',
      timestamp: stamp(row.cancelled_at),
      title_ar: 'إلغاء / رفض الحجز',
      title_en: 'Booking cancelled / rejected',
      description_ar: 'تم إلغاء الحجز',
      description_en: 'The booking was cancelled'
    });
  }

  return items;
}

function shapeBooking(row, { withPayments = true } = {}) {
  const details = safeJson(row.details_json, {});
  const totalPiastres = row.booking_value_piastres != null
    ? row.booking_value_piastres
    : Number(row.price_per_person_piastres || 0) * Number(row.travelers_count || 1);
  const paidPiastres = Number(row.paid_piastres || 0);
  const remainingPiastres = Math.max(0, totalPiastres - paidPiastres);
  const token = STATUS_TOKEN[row.status] || 'new';

  let paymentStatus = 'unpaid';
  if (paidPiastres >= totalPiastres && totalPiastres > 0) paymentStatus = 'fully_paid';
  else if (paidPiastres > 0) {
    const deposit = Number(row.deposit_piastres || 0);
    paymentStatus = deposit > 0 && paidPiastres <= deposit ? 'deposit_paid' : 'partially_paid';
  }

  const payments = withPayments ? paymentsOf(row.id) : [];

  return {
    id: row.id,
    reference: row.reference,
    ref: row.reference,
    customerName_ar: row.full_name,
    customerName_en: row.full_name,
    customerPhone: row.customer_phone,
    customerWhatsapp: row.customer_phone,
    customerEmail: row.customer_email,
    customerGovernorate_ar: row.customer_governorate,
    customerGovernorate_en: row.customer_governorate,
    programId: row.program_id,
    programName_ar: row.title_ar,
    programName_en: row.title_en || row.title_ar,
    category: row.category,
    unitPrice: egp(row.price_per_person_piastres),
    travelers: row.travelers_count,
    travelersCount: row.travelers_count,
    totalPrice: egp(totalPiastres),
    paidAmount: egp(paidPiastres),
    remainingAmount: egp(remainingPiastres),
    status: STATUS_LABEL[token],
    bookingStatus: token,
    dbStatus: row.status,
    paymentStatus,
    bookingDate: String(row.created_at || '').slice(0, 10),
    tripCode: row.trip_code,
    departureDate: row.departure_date,
    returnDate: row.return_date,
    tripType_ar: details.transport_ar || row.transport || '',
    tripType_en: details.transport_en || row.transport || '',
    hotelMakkah_ar: details.hotel_tier_ar || row.hotel_tier || '',
    hotelMakkah_en: details.hotel_tier_en || row.hotel_tier || '',
    hotelMadinah_ar: details.hotel_tier_ar || row.hotel_tier || '',
    hotelMadinah_en: details.hotel_tier_en || row.hotel_tier || '',
    roomType_ar: '',
    roomType_en: '',
    specialRequests_ar: '',
    specialRequests_en: '',
    commissionRatePercent: row.company_commission_rate_bp != null ? row.company_commission_rate_bp / 100 : null,
    commissionAmount: egp(row.company_commission_piastres),
    paymentPlanType: row.payment_plan_type,
    payments,
    timeline: timelineOf(row, payments),
    proposedChange: null,
    currency: row.currency || 'EGP'
  };
}

function bookingRows(companyId, filters = {}) {
  const where = [];
  const params = [companyId];

  if (filters.search && String(filters.search).trim()) {
    where.push('(b.reference LIKE ? OR p.full_name LIKE ? OR p.phone LIKE ?)');
    const like = '%' + String(filters.search).trim() + '%';
    params.push(like, like, like);
  }
  if (filters.program && filters.program !== 'all') {
    where.push('b.program_id = ?');
    params.push(filters.program);
  }
  if (filters.dateFrom) {
    where.push('substr(b.created_at, 1, 10) >= ?');
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    where.push('substr(b.created_at, 1, 10) <= ?');
    params.push(filters.dateTo);
  }

  const sql = BOOKING_SELECT + (where.length ? ' AND ' + where.join(' AND ') : '') +
    ' ORDER BY b.created_at DESC';
  return db.prepare(sql).all(...params);
}

function inPeriod(isoDate, period, specificDate) {
  const day = String(isoDate || '').slice(0, 10);
  if (specificDate) return day === specificDate;
  if (!period || period === 'all' || period === 'season') return true;
  const now = new Date();
  if (period === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    return day >= start.toISOString().slice(0, 10);
  }
  if (period === 'month') return day.slice(0, 7) === now.toISOString().slice(0, 7);
  if (period === 'last30') {
    const start = new Date(now);
    start.setDate(now.getDate() - 30);
    return day >= start.toISOString().slice(0, 10);
  }
  return true;
}

function monthKeys(count) {
  const keys = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(d.toISOString().slice(0, 7));
  }
  return keys;
}

// --- programs -------------------------------------------------------------
function programTrips(programId) {
  return db.prepare('SELECT * FROM trips WHERE program_id = ? ORDER BY departure_date').all(programId);
}

function tripOffer(tripId) {
  if (!tripId) return null;
  return db.prepare(`
    SELECT * FROM offers WHERE trip_id = ?
     ORDER BY (status = 'active') DESC, valid_from DESC LIMIT 1
  `).get(tripId) || null;
}

function shapeProgram(program) {
  const details = safeJson(program.details_json, {});
  const trips = programTrips(program.id);
  const day = today();
  const upcoming = trips.filter((t) => t.departure_date >= day);
  const trip = upcoming[0] || trips[trips.length - 1] || null;
  const offer = trip ? tripOffer(trip.id) : null;

  const reserved = db.prepare(`
    SELECT COALESCE(SUM(travelers_count), 0) AS seats, COUNT(*) AS bookings
      FROM bookings WHERE program_id = ? AND status NOT IN ('cancelled', 'refunded', 'disputed')
  `).get(program.id);

  const capacity = trip ? trip.capacity : null;
  const reservedSeats = Number(reserved.seats || 0);
  const availableSeats = capacity != null ? Math.max(0, capacity - reservedSeats) : null;
  const unitPrice = offer ? egp(offer.price_per_person_piastres) : null;
  const includes = safeJson(program.includes_json, []);
  const status = program.status === 'active' ? 'published' : program.status === 'archived' ? 'archived' : 'draft';

  let availability = 'available';
  if (status === 'archived') availability = 'archived';
  else if (availableSeats === 0) availability = 'sold_out';

  return {
    id: program.id,
    companyId: program.company_id,
    code: trip ? trip.code : null,
    name_ar: program.title_ar,
    name_en: program.title_en || program.title_ar,
    title_ar: program.title_ar,
    title_en: program.title_en || program.title_ar,
    category: program.category,
    type: program.tier,
    status,
    availability,
    durationDays: program.duration_days || null,
    durationNights: program.duration_days ? program.duration_days - 1 : null,
    duration_ar: details.duration_ar || '',
    duration_en: details.duration_en || '',
    season_ar: details.season_ar || '',
    season_en: details.season_en || '',
    departureDate: trip ? trip.departure_date : null,
    returnDate: trip ? trip.return_date : null,
    tripId: trip ? trip.id : null,
    tripStatus: trip ? trip.status : null,
    offerId: offer ? offer.id : null,
    offerStatus: offer ? offer.status : null,
    destination_ar: 'مكة المكرمة والمدينة المنورة',
    destination_en: 'Makkah & Madinah',
    departureCity_ar: 'القاهرة',
    departureCity_en: 'Cairo',
    makkahHotel_ar: details.hotel_tier_ar || program.hotel_tier || '',
    makkahHotel_en: details.hotel_tier_en || program.hotel_tier || '',
    madinahHotel_ar: details.hotel_tier_ar || program.hotel_tier || '',
    madinahHotel_en: details.hotel_tier_en || program.hotel_tier || '',
    proximity_ar: details.proximity_ar || '',
    proximity_en: details.proximity_en || '',
    transportType_ar: details.transport_ar || program.transport || '',
    transportType_en: details.transport_en || program.transport || '',
    unitPrice,
    basePrice: unitPrice,
    priceSource: 'offers.price_per_person_piastres',
    priceVerified: details.price_verified === 1,
    price_indicative_ar: details.price_indicative_ar || '',
    price_indicative_en: details.price_indicative_en || '',
    currency: offer ? offer.currency : 'EGP',
    capacity: capacity != null ? capacity : 0,
    reservedSeats,
    availableSeats: availableSeats != null ? availableSeats : 0,
    activeBookingsCount: Number(reserved.bookings || 0),
    minGroupSize: 1,
    shortDescription_ar: program.description_ar || '',
    shortDescription_en: program.description_en || '',
    fullDescription_ar: program.description_ar || '',
    fullDescription_en: program.description_en || '',
    includedServices: includes,
    excludedServices: [],
    itinerary: safeJson(details.itinerary_json, []),
    imageUrl: program.image_url,
    badge_ar: program.badge_ar || '',
    badge_en: program.badge_en || '',
    sortOrder: program.sort_order,
    createdAt: program.created_at,
    updatedAt: program.updated_at
  };
}

function listPrograms(companyId, filters = {}) {
  let rows = db.prepare('SELECT * FROM programs WHERE company_id = ? ORDER BY sort_order, title_ar')
    .all(companyId).map(shapeProgram);

  if (filters.search && String(filters.search).trim()) {
    const q = String(filters.search).trim().toLowerCase();
    rows = rows.filter((p) =>
      (p.name_ar || '').toLowerCase().includes(q) ||
      (p.name_en || '').toLowerCase().includes(q) ||
      (p.code || '').toLowerCase().includes(q) ||
      (p.makkahHotel_ar || '').toLowerCase().includes(q) ||
      (p.makkahHotel_en || '').toLowerCase().includes(q));
  }
  if (filters.category && filters.category !== 'all') rows = rows.filter((p) => p.category === filters.category);
  if (filters.type && filters.type !== 'all') rows = rows.filter((p) => p.type === filters.type);
  if (filters.status && filters.status !== 'all') rows = rows.filter((p) => p.status === filters.status);
  if (filters.availability && filters.availability !== 'all') rows = rows.filter((p) => p.availability === filters.availability);
  if (filters.dateFrom) rows = rows.filter((p) => p.departureDate && p.departureDate >= filters.dateFrom);
  if (filters.dateTo) rows = rows.filter((p) => p.departureDate && p.departureDate <= filters.dateTo);
  if (filters.minPrice !== undefined && filters.minPrice !== null && filters.minPrice !== '') {
    const min = Number(filters.minPrice);
    if (!isNaN(min)) rows = rows.filter((p) => p.unitPrice != null && p.unitPrice >= min);
  }
  if (filters.maxPrice !== undefined && filters.maxPrice !== null && filters.maxPrice !== '') {
    const max = Number(filters.maxPrice);
    if (!isNaN(max)) rows = rows.filter((p) => p.unitPrice != null && p.unitPrice <= max);
  }
  if (filters.duration && filters.duration !== 'all') {
    const dur = Number(filters.duration);
    if (!isNaN(dur)) rows = rows.filter((p) => p.durationDays === dur);
  }

  const summary = {
    totalPrograms: rows.length,
    activePublished: rows.filter((p) => p.status === 'published').length,
    upcomingTrips: rows.filter((p) => p.status === 'published' && p.departureDate && p.departureDate >= today()).length,
    totalAvailableCapacity: rows.filter((p) => p.status === 'published')
      .reduce((sum, p) => sum + (p.availableSeats || 0), 0),
    draftUnpublished: rows.filter((p) => p.status === 'draft').length
  };

  return { data: rows, summary, totalCount: rows.length };
}

function getProgram(companyId, programId) {
  const program = db.prepare('SELECT * FROM programs WHERE id = ? AND company_id = ?').get(programId, companyId);
  if (!program) return null;
  const shaped = shapeProgram(program);

  const bookings = bookingRows(companyId, { program: programId }).map((row) => {
    const b = shapeBooking(row, { withPayments: false });
    return {
      id: b.id,
      ref: b.reference,
      customerName: b.customerName_ar,
      phone: b.customerPhone,
      travelersCount: b.travelersCount,
      bookingStatus: b.bookingStatus,
      paymentStatus: b.paymentStatus,
      totalPrice: b.totalPrice,
      paidAmount: b.paidAmount
    };
  });

  shaped.totalRevenue = bookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0);
  shaped.bookings = bookings.slice(0, 10);
  return shaped;
}

// --- dashboard ------------------------------------------------------------
function getDashboard(companyId, period = 'all', specificDate = null) {
  const company = companiesRepo.getCompany(companyId);
  const allRows = bookingRows(companyId);
  const allBookings = allRows.map((row) => shapeBooking(row, { withPayments: false }));
  const filtered = allRows
    .filter((row) => inPeriod(row.created_at, period, specificDate))
    .map((row) => shapeBooking(row, { withPayments: false }));

  const kpi = {
    totalBookings: filtered.length,
    newBookings: 0,
    pendingBookings: 0,
    confirmedBookings: 0,
    rejectedBookings: 0,
    totalBookingValue: 0,
    amountCollected: 0,
    remainingAmount: 0,
    currency: 'EGP'
  };

  filtered.forEach((b) => {
    if (b.bookingStatus === 'new') kpi.newBookings++;
    else if (b.bookingStatus === 'under_review') kpi.pendingBookings++;
    else if (b.bookingStatus === 'confirmed') kpi.confirmedBookings++;
    else kpi.rejectedBookings++;
    kpi.totalBookingValue += b.totalPrice;
    kpi.amountCollected += b.paidAmount;
    kpi.remainingAmount += b.remainingAmount;
  });

  const programs = db.prepare('SELECT * FROM programs WHERE company_id = ? ORDER BY sort_order').all(companyId)
    .map(shapeProgram);

  const popularPrograms = programs.map((p) => {
    const mine = filtered.filter((b) => b.programId === p.id);
    return {
      id: p.id,
      name_ar: p.name_ar,
      name_en: p.name_en,
      category: p.category,
      unitPrice: p.unitPrice,
      bookingsCount: mine.length,
      totalRevenue: mine.reduce((sum, b) => sum + b.totalPrice, 0),
      percentageOfTotal: filtered.length ? Math.round((mine.length / filtered.length) * 100) : 0
    };
  }).sort((a, b) => b.bookingsCount - a.bookingsCount);

  const total = filtered.length || 1;
  const statusDistribution = [
    { status: 'Confirmed', label_ar: 'مؤكدة', label_en: 'Confirmed', count: kpi.confirmedBookings, percentage: Math.round((kpi.confirmedBookings / total) * 100), colorToken: 'var(--color-primary)' },
    { status: 'New', label_ar: 'جديدة', label_en: 'New', count: kpi.newBookings, percentage: Math.round((kpi.newBookings / total) * 100), colorToken: 'var(--color-accent)' },
    { status: 'Pending', label_ar: 'تحت الإجراء', label_en: 'Pending', count: kpi.pendingBookings, percentage: Math.round((kpi.pendingBookings / total) * 100), colorToken: 'var(--color-secondary-blue)' },
    { status: 'Rejected', label_ar: 'مرفوضة', label_en: 'Rejected', count: kpi.rejectedBookings, percentage: Math.round((kpi.rejectedBookings / total) * 100), colorToken: 'var(--color-border)' }
  ];

  const umrah = filtered.filter((b) => b.category === 'umrah');
  const hajj = filtered.filter((b) => b.category === 'hajj');
  const categoriesDistribution = [
    { category: 'umrah', label_ar: 'برامج العمرة', label_en: 'Umrah Programs', count: umrah.length, revenue: umrah.reduce((s, b) => s + b.totalPrice, 0), percentage: Math.round((umrah.length / total) * 100) },
    { category: 'hajj', label_ar: 'برامج الحج', label_en: 'Hajj Programs', count: hajj.length, revenue: hajj.reduce((s, b) => s + b.totalPrice, 0), percentage: Math.round((hajj.length / total) * 100) }
  ];

  const monthlyActivity = monthKeys(6).map((key) => {
    const monthBookings = filtered.filter((b) => b.bookingDate.startsWith(key));
    return {
      monthKey: key,
      name_ar: key,
      name_en: key,
      bookingsCount: monthBookings.length,
      totalValue: monthBookings.reduce((s, b) => s + b.totalPrice, 0),
      amountCollected: monthBookings.reduce((s, b) => s + b.paidAmount, 0)
    };
  });

  const notifications = opsRepo.listCompanyNotifications(companyId, { limit: 10 }).map(shapeNotification);

  return {
    period,
    specificDate,
    serverDate: serverDate(),
    company: company ? {
      id: company.id,
      name: company.name_ar,
      name_ar: company.name_ar,
      name_en: company.name_en,
      responsible_person: company.responsible_person,
      phone: company.phone,
      email: company.email,
      governorate: company.governorate,
      license_number: company.license_number,
      status: company.status
    } : {},
    kpi,
    popularPrograms,
    statusDistribution,
    categoriesDistribution,
    monthlyActivity,
    recentBookings: filtered.slice(0, 8),
    allBookings,
    // The keys are the ones the dashboard reads. They used to be description_* and
    // timestamp while the page asked for desc_* and relative_*, so every activity
    // card printed the word undefined twice. relative_* carries the timestamp
    // itself: no relative phrase is computed anywhere, and inventing one here would
    // be a claim about time the data does not make.
    activities: notifications.slice(0, 5).map((n) => ({
      title_ar: n.title_ar,
      title_en: n.title_en || n.title_ar,
      timestamp: n.date,
      desc_ar: n.message_ar,
      desc_en: n.message_en || n.message_ar,
      relative_ar: n.date,
      relative_en: n.date
    })),
    notifications
  };
}

// --- notifications --------------------------------------------------------
// A notification's badge is a word for its type, and a type nobody has named gets
// no badge at all rather than the word undefined.
const NOTIFICATION_BADGES = {
  booking_created: { ar: 'حجز جديد', en: 'New booking' },
  booking_cancellation: { ar: 'إلغاء حجز', en: 'Booking cancelled' },
  payment_received: { ar: 'دفعة', en: 'Payment' },
  payment_refunded: { ar: 'استرداد', en: 'Refund' },
  contract_pending: { ar: 'عقد', en: 'Contract' },
  document_uploaded: { ar: 'مستند', en: 'Document' }
};

function shapeNotification(row) {
  const badge = NOTIFICATION_BADGES[row.type] || null;
  return {
    id: row.id,
    type: row.type,
    badge_ar: badge ? badge.ar : null,
    badge_en: badge ? badge.en : null,
    title_ar: row.title_ar,
    title_en: row.title_en || row.title_ar,
    message_ar: row.message_ar,
    message_en: row.message_en || row.message_ar,
    date: String(row.created_at || '').slice(0, 16).replace('T', ' '),
    createdAt: row.created_at,
    unread: Boolean(row.unread),
    bookingId: row.booking_id,
    bookingReference: row.booking_reference,
    customerName_ar: row.customer_name_ar,
    customerName_en: row.customer_name_en,
    programTitle_ar: row.program_title_ar,
    programTitle_en: row.program_title_en,
    amount: row.amount_piastres != null ? egp(row.amount_piastres) : null,
    adminNotice: safeJson(row.admin_notice_json, null),
    actionUrl: row.action_url
  };
}

function listNotifications(companyId, filters = {}) {
  const all = opsRepo.listCompanyNotifications(companyId, { limit: 500 }).map(shapeNotification);
  let rows = all;

  if (filters.type && filters.type !== 'all') rows = rows.filter((n) => n.type === filters.type);
  if (filters.status === 'unread') rows = rows.filter((n) => n.unread);
  if (filters.status === 'read') rows = rows.filter((n) => !n.unread);
  if (filters.bookingRef) rows = rows.filter((n) => (n.bookingReference || '').includes(filters.bookingRef));
  if (filters.search) {
    const q = String(filters.search).toLowerCase();
    rows = rows.filter((n) => (n.title_ar || '').toLowerCase().includes(q) ||
      (n.title_en || '').toLowerCase().includes(q) ||
      (n.message_ar || '').toLowerCase().includes(q) ||
      (n.message_en || '').toLowerCase().includes(q));
  }
  if (filters.dateFrom) rows = rows.filter((n) => String(n.createdAt).slice(0, 10) >= filters.dateFrom);
  if (filters.dateTo) rows = rows.filter((n) => String(n.createdAt).slice(0, 10) <= filters.dateTo);

  const summary = opsRepo.companyNotificationSummary(companyId);
  const day = today();
  return {
    data: rows,
    summary: {
      total: summary.total,
      unread: summary.unread,
      read: summary.total - summary.unread,
      today: all.filter((n) => String(n.createdAt).slice(0, 10) === day).length
    }
  };
}

function markNotificationRead(companyId, id, unread) {
  db.prepare('UPDATE company_notifications SET unread = ? WHERE id = ? AND company_id = ?')
    .run(unread ? 1 : 0, id, companyId);
  const row = db.prepare('SELECT * FROM company_notifications WHERE id = ? AND company_id = ?').get(id, companyId);
  return row ? shapeNotification(row) : null;
}

function markAllNotificationsRead(companyId) {
  db.prepare('UPDATE company_notifications SET unread = 0 WHERE company_id = ?').run(companyId);
  return opsRepo.companyNotificationSummary(companyId);
}

// --- bookings API ---------------------------------------------------------
function listBookings(companyId, filters = {}) {
  const all = bookingRows(companyId);
  let rows = all;

  if (filters.bookingStatus && filters.bookingStatus !== 'all') {
    rows = rows.filter((row) => (STATUS_TOKEN[row.status] || 'new') === filters.bookingStatus);
  }
  if (filters.paymentStatus && filters.paymentStatus !== 'all') {
    rows = rows.filter((row) => shapeBooking(row, { withPayments: false }).paymentStatus === filters.paymentStatus);
  }

  const shaped = rows.map((row) => shapeBooking(row, { withPayments: false }));
  const summary = { total: all.length, new: 0, confirmed: 0, pending: 0 };
  all.forEach((row) => {
    const token = STATUS_TOKEN[row.status] || 'new';
    if (token === 'new') summary.new++;
    else if (token === 'confirmed') summary.confirmed++;
    else if (token === 'under_review') summary.pending++;
  });

  return { data: shaped, totalCount: all.length, filteredCount: shaped.length, summary };
}

function findBookingRow(companyId, idOrRef) {
  const rows = db.prepare(BOOKING_SELECT + ' AND (b.id = ? OR b.reference = ?)').all(companyId, idOrRef, idOrRef);
  return rows[0] || null;
}

function getBooking(companyId, idOrRef) {
  const row = findBookingRow(companyId, idOrRef);
  return row ? shapeBooking(row) : null;
}

function setBookingStatus(companyId, idOrRef, nextStatus, { actorUserId = null, reason = null } = {}) {
  const row = findBookingRow(companyId, idOrRef);
  if (!row) throw new Error('BOOKING_NOT_FOUND');

  const stamp = nowIso();
  if (nextStatus === 'confirmed') {
    db.prepare('UPDATE bookings SET status = ?, confirmed_at = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, stamp, stamp, row.id);
  } else if (nextStatus === 'cancelled') {
    db.prepare('UPDATE bookings SET status = ?, cancelled_at = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, stamp, stamp, row.id);
  } else {
    db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, stamp, row.id);
  }

  db.prepare(`
    INSERT INTO booking_status_history (id, booking_id, from_status, to_status, actor_user_id, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('bsh'), row.id, row.status, nextStatus, actorUserId, reason, stamp);

  return getBooking(companyId, row.id);
}

function confirmBooking(companyId, idOrRef, user) {
  const row = findBookingRow(companyId, idOrRef);
  if (!row) return { success: false, error: 'BOOKING_NOT_FOUND' };
  if (!['draft', 'reserved', 'pending_company'].includes(row.status)) {
    return { success: false, error: 'BOOKING_NOT_PENDING', message: 'This booking is not waiting for company confirmation.' };
  }
  const booking = setBookingStatus(companyId, row.id, 'confirmed', { actorUserId: user ? user.id : null, reason: 'company_confirmed' });
  opsRepo.recordActivity({
    actorUserId: user ? user.id : null,
    entityType: 'booking',
    entityId: row.id,
    action: 'company_confirmed_booking',
    description: 'Booking ' + row.reference + ' confirmed by the company'
  });
  return { success: true, message: 'Booking confirmed', booking };
}

function reportPayment(companyId, idOrRef, body = {}, user) {
  const row = findBookingRow(companyId, idOrRef);
  if (!row) return { success: false, error: 'BOOKING_NOT_FOUND' };

  const amount = piastres(body.amount);
  if (!amount || amount <= 0) return { success: false, error: 'INVALID_AMOUNT', message: 'A positive amount is required.' };

  const reference = 'MQT-PAY-' + nowIso().slice(0, 10).replace(/-/g, '') + '-' + Math.random().toString(16).slice(2, 6).toUpperCase();
  const method = METHOD_INFO[body.method] ? body.method : 'cash';

  db.prepare(`
    INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, currency, status,
                          verification_status, external_reference, received_by_user_id, created_at, updated_at)
    VALUES (?, ?, ?, (SELECT person_id FROM bookings WHERE id = ?), ?, ?, 'EGP', 'paid', 'pending_review', ?, ?, ?, ?)
  `).run(newId('pay'), reference, row.id, row.id, method, amount, body.transactionRef || null,
        user ? user.id : null, nowIso(), nowIso());

  opsRepo.notifyCompany({
    companyId,
    type: 'payment',
    titleAr: 'تم تسجيل دفعة',
    titleEn: 'Payment recorded',
    messageAr: 'تم تسجيل دفعة بمبلغ ' + egp(amount) + ' ج.م على الحجز ' + row.reference + ' بانتظار اعتماد مالية ميقات',
    messageEn: 'A payment of EGP ' + egp(amount) + ' was recorded on booking ' + row.reference + ', pending Miqat finance verification',
    bookingId: row.id,
    bookingReference: row.reference,
    customerNameAr: row.full_name,
    programTitleAr: row.title_ar,
    amountPiastres: amount
  });

  return { success: true, message: 'Payment recorded', booking: getBooking(companyId, row.id) };
}

function rejectBooking(companyId, idOrRef, body = {}, user) {
  const row = findBookingRow(companyId, idOrRef);
  if (!row) return { success: false, error: 'BOOKING_NOT_FOUND' };
  const reason = body.reason || body.notes || 'company_rejected';
  const booking = setBookingStatus(companyId, row.id, 'cancelled', { actorUserId: user ? user.id : null, reason });
  return { success: true, message: 'Booking rejected', booking };
}

function requestProgramChange(companyId, idOrRef, body = {}, user) {
  const row = findBookingRow(companyId, idOrRef);
  if (!row) return { success: false, error: 'BOOKING_NOT_FOUND' };

  const replacement = body.replacementProgramId || body.programId || null;
  const target = replacement ? db.prepare('SELECT title_ar FROM programs WHERE id = ?').get(replacement) : null;

  opsRepo.notifyCompany({
    companyId,
    type: 'program_change',
    titleAr: 'مقترح تعديل برنامج',
    titleEn: 'Program change proposed',
    messageAr: 'قدمت الشركة مقترح تعديل برنامج الحجز ' + row.reference + (target ? ' إلى ' + target.title_ar : ''),
    messageEn: 'The company proposed a program change on booking ' + row.reference + (target ? ' to ' + target.title_ar : ''),
    bookingId: row.id,
    bookingReference: row.reference,
    customerNameAr: row.full_name,
    programTitleAr: row.title_ar
  });

  opsRepo.recordActivity({
    actorUserId: user ? user.id : null,
    entityType: 'booking',
    entityId: row.id,
    action: 'company_requested_program_change',
    description: 'Program change proposed on ' + row.reference
  });

  const booking = getBooking(companyId, row.id);
  booking.proposedChange = {
    replacementProgramId: replacement,
    proposedPrice: body.proposedPrice != null ? Number(body.proposedPrice) : null,
    reason: body.reason || null
  };
  return { success: true, message: 'Program change submitted', booking };
}

// --- program writes -------------------------------------------------------
function ensureUniqueTripCode(companyId, programTitle) {
  const base = String(programTitle || 'PROGRAM').replace(/[^A-Za-z0-9]+/g, '').toUpperCase().slice(0, 12) || 'PROGRAM';
  let candidate = base + '-' + new Date().getFullYear();
  let n = 1;
  while (db.prepare('SELECT 1 AS x FROM trips WHERE code = ?').get(candidate)) {
    candidate = base + '-' + new Date().getFullYear() + '-' + n;
    n++;
  }
  return candidate;
}

function createProgram(companyId, body = {}, user) {
  const titleAr = body.name_ar || body.title_ar;
  if (!titleAr) return { success: false, error: 'PROGRAM_NAME_REQUIRED' };

  const price = body.unitPrice != null ? body.unitPrice : body.basePrice;
  if (price == null || Number(price) < 0) return { success: false, error: 'PROGRAM_PRICE_REQUIRED' };

  const departure = body.departureDate || body.departure_date || null;
  const returnDate = body.returnDate || body.return_date || departure;
  if (!departure) return { success: false, error: 'PROGRAM_DEPARTURE_REQUIRED' };

  const programId = newId('prg');
  const tripId = newId('trp');
  const offerId = newId('off');
  const stamp = nowIso();

  tx(() => {
    db.prepare(`
      INSERT INTO programs (id, company_id, category, tier, title_ar, title_en, description_ar, description_en,
                            duration_days, hotel_tier, transport, includes_json, image_url, badge_ar, badge_en,
                            sort_order, details_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      programId, companyId,
      body.category === 'hajj' ? 'hajj' : 'umrah',
      ['economy', 'standard', 'premium', 'vip'].includes(body.type) ? body.type : 'standard',
      titleAr, body.name_en || body.title_en || titleAr,
      body.shortDescription_ar || body.fullDescription_ar || body.description_ar || null,
      body.shortDescription_en || body.fullDescription_en || body.description_en || null,
      body.durationDays ? Number(body.durationDays) : null,
      body.makkahHotel_en || body.hotel_tier || null,
      body.transportType_en || body.transport || null,
      JSON.stringify(body.includedServices || []),
      body.imageUrl || null,
      body.badge_ar || null, body.badge_en || null,
      Number(body.sortOrder || 0),
      JSON.stringify({
        duration_ar: body.duration_ar || '',
        duration_en: body.duration_en || '',
        hotel_tier_ar: body.makkahHotel_ar || '',
        hotel_tier_en: body.makkahHotel_en || '',
        transport_ar: body.transportType_ar || '',
        transport_en: body.transportType_en || '',
        proximity_ar: body.proximity_ar || '',
        proximity_en: body.proximity_en || '',
        price_verified: 1,
        itinerary_json: body.itinerary || []
      }),
      body.status === 'draft' ? 'draft' : 'active',
      stamp, stamp
    );

    db.prepare(`
      INSERT INTO trips (id, program_id, code, departure_date, return_date, capacity, seats_reserved, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 'open', ?, ?)
    `).run(tripId, programId, ensureUniqueTripCode(companyId, body.code || titleAr), departure, returnDate,
           body.capacity ? Number(body.capacity) : null, stamp, stamp);

    db.prepare(`
      INSERT INTO offers (id, trip_id, price_per_person_piastres, currency, valid_from, valid_to, status, version,
                          created_by_user_id, created_at, updated_at)
      VALUES (?, ?, ?, 'EGP', ?, NULL, 'active', 1, ?, ?, ?)
    `).run(offerId, tripId, piastres(price), today(), user ? user.id : null, stamp, stamp);
  });

  return { success: true, message: 'Program created', data: getProgram(companyId, programId) };
}

function updateProgram(companyId, programId, body = {}, user) {
  const program = db.prepare('SELECT * FROM programs WHERE id = ? AND company_id = ?').get(programId, companyId);
  if (!program) return { success: false, error: 'PROGRAM_NOT_FOUND' };

  const details = safeJson(program.details_json, {});
  const trips = programTrips(programId);
  const trip = trips[0] || null;
  const stamp = nowIso();

  tx(() => {
    db.prepare(`
      UPDATE programs SET title_ar = ?, title_en = ?, category = ?, tier = ?, description_ar = ?, description_en = ?,
                          duration_days = ?, hotel_tier = ?, transport = ?, includes_json = ?, image_url = ?,
                          badge_ar = ?, badge_en = ?, details_json = ?, status = ?, updated_at = ?
       WHERE id = ?
    `).run(
      body.name_ar || body.title_ar || program.title_ar,
      body.name_en || body.title_en || program.title_en,
      body.category === 'hajj' ? 'hajj' : (body.category === 'umrah' ? 'umrah' : program.category),
      ['economy', 'standard', 'premium', 'vip'].includes(body.type) ? body.type : program.tier,
      body.shortDescription_ar || body.fullDescription_ar || body.description_ar || program.description_ar,
      body.shortDescription_en || body.fullDescription_en || body.description_en || program.description_en,
      body.durationDays ? Number(body.durationDays) : program.duration_days,
      body.makkahHotel_en || body.hotel_tier || program.hotel_tier,
      body.transportType_en || body.transport || program.transport,
      JSON.stringify(Array.isArray(body.includedServices) ? body.includedServices : safeJson(program.includes_json, [])),
      body.imageUrl || program.image_url,
      body.badge_ar || program.badge_ar,
      body.badge_en || program.badge_en,
      JSON.stringify(Object.assign({}, details, {
        duration_ar: body.duration_ar || details.duration_ar || '',
        duration_en: body.duration_en || details.duration_en || '',
        hotel_tier_ar: body.makkahHotel_ar || details.hotel_tier_ar || '',
        hotel_tier_en: body.makkahHotel_en || details.hotel_tier_en || '',
        transport_ar: body.transportType_ar || details.transport_ar || '',
        transport_en: body.transportType_en || details.transport_en || '',
        itinerary_json: body.itinerary || details.itinerary_json || []
      })),
      body.status === 'draft' ? 'draft' : (body.status === 'archived' ? 'archived' : (body.status === 'published' ? 'active' : program.status)),
      stamp,
      programId
    );

    if (trip) {
      db.prepare('UPDATE trips SET departure_date = ?, return_date = ?, capacity = ?, updated_at = ? WHERE id = ?')
        .run(body.departureDate || trip.departure_date,
             body.returnDate || trip.return_date,
             body.capacity ? Number(body.capacity) : trip.capacity,
             stamp, trip.id);
    }

    const price = body.unitPrice != null ? body.unitPrice : body.basePrice;
    if (trip && price != null && Number(price) >= 0) {
      const current = tripOffer(trip.id);
      const newPiastres = piastres(price);
      if (!current || current.price_per_person_piastres !== newPiastres) {
        if (current && current.status === 'active') {
          db.prepare("UPDATE offers SET status = 'withdrawn', valid_to = ?, updated_at = ? WHERE id = ?")
            .run(today(), stamp, current.id);
          db.prepare(`
            INSERT INTO offer_price_history (id, offer_id, old_price_per_person_piastres, new_price_per_person_piastres,
                                             changed_by_user_id, reason, changed_at)
            VALUES (?, ?, ?, ?, ?, 'company_portal_price_update', ?)
          `).run(newId('oph'), current.id, current.price_per_person_piastres, newPiastres, user ? user.id : null, stamp);
        }
        db.prepare(`
          INSERT INTO offers (id, trip_id, price_per_person_piastres, currency, valid_from, valid_to, status, version,
                              created_by_user_id, created_at, updated_at)
          VALUES (?, ?, ?, 'EGP', ?, NULL, 'active', ?, ?, ?, ?)
        `).run(newId('off'), trip.id, newPiastres, today(), (current ? current.version : 0) + 1, user ? user.id : null, stamp, stamp);
      }
    }
  });

  return { success: true, message: 'Program updated', data: getProgram(companyId, programId) };
}

function deleteProgram(companyId, programId, user) {
  const program = db.prepare('SELECT * FROM programs WHERE id = ? AND company_id = ?').get(programId, companyId);
  if (!program) return { success: false, error: 'PROGRAM_NOT_FOUND' };

  const bookings = db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE program_id = ?').get(programId).n;
  if (bookings > 0) {
    db.prepare("UPDATE programs SET status = 'archived', updated_at = ? WHERE id = ?").run(nowIso(), programId);
    return { success: true, action: 'archived', message: 'Program archived (it has bookings)' };
  }

  tx(() => {
    db.prepare('DELETE FROM offers WHERE trip_id IN (SELECT id FROM trips WHERE program_id = ?)').run(programId);
    db.prepare('DELETE FROM trips WHERE program_id = ?').run(programId);
    db.prepare('DELETE FROM programs WHERE id = ?').run(programId);
  });

  return { success: true, action: 'deleted', message: 'Program deleted' };
}

// --- financial overview ---------------------------------------------------
function financialOverview(companyId, filters = {}) {
  const rows = bookingRows(companyId);
  const periodRows = rows.filter((row) => inPeriod(row.created_at, filters.period, null));
  const bookings = periodRows.map((row) => shapeBooking(row, { withPayments: false }));

  const paymentRows = db.prepare(`
    SELECT pm.id, pm.reference, pm.method, pm.amount_piastres, pm.status, pm.verification_status,
           pm.external_reference, pm.paid_at, pm.created_at,
           b.reference AS booking_ref, b.program_id, pr.title_ar, pr.title_en, p.full_name, p.phone
      FROM payments pm
      JOIN bookings b ON b.id = pm.booking_id
      JOIN programs pr ON pr.id = b.program_id
      JOIN persons p ON p.id = pm.payer_person_id
     WHERE b.company_id = ?
     ORDER BY pm.created_at DESC
  `).all(companyId);

  const transactions = paymentRows.map((row) => {
    const info = METHOD_INFO[row.method] || METHOD_INFO.card;
    const verified = row.verification_status === 'verified';
    return {
      id: row.id,
      transactionRef: row.external_reference || row.reference,
      reference: row.reference,
      bookingRef: row.booking_ref,
      programId: row.program_id,
      programName_ar: row.title_ar,
      programName_en: row.title_en,
      customerName_ar: row.full_name,
      customerName_en: row.full_name,
      customerPhone: row.phone,
      date: String(row.paid_at || row.created_at || '').slice(0, 16).replace('T', ' '),
      amount: egp(row.amount_piastres),
      source: info.source,
      method_key: info.key,
      method_ar: info.ar,
      method_en: info.en,
      status_key: verified ? 'verified' : 'company_reported',
      verifiedByMiqat: verified
    };
  });

  const totalBookingValue = bookings.reduce((s, b) => s + b.totalPrice, 0);
  const totalCollected = bookings.reduce((s, b) => s + b.paidAmount, 0);
  const platformCollections = transactions.filter((t) => t.source === 'platform').reduce((s, t) => s + t.amount, 0);
  const companyVerified = transactions.filter((t) => t.source === 'company' && t.verifiedByMiqat).reduce((s, t) => s + t.amount, 0);
  const companyPending = transactions.filter((t) => t.source === 'company' && !t.verifiedByMiqat).reduce((s, t) => s + t.amount, 0);

  const summary = {
    totalBookingValue,
    totalBookingsCount: bookings.length,
    platformCollections,
    companyReportedVerified: companyVerified,
    companyReportedPending: companyPending,
    companyReportedCollections: companyVerified + companyPending,
    remainingOutstanding: Math.max(0, totalBookingValue - totalCollected),
    platformRate: totalCollected ? Math.round((platformCollections / totalCollected) * 100) : 0,
    companyRate: totalCollected ? Math.round(((companyVerified + companyPending) / totalCollected) * 100) : 0,
    remainingRate: totalBookingValue ? Math.round(((totalBookingValue - totalCollected) / totalBookingValue) * 100) : 0
  };

  const programs = db.prepare('SELECT * FROM programs WHERE company_id = ? ORDER BY sort_order').all(companyId)
    .map(shapeProgram);

  const programBreakdown = programs.map((p) => {
    const mine = bookings.filter((b) => b.programId === p.id);
    const revenue = mine.reduce((s, b) => s + b.totalPrice, 0);
    const collected = mine.reduce((s, b) => s + b.paidAmount, 0);
    return {
      id: p.id,
      name_ar: p.name_ar,
      name_en: p.name_en,
      category: p.category,
      unitPrice: p.unitPrice,
      bookingsCount: mine.length,
      totalRevenue: revenue,
      collectedAmount: collected,
      remainingAmount: Math.max(0, revenue - collected),
      collectionRate: revenue ? Math.round((collected / revenue) * 100) : 0
    };
  });

  const monthlyActivity = monthKeys(6).map((key) => {
    const monthTx = transactions.filter((t) => t.date.startsWith(key));
    const monthBookings = bookings.filter((b) => b.bookingDate.startsWith(key));
    const platform = monthTx.filter((t) => t.source === 'platform').reduce((s, t) => s + t.amount, 0);
    const company = monthTx.filter((t) => t.source === 'company').reduce((s, t) => s + t.amount, 0);
    return {
      monthKey: key,
      name_ar: key,
      name_en: key,
      bookingsCount: monthBookings.length,
      totalValue: monthBookings.reduce((s, b) => s + b.totalPrice, 0),
      platformCollections: platform,
      companyCollections: company,
      totalCollected: platform + company
    };
  });

  let filtered = transactions;
  if (filters.search && String(filters.search).trim()) {
    const q = String(filters.search).trim().toLowerCase();
    filtered = filtered.filter((t) =>
      (t.transactionRef || '').toLowerCase().includes(q) ||
      (t.reference || '').toLowerCase().includes(q) ||
      (t.bookingRef || '').toLowerCase().includes(q) ||
      (t.customerName_ar || '').toLowerCase().includes(q) ||
      (t.customerPhone || '').includes(q));
  }
  if (filters.program && filters.program !== 'all') filtered = filtered.filter((t) => t.programId === filters.program);
  if (filters.source && filters.source !== 'all') filtered = filtered.filter((t) => t.source === filters.source);
  if (filters.method && filters.method !== 'all') filtered = filtered.filter((t) => t.method_key === filters.method);
  if (filters.verification === 'verified') filtered = filtered.filter((t) => t.verifiedByMiqat);
  if (filters.verification === 'pending') filtered = filtered.filter((t) => !t.verifiedByMiqat);

  const company = companiesRepo.getCompany(companyId);

  return {
    serverDate: serverDate(),
    company: company ? {
      id: company.id,
      name: company.name_ar,
      responsible_person: company.responsible_person,
      phone: company.phone,
      email: company.email,
      governorate: company.governorate,
      license_number: company.license_number,
      status: company.status
    } : {},
    summary,
    transactions: filtered,
    programBreakdown,
    monthlyActivity,
    filteredSum: filtered.reduce((s, t) => s + t.amount, 0),
    filteredCount: filtered.length,
    allTransactionsCount: transactions.length
  };
}

module.exports = {
  companyIdForUser,
  serverDate,
  getDashboard,
  listBookings,
  getBooking,
  confirmBooking,
  reportPayment,
  rejectBooking,
  requestProgramChange,
  listPrograms,
  getProgram,
  createProgram,
  updateProgram,
  deleteProgram,
  financialOverview,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
};
