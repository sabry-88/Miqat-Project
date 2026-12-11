/**
 * MIQAT — COMPANY PORTAL DATA SOURCE (live API, no prototype data)
 *
 * The company portal pages were written against `company-mock-data.js`, a
 * prototype file that held invented bookings, programs and money in the
 * browser. This file replaces it: it exposes the same names and the same
 * method signatures, but every value comes from the real server:
 *
 *   /api/company/dashboard            -> KPI cards, charts, recent bookings
 *   /api/company/bookings             -> the company's bookings
 *   /api/company/bookings/:id         -> one booking with payments + timeline
 *   /api/company/financial-overview   -> the money ledger
 *   /api/company/programs             -> the company's programs (prices from offers)
 *   /api/company/notifications        -> the notification feed
 *
 * The portal renders synchronously, so these calls use a synchronous
 * XMLHttpRequest. If the request fails, or the session is not a company
 * session, the calls return empty data — never invented numbers.
 */
(function () {
  'use strict';

  var API_BASE = '';

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try {
      xhr.open(method, API_BASE + path, false);
    } catch (e) {
      return { ok: false, status: 0, json: null, error: e.message };
    }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);

    var payload = null;
    if (body !== undefined && body !== null) {
      payload = JSON.stringify(body);
      xhr.setRequestHeader('Content-Type', 'application/json');
    }

    try {
      xhr.send(payload);
    } catch (e) {
      return { ok: false, status: 0, json: null, error: e.message };
    }

    var json = null;
    try { json = JSON.parse(xhr.responseText || 'null'); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: json };
  }

  function query(params) {
    var parts = [];
    Object.keys(params || {}).forEach(function (key) {
      var value = params[key];
      if (value === undefined || value === null || value === '') return;
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
    });
    return parts.length ? '?' + parts.join('&') : '';
  }

  function dataOf(res, fallback) {
    if (res.ok && res.json && res.json.data !== undefined && res.json.data !== null) return res.json.data;
    return fallback;
  }

  function emptyDashboard(period, specificDate) {
    return {
      period: period || 'all',
      specificDate: specificDate || null,
      company: {},
      kpi: {
        totalBookings: 0, newBookings: 0, pendingBookings: 0, confirmedBookings: 0,
        rejectedBookings: 0, totalBookingValue: 0, amountCollected: 0,
        remainingAmount: 0, currency: 'EGP'
      },
      popularPrograms: [],
      statusDistribution: [],
      categoriesDistribution: [],
      monthlyActivity: [],
      recentBookings: [],
      allBookings: [],
      activities: [],
      notifications: []
    };
  }

  function emptyFinancial() {
    return {
      company: {},
      summary: {
        totalBookingValue: 0, totalBookingsCount: 0, platformCollections: 0,
        companyReportedVerified: 0, companyReportedPending: 0, companyReportedCollections: 0,
        remainingOutstanding: 0, platformRate: 0, companyRate: 0, remainingRate: 0
      },
      transactions: [],
      programBreakdown: [],
      monthlyActivity: [],
      filteredSum: 0,
      filteredCount: 0,
      allTransactionsCount: 0
    };
  }

  var api = {
    /** Where the numbers on the page come from. */
    source: 'api',

    getDashboardMetrics: function (period, specificDate) {
      var res = request('GET', '/api/company/dashboard' + query({
        period: period || 'all',
        date: specificDate || ''
      }));
      return dataOf(res, emptyDashboard(period, specificDate));
    },

    getBookings: function (filters) {
      var f = filters || {};
      var res = request('GET', '/api/company/bookings' + query({
        search: f.search,
        program: f.program,
        dateFrom: f.dateFrom,
        dateTo: f.dateTo,
        bookingStatus: f.bookingStatus,
        paymentStatus: f.paymentStatus
      }));
      return dataOf(res, []);
    },

    getBookingById: function (idOrRef) {
      if (!idOrRef) return null;
      var res = request('GET', '/api/company/bookings/' + encodeURIComponent(idOrRef));
      return dataOf(res, null);
    },

    getFinancialOverviewData: function (filters) {
      var f = filters || {};
      var res = request('GET', '/api/company/financial-overview' + query({
        period: f.period,
        date: f.date,
        search: f.search,
        program: f.program,
        source: f.source,
        method: f.method,
        verification: f.verification
      }));
      return dataOf(res, emptyFinancial());
    },

    getCompanyPrograms: function (filters) {
      var f = filters || {};
      var res = request('GET', '/api/company/programs' + query({
        search: f.search,
        category: f.category,
        type: f.type,
        status: f.status,
        availability: f.availability,
        dateFrom: f.dateFrom,
        dateTo: f.dateTo,
        minPrice: f.minPrice,
        maxPrice: f.maxPrice,
        duration: f.duration
      }));
      return dataOf(res, []);
    },

    getCompanyProgramsSummary: function () {
      var res = request('GET', '/api/company/programs');
      return (res.ok && res.json && res.json.summary) ? res.json.summary : {
        totalPrograms: 0, activePublished: 0, upcomingTrips: 0,
        totalAvailableCapacity: 0, draftUnpublished: 0
      };
    },

    getCompanyProgramById: function (id) {
      if (!id) return null;
      var res = request('GET', '/api/company/programs/' + encodeURIComponent(id));
      return dataOf(res, null);
    },

    createCompanyProgram: function (body) {
      var res = request('POST', '/api/company/programs', body || {});
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    updateCompanyProgram: function (id, body) {
      var res = request('PUT', '/api/company/programs/' + encodeURIComponent(id), body || {});
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    archiveOrDeleteCompanyProgram: function (id) {
      var res = request('DELETE', '/api/company/programs/' + encodeURIComponent(id));
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    confirmBooking: function (id) {
      var res = request('POST', '/api/company/bookings/' + encodeURIComponent(id) + '/confirm', {});
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    reportPayment: function (id, body) {
      var res = request('POST', '/api/company/bookings/' + encodeURIComponent(id) + '/report-payment', body || {});
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    rejectBooking: function (id, body) {
      var res = request('POST', '/api/company/bookings/' + encodeURIComponent(id) + '/reject', body || {});
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    requestProgramChange: function (id, body) {
      var res = request('POST', '/api/company/bookings/' + encodeURIComponent(id) + '/request-program-change', body || {});
      return res.json || { success: false, error: 'REQUEST_FAILED' };
    },

    getCompanyNotifications: function (filters) {
      var f = filters || {};
      var res = request('GET', '/api/company/notifications' + query({
        period: f.period,
        dateFrom: f.dateFrom,
        dateTo: f.dateTo,
        type: f.type,
        status: f.status,
        bookingRef: f.bookingRef,
        search: f.search
      }));
      return dataOf(res, []);
    },

    getCompanyNotificationsSummary: function () {
      var res = request('GET', '/api/company/notifications/summary');
      return dataOf(res, { total: 0, unread: 0, read: 0, today: 0 });
    },

    markCompanyNotificationRead: function (id, unread) {
      var res = request('PUT', '/api/company/notifications/' + encodeURIComponent(id) + '/read', { unread: !!unread });
      return dataOf(res, { id: id, unread: !!unread });
    },

    markAllCompanyNotificationsRead: function () {
      var res = request('PUT', '/api/company/notifications/mark-all-read', {});
      return res.ok;
    }
  };

  // The portal reads these as plain properties (RAW_BOOKINGS.length,
  // PROGRAMS.find(...)). They are getters, so every read is a fresh API read.
  Object.defineProperty(api, 'RAW_BOOKINGS', {
    enumerable: true,
    get: function () { return api.getBookings({}); }
  });
  Object.defineProperty(api, 'PROGRAMS', {
    enumerable: true,
    get: function () { return api.getCompanyPrograms({}); }
  });

  window.MiqatCompanyMockData = api;
  window.CompanyMockData = api;
})();
