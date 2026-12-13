/**
 * MIQAT ACCOUNTS WORKSPACE — REFUND REQUESTS MANAGEMENT (PAGE 8)
 * Controller for the refund register.
 *
 * Every number on this page comes from the refunds table through
 * GET /api/accounts/portal/refunds (accounts-api-data.js). The register is read
 * once per page load and filtered in the page, so a filter can never show a
 * different set of rows from the cards above it.
 *
 * Two rules this file exists to keep:
 *   1. A failed read is a failure, not a zero. If the route errors, the cards
 *      and the table say the register could not be read. They never print 0,
 *      and they never leave a number on the screen that nothing measured.
 *   2. A column the table cannot answer prints a dash and is named in the note
 *      under the filter bar. «المعتمد» waits for a stored decision,
 *      «المنفذ فعلياً» for a recorded execution, «المتبقي للصرف» is المعتمد
 *      minus what was executed, and «جهة الطلب» is the staff member the row
 *      records as having opened the request.
 */
(function () {
  'use strict';

  var lang = 'ar';
  var filters = {
    search: '',
    status: 'all',
    source: 'all',
    date_range: 'all',
    refund_type: 'all',
    company: 'all'
  };
  var paging = { page: 1, pageSize: 10 };
  var register = { ok: false, rows: [], error: null, read: false };

  var KPI_IDS = [
    'kpi-total-requests',
    'kpi-requiring-review',
    'kpi-pending-admin',
    'kpi-awaiting-conf',
    'kpi-total-requested',
    'kpi-total-refunded'
  ];

  function t(ar, en) { return lang === 'ar' ? ar : en; }

  function api() { return window.AccountsApiData || null; }

  // Status Pill Class Resolver (Zero Red / Zero Green standard)
  function getStatusPillInfo(status) {
    var map = {
      refund_requested: {
        pillClass: 'status-pill-blue',
        ar: 'طلب جديد',
        en: 'New Request'
      },
      pending_admin_approval: {
        pillClass: 'status-pill-amber',
        ar: 'بانتظار اعتماد الإدارة',
        en: 'Pending Admin Approval'
      },
      returned_for_review: {
        pillClass: 'status-pill-slate',
        ar: 'مُعاد للمراجعة',
        en: 'Returned for Review'
      },
      approved_for_refund: {
        pillClass: 'status-pill-navy',
        ar: 'معتمد للصرف',
        en: 'Approved for Refund'
      },
      awaiting_customer_confirmation: {
        pillClass: 'status-pill-amber',
        ar: 'بانتظار تأكيد العميل',
        en: 'Awaiting Customer Confirmation'
      },
      refund_rejected: {
        pillClass: 'status-pill-slate',
        ar: 'مرفوض',
        en: 'Rejected'
      },
      refund_completed: {
        pillClass: 'status-pill-navy',
        ar: 'استرداد مكتمل ومؤكد',
        en: 'Refund Completed'
      }
    };

    return map[status] || {
      pillClass: 'status-pill-slate',
      ar: 'غير محدد',
      en: 'Not recorded'
    };
  }

  function pillText(status) {
    var pill = getStatusPillInfo(status);
    return lang === 'ar' ? pill.ar : pill.en;
  }

  // Format Helpers
  function formatCurrency(amount) {
    if (typeof window.AccountsWorkspace !== 'undefined' && window.AccountsWorkspace.formatCurrency) {
      return window.AccountsWorkspace.formatCurrency(amount, lang);
    }
    var num = Number(amount || 0).toLocaleString('en-US');
    return lang === 'ar' ? (num + ' ج.م') : ('EGP ' + num);
  }

  function formatNumber(num) {
    if (typeof window.AccountsWorkspace !== 'undefined' && window.AccountsWorkspace.formatNumber) {
      return window.AccountsWorkspace.formatNumber(num, lang);
    }
    return String(num);
  }

  // A value the row does not carry is a dash. It is never rounded to zero.
  function money(value) {
    return (value === null || value === undefined) ? '—' : formatCurrency(value);
  }

  function count(value) {
    return (value === null || value === undefined) ? '—' : formatNumber(value);
  }

  function text(value) {
    return (value === null || value === undefined || value === '') ? '—' : String(value);
  }

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  /* ------------------------------------------------------------- reading */

  function readRegister() {
    var layer = api();
    if (!layer || typeof layer.readRefunds !== 'function' || typeof layer.mapRefund !== 'function') {
      register = { ok: false, rows: [], error: 'NO_DATA_MODULE', read: true };
      return;
    }
    var read = layer.readRefunds();
    register = {
      ok: Boolean(read && read.ok),
      rows: ((read && read.rows) || []).map(layer.mapRefund),
      error: (read && read.error) || null,
      read: true
    };
  }

  function filteredRows() {
    if (!register.ok) return [];
    var layer = api();
    if (!layer || typeof layer.matchesRefundFilters !== 'function') return [];
    return register.rows.filter(function (row) { return layer.matchesRefundFilters(row, filters); });
  }

  /* --------------------------------------------------------------- cards */

  function paintKPIs() {
    if (!register.ok) return;
    var layer = api();
    var kpis = layer.summariseRefunds(filteredRows());
    setText('kpi-total-requests', count(kpis.totalRequests));
    setText('kpi-requiring-review', count(kpis.requiringReview));
    setText('kpi-pending-admin', count(kpis.pendingAdmin));
    setText('kpi-awaiting-conf', count(kpis.awaitingConfirmation));
    setText('kpi-total-requested', money(kpis.totalRequested));
    setText('kpi-total-refunded', money(kpis.totalRefunded));
  }

  /* ------------------------------------------------------ recent activity */

  function paintRecentActivity() {
    var container = document.getElementById('ref-activity-list');
    var countBadge = document.getElementById('ref-activity-count');
    if (!container) return;
    if (!register.ok) return;

    var layer = api();
    var activities = layer.recentActivities(filteredRows(), 10);
    if (countBadge) {
      countBadge.textContent = lang === 'ar'
        ? (formatNumber(activities.length) + ' أحداث مسجلة')
        : (formatNumber(activities.length) + ' recorded events');
    }

    if (!activities.length) {
      container.innerHTML = '<div style="text-align:center; padding: 20px; color: var(--color-text-muted);">' +
        (lang === 'ar' ? 'لا توجد أحداث مسجلة على طلبات الاسترداد' : 'No recorded events on refund requests') +
        '</div>';
      return;
    }

    var html = activities.map(function (act) {
      var pill = getStatusPillInfo(act.status_badge);
      var title = lang === 'ar' ? act.title_ar : act.title_en;
      var desc = lang === 'ar' ? act.desc_ar : act.desc_en;
      var btnText = t('عرض الطلب', 'View Request');

      var iconSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>';

      if (act.action_type === 'admin_approved' || act.action_type === 'customer_confirmed') {
        iconSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
          '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>' +
          '<polyline points="22 4 12 14.01 9 11.01"></polyline></svg>';
      } else if (act.action_type === 'transfer_recorded') {
        iconSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
          '<polyline points="23 4 23 10 17 10"></polyline>' +
          '<path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>';
      }

      return '<div class="ref-activity-item">' +
          '<div class="ref-activity-left">' +
            '<div class="ref-activity-icon">' + iconSvg + '</div>' +
            '<div class="ref-activity-info">' +
              '<div class="ref-activity-title-text">' +
                '<span>' + title + '</span>' +
                '<span class="ref-status-pill ' + pill.pillClass + '">' + (lang === 'ar' ? pill.ar : pill.en) + '</span>' +
              '</div>' +
              '<p class="ref-activity-desc-text" title="' + desc + '">' + desc + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="ref-activity-right">' +
            '<span class="ref-activity-time">' + text(act.timestamp) + '</span>' +
            '<a href="accounts-refund-details.html?id=' + encodeURIComponent(act.refund_id) + '" class="btn btn-secondary btn-sm ref-activity-link">' +
              '<span>' + btnText + '</span>' +
              '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
                '<polyline points="9 18 15 12 9 6"></polyline></svg>' +
            '</a>' +
          '</div>' +
        '</div>';
    }).join('');

    container.innerHTML = html;
  }

  /* --------------------------------------------------------------- table */

  function paintTable() {
    var tbody = document.getElementById('refunds-tbody');
    if (!tbody) return;
    if (!register.ok) return;

    var items = filteredRows();
    var totalCount = items.length;
    var totalPages = Math.ceil(totalCount / paging.pageSize) || 1;
    if (paging.page > totalPages) paging.page = totalPages;
    var startIdx = (paging.page - 1) * paging.pageSize;
    var pageItems = items.slice(startIdx, startIdx + paging.pageSize);

    setText('refunds-count-text', lang === 'ar'
      ? ('عرض ' + formatNumber(pageItems.length) + ' من إجمالي ' + formatNumber(totalCount) + ' طلب استرداد')
      : ('Showing ' + formatNumber(pageItems.length) + ' of ' + formatNumber(totalCount) + ' refund requests'));

    setText('ref-page-indicator', lang === 'ar'
      ? ('صفحة ' + formatNumber(paging.page) + ' من ' + formatNumber(totalPages))
      : ('Page ' + formatNumber(paging.page) + ' of ' + formatNumber(totalPages)));

    var btnPrev = document.getElementById('ref-prev-page');
    var btnNext = document.getElementById('ref-next-page');
    if (btnPrev) btnPrev.disabled = paging.page <= 1;
    if (btnNext) btnNext.disabled = paging.page >= totalPages;

    if (!pageItems.length) {
      tbody.innerHTML = '<tr>' +
        '<td colspan="13" style="text-align: center; padding: 30px; color: var(--color-text-muted);">' +
          '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom: 8px; opacity: 0.6;">' +
            '<circle cx="11" cy="11" r="8"></circle>' +
            '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
          '</svg>' +
          '<p style="margin: 0; font-size: 0.88rem;">' +
            t('لا توجد طلبات استرداد مطابقة لشروط البحث والتصفية', 'No refund requests match search and filter criteria') +
          '</p>' +
        '</td></tr>';
      return;
    }

    tbody.innerHTML = pageItems.map(function (r) {
      var pill = getStatusPillInfo(r.status);
      var customerName = text(lang === 'ar' ? r.customer_name_ar : r.customer_name_en);
      // A rejected request was never approved, so the approved column says
      // nothing rather than «قيد المراجعة», which would read as still waiting.
      var approvedStr = r.financials.approved_amount !== null
        ? money(r.financials.approved_amount)
        : (r.status === 'refund_rejected' ? '—' : t('قيد المراجعة', 'Pending'));
      var link = 'accounts-refund-details.html?id=' + encodeURIComponent(r.id);

      return '<tr>' +
        '<td><a href="' + link + '" style="font-weight: 700; color: var(--color-primary); text-decoration: none; font-family: var(--font-mono, monospace);">' + text(r.id) + '</a></td>' +
        '<td><span style="font-family: var(--font-mono, monospace); font-size: 0.78rem; color: var(--color-text-muted);">' + text(r.booking_id) + '</span></td>' +
        '<td>' +
          '<div style="font-weight: 600; color: var(--color-text);">' + customerName + '</div>' +
          '<div style="font-size: 0.72rem; color: var(--color-text-muted); font-variant-numeric: tabular-nums;">' + text(r.customer_phone) + '</div>' +
        '</td>' +
        '<td><span style="font-size: 0.78rem; font-weight: 500;">' + text(r.requested_by) + '</span></td>' +
        '<td><span style="font-size: 0.76rem; font-variant-numeric: tabular-nums;">' + text(r.request_date) + '</span></td>' +
        '<td><span style="font-size: 0.78rem;">' + (lang === 'ar' ? r.refund_type_ar : r.refund_type_en) + '</span></td>' +
        '<td class="ref-col-num"><span>' + money(r.financials.requested_amount) + '</span></td>' +
        '<td class="ref-col-num"><span style="color: ' + (r.financials.approved_amount !== null ? 'var(--color-primary)' : 'var(--color-text-muted)') + ';">' + approvedStr + '</span></td>' +
        '<td class="ref-col-num"><span style="font-weight: 700; color: var(--color-accent);">' + money(r.financials.actually_refunded) + '</span></td>' +
        '<td class="ref-col-num"><span style="font-weight: 700;">' + money(r.financials.remaining_to_refund) + '</span></td>' +
        '<td><span class="ref-status-pill ' + pill.pillClass + '">' + (lang === 'ar' ? pill.ar : pill.en) + '</span></td>' +
        '<td><span style="font-size: 0.74rem; color: var(--color-text-muted); font-variant-numeric: tabular-nums;">' + text(r.last_updated) + '</span></td>' +
        '<td class="ref-col-actions">' +
          '<a href="' + link + '" class="btn btn-secondary btn-sm ref-btn-action" style="display: inline-flex; align-items: center; gap: 4px; font-weight: 600; text-decoration: none;">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
              '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>' +
              '<circle cx="12" cy="12" r="3"></circle></svg>' +
            '<span>' + t('عرض وتدقيق', 'View & Audit') + '</span>' +
          '</a>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  /* ------------------------------------------------- failed or empty read */

  // The one thing this page must never do: print a number it did not read.
  function paintUnreadable() {
    KPI_IDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = t('تعذّرت قراءة البيانات', 'Could not be read');
      el.classList.add('ref-kpi-unread');
    });
    setText('refunds-count-text', t('تعذّرت قراءة البيانات', 'Could not be read'));
    setText('ref-page-indicator', '—');
    setText('ref-activity-count', '—');

    var tbody = document.getElementById('refunds-tbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="13" style="text-align: center; padding: 30px; color: var(--color-text-muted);">' +
        '<p style="margin: 0 0 6px; font-weight: 600;">' +
          t('تعذّرت قراءة سجل طلبات الاسترداد من قاعدة البيانات', 'The refund register could not be read from the database') +
        '</p>' +
        '<p style="margin: 0; font-size: 0.84rem;">' +
          t('لم يُعرض أي رقم لأن القراءة فشلت، وليس لأن السجل فارغ. راجع الاتصال ثم أعد تحميل الصفحة.',
            'No figure is shown because the read failed, not because the register is empty. Check the connection and reload the page.') +
        '</p></td></tr>';
    }

    var activity = document.getElementById('ref-activity-list');
    if (activity) {
      activity.innerHTML = '<div style="text-align:center; padding: 20px; color: var(--color-text-muted);">' +
        t('تعذّرت قراءة البيانات', 'Could not be read') + '</div>';
    }

    var btnPrev = document.getElementById('ref-prev-page');
    var btnNext = document.getElementById('ref-next-page');
    if (btnPrev) btnPrev.disabled = true;
    if (btnNext) btnNext.disabled = true;

    var exportBtn = document.getElementById('ref-btn-export-all');
    if (exportBtn) exportBtn.disabled = true;
  }

  /* ----------------------------------------------------------- the note */

  function paintNote() {
    if (document.getElementById('refunds-live-note')) return;
    var anchor = document.getElementById('refunds-table');
    var card = anchor ? anchor.closest('.acc-table-card') : null;
    if (!card || !card.parentNode) return;

    var p = document.createElement('p');
    p.id = 'refunds-live-note';
    p.className = 'acc-live-note';
    p.textContent = lang === 'ar'
      ? 'طلبات الاسترداد والكروت على هذه الصفحة تُقرأ من جدول الاسترداد واعتماداتها والحجز المرتبط بها. «المطلوب» هو المبلغ المسجل على الطلب، و«المعتمد» لا يظهر إلا بعد قرار مسجل، و«المنفذ فعلياً» لا يظهر إلا بعد تسجيل صرف، و«المتبقي للصرف» هو المعتمد ناقص المنفذ. «جهة الطلب» تعرض اسم من فتح الطلب من سجل المستخدمين، لأن الجدول لا يحمل عموداً يميز طلب العميل من طلب الشركة. الأعمدة التي لا يقابلها عمود تُعرض بشرطة، و«إجمالي المسترد» يبقى بشرطة حتى يُسجل أول صرف. وفلتر «مصدر الطلب» و«قيد التدقيق المحاسبي» و«مسترد جزئياً» و«نزاع مالي مفتوح» لا يقابلها عمود في الجدول، فهي متوقفة ومسجلة كقرار مطلوب.'
      : 'The refund requests and the cards above are read from the refunds table, its approvals and the booking each one belongs to. The requested figure is the amount stored on the request, the approved figure appears only after a stored decision, the executed figure only after a recorded transfer, and the remaining figure is approved minus executed. The source column shows the staff member the row records as having opened the request, because the table has no column for a customer request against a company one. A column with no stored value prints a dash, and the total refunded stays a dash until the first transfer is recorded. The source, under-review, partially-refunded and open-dispute filter options have no column behind them, so they are disabled and listed as an open decision.';
    card.parentNode.insertBefore(p, card);
  }

  /* -------------------------------------------- options with no column */

  function parkOptions() {
    var note = t('هذا الفلتر غير موصول بجدول الاسترداد بعد.', 'This filter is not wired to the refunds table yet.');
    var suffix = t(' (غير موصول)', ' (not wired)');
    var parked = [
      ['ref-filter-source', ['customer', 'company']],
      ['ref-filter-status', ['under_review', 'partially_refunded', 'refund_dispute']]
    ];
    parked.forEach(function (pair) {
      var sel = document.getElementById(pair[0]);
      if (!sel) return;
      pair[1].forEach(function (value) {
        var opt = sel.querySelector('option[value="' + value + '"]');
        if (!opt) return;
        opt.disabled = true;
        opt.title = note;
        if (opt.textContent.indexOf('(غير موصول)') === -1 && opt.textContent.indexOf('(not wired)') === -1) {
          opt.textContent = opt.textContent + suffix;
        }
      });
    });
  }

  // The company filter offers the companies the register actually carries.
  // The prototype options (COMP-101 and nine more) named companies no row has.
  function fillCompanyFilter() {
    var sel = document.getElementById('ref-filter-company');
    if (!sel) return;
    while (sel.options.length > 1) sel.remove(1);
    if (!register.ok) {
      sel.disabled = true;
      return;
    }
    var seen = {};
    var added = 0;
    register.rows.forEach(function (row) {
      if (!row.company_id || seen[row.company_id]) return;
      seen[row.company_id] = true;
      var name = (lang === 'ar' ? row.company_ar : row.company_en) || row.company_ar || row.company_en || row.company_id;
      var opt = document.createElement('option');
      opt.value = row.company_id;
      opt.textContent = name;
      sel.appendChild(opt);
      added++;
    });
    if (!added) sel.disabled = true;
  }

  /* -------------------------------------------------------------- export */

  function exportToExcel() {
    if (!register.ok) {
      alert(t('تعذّرت قراءة البيانات، فلا يوجد ما يُصدَّر.', 'The register could not be read, so there is nothing to export.'));
      return;
    }
    if (typeof XLSX === 'undefined') {
      alert(t('مكتبة التصدير غير جاهزة حالياً', 'Export library not ready'));
      return;
    }

    var items = filteredRows();
    var data = items.map(function (r) {
      var row = {};
      row[t('رقم الطلب', 'Request ID')] = r.id;
      row[t('رقم الحجز', 'Booking ID')] = r.booking_id;
      row[t('اسم العميل', 'Customer Name')] = lang === 'ar' ? r.customer_name_ar : r.customer_name_en;
      row[t('جهة الطلب', 'Opened by')] = r.requested_by;
      row[t('تاريخ الطلب', 'Request Date')] = r.request_date;
      row[t('نوع الاسترداد', 'Refund Type')] = lang === 'ar' ? r.refund_type_ar : r.refund_type_en;
      row[t('المطلوب', 'Requested')] = r.financials.requested_amount;
      row[t('المعتمد', 'Approved')] = r.financials.approved_amount;
      row[t('المنفذ فعلياً', 'Executed')] = r.financials.actually_refunded;
      row[t('المتبقي للصرف', 'Remaining')] = r.financials.remaining_to_refund;
      row[t('الحالة', 'Status')] = pillText(r.status);
      row[t('آخر تحديث', 'Last Updated')] = r.last_updated;
      return row;
    });

    var ws = XLSX.utils.json_to_sheet(data);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Refund_Requests');
    XLSX.writeFile(wb, 'Miqat_Refund_Requests_Register_2026.xlsx');
  }

  /* ------------------------------------------------------------- render */

  function renderAll() {
    if (!register.read) readRegister();
    if (!register.ok) {
      paintUnreadable();
      return;
    }
    paintKPIs();
    paintRecentActivity();
    paintTable();
    fillCompanyFilter();
    parkOptions();
    paintNote();
  }

  // Event Listeners Setup
  function setupEventListeners() {
    var searchInput = document.getElementById('ref-filter-search');
    if (searchInput) {
      var timer = null;
      searchInput.addEventListener('input', function (e) {
        clearTimeout(timer);
        timer = setTimeout(function () {
          filters.search = e.target.value.trim();
          paging.page = 1;
          renderAll();
        }, 200);
      });
    }

    var statusSelect = document.getElementById('ref-filter-status');
    if (statusSelect) {
      statusSelect.addEventListener('change', function (e) {
        filters.status = e.target.value;
        paging.page = 1;
        renderAll();
      });
    }

    var sourceSelect = document.getElementById('ref-filter-source');
    if (sourceSelect) {
      sourceSelect.addEventListener('change', function (e) {
        filters.source = e.target.value;
        paging.page = 1;
        renderAll();
      });
    }

    var dateSelect = document.getElementById('ref-filter-date');
    if (dateSelect) {
      dateSelect.addEventListener('change', function (e) {
        filters.date_range = e.target.value;
        paging.page = 1;
        renderAll();
      });
    }

    var advBtn = document.getElementById('ref-btn-toggle-advanced');
    var advPanel = document.getElementById('ref-advanced-filters-panel');
    if (advBtn && advPanel) {
      advBtn.addEventListener('click', function () {
        var isHidden = advPanel.style.display === 'none';
        advPanel.style.display = isHidden ? 'block' : 'none';
        advBtn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
      });
    }

    var typeSelect = document.getElementById('ref-filter-type');
    if (typeSelect) {
      typeSelect.addEventListener('change', function (e) {
        filters.refund_type = e.target.value;
        paging.page = 1;
        renderAll();
      });
    }

    var compSelect = document.getElementById('ref-filter-company');
    if (compSelect) {
      compSelect.addEventListener('change', function (e) {
        filters.company = e.target.value;
        paging.page = 1;
        renderAll();
      });
    }

    var resetBtn = document.getElementById('ref-btn-reset-filters');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        filters = {
          search: '',
          status: 'all',
          source: 'all',
          date_range: 'all',
          refund_type: 'all',
          company: 'all'
        };
        paging.page = 1;

        if (searchInput) searchInput.value = '';
        if (statusSelect) statusSelect.value = 'all';
        if (sourceSelect) sourceSelect.value = 'all';
        if (dateSelect) dateSelect.value = 'all';
        if (typeSelect) typeSelect.value = 'all';
        if (compSelect) compSelect.value = 'all';

        renderAll();
      });
    }

    var prevBtn = document.getElementById('ref-prev-page');
    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        if (paging.page > 1) {
          paging.page--;
          paintTable();
        }
      });
    }

    var nextBtn = document.getElementById('ref-next-page');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        paging.page++;
        paintTable();
      });
    }

    var exportBtn = document.getElementById('ref-btn-export-all');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportToExcel);
    }
  }

  // Initialize Page
  function init() {
    lang = localStorage.getItem('miqat_lang') || 'ar';
    readRegister();
    renderAll();
    setupEventListeners();

    // Listen for language or theme switches via AccountsWorkspace
    if (window.AccountsWorkspace && window.AccountsWorkspace.onRefresh) {
      window.AccountsWorkspace.onRefresh(function () {
        lang = localStorage.getItem('miqat_lang') || 'ar';
        renderAll();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
