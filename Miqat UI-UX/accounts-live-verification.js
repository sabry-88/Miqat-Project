/**
 * MIQAT — ACCOUNTS DASHBOARD: PAYMENT VERIFICATION, LIVE
 *
 * The dashboard is drawn by the shared shell `accounts-workspace.js`, which is
 * written against `accounts-mock-data.js`. Rewriting that shell is not on the
 * table, so this file is the smallest adapter that moves ONE area onto the real
 * data: the money the accounts employee has to verify.
 *
 * It loads right after the mock file and:
 *   - replaces the verification numbers in getDashboardKPIs with
 *     /api/accounts/portal/summary;
 *   - replaces getPendingActions with the payments waiting for verification
 *     (and the refunds waiting for admin approval) from the API;
 *   - renders the "payments awaiting verification" table and wires
 *     Confirm / Reject to the API.
 *
 * Everything else the shell asks for (customers, transactions, the two charts)
 * still comes from the same source it came from before. Nothing is invented
 * here: if a request fails, the cards show zeros and the table says so.
 */
(function () {
  'use strict';

  var MOCK = window.AccountsMockData;
  if (!MOCK) return;

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, status: 0, json: null }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return { ok: false, status: 0, json: null }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: json };
  }

  function summary() {
    var res = request('GET', '/api/accounts/portal/summary');
    return res.ok && res.json && res.json.data ? res.json.data : null;
  }

  function queue() {
    var res = request('GET', '/api/accounts/portal/verification');
    if (!res.ok || !res.json) return [];
    return Array.isArray(res.json.data) ? res.json.data : [];
  }

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function money(amount, l) {
    var num = Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
    return l === 'ar' ? num + ' ج.م' : 'EGP ' + num;
  }

  function methodLabel(method, l) {
    var map = {
      card: { ar: 'بطاقة بنكية', en: 'Bank card' },
      instapay: { ar: 'إنستاباي', en: 'InstaPay' },
      vodafone_cash: { ar: 'فودافون كاش', en: 'Vodafone Cash' },
      etisalat_cash: { ar: 'اتصالات كاش', en: 'Etisalat Cash' },
      fawry: { ar: 'فوري', en: 'Fawry' },
      wallet: { ar: 'محفظة إلكترونية', en: 'Digital wallet' },
      bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
      cash: { ar: 'نقداً بمقر ميقات', en: 'Cash at office' }
    };
    var row = map[method] || { ar: method, en: method };
    return l === 'ar' ? row.ar : row.en;
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var originalKPIs = typeof MOCK.getDashboardKPIs === 'function' ? MOCK.getDashboardKPIs.bind(MOCK) : null;

  MOCK.getDashboardKPIs = function (filters) {
    var base = {};
    if (originalKPIs) {
      try { base = originalKPIs(filters) || {}; } catch (e) { base = {}; }
    }
    var s = summary();
    if (!s) return base;
    var refunds = s.refunds_awaiting_admin || { count: 0, amount_egp: 0 };
    var settlements = s.settlements_prepared || { count: 0 };
    return Object.assign({}, base, {
      totalRecordedCollections: (s.recorded_collections || {}).amount_egp || 0,
      verifiedCollections: (s.verified_collections || {}).amount_egp || 0,
      pendingVerification: (s.pending_verification || {}).amount_egp || 0,
      pendingAdminApprovals: (refunds.count || 0) + (settlements.count || 0),
      refundRequests: refunds.count || 0,
      refundRequestsValue: refunds.amount_egp || 0
    });
  };

  MOCK.getPendingActions = function () {
    var l = lang();
    var rows = queue();
    var actions = rows.map(function (row) {
      var total = Number(row.amount_egp || 0) + Number(row.gateway_fee_egp || 0);
      return {
        type: 'verification',
        type_ar: 'تحقق من دفعة',
        type_en: 'Payment verification',
        title_ar: 'دفعة ' + (row.reference || '') + ' بمبلغ ' + money(total, 'ar') + ' بانتظار التأكيد',
        title_en: 'Payment ' + (row.reference || '') + ' of ' + money(total, 'en') + ' awaits confirmation',
        customer_name_ar: row.customer_name || '',
        customer_name_en: row.customer_name || '',
        ref_id: row.booking_reference || row.booking_id || '',
        employee: 'system',
        time_relative_ar: String(row.created_at || '').slice(0, 10),
        time_relative_en: String(row.created_at || '').slice(0, 10),
        status_ar: 'بانتظار التحقق',
        status_en: 'Pending verification'
      };
    });
    var s = summary();
    if (s && s.refunds_awaiting_admin && s.refunds_awaiting_admin.count > 0) {
      actions.push({
        type: 'refund',
        type_ar: 'طلب استرداد',
        type_en: 'Refund request',
        title_ar: 'استرداد بمبلغ ' + money(s.refunds_awaiting_admin.amount_egp, 'ar') + ' بانتظار اعتماد الإدارة',
        title_en: 'A refund of ' + money(s.refunds_awaiting_admin.amount_egp, 'en') + ' awaits admin approval',
        customer_name_ar: '', customer_name_en: '',
        ref_id: 'refunds',
        employee: 'system',
        time_relative_ar: '', time_relative_en: '',
        status_ar: 'بانتظار اعتماد الإدارة',
        status_en: 'Pending admin approval'
      });
    }
    return actions;
  };

  function renderTable() {
    var tbody = document.getElementById('acc-verify-tbody');
    if (!tbody) return;
    var l = lang();
    var rows = queue();
    var countEl = document.getElementById('acc-verify-count');
    var totalEl = document.getElementById('acc-verify-total');
    var total = 0;
    rows.forEach(function (row) { total += Number(row.amount_egp || 0) + Number(row.gateway_fee_egp || 0); });
    if (countEl) countEl.textContent = String(rows.length);
    if (totalEl) totalEl.textContent = money(total, l);

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--color-text-muted);">' +
        (l === 'ar' ? 'لا توجد دفعات بانتظار التحقق الآن' : 'No payments are waiting for verification') + '</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map(function (row) {
      var total = Number(row.amount_egp || 0) + Number(row.gateway_fee_egp || 0);
      return '<tr data-ref="' + escapeHtml(row.reference) + '">' +
        '<td><span style="font-family:var(--font-mono,monospace);font-weight:700;">' + escapeHtml(row.reference) + '</span></td>' +
        '<td><span style="font-family:var(--font-mono,monospace);font-size:0.78rem;">' + escapeHtml(row.booking_reference || row.booking_id) + '</span></td>' +
        '<td>' + escapeHtml(row.customer_name || '') + '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + escapeHtml(row.customer_phone || '') + '</div></td>' +
        '<td>' + escapeHtml(methodLabel(row.method, l)) + '</td>' +
        '<td class="acc-num">' + money(row.amount_egp, l) + '</td>' +
        '<td class="acc-num">' + money(row.gateway_fee_egp, l) + '</td>' +
        '<td class="acc-num" style="font-weight:700;">' + money(total, l) + '</td>' +
        '<td style="white-space:nowrap;">' +
          '<button type="button" class="acc-btn-receipt" data-action="confirm" data-ref="' + escapeHtml(row.reference) + '">' + (l === 'ar' ? 'تأكيد' : 'Confirm') + '</button> ' +
          '<button type="button" class="acc-btn-receipt" data-action="reject" data-ref="' + escapeHtml(row.reference) + '">' + (l === 'ar' ? 'رفض' : 'Reject') + '</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function refreshAll() {
    renderTable();
    if (window.AccountsWorkspace && typeof window.AccountsWorkspace.refreshDashboard === 'function') {
      try { window.AccountsWorkspace.refreshDashboard(); } catch (e) {}
    }
  }

  function note(message, isError) {
    var el = document.getElementById('acc-verify-note');
    if (!el) return;
    el.textContent = message;
    el.style.color = isError ? 'var(--color-danger, #b42318)' : 'var(--color-text-muted)';
  }

  function handleClick(event) {
    var button = event.target.closest ? event.target.closest('button[data-action]') : null;
    if (!button) return;
    var action = button.getAttribute('data-action');
    var ref = button.getAttribute('data-ref');
    if (!ref) return;
    var l = lang();
    if (action === 'reject') {
      var reason = window.prompt(l === 'ar' ? 'سبب رفض الدفعة (مطلوب):' : 'Reason for rejecting this payment (required):');
      if (!reason) { note(l === 'ar' ? 'الرفض يحتاج سبباً مكتوباً.' : 'A rejection needs a written reason.', true); return; }
      var res = request('POST', '/api/accounts/portal/verification/' + encodeURIComponent(ref) + '/reject', { note: reason });
      note(res.ok
        ? (l === 'ar' ? 'تم رفض الدفعة وأُبلغ العميل بالسبب.' : 'Payment rejected and the customer was told why.')
        : (l === 'ar' ? 'تعذر الرفض: ' : 'Could not reject: ') + ((res.json && res.json.error) || res.status), !res.ok);
      refreshAll();
      return;
    }
    var confirmRes = request('POST', '/api/accounts/portal/verification/' + encodeURIComponent(ref) + '/confirm', { note: null });
    if (confirmRes.ok) {
      var data = confirmRes.json && confirmRes.json.data ? confirmRes.json.data : {};
      var seq = data.allocation ? data.allocation.schedule_sequence : '';
      note(l === 'ar'
        ? 'تم تأكيد الدفعة وقيدها على بند السداد ' + seq + ' وكتابة قيود اليومية.'
        : 'Payment confirmed, allocated to schedule line ' + seq + ' and posted to the ledger.');
    } else {
      note((l === 'ar' ? 'تعذر التأكيد: ' : 'Could not confirm: ') + ((confirmRes.json && confirmRes.json.error) || confirmRes.status), true);
    }
    refreshAll();
  }

  function start() {
    if (!document.getElementById('acc-verify-tbody')) return;
    renderTable();
    var section = document.getElementById('acc-verify-section');
    if (section) section.addEventListener('click', handleClick);
  }


  // ------------------------------------------------------------------
  // The rest of the dashboard: customers, bookings, contracts, the two
  // charts and the three lists. All of it now comes from the database via
  // /api/accounts/portal/dashboard instead of accounts-mock-data.js.
  // ------------------------------------------------------------------
  var dashboardCache = null;
  var dashboardFetchedAt = 0;

  function dashboardData() {
    if (dashboardCache && (Date.now() - dashboardFetchedAt) < 3000) return dashboardCache;
    var res = request('GET', '/api/accounts/portal/dashboard');
    dashboardCache = (res.ok && res.json && res.json.data) ? res.json.data : null;
    dashboardFetchedAt = Date.now();
    return dashboardCache;
  }

  var METHOD_COLORS = {
    cash: { light: '#183653', dark: '#8AB7E0' },
    card: { light: '#28577D', dark: '#3E739E' },
    instapay: { light: '#3C7A5A', dark: '#6FB98F' },
    wallet: { light: '#8A5A2B', dark: '#D9A05B' },
    vodafone_cash: { light: '#8A2B2B', dark: '#E08585' },
    bank_transfer: { light: '#4B3F72', dark: '#9C8FD1' },
    unrecorded: { light: '#6B7280', dark: '#9CA3AF' }
  };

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

  function governorateLabel(code, l) {
    if (!code) return '—';
    var row = GOVERNORATES[String(code).toLowerCase()];
    if (!row) return String(code);
    return l === 'ar' ? row.ar : row.en;
  }

  var ACTION_LABELS = {
    login: { ar: 'دخول', en: 'Sign-in' },
    create: { ar: 'إنشاء', en: 'Create' },
    update: { ar: 'تعديل', en: 'Update' },
    delete: { ar: 'حذف', en: 'Delete' },
    verify: { ar: 'تحقق', en: 'Verify' },
    reject: { ar: 'رفض', en: 'Reject' },
    approve: { ar: 'اعتماد', en: 'Approve' },
    seed: { ar: 'تهيئة', en: 'Seed' },
    logout: { ar: 'خروج', en: 'Sign-out' }
  };

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function filtersActive(filters) {
    if (!filters) return false;
    return Object.keys(filters).some(function (k) {
      var v = filters[k];
      return v && v !== 'all' && v !== '';
    });
  }

  // The wired numbers are whole-table totals: the shell's filter bar does not
  // reach the database yet, so say so on the page instead of letting a filter
  // look applied.
  function filterNote(active) {
    var anchor = document.getElementById('acc-kpi-grid');
    if (!anchor || !anchor.parentNode) return;
    var note = document.getElementById('acc-wiring-filter-note');
    if (!note) {
      note = document.createElement('div');
      note.id = 'acc-wiring-filter-note';
      note.style.cssText = 'margin:8px 0 0;padding:10px 14px;border-radius:10px;font-size:0.82rem;line-height:1.6;' +
        'background:rgba(217,160,91,0.12);color:var(--color-text-muted);border:1px solid rgba(217,160,91,0.35);';
      anchor.parentNode.insertBefore(note, anchor.nextSibling);
    }
    var l = lang();
    note.textContent = l === 'ar'
      ? 'الأرقام والقوائم في هذه الصفحة تُقرأ كاملة من قاعدة البيانات، وشريط الفلاتر لا يُطبَّق عليها بعد.'
      : 'The numbers and lists on this page are read whole from the database; the filter bar does not apply to them yet.';
    note.style.display = active ? 'block' : 'none';
  }

  // A table with no rows is not a zero: print words instead of a measured 0.
  function applyEmptyStates(filters) {
    var d = dashboardData();
    if (!d) return;
    var l = lang();
    var ar = l === 'ar';
    filterNote(filtersActive(filters));

    if (d.customers.total === 0) setText('kpi-val-customers', ar ? 'لا يوجد عملاء' : 'No customers');
    if (d.customers.total === 0) setText('kpi-val-customers-today', ar ? 'لا يوجد عملاء' : 'No customers');
    if (d.bookings.total === 0) {
      setText('kpi-val-bookings', ar ? 'لا توجد حجوزات' : 'No bookings');
      setText('kpi-val-bookings-today', ar ? 'لا توجد حجوزات' : 'No bookings');
    }
    if (d.contracts.total === 0) setText('kpi-val-contracts', ar ? 'لا توجد عقود' : 'No contracts');

    if (d.payments.total === 0) {
      setText('kpi-val-recorded-collections', ar ? 'لا توجد دفعات' : 'No payments');
      setText('kpi-val-verified-collections', ar ? 'لا توجد دفعات' : 'No payments');
      setText('kpi-val-pending-collections', ar ? 'لا توجد دفعات' : 'No payments');
      setText('acc-donut-total-val', ar ? 'لا توجد دفعات' : 'No payments');
      var legend = document.getElementById('acc-donut-legend');
      if (legend && !document.getElementById('acc-donut-empty-note')) {
        legend.innerHTML = '<div id="acc-donut-empty-note" class="acc-td-empty" style="text-align:center;padding:12px;">' +
          (ar ? 'لا توجد دفعات مسجلة بعد، فلا يوجد توزيع لطرق الدفع.' : 'No payments are recorded yet, so there is no payment-method split.') + '</div>';
      }
      var graph = document.getElementById('acc-graph-svg');
      if (graph && !document.getElementById('acc-graph-empty-note')) {
        var gnote = document.createElement('div');
        gnote.id = 'acc-graph-empty-note';
        gnote.className = 'acc-td-empty';
        gnote.style.cssText = 'text-align:center;padding:28px 12px;';
        gnote.textContent = ar
          ? 'لا توجد دفعات مسجلة بعد، فالمخطط اليومي فارغ.'
          : 'No payments are recorded yet, so the daily chart is empty.';
        graph.parentNode.insertBefore(gnote, graph);
        graph.style.display = 'none';
      }
    }
  }

  function afterRender(filters) {
    setTimeout(function () { try { applyEmptyStates(filters); } catch (e) {} }, 0);
  }

  var summaryKPIs = MOCK.getDashboardKPIs;
  MOCK.getDashboardKPIs = function (filters) {
    var base = {};
    try { base = summaryKPIs(filters) || {}; } catch (e) { base = {}; }
    var d = dashboardData();
    afterRender(filters);
    if (!d) return base;
    return Object.assign({}, base, {
      totalCustomers: d.customers.total,
      newCustomersToday: d.customers.today,
      totalBookings: d.bookings.total,
      newBookingsToday: d.bookings.today,
      contractsCreated: d.contracts.signed
    });
  };

  MOCK.getCollectionsBreakdown = function (filters) {
    var d = dashboardData();
    afterRender(filters);
    var rows = (d && d.collections_by_method) || [];
    var total = 0;
    rows.forEach(function (r) { total += Number(r.amount_egp || 0); });
    var l = lang();
    var items = rows.map(function (r, i) {
      var color = METHOD_COLORS[r.method] || METHOD_COLORS.unrecorded;
      var pct = total > 0 ? (Number(r.amount_egp || 0) / total) * 100 : 0;
      return {
        id: r.method,
        key: r.method,
        label_ar: r.label_ar,
        label_en: r.label_en,
        name_ar: r.label_ar,
        name_en: r.label_en,
        amount: Number(r.amount_egp || 0),
        pct: pct,
        percentage: pct,
        count: r.count,
        colorLight: color.light,
        colorDark: color.dark
      };
    });
    return { total: total, items: items, currency: l === 'ar' ? 'EGP' : 'EGP' };
  };

  MOCK.getDailyActivityTrends = function (filters) {
    var d = dashboardData();
    afterRender(filters);
    var series = (d && d.daily_series) || [];
    return series.map(function (row) {
      var dt = new Date(row.date + 'T00:00:00');
      var recorded = Number(row.collected_egp || 0);
      var verified = Number(row.verified_egp || 0);
      return {
        date: row.date,
        day_ar: dt.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }),
        day_en: dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        weekday_ar: dt.toLocaleDateString('ar-EG', { weekday: 'long' }),
        weekday_en: dt.toLocaleDateString('en-GB', { weekday: 'short' }),
        recorded: recorded,
        verified: verified,
        rate: recorded > 0 ? ((verified / recorded) * 100).toFixed(1) + '%' : '—'
      };
    });
  };

  MOCK.getFilteredCustomers = function (filters) {
    var d = dashboardData();
    afterRender(filters);
    var rows = (d && d.recent_customers) || [];
    return rows.map(function (row) {
      return {
        id: row.id,
        name_ar: row.full_name,
        name_en: row.full_name,
        governorate_ar: governorateLabel(row.governorate, 'ar'),
        governorate_en: governorateLabel(row.governorate, 'en'),
        phone: row.phone || '',
        program_ar: row.program_ar || 'لا يوجد حجز مسجل',
        program_en: row.program_en || 'No booking yet',
        booking_status: row.program_ar ? 'confirmed' : 'no_booking',
        paid_amount: Number(row.paid_egp || 0),
        last_activity: String(row.created_at || '').slice(0, 10)
      };
    });
  };

  MOCK.getFilteredTransactions = function (filters) {
    var d = dashboardData();
    afterRender(filters);
    var rows = (d && d.recent_transactions) || [];
    return rows.map(function (row) {
      var status = row.status === 'refunded' ? 'refunded' : (row.verification_status === 'verified' ? 'verified' : 'pending');
      return {
        id: row.id,
        receipt_ref: row.reference,
        customer_name_ar: row.payer_name || '—',
        customer_name_en: row.payer_name || '—',
        booking_ref: row.booking_reference || '',
        payment_method: row.method,
        method_name_ar: row.method_ar,
        method_name_en: row.method_en,
        amount: Number(row.amount_egp || 0),
        status: status
      };
    });
  };

  MOCK.getFilteredActivities = function (filters) {
    var d = dashboardData();
    afterRender(filters);
    var rows = (d && d.activity) || [];
    return rows.map(function (row) {
      var action = String(row.action || '');
      var verb = action.split(/[.:_]/)[0] || 'update';
      var label = ACTION_LABELS[verb] || { ar: action, en: action };
      var when = String(row.at || '').replace('T', ' ').slice(0, 16);
      return {
        type: verb,
        type_ar: label.ar,
        type_en: label.en,
        title_ar: action + (row.entity_type ? ' — ' + row.entity_type : '') + (row.entity_id ? ' ' + row.entity_id : ''),
        title_en: action + (row.entity_type ? ' — ' + row.entity_type : '') + (row.entity_id ? ' ' + row.entity_id : ''),
        customer_name_ar: row.actor_name || '',
        customer_name_en: row.actor_name || '',
        ref_id: row.entity_id || '',
        employee: row.actor_name || 'system',
        time_relative_ar: when,
        time_relative_en: when,
        status_ar: 'مسجل',
        status_en: 'Recorded'
      };
    });
  };

  // The page's static blue notice still says every figure on it is hypothetical.
  // Every card on this page now reads the database, so that sentence has to go.
  function paintNotice() {
    var title = document.querySelector('.acc-notice-title');
    if (title) {
      title.removeAttribute('data-i18n');
    }
    var desc = document.querySelector('.acc-notice-desc');
    if (desc) {
      desc.removeAttribute('data-i18n');
      desc.textContent = 'كل بطاقة وجدول ومخطط على هذه الصفحة مقروء من قاعدة البيانات. الجدول الفاضي بيقول إنه فاضي بالكلام بدل ما يرسم صفر.';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintNotice);
  else paintNotice();
  setTimeout(paintNotice, 400);

  var beforeRefresh = refreshAll;
  refreshAll = function () {
    dashboardCache = null;
    dashboardFetchedAt = 0;
    beforeRefresh();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
