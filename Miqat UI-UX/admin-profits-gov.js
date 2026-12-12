/* ==========================================================================
   Miqat Admin Workspace — Page 6: Workspaces 11-14 & Supporting Pages A, B, C
   Reconciliation, Reports, Governance, Settings, Period Compare, Record, Approval
   ========================================================================== */
(function () {
  'use strict';

  // A figure the database does not hold reads as a dash, never as zero: an
  // expected amount of 0 next to a real difference of 150 is a lie.
  function money(v, en) {
    if (v === null || v === undefined || v === '') return '—';
    return window.AdminProfitsShell.formatMoney(v, en);
  }

  var route = document.body.getAttribute('data-prf-route') || '';
  var comparePeriods = ['2026-11', '2026-10', '2026-09', '2026-08'];

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header">' +
      '<div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1>' +
      '<p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div>' +
      '<div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  // The reconciliation cases the database actually holds. The prototype card
  // below keeps its own badge; this card is the one the write-off acts on.
  function renderLiveReconciliation(el, AW, SH, en, canWriteOff) {
    if (!el) return;
    var pill = { open: 'attention_needed', investigating: 'in_progress', resolved: 'active', written_off: 'archived' };
    var KIND_AR = { booking: 'حجز', payment: 'دفعة', transfer: 'تحويل', refund: 'استرداد', expense: 'مصروف', payroll: 'رواتب' };
    var STATUS_AR = { open: 'مفتوحة', investigating: 'قيد المراجعة', resolved: 'محلولة', written_off: 'مشطوبة' };
    function draw(rows) {
      el.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Cases in the database' : 'حالات المطابقة في قاعدة البيانات') +
          (rows.length
            ? '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
                '<th>' + AW.esc(en ? 'Case' : 'الحالة') + '</th>' +
                '<th>' + AW.esc(en ? 'Kind' : 'النوع') + '</th>' +
                '<th>' + AW.esc(en ? 'Difference' : 'الفرق') + '</th>' +
                '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
                '<th>' + AW.esc(en ? 'Written off by' : 'شطبها') + '</th>' +
                '<th>' + AW.esc(en ? 'When' : 'التاريخ') + '</th>' +
                '<th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th>' +
              '</tr></thead><tbody>' +
              rows.map(function (r) {
                var open = r.status === 'open' || r.status === 'investigating';
                var who = en ? (r.owner_name_en || r.owner_name || '—') : (r.owner_name || '—');
                return '<tr>' +
                  '<td><strong>' + AW.esc(r.id) + '</strong>' + (r.explanation ? '<div class="adm-acc-kpi-sub">' + AW.esc(r.explanation) + '</div>' : '') + '</td>' +
                  '<td>' + AW.esc(en ? r.kind : (KIND_AR[r.kind] || r.kind)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(money((r.difference_piastres || 0) / 100, en)) + '</td>' +
                  '<td>' + SH.statusPill(pill[r.status] || 'active', en) + '<div class="adm-acc-kpi-sub">' + AW.esc(en ? r.status : (STATUS_AR[r.status] || r.status)) + '</div></td>' +
                  '<td>' + AW.esc(open ? '—' : who) + '</td>' +
                  '<td>' + AW.esc(open ? '—' : AW.formatDateTime(r.resolved_at)) + '</td>' +
                  '<td>' + (open
                    ? (canWriteOff
                      ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-live-writeoff="' + AW.esc(r.id) + '">' + AW.esc(en ? 'Write Off' : 'شطب الفرق') + '</button>'
                      : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" disabled aria-disabled="true">' + AW.esc(en ? 'Write Off' : 'شطب الفرق') + '</button>')
                    : '—') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>'
            : '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No reconciliation case in the database yet.' : 'لا توجد حالات مطابقة في قاعدة البيانات بعد.') + '</div>') +
        '</section>';

      el.querySelectorAll('[data-live-writeoff]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-live-writeoff');
          b.disabled = true;
          AW.apiFetch('/api/admin/profits/reconciliation/' + encodeURIComponent(id) + '/write-off', { method: 'POST', body: JSON.stringify({}) })
            .then(function () {
              AW.showToast(en ? 'Difference written off and recorded' : 'تم شطب الفرق وتسجيله');
              return AW.apiFetch('/api/admin/profits/reconciliation', { method: 'GET' });
            })
            .then(function (res) { draw((res && res.data) || []); })
            .catch(function (err) {
              b.disabled = false;
              AW.showToast((en ? 'Not written off: ' : 'لم يُشطب: ') + (err && err.message ? err.message : ''));
            });
        });
      });
    }
    el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Reading the cases…' : 'جارٍ قراءة الحالات…') + '</p></section>';
    AW.apiFetch('/api/admin/profits/reconciliation', { method: 'GET' })
      .then(function (res) { draw((res && res.data) || []); })
      .catch(function () {
        el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Could not read the reconciliation cases.' : 'تعذر قراءة حالات المطابقة.') + '</p></section>';
      });
  }

  function renderReconciliation() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    // The Super Admin is the active administrator: role 'admin' is the only role
    // the admin API admits, and the route enforces the same rule.
    var me = (AW.getUser && AW.getUser()) || null;
    var canWriteOff = !!me && me.role === 'admin' && (me.status || 'active') === 'active';

    root.innerHTML =
      hdr('مركز المطابقة المالية وكشف الفروقات', 'Financial Reconciliation Center',
        'كشف فروقات المبالغ والتوقيت والسجلات المفقودة والمكررة بين الحجوزات والمدفوعات وتأكيدات الشركات والتحويلات.',
        'Detects amount differences, timing gaps, and unmatched records across bookings, payments, confirmations, and transfers.') +
      '<div id="adm-recon-live"></div>' +
      '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Detected differences (prototype list)' : 'كشف الفروقات (قائمة تجريبية)') + '</h2><div class="adm-usr-2col">' +
        st.reconciliations.map(function (r) {
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? r.type_en : r.type_ar) + '</strong>' + SH.statusPill(r.status, en) + '</div>' +
            '<div style="font-size:0.8rem;">' + AW.esc(r.records + ' • ' + (en ? r.reason_en : r.reason_ar)) + '</div>' +
            '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Expected: ' + money(r.expected, en) + ' • Actual: ' + money(r.actual, en) + ' • Diff: ' + money(r.diff, en)) : ('المتوقع: ' + money(r.expected, en) + ' • الفعلي: ' + money(r.actual, en) + ' • الفرق: ' + money(r.diff, en))) + '</div>' +
            (r.status !== 'resolved'
              ? ('<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" disabled aria-disabled="true">' + AW.esc(en ? 'Write Off the Difference' : 'شطب الفرق') + '</button>' +
                  '<div class="sls-item-meta" style="margin-top:0.35rem;">' + AW.esc(en
                    ? 'This card is a prototype row, not a case in the database. Write off through the live cases card above; only the Super Admin may, and every write-off is recorded with who, how much and when.'
                    : 'هذه البطاقة صف نموذجي وليست حالة في قاعدة البيانات. الشطب يتم من بطاقة الحالات المباشرة أعلاه؛ وهو متاح لمدير النظام الأعلى فقط، وكل شطب يُسجَّل بمن شطبه وبالمبلغ وبالتاريخ.') + '</div>')
              : '') +
          '</div>';
        }).join('') +
      '</div></section>';

    renderLiveReconciliation(document.getElementById('adm-recon-live'), AW, SH, en, canWriteOff);

    root.querySelectorAll('[data-writeoff]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-writeoff');
        if (!id) return;
        b.disabled = true;
        AW.apiFetch('/api/admin/profits/reconciliation/' + encodeURIComponent(id) + '/write-off', { method: 'POST', body: JSON.stringify({}) })
          .then(function () {
            AW.showToast(en ? 'Difference written off and recorded' : 'تم شطب الفرق وتسجيله');
            return D.syncFromBackend();
          })
          .then(function () { renderReconciliation(); })
          .catch(function (err) {
            b.disabled = false;
            AW.showToast((en ? 'Not written off: ' : 'لم يُشطب: ') + (err && err.message ? err.message : ''));
          });
      });
    });
  }

  function renderReports() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState(), sum = D.computeSummary('monthly');

    root.innerHTML =
      hdr('مركز التقارير والتحليلات المالية', 'Financial Reports & Analytics',
        'تقارير يومية وأسبوعية وشهرية وربع ونصف سنوية وسنوية ومخصصة مع تصدير CSV ونسخة الطباعة PDF.',
        'Daily, weekly, monthly, quarterly, half-yearly, yearly & custom reports with CSV and Print/PDF export.') +
      '<section class="sls-card">' +
        '<div class="adm-usr-3col" style="margin-bottom:0.85rem;">' +
          '<select id="prf-rep-range" class="adm-usr-select"><option value="daily">' + AW.esc(en ? 'Daily' : 'يومي') + '</option><option value="weekly">' + AW.esc(en ? 'Weekly' : 'أسبوعي') + '</option><option value="monthly" selected>' + AW.esc(en ? 'Monthly' : 'شهري') + '</option><option value="quarterly">' + AW.esc(en ? 'Quarterly' : 'ربع سنوي') + '</option><option value="half">' + AW.esc(en ? 'Half-Yearly' : 'نصف سنوي') + '</option><option value="yearly">' + AW.esc(en ? 'Yearly' : 'سنوي') + '</option></select>' +
          '<select id="prf-rep-type" class="adm-usr-select"><option value="pl">' + AW.esc(en ? 'Profit & Loss Summary' : 'ملخص الأرباح والخسائر') + '</option><option value="comm">' + AW.esc(en ? 'Commissions & Compensation' : 'العمولات والرواتب') + '</option></select>' +
          '<div class="adm-acc-row-actions">' +
            '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="prf-rep-csv">' + AW.esc(en ? 'Export CSV / Excel' : 'تصدير ملف بيانات') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="prf-rep-pdf">' + AW.esc(en ? 'Print / PDF' : 'نسخة الطباعة') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="adm-usr-feed-item"><strong>' + AW.esc(en ? 'Executive Report Snapshot' : 'ملخص التقرير التنفيذي الجاهز') + '</strong>' +
          '<p class="sls-card-desc" style="margin:0.35rem 0 0;">' + AW.esc(en ? ('Net Profit: ' + SH.formatMoney(sum.netProfit, en) + ' • Collected: ' + SH.formatMoney(sum.collected, en) + ' • Liquidity: ' + SH.formatMoney(sum.cashLiquidity, en)) : ('صافي الربح: ' + SH.formatMoney(sum.netProfit, en) + ' • المحصل: ' + SH.formatMoney(sum.collected, en) + ' • السيولة: ' + SH.formatMoney(sum.cashLiquidity, en))) + '</p>' +
        '</div>' +
      '</section>';

    document.getElementById('prf-rep-csv').addEventListener('click', function () {
      SH.downloadCsv('miqat-profits-report.csv', [['Contract', 'Customer', 'Signed', 'Collected', 'MiqatComm', 'SalesComm']].concat(
        st.contracts.map(function (c) { return [c.id, en ? c.customer_en : c.customer_ar, c.signed_value, c.collected_amount, c.miqat_commission, c.sales_commission]; })
      ));
      AW.showToast(en ? 'Financial CSV exported.' : 'تم تصدير التقرير المالي.');
    });
    document.getElementById('prf-rep-pdf').addEventListener('click', function () { window.print(); });
  }

  // The audit trail is audit_log, read through the route that already serves it.
  // Nothing on this page invents an audit row.
  var liveAudit = { loaded: false, loading: false, rows: [], total: 0, error: null };
  function loadAudit(then) {
    if (liveAudit.loading) return;
    liveAudit.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/profits/audit', { method: 'GET' }).then(function (r) {
      liveAudit.rows = (r && r.rows) || [];
      liveAudit.total = (r && typeof r.total === 'number') ? r.total : liveAudit.rows.length;
      liveAudit.error = null;
    }).catch(function () {
      liveAudit.rows = [];
      liveAudit.total = 0;
      liveAudit.error = 'READ_FAILED';
    }).then(function () {
      liveAudit.loaded = true;
      liveAudit.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderGovernance() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData;
    var en = AW.isEn(), st = D.getState();
    if (!liveAudit.loaded && !liveAudit.loading) loadAudit(function () { renderGovernance(); });

    root.innerHTML =
      hdr('الحوكمة وسجل التدقيق المالي', 'Financial Governance & Audit Trail',
        'تسجيل القيمة السابقة والجديدة والفاعل والسبب لكل تغيير مالي، مع فصل صلاحيات العرض والإنشاء والمراجعة والاعتماد والتصدير.',
        'Tracks previous/new values, actor, and reason per change; enforces separation of duties under Super Admin.') +
      '<section class="sls-card"><div style="display:flex;flex-direction:column;gap:0.65rem;">' +
        (!liveAudit.loaded
          ? '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the audit log…' : 'جارٍ قراءة سجل التدقيق…') + '</p>'
          : (liveAudit.error
            ? '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'The audit log could not be read. Reload to try again.' : 'تعذّرت قراءة سجل التدقيق. أعد تحميل الصفحة.') + '</p>'
            : (!liveAudit.rows.length
              ? '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No money movement has been recorded in the audit log yet.' : 'مفيش حركة مالية مسجلة في سجل التدقيق لحد الآن.') + '</p>'
              : liveAudit.rows.map(function (a) {
                  return '<div class="adm-usr-feed-item">' +
                    '<div class="adm-usr-kpi-top"><strong>' + AW.esc((en ? a.actor_en : a.actor) || (en ? 'Unknown actor' : 'منفذ غير معروف')) + '</strong><span class="status-pill status-pill-slate">' + AW.esc(a.entity || '') + '</span></div>' +
                    '<div style="font-size:0.84rem;font-weight:700;">' + AW.esc(en ? a.action_en : a.action_ar) + '</div>' +
                    '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc([a.entity_id, a.reason].filter(Boolean).join(' • ') + ' • ' + AW.formatDateTime(a.at)) + '</div>' +
                  '</div>';
                }).join('')))) +
      '</div></section>';
  }

  function renderSettings() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('الإعدادات المالية وسلامة البيانات', 'Financial Settings & Data Integrity',
        'إدارة الحسابات المالية المتعددة والعملات وتفضيلات الاحتساب؛ التكاملات البنكية والمحاسبية الخارجية مخططة مستقبلاً وليست مفعلة حالياً.',
        'Multi-account balances, currencies, and calculation policies. External bank/accounting integrations are planned/simulated only.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        st.financialAccounts.map(function (fa) {
          return '<div class="adm-usr-dir-card"><strong>' + AW.esc(en ? fa.name_en : fa.name_ar) + '</strong><div style="font-size:1.05rem;font-weight:800;">' + AW.esc(SH.formatMoney(fa.balance, en)) + '</div><div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? fa.currency : 'جنيه مصري') + '</div></div>';
        }).join('') +
      '</div></section>';
  }

  function renderCompare() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, SH = window.AdminProfitsShell;
    var en = AW.isEn();
    var catalog = {
      '2026-11': { ar: 'نوفمبر ٢٠٢٦', en: 'Nov 2026', rev: 310000, exp: 48500, prof: 86000, cash: 960000, comm: 31200 },
      '2026-10': { ar: 'أكتوبر ٢٠٢٦', en: 'Oct 2026', rev: 260000, exp: 46500, prof: 71000, cash: 890000, comm: 26400 },
      '2026-09': { ar: 'سبتمبر ٢٠٢٦', en: 'Sep 2026', rev: 225000, exp: 44000, prof: 59000, cash: 810000, comm: 22100 },
      '2026-08': { ar: 'أغسطس ٢٠٢٦', en: 'Aug 2026', rev: 190000, exp: 42000, prof: 48000, cash: 745000, comm: 18500 },
      'Q4-2026': { ar: 'الربع الرابع ٢٠٢٦', en: 'Q4 2026', rev: 570000, exp: 95000, prof: 157000, cash: 960000, comm: 57600 },
      'Q3-2026': { ar: 'الربع الثالث ٢٠٢٦', en: 'Q3 2026', rev: 415000, exp: 86000, prof: 107000, cash: 810000, comm: 40600 }
    };
    var baseProf = (catalog[comparePeriods[comparePeriods.length - 1]] || catalog['2026-08']).prof;

    root.innerHTML =
      hdr('مقارنة الفترات المالية (باختيار المستخدم)', 'User-Controlled Period Comparison',
        'اختر حتى أربع فترات مالية لمقارنة صافي الربح والإيرادات والمصروفات والسيولة والعمولات في وقت واحد.',
        'Select up to 4 periods to compare Net Profit, Revenue, Expenses, Cash Flow, and Commissions.',
        '<a href="admin-profits-dashboard.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة الأرباح') + '</a>') +
      '<section class="sls-card">' +
        '<div class="adm-usr-2col" style="margin-bottom:0.85rem;">' +
          comparePeriods.map(function (selKey, idx) {
            return '<div><label class="adm-usr-kpi-label" for="cmp-slot-' + idx + '">' + AW.esc(en ? ('Period ' + (idx + 1)) : ('الفترة ' + AW.formatNumber(idx + 1))) + '</label>' +
              '<select id="cmp-slot-' + idx + '" class="adm-usr-select cmp-slot" data-slot="' + idx + '" style="width:100%;margin-top:0.25rem;">' +
                Object.keys(catalog).map(function (k) {
                  return '<option value="' + k + '"' + (selKey === k ? ' selected' : '') + '>' + AW.esc(en ? catalog[k].en : catalog[k].ar) + '</option>';
                }).join('') +
              '</select></div>';
          }).join('') +
        '</div>' +
        '<div class="adm-usr-2col">' +
          comparePeriods.map(function (k, idx) {
            var p = catalog[k] || catalog['2026-11'];
            var diffAbs = p.prof - baseProf;
            var diffPct = baseProf > 0 ? Math.round((diffAbs / baseProf) * 100) : 0;
            return '<div class="adm-usr-dir-card">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? p.en : p.ar) + '</strong><span class="status-pill ' + (idx === 0 ? 'status-pill-navy' : 'status-pill-slate') + '">' + AW.esc(baseProf > 0 ? ((diffAbs >= 0 ? '+' : '') + AW.formatNumber(diffPct) + '%') : '—') + '</span></div>' +
              '<div style="font-size:1.2rem;font-weight:800;">' + AW.esc(SH.formatMoney(p.prof, en)) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Revenue: ' + SH.formatMoney(p.rev, en) + ' • Expenses: ' + SH.formatMoney(p.exp, en)) : ('الإيرادات: ' + SH.formatMoney(p.rev, en) + ' • المصروفات: ' + SH.formatMoney(p.exp, en))) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Cash: ' + SH.formatMoney(p.cash, en) + ' • Commissions: ' + SH.formatMoney(p.comm, en)) : ('السيولة: ' + SH.formatMoney(p.cash, en) + ' • العمولات: ' + SH.formatMoney(p.comm, en))) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';

    root.querySelectorAll('.cmp-slot').forEach(function (sel) {
      sel.addEventListener('change', function () {
        comparePeriods[Number(sel.getAttribute('data-slot'))] = sel.value;
        renderCompare();
      });
    });
  }

  function renderRecord() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState(), qs = new URLSearchParams(window.location.search);
    var recId = qs.get('id') || st.contracts[0].id;
    var c = st.contracts.find(function (x) { return x.id === recId || x.booking_id === recId; }) || st.contracts[0];
    var com = st.commissions.find(function (x) { return x.contract_id === c.id; });
    var elig = com ? D.isCommissionPayoutEligible(com) : false;

    root.innerHTML =
      hdr('الرحلة المالية الكاملة للحجز والعقد', 'Booking & Contract Financial Journey',
        'تتبع مراحل التحصيل، استلام عمولة ميقات، التحويل للشركة، إسناد الموظفين، وشروط استحقاق عمولة المبيعات الثلاثة.',
        'End-to-end financial milestones: collection, Miqat commission receipt, company transfer, employee attribution, and 3-condition payout eligibility.',
        '<a href="admin-profits-dashboard.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة الأرباح') + '</a>') +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc((en ? c.customer_en : c.customer_ar) + ' — ' + (en ? c.program_en : c.program_ar)) + '</h2>' +
        '<div class="adm-usr-3col" style="margin-bottom:0.9rem;">' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Partner Company & Offer' : 'الشركة الشريكة والعرض') + '</span><strong>' + AW.esc((en ? c.company_en : c.company_ar) + ' • ' + (en ? c.offer_en : c.offer_ar)) + '</strong></div>' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Responsible & Closing Employee' : 'موظف المبيعات المسؤول والإغلاق') + '</span><strong>' + AW.esc(en ? c.employee_en : c.employee_ar) + '</strong></div>' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Booking Execution Status' : 'حالة تنفيذ الحجز') + '</span><div>' + SH.statusPill(c.execution_status, en) + '</div></div>' +
        '</div>' +
        '<div class="adm-usr-3col">' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Paid / Remaining' : 'المدفوع من العميل / المتبقي') + '</span><strong>' + AW.esc(SH.formatMoney(c.collected_amount, en) + ' / ' + SH.formatMoney(c.signed_value - c.collected_amount, en)) + '</strong></div>' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Miqat Commission' : 'عمولة ميقات') + '</span><strong>' + AW.esc(SH.formatMoney(c.miqat_commission, en)) + '</strong><div>' + SH.statusPill(c.miqat_commission_received ? 'verified' : 'pending', en) + '</div></div>' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Transferred to Company' : 'المحول للشركة') + '</span><strong>' + AW.esc(SH.formatMoney(c.company_transferred, en) + ' / ' + SH.formatMoney(c.company_dues, en)) + '</strong></div>' +
        '</div>' +
      '</section>' +
      (com ? (
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Sales Commission 3-Condition Payout Eligibility' : 'شروط استحقاق صرف عمولة المبيعات الثلاثة') + '</h2>' +
          '<div class="adm-usr-3col">' +
            '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? '1. Booking Completed' : '١. اكتمال الحجز فعلياً') + '</strong>' + SH.statusPill(com.booking_completed ? 'verified' : 'pending', en) + '</div></div>' +
            '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? '2. Miqat Commission Received' : '٢. استلام عمولة ميقات فعلياً') + '</strong>' + SH.statusPill(com.miqat_commission_received ? 'verified' : 'pending', en) + '</div></div>' +
            '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? '3. Balance Transferred to Company' : '٣. تحويل المتبقي للشركة') + '</strong>' + SH.statusPill(com.company_balance_transferred ? 'verified' : 'not_eligible', en) + '</div></div>' +
          '</div>' +
          '<div style="margin-top:0.85rem;">' + SH.statusPill(elig ? 'payout_eligible' : 'not_eligible', en) + ' <strong>' + AW.esc(SH.formatMoney(com.sales_comm, en)) + '</strong></div>' +
        '</section>'
      ) : '');
  }

  function renderApproval() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    var queue = [];
    st.settlements.filter(function (s) { return s.status === 'awaiting_approval'; }).forEach(function (s) {
      queue.push({ kind: 'settlement', id: s.id, title: (en ? s.company_en : s.company_ar) + ' — ' + SH.formatMoney(s.transferred_amount, en), href: 'admin-profits-settlements.html' });
    });
    st.expenses.filter(function (e) { return e.status === 'pending'; }).forEach(function (e) {
      queue.push({ kind: 'expense', id: e.id, title: (en ? e.category_en : e.category_ar) + ' — ' + SH.formatMoney(e.amount, en), href: 'admin-profits-expenses.html' });
    });
    st.refunds.filter(function (r) { return r.status === 'pending'; }).forEach(function (r) {
      queue.push({ kind: 'refund', id: r.id, title: (en ? r.customer_en : r.customer_ar) + ' — ' + SH.formatMoney(r.requested_amount, en), href: 'admin-profits-refunds.html' });
    });
    st.payouts.filter(function (p) { return p.status === 'awaiting_approval'; }).forEach(function (p) {
      queue.push({ kind: 'payout', id: p.id, title: (en ? p.employee_en : p.employee_ar) + ' — ' + SH.formatMoney(p.amount, en), href: 'admin-profits-payouts.html' });
    });

    root.innerHTML =
      hdr('مركز المراجعة والاعتماد المالي (المشرف العام)', 'Financial Approval & Review Center',
        'تجميع كافة التسويات والمصروفات والمرتجعات وأوامر الصرف المعلقة لاعتماد المشرف العام.',
        'Consolidated Super Admin approval queue for settlements, expenses, refunds, and payouts.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        (queue.length ? queue.map(function (q) {
          return '<div class="adm-usr-dir-card"><strong>' + AW.esc(q.title) + '</strong><a href="' + q.href + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Review & Decide' : 'مراجعة واتخاذ القرار') + '</a></div>';
        }).join('') : '<div class="adm-usr-feed-item">' + AW.esc(en ? 'No pending financial approvals.' : 'لا توجد اعتمادات مالية معلقة حالياً.') + '</div>') +
      '</div></section>';
  }

  function dispatch() {
    if (route === 'admin-profits-reconciliation.html') renderReconciliation();
    else if (route === 'admin-profits-reports.html') renderReports();
    else if (route === 'admin-profits-governance.html') renderGovernance();
    else if (route === 'admin-profits-settings.html') renderSettings();
    else if (route === 'admin-profits-compare.html') renderCompare();
    else if (route === 'admin-profits-record.html') renderRecord();
    else if (route === 'admin-profits-approval.html') renderApproval();
  }

  window.AdminProfitsShell.mountPage(route, dispatch);
})();
