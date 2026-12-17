/* ==========================================================================
   Miqat Admin Workspace — Page 7: Reconciliation, Disputes, Reports, Backup & Alerts
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-pay-route') || '';
  var bkpScope = 'financial';
  // A preset is a window around today, not a date typed once: a preset naming
  // November 2026 compares an empty month a year later. Every preset ends today,
  // so no range claims a day that has not happened yet.
  function isoDay(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function monthStart(offset) {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth() + offset, 1);
  }
  function monthEnd(offset) {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth() + offset + 1, 0);
  }
  function presetRange(type) {
    var now = new Date();
    var y = now.getFullYear(), m = now.getMonth(), day = now.getDate();
    var start;
    if (type === 'day') start = new Date(y, m, day);
    else if (type === 'week') start = new Date(y, m, day - 6);
    else if (type === 'quarter') start = new Date(y, Math.floor(m / 3) * 3, 1);
    else if (type === 'half_year') start = new Date(y, m < 6 ? 0 : 6, 1);
    else if (type === 'year') start = new Date(y, 0, 1);
    else start = new Date(y, m, 1);
    return { from: isoDay(start), to: isoDay(now) };
  }
  var cmpDefaultPeriods = function () {
    return [
      { id: 'p1', type: 'month', from: isoDay(monthStart(0)), to: isoDay(new Date()) },
      { id: 'p2', type: 'month', from: isoDay(monthStart(-1)), to: isoDay(monthEnd(-1)) },
      { id: 'p3', type: 'month', from: isoDay(monthStart(-2)), to: isoDay(monthEnd(-2)) }
    ];
  };
  var cmpDraft = cmpDefaultPeriods();
  var cmpApplied = cmpDefaultPeriods();
  var cmpMetrics = ['revenue', 'costs', 'op_profit', 'op_margin', 'refunds', 'count'];
  var cmpErr = '';

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header"><div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1><p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div><div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  // The reconciliation card reads reconciliation_cases: kind, the difference in
  // piastres, the company the booking belongs to, the owner, and the status.
  // Closing one writes the row and an audit entry.
  var liveRecon = { loaded: false, loading: false, cases: [], error: null };
  function loadReconciliation(then) {
    if (liveRecon.loading) return;
    liveRecon.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/reconciliation/cases', { method: 'GET' }).then(function (r) {
      liveRecon.cases = (r && r.cases) || [];
      liveRecon.error = null;
    }).catch(function () {
      liveRecon.cases = [];
      liveRecon.error = 'READ_FAILED';
    }).then(function () {
      liveRecon.loaded = true;
      liveRecon.loading = false;
      if (typeof then === 'function') then();
    });
  }

  // Refund disputes come from refund_disputes through the payments overview. The
  // page used to close one by flipping the row in its own state; the route now
  // writes the resolution, the person who wrote it and the time.
  function disputesHtml(en) {
    var AW = window.AdminWorkspace, SH = window.AdminPaymentsShell, D = window.AdminPaymentsData;
    var list = (D && D.getState ? (D.getState().disputes || []) : []);
    var viewer = AW.getUser ? AW.getUser() : null;
    var mayResolve = Boolean(viewer) && viewer.role === 'super_admin';
    var head = '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' +
      AW.esc(en ? 'Refund Disputes' : 'النزاعات على المرتجعات') + '</h2>';
    if (!list.length) {
      return head + '<p class="sls-card-desc" style="margin:0;">' +
        AW.esc(en ? 'No refund dispute is recorded.' : 'مفيش نزاع مسجل على أي مرتجع.') + '</p></section>';
    }
    return head + '<div class="adm-usr-2col">' + list.map(function (d) {
      var open = d.status === 'open';
      return '<div class="adm-usr-dir-card"><div class="adm-usr-kpi-top"><strong>' + AW.esc(d.refund_reference || d.refund_id || '') + '</strong>' + SH.statusPill(open ? 'open' : 'resolved', en) + '</div>' +
        '<div style="font-size:0.82rem;">' + AW.esc(SH.formatMoney(d.amount, en)) + ' • ' + AW.esc(d.booking_id || '') + '</div>' +
        '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc((en ? 'Reason: ' : 'السبب: ') + (d.reason_en || d.reason_ar || '—')) + '</div>' +
        ((d.resolution_ar || d.resolution_en) ? '<div style="font-size:0.78rem;">' + AW.esc((en ? 'Resolution: ' : 'القرار: ') + (en ? (d.resolution_en || d.resolution_ar) : d.resolution_ar)) + '</div>' : '') +
        ((open && mayResolve) ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-res-dsp-dispute="' + AW.esc(d.id) + '">' + AW.esc(en ? 'Resolve Dispute' : 'إغلاق النزاع') + '</button>' : '') +
        '</div>';
    }).join('') + '</div></section>';
  }

  function renderReconciliation() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, SH = window.AdminPaymentsShell;
    var en = AW.isEn();
    if (!liveRecon.loaded && !liveRecon.loading) loadReconciliation(function () { renderReconciliation(); });

    var body;
    if (!liveRecon.loaded) {
      body = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'Loading reconciliation cases…' : 'جارٍ تحميل حالات المطابقة…') + '</p>';
    } else if (liveRecon.error) {
      body = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'The cases could not be read. Reload to try again.' : 'تعذّرت قراءة الحالات. أعد تحميل الصفحة للمحاولة مرة أخرى.') + '</p>';
    } else if (!liveRecon.cases.length) {
      body = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'No reconciliation case is open.' : 'لا توجد حالات مطابقة مفتوحة.') + '</p>';
    } else {
      body = '<div class="adm-usr-2col">' + liveRecon.cases.map(function (c) {
        var company = en ? (c.company_name_en || c.company_name_ar) : c.company_name_ar;
        var diff = (Number(c.difference_piastres) || 0) / 100;
        return '<div class="adm-usr-dir-card"><div class="adm-usr-kpi-top"><strong>' + AW.esc(company || (en ? 'No company on the booking' : 'لا شركة على الحجز')) + '</strong>' + SH.statusPill(c.status, en) + '</div>' +
          '<div style="font-size:0.82rem;">' + AW.esc((en ? ({ booking: 'Booking', payment: 'Payment', transfer: 'Transfer', refund: 'Refund', expense: 'Expense', payroll: 'Payroll' }[c.kind] || c.kind || '') : ({ booking: 'حجز', payment: 'دفعة', transfer: 'تحويل', refund: 'مرتجع', expense: 'مصروف', payroll: 'رواتب' }[c.kind] || c.kind || '')) + ' — ' + SH.formatMoney(diff, en)) + '</div>' +
          '<div style="font-size:0.72rem;color:var(--color-text-muted);" dir="ltr">' + AW.esc(c.id) + '</div>' +
          '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc((en ? 'Owner: ' : 'المسؤول: ') + (c.owner_name ? (en ? (c.owner_name_en || c.owner_name) : c.owner_name) : (en ? 'unassigned' : 'غير مُسند')) + (c.created_at ? ' • ' + AW.formatDateTime(c.created_at) : '')) + '</div>' +
          (c.explanation ? '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(c.explanation) + '</div>' : '') +
          '<div style="display:flex; gap:0.35rem; flex-wrap:wrap; margin-block-start:0.4rem;">' +
          '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-reconciliation-case.html?id=' + encodeURIComponent(c.id) + '">' + AW.esc(en ? 'Open case' : 'فتح الحالة') + '</a>' +
          (c.status !== 'resolved' && c.status !== 'written_off'
            ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-res-dsp="' + AW.esc(c.id) + '">' + AW.esc(en ? 'Mark Resolved' : 'إغلاق الحالة') + '</button>' +
              (c.status !== 'investigating' ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-recon-inv="' + AW.esc(c.id) + '">' + AW.esc(en ? 'Under investigation' : 'تحت التحقيق') + '</button>' : '') +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-recon-wo="' + AW.esc(c.id) + '">' + AW.esc(en ? 'Write the difference off' : 'شطب الفرق') + '</button>'
            : '') +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    }

    root.innerHTML =
      hdr('المطابقة المالية ومركز النزاعات', 'Reconciliation & Disputes Center',
        'حالات المطابقة المسجلة: النوع، الفرق، الشركة، المسؤول، والحالة.',
        'The recorded reconciliation cases: kind, difference, company, owner and status.') +
      '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Open Reconciliation Cases' : 'حالات المطابقة المفتوحة') + '</h2>' +
        '<p class="sls-card-desc" style="margin-block-end:0.6rem;">' + AW.esc(en
          ? 'The rules for moving a case between states are not settled: the route accepts any state from any state, and this page only hides the buttons on a closed case. That is an open question, not a rule enforced here.'
          : 'قواعد الانتقال بين الحالات لم تُعتمد بعد: المسار يقبل أي حالة من أي حالة، وهذه الصفحة تخفي أزرار الحالة المغلقة كاحتراز عرض فقط. هذا سؤال مفتوح، وليس قاعدة مطبّقة هنا.') + '</p>' + body + '</section>' +
      disputesHtml(en);

    root.querySelectorAll('[data-res-dsp]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        AW.apiFetch('/api/admin/reconciliation/cases/' + encodeURIComponent(b.getAttribute('data-res-dsp')) + '/status',
          { method: 'POST', body: JSON.stringify({ status: 'resolved', note: en ? 'Resolved from the reconciliation centre' : 'إغلاق من مركز المطابقة' }) })
          .then(function () {
            AW.showToast(en ? 'Case closed and audited.' : 'تم إغلاق الحالة وتوثيقها في سجل التدقيق.');
            liveRecon.loaded = false;
            renderReconciliation();
          })
          .catch(function () {
            b.disabled = false;
            AW.showToast(en ? 'The case could not be closed.' : 'تعذّر إغلاق الحالة.');
          });
      });
    });
    // The two other states the record allows. Both answer from the server: the
    // write-off is the Super Admin's decision and the server refuses it for
    // anyone else, so the button shows the refusal rather than hiding.
    root.querySelectorAll('[data-recon-inv]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        AW.apiFetch('/api/admin/reconciliation/cases/' + encodeURIComponent(b.getAttribute('data-recon-inv')) + '/status',
          { method: 'POST', body: JSON.stringify({ status: 'investigating', note: en ? 'Investigation opened from the reconciliation centre' : 'فتح تحقيق من مركز المطابقة' }) })
          .then(function (res) { return res.ok ? res.json() : Promise.reject(res); })
          .then(function (j) {
            if (!j || j.success !== true) throw new Error('refused');
            AW.showToast(en ? 'The case is under investigation.' : 'الحالة تحت التحقيق.');
            liveRecon.loaded = false;
            renderReconciliation();
          })
          .catch(function () {
            b.disabled = false;
            AW.showToast(en ? 'The case could not be moved.' : 'تعذّر تغيير حالة الحالة.', 'error');
          });
      });
    });
    root.querySelectorAll('[data-recon-wo]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        AW.apiFetch('/api/admin/profits/reconciliation/' + encodeURIComponent(b.getAttribute('data-recon-wo')) + '/write-off',
          { method: 'POST', body: JSON.stringify({ note: en ? 'Written off from the reconciliation centre' : 'شطب من مركز المطابقة' }) })
          .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
          .then(function (out) {
            if (!out.ok || !out.j || out.j.success !== true) {
              b.disabled = false;
              var msg = (out.j && (out.j.message || out.j.error)) || 'refused';
              AW.showToast((en ? 'Not written off: ' : 'لم يُشطب: ') + msg, 'error');
              return;
            }
            AW.showToast(en ? 'The difference was written off and audited.' : 'تم شطب الفرق وتوثيقه في سجل التدقيق.');
            liveRecon.loaded = false;
            renderReconciliation();
          })
          .catch(function () {
            b.disabled = false;
            AW.showToast(en ? 'Not written off.' : 'لم يُشطب الفرق.', 'error');
          });
      });
    });

    root.querySelectorAll('[data-res-dsp-dispute]').forEach(function (b) {
      b.addEventListener('click', function () {
        SH.openModal(en ? 'Resolve the financial dispute' : 'إغلاق النزاع المالي',
          '<p class="sls-card-desc" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'The dispute is closed with what you write here, and the row keeps who opened it.' : 'النزاع بيتقفل بالمكتوب هنا، والسجل بيفضل فيه مين فتحه.') + '</p>' +
          '<textarea id="dsp-res" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'How it was settled...' : 'إزاي اتحل النزاع...') + '"></textarea>',
          '<button type="button" class="acc-btn acc-btn-secondary" id="dsp-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-primary" id="dsp-ok">' + AW.esc(en ? 'Close Dispute' : 'إغلاق النزاع') + '</button>',
          function (dlg) {
            dlg.querySelector('#dsp-x').addEventListener('click', SH.closeModal);
            dlg.querySelector('#dsp-ok').addEventListener('click', function () {
              var okBtn = dlg.querySelector('#dsp-ok');
              var text = dlg.querySelector('#dsp-res').value.trim();
              if (!text) {
                AW.showToast(en ? 'A resolution needs what settled it.' : 'لازم تكتب إزاي اتحل النزاع.');
                return;
              }
              if (okBtn) okBtn.disabled = true;
              window.AdminPaymentsData.resolveDispute(b.getAttribute('data-res-dsp-dispute'), text).then(function (res) {
                if (res && res.ok) {
                  SH.closeModal();
                  AW.showToast(en ? 'Dispute closed and recorded.' : 'تم إغلاق النزاع وتوثيقه.');
                  renderReconciliation();
                  return;
                }
                if (okBtn) okBtn.disabled = false;
                var code = (res && res.error) || '';
                var msg = en ? 'The dispute was not closed.' : 'ماتقفلش النزاع.';
                if (code === 'SUPER_ADMIN_REQUIRED') msg = en ? 'Closing a dispute is a Super Admin action.' : 'إغلاق النزاع من صلاحية مدير النظام الأعلى.';
                else if (code === 'DISPUTE_ALREADY_RESOLVED') msg = en ? 'This dispute is already closed.' : 'النزاع ده مقفول بالفعل.';
                else if (code === 'DISPUTE_NOT_FOUND') msg = en ? 'The dispute is not in the database.' : 'النزاع مش موجود في قاعدة البيانات.';
                else if (code === 'DISPUTE_RESOLUTION_REQUIRED') msg = en ? 'A resolution needs what settled it.' : 'لازم تكتب إزاي اتحل النزاع.';
                AW.showToast(msg);
              });
            });
          });
      });
    });
  }

  function renderReports() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('مركز ومنشئ التقارير المالية', 'Financial Report Builder & Center',
        'معاينة وملخصات وإجماليات مع تصدير CSV محاكى وطباعة PDF.',
        'Preview, summary, totals, a simulated CSV export and a PDF print.') +
      '<section class="sls-card"><div class="adm-usr-3col" style="margin-bottom:0.85rem;">' +
        '<select id="p7-rep-type" class="adm-usr-select"><option value="ledger">' + AW.esc(en ? 'Central Ledger' : 'الدفتر المالي المركزي') + '</option><option value="companies">' + AW.esc(en ? 'Company Balances' : 'أرصدة الشركات') + '</option></select>' +
        '<select id="p7-rep-range" class="adm-usr-select"><option value="monthly">' + AW.esc(en ? 'Monthly' : 'شهري') + '</option><option value="quarterly">' + AW.esc(en ? 'Quarterly' : 'ربع سنوي') + '</option><option value="all">' + AW.esc(en ? 'All Records' : 'كل السجلات') + '</option></select>' +
        '<div class="adm-acc-row-actions"><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="p7-rep-csv">' + AW.esc(en ? 'Simulated CSV Export' : 'تصدير CSV (محاكاة)') + '</button><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="p7-rep-pdf">' + AW.esc(en ? 'Print PDF' : 'طباعة PDF') + '</button></div>' +
      '</div><div class="adm-usr-feed-item"><strong>' + AW.esc(en ? 'Report Preview Summary' : 'ملخص معاينة التقرير') + '</strong><p class="sls-card-desc">' + AW.esc(en ? (st.transactions.length + ' ledger movements ready for export.') : (AW.formatNumber(st.transactions.length) + ' حركة مالية جاهزة للتصدير.')) + '</p></div>' +
      // The card is called a preview, so it shows the rows it would export and the
      // total those rows add up to. Both are the same list the CSV writes.
      (function () {
        if (!st.transactions.length) {
          return '<p class="sls-card-desc">' + AW.esc(en ? 'No movement is recorded yet, so there is nothing to preview.' : 'مفيش حركة مسجلة، فمفيش حاجة تتعرض في المعاينة.') + '</p>';
        }
        var shown = st.transactions.slice(0, 25);
        var total = st.transactions.reduce(function (n, t) { return n + (Number(t.amount_egp) || 0); }, 0);
        return '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Reference' : 'المرجع') + '</th>' +
          '<th>' + AW.esc(en ? 'Customer' : 'العميل') + '</th>' +
          '<th>' + AW.esc(en ? 'Company' : 'الشركة') + '</th>' +
          '<th>' + AW.esc(en ? 'Amount (EGP)' : 'المبلغ بالجنيه') + '</th>' +
          '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th></tr></thead><tbody>' +
          shown.map(function (t) {
            return '<tr><td><strong>' + AW.esc(t.ref || '—') + '</strong></td>' +
              '<td>' + AW.esc(en ? (t.customer_en || t.customer_ar || '—') : (t.customer_ar || t.customer_en || '—')) + '</td>' +
              '<td>' + AW.esc(en ? (t.company_en || t.company_ar || '—') : (t.company_ar || t.company_en || '—')) + '</td>' +
              '<td>' + AW.esc(SH.formatMoney(t.amount_egp, en)) + '</td>' +
              '<td>' + SH.statusPill(t.status || 'pending', en) + '</td></tr>';
          }).join('') +
          '<tr><td colspan="3"><strong>' + AW.esc(en ? 'Total of the rows shown' : 'إجمالي الصفوف المعروضة') + '</strong></td>' +
          '<td><strong>' + AW.esc(SH.formatMoney(total, en)) + '</strong></td><td></td></tr>' +
          '</tbody></table></div>' +
          '<p class="sls-card-desc">' + AW.esc(en
            ? ('Showing ' + shown.length + ' of ' + st.transactions.length + ' movements; the CSV carries all of them.')
            : ('المعروض ' + AW.formatNumber(shown.length) + ' من ' + AW.formatNumber(st.transactions.length) + ' حركة، والـCSV بيحملهم كلهم.')) + '</p>';
      })() +
      '</section>';

    document.getElementById('p7-rep-csv').addEventListener('click', function () {
      SH.downloadCsv('miqat-payment-records.csv', [(en
        ? ['Reference', 'Customer', 'Company', 'Amount (EGP)', 'Status']
        : ['المرجع', 'العميل', 'الشركة', 'المبلغ بالجنيه', 'الحالة'])].concat(
        st.transactions.map(function (t) { return [t.ref, en ? t.customer_en : t.customer_ar, en ? t.company_en : t.company_ar, t.amount_egp, t.status]; })
      ));
      AW.showToast(en ? 'Simulated CSV downloaded.' : 'تم تنزيل ملف CSV المحاكى.');
    });
    document.getElementById('p7-rep-pdf').addEventListener('click', function () { window.print(); });
  }

  // The two backup cards read and write backup_runs. A manual backup writes the
  // row and the file on disk; a restore checks the backup copy and records the
  // integrity verdict it found.
  var liveBackup = { loaded: false, loading: false, rows: [], storage: null, error: null };
  function loadBackups(then) {
    if (liveBackup.loading) return;
    liveBackup.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/backups', { method: 'GET' }).then(function (r) {
      liveBackup.rows = (r && r.data) || [];
      liveBackup.storage = (r && r.storage) || null;
      liveBackup.error = null;
    }).catch(function () {
      liveBackup.rows = [];
      liveBackup.storage = null;
      liveBackup.error = 'READ_FAILED';
    }).then(function () {
      liveBackup.loaded = true;
      liveBackup.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderBackup() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn();
    if (!liveBackup.loaded && !liveBackup.loading) loadBackups(function () { renderBackup(); });

    var stg = liveBackup.storage || {};
    var dbBytes = (stg.database && stg.database.bytes) || 0;
    var bkBytes = (stg.backups && stg.backups.bytes) || 0;
    var diskFree = stg.disk ? stg.disk.free_bytes : null;
    // A disk that did not report its free space leaves the share unknown, and it
    // is printed as not recorded rather than 0%, which would read as an empty disk.
    var pct = diskFree && (diskFree + dbBytes + bkBytes) ? Math.round(((dbBytes + bkBytes) / (diskFree + dbBytes + bkBytes)) * 100) : null;

    var body;
    if (!liveBackup.loaded) {
      body = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'Reading the backup log…' : 'جارٍ قراءة سجل النسخ…') + '</p>';
    } else if (liveBackup.error) {
      body = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'The backup log could not be read. Reload to try again.' : 'تعذّرت قراءة سجل النسخ. أعد تحميل الصفحة للمحاولة مرة أخرى.') + '</p>';
    } else if (!liveBackup.rows.length) {
      body = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'No backup runs recorded yet.' : 'لا توجد عمليات نسخ مسجلة حتى الآن.') + '</p>';
    } else {
      body = '<div style="display:grid;gap:0.55rem;">' + liveBackup.rows.map(function (b) {
        var when = b.created_at ? AW.formatDateTime(b.created_at) : (en ? 'not recorded' : 'غير مسجل');
        var kindAr = { backup: 'نسخة', restore: 'استعادة' };
        var srcAr = { manual: 'يدوي', scheduled: 'مجدول' };
        var integAr = { verified: 'سلامة مؤكدة', mismatch: 'عدم تطابق', pending: 'قيد التحقق' };
        var sizeMb = b.size_bytes ? (Math.round((b.size_bytes / (1024 * 1024)) * 10) / 10) : null;
        return '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(b.reference + ' • ' + (en ? (b.kind || '') : (kindAr[b.kind] || b.kind || '')) + ' • ' + (en ? (b.trigger_source || '') : (srcAr[b.trigger_source] || b.trigger_source || ''))) + '</strong>' + SH.statusPill(b.status === 'success' ? 'success' : (b.status === 'failed' ? 'failed' : 'pending'), en) + '</div>' +
          '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc((b.actor_name || (en ? 'system' : 'النظام')) + ' • ' + (sizeMb != null ? AW.formatNumber(sizeMb) + (en ? ' MB' : ' م.ب') : '—') + ' • ' + when + (b.integrity ? (' • ' + (en ? b.integrity : (integAr[b.integrity] || b.integrity))) : '')) + '</div>' +
          (b.kind === 'backup' && b.status === 'success' ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" style="align-self:flex-start;" data-rst-bkp="' + AW.esc(b.id) + '">' + AW.esc(en ? 'Verify Restore' : 'التحقق من الاستعادة') + '</button>' : '') +
        '</div>';
      }).join('') + '</div>';
    }

    root.innerHTML =
      hdr('مركز النسخ الاحتياطي والأرشفة والاستعادة', 'Backup, Archive & Restore Center',
        'نسخ يدوي وقبل النشر، سجل دائم بدون حذف تلقائي، وفحص استعادة موثّق بالتحقق من سلامة النسخة.',
        'Manual and pre-deployment backups, a permanent archive with no auto-deletion, and a verified restore check.') +
      '<section class="sls-card">' +
        '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? 'Storage on disk' : 'التخزين على القرص') + '</strong><span class="status-pill status-pill-amber">' + (pct === null ? AW.esc(en ? 'not recorded' : 'غير مسجل') : AW.formatNumber(pct) + '%') + '</span></div>' +
        (pct === null ? '' : '<div class="adm-pay-storage-bar"><div class="adm-pay-storage-fill' + (pct >= 70 ? ' is-warn' : '') + '" style="width:' + pct + '%;"></div></div>') +
        '<p class="sls-card-desc" style="margin:0.5rem 0 0;">' + AW.esc(en
          ? 'Database ' + AW.formatNumber(Math.round(dbBytes / 1024)) + ' KB • backups folder ' + AW.formatNumber(Math.round(bkBytes / 1024)) + ' KB • ' + ((stg.backups && stg.backups.count) || 0) + ' successful backups • ' + (stg.restores || 0) + ' restore checks.'
          : 'قاعدة البيانات ' + AW.formatNumber(Math.round(dbBytes / 1024)) + ' ك.ب • مجلد النسخ ' + AW.formatNumber(Math.round(bkBytes / 1024)) + ' ك.ب • ' + AW.formatNumber((stg.backups && stg.backups.count) || 0) + ' نسخة ناجحة • ' + AW.formatNumber(stg.restores || 0) + ' فحص استعادة.') + '</p>' +
        '<div class="adm-usr-2col" style="margin-top:0.85rem;">' +
          '<select id="bkp-scope" class="adm-usr-select"><option value="page7"' + (bkpScope === 'page7' ? ' selected' : '') + '>' + AW.esc(en ? 'Scope 1: Page 7 Only' : 'النطاق ١: الصفحة السابعة فقط') + '</option><option value="financial"' + (bkpScope === 'financial' ? ' selected' : '') + '>' + AW.esc(en ? 'Scope 2: Financial Data' : 'النطاق ٢: البيانات المالية') + '</option><option value="comprehensive"' + (bkpScope === 'comprehensive' ? ' selected' : '') + '>' + AW.esc(en ? 'Scope 3: Comprehensive Miqat' : 'النطاق ٣: منصة ميقات الشاملة') + '</option></select>' +
          '<div class="adm-acc-row-actions"><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="bkp-run-man">' + AW.esc(en ? 'Run Manual Backup' : 'تنفيذ نسخة يدوية') + '</button><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="bkp-run-pre">' + AW.esc(en ? 'Pre-Deployment Backup' : 'نسخة ما قبل التحديث') + '</button></div>' +
        '</div>' +
      '</section>' +
      '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Permanent Backup Archive (No Auto-Deletion)' : 'الأرشيف الدائم للنسخ الاحتياطي (لا يُحذف تلقائياً)') + '</h2>' + body + '</section>';

    var scopeSel = document.getElementById('bkp-scope');
    if (scopeSel) scopeSel.addEventListener('change', function (e) { bkpScope = e.target.value; });
    function runBackupNow(scheduled) {
      var btn = document.getElementById(scheduled ? 'bkp-run-pre' : 'bkp-run-man');
      if (btn) btn.disabled = true;
      AW.apiFetch('/api/admin/backups', { method: 'POST', body: JSON.stringify({ scheduled: scheduled }) }).then(function (r) {
        var ref = (r && r.data && r.data.reference) || '';
        AW.showToast(en ? 'Backup ' + ref + ' written to disk.' : 'تم تنفيذ النسخة ' + ref + ' على القرص.');
        liveBackup.loaded = false;
        renderBackup();
      }).catch(function () {
        if (btn) btn.disabled = false;
        AW.showToast(en ? 'The backup could not be written.' : 'تعذّر تنفيذ النسخة الاحتياطية.');
      });
    }
    var man = document.getElementById('bkp-run-man');
    if (man) man.addEventListener('click', function () { runBackupNow(false); });
    var pre = document.getElementById('bkp-run-pre');
    if (pre) pre.addEventListener('click', function () { runBackupNow(true); });

    root.querySelectorAll('[data-rst-bkp]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        AW.apiFetch('/api/admin/backups/' + encodeURIComponent(b.getAttribute('data-rst-bkp')) + '/restore', { method: 'POST', body: JSON.stringify({}) })
          .then(function (r) {
            var verdict = (r && r.data && r.data.integrity) || '';
            AW.showToast(en ? 'Restore check recorded: ' + verdict : 'تم تسجيل فحص الاستعادة: ' + verdict);
            liveBackup.loaded = false;
            renderBackup();
          })
          .catch(function (err) {
            b.disabled = false;
            AW.showToast(en ? 'The restore check could not run.' : 'تعذّر تشغيل فحص الاستعادة.');
          });
      });
    });
  }

  function renderCompare() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn();

    // Names only: the dates behind each preset come from presetRange(), so the
    // list cannot drift away from the calendar the screen is used on.
    var typePresets = {
      day: { ar: 'يوم محدد', en: 'Specific Day' },
      week: { ar: 'أسبوع', en: 'Week' },
      month: { ar: 'شهر', en: 'Month' },
      quarter: { ar: 'ربع سنوي', en: 'Quarter' },
      half_year: { ar: 'نصف سنوي', en: 'Half-Year' },
      year: { ar: 'سنة', en: 'Year' },
      custom: { ar: 'نطاق مخصص', en: 'Custom Range' }
    };

    var metricDefs = [
      { key: 'revenue', ar: 'الإيرادات', en: 'Revenue', kind: 'money', favorable: 'up' },
      { key: 'costs', ar: 'التكاليف والصادر', en: 'Costs & Outflows', kind: 'money', favorable: 'down' },
      { key: 'op_profit', ar: 'الربح التشغيلي', en: 'Operating Profit', kind: 'money', favorable: 'up' },
      { key: 'op_margin', ar: 'هامش التشغيل', en: 'Operating Margin', kind: 'pct', favorable: 'up' },
      { key: 'refunds', ar: 'المرتجعات', en: 'Refunds', kind: 'money', favorable: 'down' },
      { key: 'transfers', ar: 'التحويلات', en: 'Transfers', kind: 'money', favorable: 'neutral' },
      { key: 'commissions', ar: 'العمولات', en: 'Commissions', kind: 'money', favorable: 'down' },
      { key: 'bonuses', ar: 'المكافآت', en: 'Bonuses', kind: 'money', favorable: 'down' },
      { key: 'count', ar: 'عدد المعاملات', en: 'Transactions', kind: 'num', favorable: 'up' }
    ];

    function fmtMetric(def, val) {
      if (def.kind === 'money') return SH.formatMoney(val, en);
      if (def.kind === 'pct') return AW.formatNumber(val) + '%';
      return AW.formatNumber(val);
    }

    function periodTitle(p, idx) {
      var t = typePresets[p.type] || typePresets.custom;
      return (en ? 'Period ' : 'الفترة ') + AW.formatNumber(idx + 1) + ' (' + (en ? t.en : t.ar) + ')';
    }

    function varianceBadge(cur, base, favorable) {
      if (base === 0 && cur === 0) return '<span class="status-pill status-pill-neutral">0%</span>';
      var diff = cur - base;
      var pct = base !== 0 ? Math.round((diff / Math.abs(base)) * 100) : (cur > 0 ? 100 : -100);
      var arrow = diff > 0 ? '▲' : (diff < 0 ? '▼' : '•');
      var cls = 'status-pill-neutral';
      if (diff !== 0 && favorable !== 'neutral') {
        var good = (favorable === 'up' && diff > 0) || (favorable === 'down' && diff < 0);
        cls = good ? 'status-pill-green' : 'status-pill-red';
      }
      return '<span class="status-pill ' + cls + '">' + arrow + ' ' + AW.esc((pct > 0 ? '+' : '') + AW.formatNumber(pct) + '%') + '</span>';
    }

    var results = cmpApplied.map(function (p) {
      return { spec: p, metrics: D.computePeriodMetrics({ from: p.from, to: p.to }) };
    });
    var baseRes = results[results.length - 1];
    var activeDefs = metricDefs.filter(function (d) { return cmpMetrics.indexOf(d.key) !== -1; });
    if (!activeDefs.length) activeDefs = [metricDefs[0], metricDefs[1], metricDefs[2]];

    var gridClass = results.length === 2 ? 'adm-usr-2col' : (results.length === 3 ? 'adm-usr-3col' : 'adm-pay-4col');

    root.innerHTML =
      hdr('مقارنة الفترات المالية', 'Financial Period Comparison', 'مقارنة ٢ إلى ٤ فترات مستقلة أو غير متتالية مع الفروق المطلقة والنسبية.', 'Compare 2–4 independent or non-consecutive periods with absolute and percentage variance.',
        '<a href="admin-transactions.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</a>') +
      '<section class="sls-card" style="display:grid;gap:0.85rem;">' +
        '<div class="adm-usr-kpi-top" style="flex-wrap:wrap;gap:0.5rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Configure Comparison Periods (2–4)' : 'إعداد فترات المقارنة (٢ إلى ٤ فترات)') + '</h2>' +
          '<p class="sls-card-subtitle">' + AW.esc(en ? 'Select independent or non-consecutive periods and metrics to compare.' : 'اختر فترات مستقلة أو غير متتالية وحدد المؤشرات المطلوب مقارنتها.') + '</p></div>' +
          '<div style="display:flex;gap:0.45rem;flex-wrap:wrap;">' +
            '<button type="button" id="p7-cmp-add" class="acc-btn acc-btn-secondary acc-btn-sm"' + (cmpDraft.length >= 4 ? ' disabled' : '') + '>' + AW.esc(en ? '+ Add Period' : '+ إضافة فترة') + '</button>' +
            '<button type="button" id="p7-cmp-reset" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Reset' : 'إعادة تعيين') + '</button>' +
            '<button type="button" id="p7-cmp-apply" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Apply Comparison' : 'تطبيق المقارنة') + '</button>' +
          '</div>' +
        '</div>' +
        (cmpErr ? '<div id="p7-cmp-err" style="padding:0.55rem 0.75rem;border-radius:var(--radius-sm);background:rgba(217,119,6,0.12);color:#b45309;font-size:0.8rem;font-weight:700;">' + AW.esc(cmpErr) + '</div>' : '') +
        '<div class="adm-usr-2col">' +
          cmpDraft.map(function (p, idx) {
            return '<div class="adm-usr-dir-card" data-cmp-slot="' + idx + '" style="display:grid;gap:0.5rem;">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(periodTitle(p, idx)) + '</strong>' +
              (cmpDraft.length > 2 ? '<button type="button" class="acc-btn acc-btn-ghost acc-btn-sm" data-cmp-rm="' + idx + '" aria-label="' + AW.esc(en ? 'Remove period' : 'حذف الفترة') + '">✕</button>' : '') +
              '</div>' +
              '<div class="adm-usr-3col">' +
                '<div><label style="font-size:0.72rem;color:var(--color-text-muted);display:block;margin-bottom:0.2rem;">' + AW.esc(en ? 'Period Type' : 'نوع الفترة') + '</label>' +
                  '<select class="adm-usr-select" data-cmp-type="' + idx + '">' +
                    Object.keys(typePresets).map(function (k) {
                      return '<option value="' + k + '"' + (p.type === k ? ' selected' : '') + '>' + AW.esc(en ? typePresets[k].en : typePresets[k].ar) + '</option>';
                    }).join('') +
                  '</select></div>' +
                '<div><label style="font-size:0.72rem;color:var(--color-text-muted);display:block;margin-bottom:0.2rem;">' + AW.esc(en ? 'From' : 'من تاريخ') + '</label>' +
                  '<input type="date" class="adm-usr-input" data-cmp-from="' + idx + '" value="' + AW.esc(p.from) + '"></div>' +
                '<div><label style="font-size:0.72rem;color:var(--color-text-muted);display:block;margin-bottom:0.2rem;">' + AW.esc(en ? 'To' : 'إلى تاريخ') + '</label>' +
                  '<input type="date" class="adm-usr-input" data-cmp-to="' + idx + '" value="' + AW.esc(p.to) + '"></div>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div style="border-top:1px solid var(--color-border-subtle);padding-top:0.65rem;">' +
          '<div style="font-size:0.76rem;font-weight:700;color:var(--color-text-muted);margin-bottom:0.4rem;">' + AW.esc(en ? 'Metrics to Compare' : 'المؤشرات المشمولة في المقارنة') + '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:0.55rem 1rem;">' +
            metricDefs.map(function (d) {
              return '<label class="adm-usr-check-label" style="display:inline-flex;align-items:center;gap:0.4rem;width:auto;"><input type="checkbox" class="adm-usr-check" data-cmp-metric="' + d.key + '"' + (cmpMetrics.indexOf(d.key) !== -1 ? ' checked' : '') + '><span>' + AW.esc(en ? d.en : d.ar) + '</span></label>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="sls-card" style="display:grid;gap:0.85rem;">' +
        '<div class="adm-usr-kpi-top"><h2 class="sls-card-title">' + AW.esc(en ? 'Period Summary Cards' : 'ملخص الفترات المقارنة') + '</h2><span style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Base: Period ' + results.length : 'الأساس: الفترة ' + AW.formatNumber(results.length)) + '</span></div>' +
        '<div class="' + gridClass + '">' +
          results.map(function (r, idx) {
            var m = r.metrics;
            return '<div class="adm-usr-dir-card" style="display:grid;gap:0.35rem;">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(periodTitle(r.spec, idx)) + '</strong>' +
              (m.count === 0 ? '<span class="status-pill status-pill-neutral">' + AW.esc(en ? 'Empty' : 'فارغة') + '</span>' : varianceBadge(m.op_profit, baseRes.metrics.op_profit, 'up')) +
              '</div>' +
              '<div style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc(AW.formatDate(r.spec.from) + ' ← ' + AW.formatDate(r.spec.to)) + '</div>' +
              (m.count === 0
                ? '<div style="padding:0.65rem 0.5rem;border-radius:var(--radius-sm);background:var(--color-surface-subtle);font-size:0.78rem;color:var(--color-text-muted);text-align:center;">' + AW.esc(en ? 'No transactions recorded in this period.' : 'لا توجد معاملات مسجلة في هذه الفترة.') + '</div>'
                : '<div style="font-size:1.15rem;font-weight:800;">' + AW.esc(SH.formatMoney(m.op_profit, en)) + '</div>' +
                  '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc((en ? 'Rev: ' : 'إيراد: ') + SH.formatMoney(m.revenue, en) + ' • ' + (en ? 'Costs: ' : 'تكاليف: ') + SH.formatMoney(m.costs, en)) + '</div>' +
                  '<div style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc((en ? 'Margin: ' : 'الهامش: ') + AW.formatNumber(m.op_margin) + '% • ' + (en ? 'Txns: ' : 'المعاملات: ') + AW.formatNumber(m.count)) + '</div>') +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>' +
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Detailed Variance Matrix' : 'مصفوفة الفروقات التفصيلية') + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table">' +
          '<thead><tr><th>' + AW.esc(en ? 'Metric' : 'المؤشر') + '</th>' +
            results.map(function (r, idx) {
              return '<th>' + AW.esc(periodTitle(r.spec, idx)) + '<div style="font-size:0.68rem;font-weight:500;color:var(--color-text-muted);">' + AW.esc(AW.formatDate(r.spec.from) + ' - ' + AW.formatDate(r.spec.to)) + '</div></th>';
            }).join('') +
            '<th>' + AW.esc(en ? 'P1 vs Base' : 'الفترة ١ مقابل الأساس') + '</th>' +
          '</tr></thead>' +
          '<tbody>' +
            activeDefs.map(function (def) {
              var p1Val = results[0].metrics[def.key];
              var baseVal = baseRes.metrics[def.key];
              var absDiff = p1Val - baseVal;
              // One emptiness rule for the whole screen: a period with no
              // transactions has no variance either. The old matrix printed a
              // +100% / -100% against an empty period while the card above it
              // said the period was empty.
              var comparable = results[0].metrics.count > 0 && baseRes.metrics.count > 0;
              var varianceCell = comparable
                ? varianceBadge(p1Val, baseVal, def.favorable) + ' <span style="font-size:0.74rem;color:var(--color-text-muted);">(' + AW.esc((absDiff >= 0 ? '+' : '') + fmtMetric(def, absDiff)) + ')</span>'
                : '<span style="color:var(--color-text-muted);">' + AW.esc(en ? 'No comparison: a period has no transactions' : 'لا مقارنة: توجد فترة بدون معاملات') + '</span>';
              return '<tr><td><strong>' + AW.esc(en ? def.en : def.ar) + '</strong></td>' +
                results.map(function (r) {
                  return '<td>' + (r.metrics.count === 0 ? '<span style="color:var(--color-text-muted);">—</span>' : AW.esc(fmtMetric(def, r.metrics[def.key]))) + '</td>';
                }).join('') +
                '<td>' + varianceCell + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody>' +
        '</table></div>' +
      '</section>';

    root.querySelectorAll('[data-cmp-type]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var idx = Number(sel.getAttribute('data-cmp-type'));
        var t = sel.value;
        cmpDraft[idx].type = t;
        if (typePresets[t] && t !== 'custom') {
          var rng = presetRange(t);
          cmpDraft[idx].from = rng.from;
          cmpDraft[idx].to = rng.to;
        }
        renderCompare();
      });
    });
    root.querySelectorAll('[data-cmp-from]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var idx = Number(inp.getAttribute('data-cmp-from'));
        cmpDraft[idx].from = inp.value;
        cmpDraft[idx].type = 'custom';
      });
    });
    root.querySelectorAll('[data-cmp-to]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var idx = Number(inp.getAttribute('data-cmp-to'));
        cmpDraft[idx].to = inp.value;
        cmpDraft[idx].type = 'custom';
      });
    });
    root.querySelectorAll('[data-cmp-rm]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (cmpDraft.length <= 2) return;
        cmpDraft.splice(Number(btn.getAttribute('data-cmp-rm')), 1);
        cmpErr = '';
        renderCompare();
      });
    });
    root.querySelectorAll('[data-cmp-metric]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var k = chk.getAttribute('data-cmp-metric');
        if (chk.checked) {
          if (cmpMetrics.indexOf(k) === -1) cmpMetrics.push(k);
        } else if (cmpMetrics.length > 1) {
          cmpMetrics = cmpMetrics.filter(function (x) { return x !== k; });
        } else {
          chk.checked = true;
        }
      });
    });
    var addBtn = document.getElementById('p7-cmp-add');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        if (cmpDraft.length >= 4) return;
        var nextMonth = -cmpDraft.length;
        cmpDraft.push({ id: 'p' + (cmpDraft.length + 1), type: 'month', from: isoDay(monthStart(nextMonth)), to: isoDay(monthEnd(nextMonth)) });
        cmpErr = '';
        renderCompare();
      });
    }
    var rstBtn = document.getElementById('p7-cmp-reset');
    if (rstBtn) {
      rstBtn.addEventListener('click', function () {
        cmpDraft = cmpDefaultPeriods();
        cmpApplied = cmpDefaultPeriods();
        cmpMetrics = ['revenue', 'costs', 'op_profit', 'op_margin', 'refunds', 'count'];
        cmpErr = '';
        renderCompare();
      });
    }
    var appBtn = document.getElementById('p7-cmp-apply');
    if (appBtn) {
      appBtn.addEventListener('click', function () {
        for (var i = 0; i < cmpDraft.length; i++) {
          if (!cmpDraft[i].from || !cmpDraft[i].to || cmpDraft[i].from > cmpDraft[i].to) {
            cmpErr = en
              ? 'Invalid date range in Period ' + (i + 1) + ': Start date must be before or equal to End date.'
              : 'نطاق التاريخ غير صالح في الفترة ' + AW.formatNumber(i + 1) + ': يجب أن يكون تاريخ البداية قبل أو مساوياً لتاريخ النهاية.';
            renderCompare();
            return;
          }
        }
        cmpErr = '';
        cmpApplied = cmpDraft.map(function (p) { return { id: p.id, type: p.type, from: p.from, to: p.to }; });
        renderCompare();
      });
    }
  }

  function dispatch() {
    if (route === 'admin-payments-reconciliation.html') renderReconciliation();
    else if (route === 'admin-payments-reports.html') renderReports();
    else if (route === 'admin-payments-backup.html') renderBackup();
    else if (route === 'admin-payments-compare.html') renderCompare();
  }

  window.AdminPaymentsShell.mountPage(route, dispatch);
})();
