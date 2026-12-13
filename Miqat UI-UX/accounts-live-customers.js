/**
 * MIQAT — ACCOUNTS CUSTOMERS DIRECTORY, LIVE
 *
 * The directory used to list sixteen prototype customers from
 * accounts-mock-data.js. It now lists the people who actually hold a customer
 * login, with what the bookings, contracts and payments tables know about them,
 * from GET /api/accounts/portal/customers.
 *
 * It loads after the mock file and before the page controller, so the
 * controller's first render already reads the database.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;

  // Claim the page before the page controller runs.
  window.MIQAT_LIVE_ONLY = true;

  var GOVERNORATES = {
    cairo: { ar: 'القاهرة', en: 'Cairo' },
    giza: { ar: 'الجيزة', en: 'Giza' },
    alexandria: { ar: 'الإسكندرية', en: 'Alexandria' },
    qalyubia: { ar: 'القليوبية', en: 'Qalyubia' },
    dakahlia: { ar: 'الدقهلية', en: 'Dakahlia' },
    sharqia: { ar: 'الشرقية', en: 'Sharqia' },
    gharbia: { ar: 'الغربية', en: 'Gharbia' },
    monufia: { ar: 'المنوفية', en: 'Monufia' },
    beheira: { ar: 'البحيرة', en: 'Beheira' },
    kafr_el_sheikh: { ar: 'كفر الشيخ', en: 'Kafr El Sheikh' },
    damietta: { ar: 'دمياط', en: 'Damietta' },
    port_said: { ar: 'بورسعيد', en: 'Port Said' },
    ismailia: { ar: 'الإسماعيلية', en: 'Ismailia' },
    suez: { ar: 'السويس', en: 'Suez' },
    fayoum: { ar: 'الفيوم', en: 'Fayoum' },
    beni_suef: { ar: 'بني سويف', en: 'Beni Suef' },
    minya: { ar: 'المنيا', en: 'Minya' },
    asyut: { ar: 'أسيوط', en: 'Asyut' },
    sohag: { ar: 'سوهاج', en: 'Sohag' },
    qena: { ar: 'قنا', en: 'Qena' },
    luxor: { ar: 'الأقصر', en: 'Luxor' },
    aswan: { ar: 'أسوان', en: 'Aswan' },
    red_sea: { ar: 'البحر الأحمر', en: 'Red Sea' },
    new_valley: { ar: 'الوادي الجديد', en: 'New Valley' },
    matrouh: { ar: 'مطروح', en: 'Matrouh' },
    north_sinai: { ar: 'شمال سيناء', en: 'North Sinai' },
    south_sinai: { ar: 'جنوب سيناء', en: 'South Sinai' }
  };

  function governorate(code, l) {
    if (!code) return l === 'ar' ? 'غير مسجل' : 'Not recorded';
    var row = GOVERNORATES[String(code).toLowerCase()];
    if (!row) return String(code);
    return l === 'ar' ? row.ar : row.en;
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  // null means the read failed; [] means the directory is genuinely empty.
  // Before this, every failure came back as [], which is why a refused route
  // painted a directory of zeroes as if it had counted them.
  function fetchCustomers() {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', '/api/accounts/portal/customers', false); } catch (e) { return null; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    try { xhr.send(null); } catch (e) { return null; }
    if (!(xhr.status >= 200 && xhr.status < 300)) return null;
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { return null; }
    if (!json || !Array.isArray(json.data)) return null;
    return json.data;
  }

  function toRow(row) {
    var hasBooking = !!row.booking_ref;
    var paid = Number(row.paid_egp || 0);
    return {
      id: row.id,
      name_ar: row.full_name,
      name_en: row.full_name,
      phone: row.phone || '',
      whatsapp: row.phone || '',
      email: '',
      governorate_ar: governorate(row.governorate, 'ar'),
      governorate_en: governorate(row.governorate, 'en'),
      program_ar: hasBooking ? 'حجز مسجل' : 'لا يوجد حجز مسجل',
      program_en: hasBooking ? 'A booking exists' : 'No booking yet',
      program_key: hasBooking ? 'recorded' : 'none',
      booking_ref: row.booking_ref || '',
      booking_status: row.booking_status || 'none',
      bookings_count: row.bookings_count || 0,
      contracts_count: row.contracts_count || 0,
      contract_ref: null,
      contract_status: row.contracts_signed > 0 ? 'signed' : (row.contracts_count > 0 ? 'draft' : 'none'),
      paid_amount: paid,
      total_spent: paid,
      payment_status: paid > 0 ? 'paid' : 'none',
      refund_status: 'none',
      registered_date: String(row.registered_at || '').slice(0, 10)
    };
  }

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  // The page carried a banner saying every record on it was hypothetical. The
  // directory and its summary now come from the database, so the banner says so
  // instead of lying in the other direction.
  function paintNote() {
    var l = lang();
    var badges = document.querySelectorAll('span[data-i18n="accounts_workspace.demo_badge"]');
    for (var i = 0; i < badges.length; i++) {
      badges[i].removeAttribute('data-i18n');
    }
    var title = document.querySelector('.acc-notice-title[data-i18n="accounts_workspace.demo_badge"]');
    if (title) {
      title.removeAttribute('data-i18n');
    }
    var desc = document.querySelector('.acc-notice-desc[data-i18n="accounts_workspace.demo_badge_desc"]');
    if (desc) {
      desc.removeAttribute('data-i18n');
      desc.textContent = l === 'ar'
        ? 'دليل العملاء والملخص يُقرآن من جداول الأشخاص والحجوزات والعقود والمدفوعات، لا من بيانات تجريبية.'
        : 'The directory and its summary are read from the people, bookings, contracts and payments tables, not from prototype data.';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', paintNote);
  } else {
    paintNote();
  }
  window.addEventListener('accounts-lang-changed', paintNote);

  var customersPayload = fetchCustomers();
  var rows = (customersPayload || []).map(toRow);
  var readFailed = !customersPayload;

  // A failed read is a failure, not a zero and not the prototype rows. The
  // accessors the page controller calls are emptied first, so nothing the
  // prototype module still holds can be painted in place of the register.
  if (readFailed) {
    MOCK.CUSTOMERS = [];
    MOCK.getCustomerDirectorySummary = function () { return {}; };
    MOCK.filterCustomerDirectory = function () { return []; };
    MOCK.getCustomerById = function () { return null; };
  }

  function paintUnreadable() {
    var l = lang();
    ['cust-kpi-total', 'cust-kpi-active-bkg', 'cust-kpi-active-ctr', 'cust-kpi-pending'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = l === 'ar' ? 'تعذّرت قراءة البيانات' : 'Could not be read';
      el.classList.add('acc-kpi-unread');
    });
    ['acc-customers-tbody'].forEach(function (id) {
      var tbody = document.getElementById(id);
      if (!tbody) return;
      tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;padding:26px;color:var(--color-text-muted);">' +
        (l === 'ar'
          ? 'تعذّرت قراءة البيانات من قاعدة البيانات. لم يُعرض أي رقم لأن القراءة فشلت، وليس لأن السجل فارغ.'
          : 'The data could not be read from the database. No figure is shown because the read failed, not because the register is empty.') +
        '</td></tr>';
    });
    if (document.getElementById('acc-customers-unread')) return;
    var host = document.body;
    var box = document.createElement('p');
    box.id = 'acc-customers-unread';
    box.className = 'acc-live-note';
    box.style.margin = '12px 20px';
    box.textContent = l === 'ar'
      ? 'القراءة فشلت: راجع الاتصال ثم أعد تحميل الصفحة.'
      : 'The read failed: check the connection and reload the page.';
    host.insertBefore(box, host.firstChild);
  }

  MOCK.CUSTOMERS = rows;

  function norm(v) {
    return String(v == null ? '' : v).replace(/[\u064B-\u065F\u0670]/g, '').trim().toLowerCase();
  }

  MOCK.getCustomerDirectorySummary = function () {
    var activeBookings = 0;
    var activeContracts = 0;
    rows.forEach(function (r) {
      if (r.booking_status && r.booking_status !== 'none' && r.booking_status !== 'cancelled') activeBookings++;
      if (r.contract_status === 'signed') activeContracts++;
    });
    return {
      totalCustomers: rows.length,
      directoryCount: rows.length,
      activeBookings: activeBookings,
      activeContracts: activeContracts,
      pendingItems: 0
    };
  };

  MOCK.filterCustomerDirectory = function (opts) {
    opts = opts || {};
    var q = norm(opts.search);
    var digits = String(opts.search || '').replace(/[^0-9]/g, '');
    return rows.filter(function (c) {
      if (q) {
        var hit = norm(c.name_ar).indexOf(q) !== -1 ||
          norm(c.name_en).indexOf(q) !== -1 ||
          norm(c.id).indexOf(q) !== -1 ||
          norm(c.booking_ref).indexOf(q) !== -1 ||
          (digits.length > 0 && String(c.phone).replace(/[^0-9]/g, '').indexOf(digits) !== -1);
        if (!hit) return false;
      }
      if (opts.governorate && opts.governorate !== 'all' && c.governorate_ar !== opts.governorate && c.governorate_en !== opts.governorate) return false;
      if (opts.bookingStatus && opts.bookingStatus !== 'all' && c.booking_status !== opts.bookingStatus) return false;
      if (opts.contractStatus && opts.contractStatus !== 'all' && c.contract_status !== opts.contractStatus) return false;
      if (opts.paymentStatus && opts.paymentStatus !== 'all' && c.payment_status !== opts.paymentStatus) return false;
      if (opts.program && opts.program !== 'all' && c.program_key !== opts.program) return false;
      if (opts.refundStatus && opts.refundStatus !== 'all' && c.refund_status !== opts.refundStatus) return false;
      return true;
    });
  };

  MOCK.getCustomerById = function (id) {
    if (!id) return null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === id) return rows[i];
    }
    return null;
  };
  function handOver() {
    window.MIQAT_LIVE_ONLY = false;
    if (typeof window.MiqatCustomersRender === 'function') window.MiqatCustomersRender();
    paintNote();
  }

  if (readFailed) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintUnreadable);
    else paintUnreadable();
    setTimeout(paintUnreadable, 400);
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', handOver);
  } else {
    handOver();
  }
})();
