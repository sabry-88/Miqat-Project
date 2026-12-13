/**
 * MIQAT — ACCOUNTS BOOKINGS REGISTER, LIVE
 *
 * The bookings register and its four cards read the bookings table through
 * GET /api/accounts/portal/bookings: the customer, the company, the program,
 * the trip's departure date, the stored booking status, the frozen booking
 * value from booking_snapshots, and what was actually paid against it.
 *
 * Three filters on this page cannot be answered by the table, and none of them
 * is guessed here. Their options are disabled on the page and named in the note
 * under the filter bar, so a chip can never claim a filter the rows never got:
 *   - booking status «عربون مسدد» / «قيد المراجعة» / «طلب جديد»: the table
 *     stores draft, reserved, pending_company, confirmed, contract_pending,
 *     contract_signed, travelling, completed, cancelled, refunded, disputed -
 *     none of which is one of those three words;
 *   - payment status «مسترد»: refunded is not a state this page computes;
 *   - program type «عمرة برية فاخرة» / «عمرة ٥ نجوم»: programs.tier stores
 *     economy, standard, premium, vip;
 *   - the season filter: there is no season column at all.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;

  // Claim the page before the page controller runs: it may only paint once
  // this file has a real answer to paint from.
  window.MIQAT_LIVE_ONLY = true;

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function get(path) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', path, false); } catch (e) { return null; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    try { xhr.send(null); } catch (e) { return null; }
    if (!(xhr.status >= 200 && xhr.status < 300)) return null;
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { return null; }
    return json ? json.data : null;
  }

  var payload = get('/api/accounts/portal/bookings');
  var rows = payload && Array.isArray(payload.bookings) ? payload.bookings : null;
  var parked = (payload && payload.parked_filters) || {};

  // A failed read is a failure, not a zero and not the prototype rows. The
  // accessors the page controller calls are emptied first, so nothing the
  // prototype module still holds can be painted in place of the register.
  if (!rows) {
    MOCK.getAllBookings = function () { return []; };
    MOCK.getBookingsSummary = function () { return {}; };
    MOCK.getOperationsRequiringReview = function () { return {}; };
  }

  function paintUnreadable() {
    var l = lang();
    ['kpi-total-bookings', 'kpi-approved-collected', 'kpi-remaining-balances'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = l === 'ar' ? 'تعذّرت قراءة البيانات' : 'Could not be read';
      el.classList.add('acc-kpi-unread');
    });
    ['acc-bookings-tbody'].forEach(function (id) {
      var tbody = document.getElementById(id);
      if (!tbody) return;
      tbody.innerHTML = '<tr><td colspan="14" style="text-align:center;padding:26px;color:var(--color-text-muted);">' +
        (l === 'ar'
          ? 'تعذّرت قراءة البيانات من قاعدة البيانات. لم يُعرض أي رقم لأن القراءة فشلت، وليس لأن السجل فارغ.'
          : 'The data could not be read from the database. No figure is shown because the read failed, not because the register is empty.') +
        '</td></tr>';
    });
    if (document.getElementById('acc-bookings-unread')) return;
    var host = document.body;
    var box = document.createElement('p');
    box.id = 'acc-bookings-unread';
    box.className = 'acc-live-note';
    box.style.margin = '12px 20px';
    box.textContent = l === 'ar'
      ? 'القراءة فشلت: راجع الاتصال ثم أعد تحميل الصفحة.'
      : 'The read failed: check the connection and reload the page.';
    host.insertBefore(box, host.firstChild);
  }


  function toRow(b) {
    return {
      id: b.reference || b.id,
      reference: b.reference || b.id,
      db_id: b.id,
      customerId: b.customer_id || '',
      customer_name_ar: b.customer_name || '—',
      customer_name_en: b.customer_name || '—',
      customer_phone: b.customer_phone || '',
      company_ar: b.company_ar || '—',
      company_en: b.company_en || '—',
      company_booking_ref: b.trip_code || '',
      program_ar: b.program_ar || '—',
      program_en: b.program_en || '—',
      program_tier: b.program_tier || '',
      travel_date: b.travel_date || '—',
      season_ar: '',
      season_en: '',
      created_date: b.created_date || '—',
      booking_status: b.booking_status,
      payment_status: b.payment_status,
      total_price: b.value_egp,
      paid_amount: b.paid_egp,
      remaining_balance: b.remaining_egp
    };
  }

  var live = (rows || []).map(toRow);

  if (payload && payload.summary) {
    MOCK.getBookingsSummary = function () {
      return {
        totalBookings: payload.summary.total_bookings,
        confirmedBookings: payload.summary.confirmed_bookings,
        totalApprovedCollected: payload.summary.total_collected_egp,
        totalRemainingBalances: payload.summary.total_remaining_egp,
        pendingReviewCount: (payload.review.pending_collections || []).length,
        pendingRefundsCount: (payload.review.pending_refunds || []).length
      };
    };
  }

  if (payload && payload.review) {
    MOCK.getOperationsRequiringReview = function () {
      return {
        pendingCollections: (payload.review.pending_collections || []).map(function (c) {
          return {
            booking_id: c.booking_reference || '',
            customer_name_ar: c.customer_name || '—',
            customer_name_en: c.customer_name || '—',
            customer_phone: c.customer_phone || '',
            amount: c.amount_egp,
            reference: c.reference
          };
        }),
        pendingRefunds: (payload.review.pending_refunds || []).map(function (r) {
          return {
            booking_id: r.booking_reference || '',
            customer_name_ar: r.customer_name || '—',
            customer_name_en: r.customer_name || '—',
            amount: r.amount_egp,
            reference: r.reference,
            status: r.status
          };
        })
      };
    };
  }

  var BOOKING_STATUS_FILTERS = ['confirmed', 'completed', 'cancelled'];
  var PAYMENT_STATUS_FILTERS = ['paid_full', 'partial', 'pending_clearance'];
  var TIER_FILTERS = ['economy', 'standard', 'vip'];

  function matches(b, opts) {
    opts = opts || {};
    var q = String(opts.search || '').trim().toLowerCase();
    if (q) {
      var digits = q.replace(/[^0-9]/g, '');
      var hit = String(b.id).toLowerCase().indexOf(q) !== -1 ||
        String(b.customer_name_ar).toLowerCase().indexOf(q) !== -1 ||
        String(b.customer_name_en).toLowerCase().indexOf(q) !== -1 ||
        String(b.company_ar).toLowerCase().indexOf(q) !== -1 ||
        String(b.company_en).toLowerCase().indexOf(q) !== -1 ||
        String(b.program_ar).toLowerCase().indexOf(q) !== -1 ||
        (digits.length > 0 && String(b.customer_phone).replace(/[^0-9]/g, '').indexOf(digits) !== -1);
      if (!hit) return false;
    }
    if (opts.company && opts.company !== 'all' && opts.company !== b.company_id) return false;
    if (opts.bookingStatus && opts.bookingStatus !== 'all' && BOOKING_STATUS_FILTERS.indexOf(opts.bookingStatus) !== -1 && b.booking_status !== opts.bookingStatus) return false;
    if (opts.paymentStatus && opts.paymentStatus !== 'all' && PAYMENT_STATUS_FILTERS.indexOf(opts.paymentStatus) !== -1 && b.payment_status !== opts.paymentStatus) return false;
    if (opts.programType && opts.programType !== 'all' && TIER_FILTERS.indexOf(opts.programType) !== -1 && b.program_tier !== opts.programType) return false;
    if (opts.dateFrom && b.created_date < opts.dateFrom) return false;
    if (opts.dateTo && b.created_date > opts.dateTo) return false;
    return true;
  }

  if (rows) {
    MOCK.getAllBookings = function (filters) { return live.filter(function (b) { return matches(b, filters); }); };
  }

  // An option the table cannot answer is disabled rather than left to filter
  // nothing: a chip the rows never obeyed reads as a filter that worked.
  function parkOptions() {
    var l = lang();
    var note = l === 'ar' ? 'هذا الفلتر غير موصول بجدول الحجوزات بعد.' : 'This filter is not wired to the bookings table yet.';
    var plan = [
      ['adv-filter-booking-status', parked.booking_status || []],
      ['adv-filter-payment-status', parked.payment_status || []],
      ['adv-filter-program-type', parked.program_tier || []]
    ];
    plan.forEach(function (pair) {
      var sel = document.getElementById(pair[0]);
      if (!sel) return;
      pair[1].forEach(function (value) {
        var opt = sel.querySelector('option[value="' + value + '"]');
        if (!opt) return;
        opt.disabled = true;
        opt.title = note;
        opt.textContent = opt.textContent + (l === 'ar' ? ' (غير موصول)' : ' (not wired)');
      });
    });
    var season = document.getElementById('adv-filter-season');
    if (season && parked.season) {
      season.disabled = true;
      season.title = note;
    }
  }

  function paintNote() {
    if (!rows) return;
    var anchor = document.getElementById('acc-bookings-tbody');
    var table = anchor ? anchor.closest('.acc-table-card') || anchor.closest('section') : null;
    if (!table || document.getElementById('acc-bookings-live-note')) return;
    var l = lang();
    var p = document.createElement('p');
    p.id = 'acc-bookings-live-note';
    p.className = 'acc-live-note';
    p.textContent = l === 'ar'
      ? 'الحجوزات والكروت على هذه الصفحة تُقرأ من جدول الحجوزات: العميل والشركة والبرنامج وتاريخ الرحلة والحالة المخزنة وقيمة الحجز المحفوظة وما تم دفعه فعلاً. «الأرصدة المتبقية» = قيمة الحجز ناقص المدفوع زائد المسترد الفعلي، والحجز الملغي رصيده صفر. فلتر «حالة الحجز» يعمل على مؤكد/منجز/ملغي فقط، و«حالة السداد» محسوبة من المدفوعات (مسدد/جزئي/بانتظار التحصيل)، و«الموسم» و«عربون مسدد» و«قيد المراجعة» و«طلب جديد» و«مسترد» و«فاخرة/٥ نجوم» لا يقابلها عمود في الجدول، فهي متوقفة ومسجلة كقرار مطلوب.'
      : 'The bookings and the four cards are read from the bookings table: customer, company, program, travel date, stored status, the frozen booking value and what was actually paid. The remaining balance is value minus paid plus refunded, and a cancelled booking is owed nothing. The booking-status filter answers confirmed/completed/cancelled only, payment status is computed from payments, and the season, deposit-paid, under-review, new, refunded and deluxe/five-star options have no column behind them, so they are disabled and listed as an open decision.';
    table.parentNode.insertBefore(p, table);
  }

  // An empty register is not a measured zero.
  function paintEmptyCards() {
    if (!payload || !payload.empty) return;
    var l = lang();
    var pairs = [
      ['kpi-total-bookings', l === 'ar' ? 'لا توجد حجوزات' : 'No bookings yet'],
      ['kpi-confirmed-bookings', l === 'ar' ? 'لا توجد حجوزات' : 'No bookings yet'],
      ['kpi-approved-collected', l === 'ar' ? 'لا توجد دفعات' : 'No payments yet'],
      ['kpi-remaining-balances', l === 'ar' ? 'لا توجد أرصدة' : 'No balances yet']
    ];
    pairs.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (!el) return;
      var text = String(el.textContent || '').trim();
      if (text === '' || text === '0' || text === '٠' || /^0(\.00)?$/.test(text) || text === '—') {
        el.textContent = pair[1];
        el.style.fontSize = '15px';
      }
    });
  }

  // The page header still carried the prototype pill while every row and card
  // on it comes from the bookings table.
  function paintPill() {
    var l = lang();
    var word = l === 'ar' ? 'بيانات حقيقية' : 'Live data';
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) { pill.removeAttribute('data-i18n'); pill.textContent = word; }
    var host = document.querySelector('.acc-pill-retired');
    if (host) {
      host.setAttribute('aria-label', word);
      host.setAttribute('title', l === 'ar'
        ? 'الحجوزات والكروت وقوائم المراجعة تُقرأ من قاعدة البيانات.'
        : 'The bookings, the cards and the review queues are read from the database.');
    }
  }

  function paint() {
    if (!rows) { paintUnreadable(); return; }
    parkOptions(); paintPill(); paintNote(); paintEmptyCards();
    // The API answered: hand the page over to the controller that renders it.
    window.MIQAT_LIVE_ONLY = false;
    if (window.AccountsBookings && typeof window.AccountsBookings.init === 'function') {
      window.AccountsBookings.init();
      paintPill();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
  window.addEventListener('accounts-lang-changed', paint);
  setTimeout(paint, 300);
})();
