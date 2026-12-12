/* ==========================================================================
   Miqat Admin Workspace — Page 7: Compact Financial Analytics Dashboard
   Implements: 15-Dimension Global Filters, Saved Filters, Personalization,
   and Compact Components A, B, C, D (True Cumulative Waterfall), E (Compact Table).
   ========================================================================== */
(function () {
  'use strict';

  var FLT_KEY = 'miqat_adm_pay_active_flt_v1';
  var DEFAULT_FILTERS = {
    period: 'all', specific_day: '', date_from: '', date_to: '',
    company_id: 'all', employee_id: 'all', department: 'all',
    customer: 'all', booking_id: 'all', contract_id: 'all', program: 'all',
    method: 'all', type: 'all', direction: 'all', currency: 'all',
    status: 'all', verification: 'all', approval: 'all'
  };
  var filters = Object.assign({}, DEFAULT_FILTERS);
  try {
    var saved = sessionStorage.getItem(FLT_KEY);
    if (saved) filters = Object.assign({}, DEFAULT_FILTERS, JSON.parse(saved));
  } catch (_) {}

  var advOpen = false;
  var compAMode = 'rev_cost';
  var selectedPeriodIdx = 3;
  var costSort = 'amount_desc';
  var kpiAnimatedOnce = false;

  function persistFilters() {
    try { sessionStorage.setItem(FLT_KEY, JSON.stringify(filters)); } catch (_) {}
  }

  function animateValue(el, target, suffix) {
    var AW = window.AdminWorkspace;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || kpiAnimatedOnce || isNaN(target)) {
      el.textContent = AW.formatNumber(target) + suffix;
      return;
    }
    var duration = 380, t0 = performance.now();
    function step(now) {
      var p = Math.min((now - t0) / duration, 1);
      el.textContent = AW.formatNumber(Math.round(target * (1 - Math.pow(1 - p, 3)))) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function semanticBadge(dir, text, favorable, en) {
    var arrow = dir === 'up' ? '▲' : '▼';
    var cls = favorable ? 'status-pill-navy' : 'status-pill-amber';
    var hint = favorable ? (en ? 'Favorable' : 'إيجابي') : (en ? 'Watch' : 'يتطلب متابعة');
    return '<span class="status-pill ' + cls + '" title="' + window.AdminWorkspace.esc(hint) + '">' + arrow + ' ' + window.AdminWorkspace.esc(text) + '</span>';
  }

  function render() {
    var root = document.getElementById('pay-page-root');
    if (!root || !window.AdminWorkspace || !window.AdminPaymentsData || !window.AdminPaymentsShell) return;
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState(), dash = D.computeDashboard(filters);
    var prefs = D.getDashboardPrefs();
    var activeLayout = (prefs.layouts || []).find(function (l) { return l.name === prefs.activeLayout; }) || { name: prefs.activeLayout, hiddenKpis: [], hiddenComponents: [] };
    var savedFilterList = D.getSavedFilters();
    var curSuf = en ? ' EGP' : ' ج.م';

    var activeChips = [];
    Object.keys(filters).forEach(function (k) {
      if (filters[k] && filters[k] !== 'all') activeChips.push({ k: k, v: filters[k] });
    });

    var periodOpts = [
      { k: 'all', ar: 'كل السجلات', en: 'All Records' },
      { k: 'today', ar: 'اليوم', en: 'Today' },
      { k: 'yesterday', ar: 'أمس', en: 'Yesterday' },
      { k: 'week', ar: 'أسبوع', en: 'Week' },
      { k: 'month', ar: 'شهر', en: 'Month' },
      { k: 'quarter', ar: 'ربع سنوي', en: 'Quarter' },
      { k: 'half_year', ar: 'نصف سنوي', en: 'Half-Year' },
      { k: 'year', ar: 'سنة', en: 'Year' },
      { k: 'specific_day', ar: 'يوم محدد', en: 'Specific Day' },
      { k: 'custom', ar: 'نطاق مخصص', en: 'Custom Range' }
    ];

    var kpis = [
      { id: 'incoming', label: en ? 'Total Incoming' : 'إجمالي المتحصلات', num: dash.incoming, suf: curSuf, pct: 100, sub: en ? 'Verified collections in the period' : 'المتحصلات الموثقة في الفترة', dir: 'up', fav: true, delta: '', href: 'admin-payments-ledger.html', tip: en ? 'Sum of the customer payments the payments table holds for this period.' : 'مجموع مدفوعات العملاء المسجلة في جدول المدفوعات لهذه الفترة.' },
      { id: 'outgoing', label: en ? 'Transfers & Refunds' : 'التحويلات والمرتجعات', num: dash.outgoing, suf: curSuf, pct: dash.incoming > 0 ? Math.min(100, Math.round((dash.outgoing / dash.incoming) * 100)) : 0, sub: en ? 'Company wires + refunds' : 'تحويلات الشركات + المرتجعات', dir: 'down', fav: true, delta: '', href: 'admin-payments-companies.html', tip: en ? 'Sum of the company settlements and refunds in the period.' : 'مجموع تسويات الشركات والمرتجعات في الفترة.' },
      { id: 'profit', label: en ? 'Operating Profit' : 'الربح التشغيلي', num: dash.opProfit, suf: curSuf, pct: 100, sub: en ? ('Op Margin ' + dash.opMargin + '%') : ('هامش التشغيل ' + AW.formatNumber(dash.opMargin) + '٪'), dir: dash.opProfit >= 0 ? 'up' : 'down', fav: dash.opProfit >= 0, delta: '', href: 'admin-payments-compare.html', tip: en ? 'Incoming minus outgoing minus approved expenses and gateway fees.' : 'المتحصلات ناقص الصادر ناقص المصروفات المعتمدة ورسوم البوابة.' },
      { id: 'expenses_pending', label: en ? 'Expenses Awaiting Approval' : 'مصروفات بانتظار الاعتماد', num: dash.expensesPending, suf: '', pct: 100, sub: SH.formatMoney(dash.expensesPendingAmount, en), dir: 'up', fav: dash.expensesPending === 0, delta: '', href: 'admin-profits-expenses.html', tip: en ? 'Counted from the expense rows still in pending approval; the amount is their total.' : 'معدود من صفوف المصروفات التي ما زالت بانتظار الاعتماد، والمبلغ هو مجموعها.' }
    ].filter(function (k) { return (activeLayout.hiddenKpis || []).indexOf(k.id) < 0; });

    // Component A data (4 periods)
    // The four months end at the current one, and every bar is the sum of the
    // dated rows that fall in that month. A month with no rows shows an empty
    // bar instead of a share of a total spread over the months by hand.
    var monthNamesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var periods = [];
    for (var mi = 3; mi >= 0; mi--) {
      var d0 = new Date();
      d0.setDate(1);
      d0.setMonth(d0.getMonth() - mi);
      var my = d0.getFullYear();
      var mm = d0.getMonth();
      var prefix = my + '-' + ('0' + (mm + 1)).slice(-2);
      var revM = 0, outM = 0, costM = 0;
      dash.txns.forEach(function (t) {
        if (!t.date || String(t.date).slice(0, 7) !== prefix) return;
        if (t.direction === 'incoming') revM += t.amount_egp;
        else outM += t.amount_egp;
      });
      (st.expenses || []).forEach(function (x) {
        if (x.status !== 'approved' && x.status !== 'paid') return;
        if (!x.date || String(x.date).slice(0, 7) !== prefix) return;
        costM += x.amount_egp;
      });
      periods.push({
        ar: monthNamesAr[mm], en: monthNamesEn[mm],
        rev: revM, cost: costM + outM, prof: revM - outM - costM,
        grossMargin: revM > 0 ? Math.round(((revM - outM) / revM) * 100) : 0,
        opMargin: revM > 0 ? Math.round(((revM - outM - costM) / revM) * 100) : 0
      });
    }
    var selP = periods[selectedPeriodIdx] || periods[periods.length - 1];
    var aMax = Math.max.apply(null, periods.map(function (p) { return Math.max(p.rev, p.cost, 1); }));
    // A change figure is only printed when the month before the selected one
    // actually holds rows. Against an empty month there is no percentage to
    // report, so the badge is left out rather than filled with a number.
    var prevP = selectedPeriodIdx > 0 ? periods[selectedPeriodIdx - 1] : null;
    var prevHasRows = Boolean(prevP && (prevP.rev !== 0 || prevP.cost !== 0));
    function pctBadge(cur, prev) {
      if (!prevHasRows || !prev || prev === 0) return '';
      var pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
      var txt = en ? ((pct > 0 ? '+' : '') + pct + '%') : ((pct > 0 ? '+' : '') + AW.formatNumber(pct) + '٪');
      return semanticBadge(pct >= 0 ? 'up' : 'down', txt, pct >= 0, en);
    }
    function ppBadge(cur, prev) {
      if (!prevHasRows) return '';
      var pp = Math.round((cur - prev) * 10) / 10;
      var txt = en ? ((pp > 0 ? '+' : '') + pp + ' pp') : ((pp > 0 ? '+' : '') + AW.formatNumber(pp) + ' نقطة');
      return semanticBadge(pp >= 0 ? 'up' : 'down', txt, pp >= 0, en);
    }


    // Component B Dual-Line Margin points, from the same monthly rows.
    var mSeries = periods.map(function (p) { return { ar: p.ar, en: p.en, op: p.opMargin, gr: p.grossMargin }; });
    function mY(pctVal) { return 84 - Math.round((Math.min(100, Math.max(0, pctVal)) / 100) * 68); }

    // Component C Donut
    var revMethods = ['bank_transfer', 'instapay', 'cash', 'ewallet'];
    var revMeta = {
      bank_transfer: { ar: 'تحويل بنكي', en: 'Bank Transfer', color: 'var(--color-primary)', chg: '+١٥٪', dir: 'up', fav: true },
      instapay: { ar: 'إنستا باي', en: 'InstaPay', color: 'var(--color-accent)', chg: '+١١٪', dir: 'up', fav: true },
      cash: { ar: 'نقدي (الخزينة)', en: 'Cash Vault', color: 'var(--color-warning)', chg: '-٤٪', dir: 'down', fav: false },
      ewallet: { ar: 'محافظ إلكترونية', en: 'E-Wallets', color: 'var(--color-secondary-blue)', chg: '+٦٪', dir: 'up', fav: true }
    };
    var revSlices = revMethods.map(function (m) {
      var amt = dash.txns.filter(function (t) { return t.direction === 'incoming' && t.method === m; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
      var prevAmt = 0;
      var prevPrefix = (function () { var d0 = new Date(); d0.setDate(1); d0.setMonth(d0.getMonth() - 2); return d0.getFullYear() + '-' + ('0' + (d0.getMonth() + 1)).slice(-2); })();
      dash.txns.forEach(function (t) { if (t.direction === 'incoming' && t.method === m && t.date && String(t.date).slice(0, 7) === prevPrefix) prevAmt += t.amount_egp; });
      var chgVal = prevAmt > 0 ? Math.round(((amt - prevAmt) / prevAmt) * 100) : null;
      return { key: m, label: en ? revMeta[m].en : revMeta[m].ar, val: amt, color: revMeta[m].color, chg: chgVal === null ? null : AW.formatNumber(Math.abs(chgVal)) + '٪', dir: chgVal !== null && chgVal < 0 ? 'down' : 'up', fav: !(chgVal !== null && chgVal < 0) };
    });
    var revTotal = revSlices.reduce(function (s, x) { return s + x.val; }, 0) || 1;
    var rDon = 52, circ = 2 * Math.PI * rDon, off = 0;
    var donSegs = revSlices.map(function (s) {
      var pct = Math.round((s.val / revTotal) * 100);
      var len = (s.val / revTotal) * circ;
      var out = Object.assign({}, s, { pct: pct, len: len, offset: off });
      off += len;
      return out;
    });

    // Component D: the profit movement between the previous month and the
    // current one, built from the same monthly buckets as the trend card. It
    // used to be three invented fractions of the totals (opProfit * 0.78 and
    // so on), which drew a shape that no row in the database supported.
    var wfPrev = periods[periods.length - 2] || { prof: 0, rev: 0, cost: 0 };
    var wfCur = periods[periods.length - 1] || { prof: 0, rev: 0, cost: 0 };
    var wfStart = Math.round(wfPrev.prof);
    var wfPos = Math.round(wfCur.rev - wfPrev.rev);
    var wfNeg = -Math.round(wfCur.cost - wfPrev.cost);
    var wfEnd = wfStart + wfPos + wfNeg;
    var wfBars = [
      { ar: 'ربح الشهر السابق', en: 'Prev month profit', from: 0, to: wfStart, val: wfStart, kind: 'base' },
      { ar: 'تغير التحصيل', en: 'Collections change', from: wfStart, to: wfStart + wfPos, val: wfPos, kind: wfPos >= 0 ? 'pos' : 'neg' },
      { ar: 'تغير التكاليف والصادر', en: 'Costs change', from: wfStart + wfPos, to: wfEnd, val: wfNeg, kind: wfNeg >= 0 ? 'pos' : 'neg' },
      { ar: 'ربح الشهر الحالي', en: 'This month profit', from: 0, to: wfEnd, val: wfEnd, kind: 'base' }
    ];
    var wfPeak = Math.max.apply(null, wfBars.map(function (b) { return Math.max(Math.abs(b.from), Math.abs(b.to), 1); }));
    function wfY(v) { return 112 - Math.round((Math.max(0, v) / wfPeak) * 86); }

    // Component E: Costs by Account
    var accRows = dash.accountsBreakdown.slice().sort(function (a, b) {
      if (costSort === 'amount_asc') return a.filtered_costs - b.filtered_costs;
      if (costSort === 'name') return (en ? a.name_en : a.name_ar).localeCompare(en ? b.name_en : b.name_ar);
      return b.filtered_costs - a.filtered_costs;
    });
    var costChgPct = dash.prevCosts > 0 ? Math.round(((dash.totalCosts - dash.prevCosts) / dash.prevCosts) * 100) : 0;

    var hiddenComps = activeLayout.hiddenComponents || [];
    // The advanced filters list the employees and customers that actually
    // appear on the filtered movements, not a prototype name list. A movement
    // with no employee attributed to it simply does not offer that name.
    var empOptions = (function () {
      var seen = {}, ids = [];
      dash.txns.forEach(function (t) {
        if (!t.employee_id || seen[t.employee_id]) return;
        seen[t.employee_id] = 1; ids.push(t.employee_id);
      });
      return ids.map(function (id) {
        var row = dash.txns.filter(function (t) { return t.employee_id === id; })[0];
        var label = row ? (en ? (row.employee_en || row.employee_ar) : row.employee_ar) : id;
        return '<option value="' + AW.esc(id) + '"' + (filters.employee_id === id ? ' selected' : '') + '>' + AW.esc(label || id) + '</option>';
      }).join('');
    })();
    var custOptions = (function () {
      var seen = {}, names = [];
      dash.txns.forEach(function (t) {
        var n = en ? (t.customer_en || t.customer_ar) : t.customer_ar;
        if (!n || n === '\u2014' || seen[n]) return;
        seen[n] = 1; names.push(n);
      });
      return names.map(function (n) {
        return '<option value="' + AW.esc(n) + '"' + (filters.customer === n ? ' selected' : '') + '>' + AW.esc(n) + '</option>';
      }).join('');
    })();

    root.innerHTML =
      '<div class="sls-card adm-usr-header" style="padding:1rem 1.2rem;margin-bottom:0.9rem;">' +
        '<div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Payment Records & Backup — Financial Analytics' : 'سجلات الدفع والنسخ الاحتياطي — لوحة التحليلات المالية') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Compact executive analytics connected to the unified ledger, 15-dimension filters, and user-controlled comparison.' : 'لوحة تحليلات مالية مترابطة مع الدفتر المركزي، ١٥ بُعداً للتصفية، ومقارنة فترات يختارها المستخدم.') + '</p>' +
          '<div class="adm-usr-header-meta">' +
            '<span class="status-pill status-pill-navy">' + AW.esc(en ? ('Layout: ' + activeLayout.name) : ('التخطيط: ' + activeLayout.name)) + '</span>' +
            '<span class="status-pill status-pill-slate">' + AW.esc(en ? ('Filtered Txns: ' + dash.txns.length) : ('الحركات المطابقة: ' + AW.formatNumber(dash.txns.length))) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-payments-compare.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Compare Periods' : 'مقارنة الفترات') + '</a>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="p7-pers-btn">' + AW.esc(en ? 'Personalize Dashboard' : 'تخصيص اللوحة') + '</button>' +
          '<a href="admin-payments-backup.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Backup Center' : 'النسخ الاحتياطي') + '</a>' +
        '</div>' +
      '</div>' +

      /* 15-Dimension Compact & Expandable Global Filter Bar */
      '<section class="sls-card" style="padding:0.95rem 1.1rem;margin-bottom:0.9rem;" aria-label="15-Dimension Global Filters">' +
        '<div class="adm-acc-row-actions" style="justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.65rem;">' +
          '<div class="adm-acc-row-actions">' +
            '<strong>' + AW.esc(en ? 'Global Filters' : 'محرك التصفية الشامل (١٥ بُعداً)') + '</strong>' +
            '<span class="status-pill status-pill-slate">' + AW.esc(en ? ('Active: ' + activeChips.length) : ('النشطة: ' + AW.formatNumber(activeChips.length))) + '</span>' +
            savedFilterList.map(function (sf) {
              return '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-apply-sf="' + sf.id + '">' + AW.esc(en ? sf.name_en : sf.name_ar) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="adm-acc-row-actions">' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="p7-adv-toggle">' + AW.esc(advOpen ? (en ? 'Hide Advanced (15)' : 'إخفاء الفلاتر المتقدمة') : (en ? 'More Filters (15)' : 'كافة الفلاتر (١٥)')) + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="p7-save-flt">' + AW.esc(en ? 'Save Filter' : 'حفظ التصفية') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="p7-f-rst">' + AW.esc(en ? 'Reset' : 'إعادة ضبط') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="adm-usr-3col" style="gap:0.6rem;">' +
          '<select id="gf7-period" class="adm-usr-select" data-gf="period" aria-label="Period">' + periodOpts.map(function (o) { return '<option value="' + o.k + '"' + (filters.period === o.k ? ' selected' : '') + '>' + AW.esc(en ? o.en : o.ar) + '</option>'; }).join('') + '</select>' +
          '<select id="gf7-comp" class="adm-usr-select" data-gf="company_id" aria-label="Company"><option value="all">' + AW.esc(en ? 'All Companies' : 'جميع الشركات') + '</option>' + st.companies.map(function (c) { return '<option value="' + c.id + '"' + (filters.company_id === c.id ? ' selected' : '') + '>' + AW.esc(en ? c.name_en : c.name_ar) + '</option>'; }).join('') + '</select>' +
          '<select id="gf7-mth" class="adm-usr-select" data-gf="method" aria-label="Method"><option value="all">' + AW.esc(en ? 'All Methods' : 'كل وسائل الدفع') + '</option>' + revMethods.map(function (m) { return '<option value="' + m + '"' + (filters.method === m ? ' selected' : '') + '>' + AW.esc(en ? revMeta[m].en : revMeta[m].ar) + '</option>'; }).join('') + '</select>' +
        '</div>' +
        '<div class="adm-pay-adv-filters' + (advOpen ? '' : ' is-collapsed') + '" id="p7-adv-panel">' +
          '<select class="adm-usr-select" data-gf="employee_id" aria-label="Employee"><option value="all">' + AW.esc(en ? 'All Employees' : 'كل الموظفين') + '</option>' + empOptions + '</select>' +
          '<select class="adm-usr-select" data-gf="department" aria-label="Department"><option value="all">' + AW.esc(en ? 'All Departments' : 'كل الإدارات') + '</option><option value="sales"' + (filters.department === 'sales' ? ' selected' : '') + '>' + AW.esc(en ? 'Sales' : 'المبيعات') + '</option><option value="accounts"' + (filters.department === 'accounts' ? ' selected' : '') + '>' + AW.esc(en ? 'Accounts' : 'الحسابات') + '</option></select>' +
          '<select class="adm-usr-select" data-gf="customer" aria-label="Customer"><option value="all">' + AW.esc(en ? 'All Customers' : 'كل العملاء') + '</option>' + custOptions + '</select>' +
          '<select class="adm-usr-select" data-gf="booking_id" aria-label="Booking"><option value="all">' + AW.esc(en ? 'All Bookings' : 'كل الحجوزات') + '</option><option value="BKG-901"' + (filters.booking_id === 'BKG-901' ? ' selected' : '') + '>BKG-901</option><option value="BKG-902"' + (filters.booking_id === 'BKG-902' ? ' selected' : '') + '>BKG-902</option><option value="BKG-903"' + (filters.booking_id === 'BKG-903' ? ' selected' : '') + '>BKG-903</option></select>' +
          '<select class="adm-usr-select" data-gf="contract_id" aria-label="Contract"><option value="all">' + AW.esc(en ? 'All Contracts' : 'كل العقود') + '</option><option value="CNT-501"' + (filters.contract_id === 'CNT-501' ? ' selected' : '') + '>CNT-501</option><option value="CNT-502"' + (filters.contract_id === 'CNT-502' ? ' selected' : '') + '>CNT-502</option><option value="CNT-503"' + (filters.contract_id === 'CNT-503' ? ' selected' : '') + '>CNT-503</option></select>' +
          '<select class="adm-usr-select" data-gf="program" aria-label="Program"><option value="all">' + AW.esc(en ? 'All Programs' : 'كل البرامج') + '</option><option value="عمرة النخبة ٥ نجوم"' + (filters.program === 'عمرة النخبة ٥ نجوم' ? ' selected' : '') + '>عمرة النخبة ٥ نجوم</option><option value="عمرة رجب العائلية"' + (filters.program === 'عمرة رجب العائلية' ? ' selected' : '') + '>عمرة رجب العائلية</option></select>' +
          '<select class="adm-usr-select" data-gf="type" aria-label="Tx Type"><option value="all">' + AW.esc(en ? 'All Types' : 'كل أنواع المعاملات') + '</option><option value="collection"' + (filters.type === 'collection' ? ' selected' : '') + '>' + AW.esc(en ? 'Collection' : 'تحصيل') + '</option><option value="company_transfer"' + (filters.type === 'company_transfer' ? ' selected' : '') + '>' + AW.esc(en ? 'Company Transfer' : 'تحويل شركة') + '</option><option value="refund"' + (filters.type === 'refund' ? ' selected' : '') + '>' + AW.esc(en ? 'Refund' : 'استرداد') + '</option></select>' +
          '<select class="adm-usr-select" data-gf="direction" aria-label="Direction"><option value="all">' + AW.esc(en ? 'All Directions' : 'كل الاتجاهات') + '</option><option value="incoming"' + (filters.direction === 'incoming' ? ' selected' : '') + '>' + AW.esc(en ? 'Incoming' : 'وارد') + '</option><option value="outgoing"' + (filters.direction === 'outgoing' ? ' selected' : '') + '>' + AW.esc(en ? 'Outgoing' : 'صادر') + '</option></select>' +
          '<select class="adm-usr-select" data-gf="currency" aria-label="Currency"><option value="all">' + AW.esc(en ? 'All Currencies' : 'كل العملات') + '</option><option value="EGP"' + (filters.currency === 'EGP' ? ' selected' : '') + '>' + AW.esc(en ? 'EGP' : 'ج.م') + '</option><option value="SAR"' + (filters.currency === 'SAR' ? ' selected' : '') + '>' + AW.esc(en ? 'SAR' : 'ر.س') + '</option></select>' +
          '<select class="adm-usr-select" data-gf="status" aria-label="Status"><option value="all">' + AW.esc(en ? 'All Statuses' : 'كل الحالات') + '</option><option value="verified"' + (filters.status === 'verified' ? ' selected' : '') + '>' + AW.esc(en ? 'Verified' : 'موثق') + '</option><option value="unverified"' + (filters.status === 'unverified' ? ' selected' : '') + '>' + AW.esc(en ? 'Unverified' : 'غير موثق') + '</option><option value="completed"' + (filters.status === 'completed' ? ' selected' : '') + '>' + AW.esc(en ? 'Completed' : 'مكتمل') + '</option></select>' +
          '<select class="adm-usr-select" data-gf="verification" aria-label="Verification"><option value="all">' + AW.esc(en ? 'All Verification' : 'كل حالات التوثيق') + '</option><option value="verified"' + (filters.verification === 'verified' ? ' selected' : '') + '>' + AW.esc(en ? 'Verified' : 'موثق') + '</option><option value="unverified"' + (filters.verification === 'unverified' ? ' selected' : '') + '>' + AW.esc(en ? 'Unverified' : 'بانتظار التوثيق') + '</option></select>' +
          '<select class="adm-usr-select" data-gf="approval" aria-label="Approval"><option value="all">' + AW.esc(en ? 'All Approvals' : 'كل الاعتمادات') + '</option><option value="approved"' + (filters.approval === 'approved' ? ' selected' : '') + '>' + AW.esc(en ? 'Approved' : 'معتمد') + '</option><option value="pending"' + (filters.approval === 'pending' ? ' selected' : '') + '>' + AW.esc(en ? 'Pending' : 'معلق') + '</option></select>' +
          '<input type="date" class="adm-usr-select" data-gf="date_from" value="' + AW.esc(filters.date_from) + '" aria-label="From Date">' +
          '<input type="date" class="adm-usr-select" data-gf="date_to" value="' + AW.esc(filters.date_to) + '" aria-label="To Date">' +
        '</div>' +
        (activeChips.length ? '<div class="adm-acc-row-actions" style="flex-wrap:wrap;gap:0.4rem;margin-top:0.65rem;">' +
          activeChips.map(function (ch) { return '<span class="adm-pay-chip">' + AW.esc(ch.k + ': ' + ch.v) + '<button type="button" data-clr-chip="' + ch.k + '" aria-label="Remove">&#10005;</button></span>'; }).join('') +
        '</div>' : '') +
      '</section>' +

      /* KPI Strip */
      (kpis.length ? '<section class="sls-card" style="padding:0.95rem 1.1rem;margin-bottom:0.9rem;"><div class="adm-acc-kpi-grid">' +
        kpis.map(function (k, idx) {
          return '<button type="button" class="adm-acc-kpi-card" data-p7-href="' + k.href + '" data-tip-title="' + AW.esc(k.label) + '" data-tip-body="' + AW.esc(k.tip) + '">' +
            '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(k.label) + '</span>' + semanticBadge(k.dir, k.delta, k.fav, en) + '</div>' +
            '<div class="adm-acc-kpi-value" data-kpi-idx="' + idx + '" data-kpi-num="' + Math.round(k.num) + '" data-kpi-suf="' + AW.esc(k.suf) + '">' + AW.formatNumber(Math.round(k.num)) + AW.esc(k.suf) + '</div>' +
            '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + k.pct + '%"></div></div>' +
            '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-sub">' + AW.esc(k.sub) + '</span></div>' +
          '</button>';
        }).join('') +
      '</div></section>' : '') +

      /* Top Row: Component A + Component B (Compact) */
      '<div class="adm-pay-dash-top-grid">' +
        (hiddenComps.indexOf('A') < 0 ? '<section class="sls-card adm-pay-compact-card">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;">' +
            '<h2 class="sls-card-title">' + AW.esc(en ? 'Revenue & Costs / Profit Trend' : 'الإيرادات والتكاليف / اتجاه الأرباح') + '</h2>' +
            '<div class="adm-pay-seg"><button type="button" class="adm-pay-seg-btn' + (compAMode === 'rev_cost' ? ' is-active' : '') + '" data-ca-mode="rev_cost">' + AW.esc(en ? 'Revenue & Costs' : 'الإيرادات والتكاليف') + '</button><button type="button" class="adm-pay-seg-btn' + (compAMode === 'profit_trend' ? ' is-active' : '') + '" data-ca-mode="profit_trend">' + AW.esc(en ? 'Profit Trend' : 'اتجاه الأرباح') + '</button></div>' +
          '</div>' +
          '<div class="adm-pay-kpi-split" style="margin-bottom:0.25rem;">' +
            '<div><span class="sls-card-desc">' + AW.esc(en ? 'Collections' : 'المتحصلات') + '</span> <strong>' + AW.esc(SH.formatMoney(dash.incoming, en)) + '</strong> ' + pctBadge(selP.rev, prevP && prevP.rev) + '</div>' +
            '<div class="adm-pay-kpi-split-sep" aria-hidden="true"></div>' +
            '<div><span class="sls-card-desc">' + AW.esc(en ? 'Costs & Outgoing' : 'التكاليف والصادر') + '</span> <strong>' + AW.esc(SH.formatMoney(dash.outgoing + dash.totalCosts, en)) + '</strong></div>' +
          '</div>' +
          '<div class="adm-prf-legend-row"><span><i class="adm-acc-legend-dot" style="background:var(--color-primary);"></i>' + AW.esc(en ? 'Revenue' : 'الإيرادات') + '</span><span><i class="adm-acc-legend-dot" style="background:var(--color-accent);"></i>' + AW.esc(en ? 'Costs & Outgoing' : 'التكاليف والصادر') + '</span></div>' +
          (compAMode === 'rev_cost' ? (
            '<svg viewBox="0 0 460 142" style="width:100%;height:auto;display:block;" role="img" aria-label="Grouped Revenue and Costs">' +
              '<line x1="42" y1="22" x2="444" y2="22" stroke="var(--color-border-subtle)" stroke-dasharray="3 3"></line>' +
              '<line x1="42" y1="70" x2="444" y2="70" stroke="var(--color-border-subtle)" stroke-dasharray="3 3"></line>' +
              '<line x1="42" y1="118" x2="444" y2="118" stroke="var(--color-border)"></line>' +
              '<text x="38" y="26" text-anchor="end" font-size="9" fill="var(--color-text-muted)">' + AW.formatNumber(Math.round(aMax / 1000)) + (en ? 'k' : 'ألف') + '</text>' +
              '<text x="38" y="120" text-anchor="end" font-size="9" fill="var(--color-text-muted)">' + AW.formatNumber(0) + '</text>' +
              periods.map(function (p, i) {
                var cx = 96 + i * 94, hR = Math.max(8, Math.round((p.rev / aMax) * 94)), hC = Math.max(8, Math.round((p.cost / aMax) * 94));
                var act = i === selectedPeriodIdx ? '<rect x="' + (cx - 32) + '" y="14" width="64" height="108" rx="7" fill="var(--color-accent-subtle)"></rect>' : '';
                return '<g class="adm-acc-hover-target" data-sel-per="' + i + '">' + act +
                  '<rect class="adm-prf-bar" x="' + (cx - 19) + '" y="' + (118 - hR) + '" width="17" height="' + hR + '" rx="3" fill="var(--color-primary)" data-tip-title="' + AW.esc((en ? p.en : p.ar) + ' • ' + (en ? 'Revenue' : 'الإيرادات')) + '" data-tip-body="' + AW.esc(SH.formatMoney(p.rev, en)) + '"></rect>' +
                  '<rect class="adm-prf-bar" x="' + (cx + 2) + '" y="' + (118 - hC) + '" width="17" height="' + hC + '" rx="3" fill="var(--color-accent)" data-tip-title="' + AW.esc((en ? p.en : p.ar) + ' • ' + (en ? 'Costs' : 'التكاليف')) + '" data-tip-body="' + AW.esc(SH.formatMoney(p.cost, en)) + '"></rect>' +
                  '<text x="' + cx + '" y="134" text-anchor="middle" font-size="10" fill="var(--color-text-muted)">' + AW.esc(en ? p.en : p.ar) + '</text></g>';
              }).join('') +
            '</svg>'
          ) : (
            '<svg viewBox="0 0 460 142" style="width:100%;height:auto;display:block;" role="img" aria-label="Profit Trend">' +
              '<line x1="42" y1="118" x2="444" y2="118" stroke="var(--color-border)"></line>' +
              '<polyline fill="none" stroke="var(--color-accent)" stroke-width="2.8" points="' + periods.map(function (p, i) { return (84 + i * 104) + ',' + (114 - Math.round((Math.max(0, p.prof) / aMax) * 90)); }).join(' ') + '"></polyline>' +
              periods.map(function (p, i) {
                var x = 84 + i * 104, y = 114 - Math.round((Math.max(0, p.prof) / aMax) * 90);
                return '<g class="adm-acc-hover-target" data-sel-per="' + i + '" data-tip-title="' + AW.esc(en ? p.en : p.ar) + '" data-tip-body="' + AW.esc(SH.formatMoney(p.prof, en)) + '"><circle cx="' + x + '" cy="' + y + '" r="5" fill="var(--color-primary)" stroke="var(--color-surface)" stroke-width="1.8"></circle><text x="' + x + '" y="134" text-anchor="middle" font-size="10" fill="var(--color-text-muted)">' + AW.esc(en ? p.en : p.ar) + '</text></g>';
              }).join('') +
            '</svg>'
          )) +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;font-size:0.78rem;padding-top:0.4rem;border-top:1px solid var(--color-border-subtle);">' +
            '<span>' + AW.esc((en ? 'Selected: ' : 'المحدد: ') + (en ? selP.en : selP.ar)) + '</span>' +
            '<strong>' + AW.esc((en ? 'Net: ' : 'الصافي: ') + SH.formatMoney(selP.prof, en)) + '</strong>' +
          '</div>' +
        '</section>' : '') +

        /* COMPONENT B: Operating Profit & Margins with Full Legend, Axes, Markers */
        (hiddenComps.indexOf('B') < 0 ? '<section class="sls-card adm-pay-compact-card">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Operating Profit & Margins' : 'الربح التشغيلي والهوامش') + '</h2>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<div><div class="sls-card-desc">' + AW.esc(en ? 'Operating Profit' : 'الربح التشغيلي') + '</div><div style="font-size:1.3rem;font-weight:800;color:var(--color-text);">' + AW.esc(SH.formatMoney(dash.opProfit, en)) + '</div></div>' +
            pctBadge(selP.prof, prevP && prevP.prof) +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:0.45rem;border-top:1px solid var(--color-border-subtle);">' +
            '<div><div class="sls-card-desc">' + AW.esc(en ? 'Operating / Gross Margin' : 'هامش التشغيل / الهامش الإجمالي') + '</div><div style="font-size:1.15rem;font-weight:800;">' + AW.formatNumber(dash.opMargin) + '% / ' + AW.formatNumber(dash.grossMargin) + '%</div></div>' +
            ppBadge(selP.opMargin, prevP && prevP.opMargin) +
          '</div>' +
          '<div class="adm-prf-legend-row" style="padding-top:0.35rem;border-top:1px solid var(--color-border-subtle);">' +
            '<span><i class="adm-acc-legend-dot" style="background:var(--color-primary);"></i>' + AW.esc(en ? ('Operating (' + dash.opMargin + '%)') : ('التشغيل (' + AW.formatNumber(dash.opMargin) + '٪)')) + '</span>' +
            '<span><i class="adm-acc-legend-dot" style="background:var(--color-accent);"></i>' + AW.esc(en ? ('Gross (' + dash.grossMargin + '%)') : ('الإجمالي (' + AW.formatNumber(dash.grossMargin) + '٪)')) + '</span>' +
          '</div>' +
          '<svg viewBox="0 0 280 105" style="width:100%;height:auto;" role="img" aria-label="Operating and Gross Margins">' +
            '<line x1="30" y1="16" x2="268" y2="16" stroke="var(--color-border-subtle)" stroke-dasharray="2 2"></line>' +
            '<line x1="30" y1="84" x2="268" y2="84" stroke="var(--color-border)"></line>' +
            '<text x="26" y="20" text-anchor="end" font-size="8.5" fill="var(--color-text-muted)">' + AW.formatNumber(100) + '%</text>' +
            '<text x="26" y="86" text-anchor="end" font-size="8.5" fill="var(--color-text-muted)">' + AW.formatNumber(0) + '%</text>' +
            '<polyline fill="none" stroke="var(--color-primary)" stroke-width="2.2" points="' + mSeries.map(function (m, i) { return (52 + i * 68) + ',' + mY(m.op); }).join(' ') + '"></polyline>' +
            '<polyline fill="none" stroke="var(--color-accent)" stroke-width="2.2" stroke-dasharray="4 3" points="' + mSeries.map(function (m, i) { return (52 + i * 68) + ',' + mY(m.gr); }).join(' ') + '"></polyline>' +
            mSeries.map(function (m, i) {
              var x = 52 + i * 68;
              return '<g>' +
                '<circle class="adm-acc-hover-target" cx="' + x + '" cy="' + mY(m.op) + '" r="3.8" fill="var(--color-primary)" data-tip-title="' + AW.esc((en ? m.en : m.ar) + ' • ' + (en ? 'Operating Margin' : 'هامش التشغيل')) + '" data-tip-body="' + AW.formatNumber(m.op) + '%"></circle>' +
                '<circle class="adm-acc-hover-target" cx="' + x + '" cy="' + mY(m.gr) + '" r="3.8" fill="var(--color-accent)" data-tip-title="' + AW.esc((en ? m.en : m.ar) + ' • ' + (en ? 'Gross Margin' : 'الهامش الإجمالي')) + '" data-tip-body="' + AW.formatNumber(m.gr) + '%"></circle>' +
                '<text x="' + x + '" y="98" text-anchor="middle" font-size="9" fill="var(--color-text-muted)">' + AW.esc(en ? m.en : m.ar) + '</text></g>';
            }).join('') +
          '</svg>' +
        '</section>' : '') +
      '</div>' +

      /* Mid Row: Compact Components C, D, E */
      '<div class="adm-pay-dash-mid-grid">' +
        (hiddenComps.indexOf('C') < 0 ? '<section class="sls-card adm-pay-compact-card">' +
          '<div class="adm-acc-chart-head" style="margin-bottom:0;"><h2 class="adm-acc-chart-title">' + AW.esc(en ? 'Revenue Breakdown' : 'توزيع الإيرادات') + '</h2><span class="adm-acc-chart-sub">' + AW.esc(en ? 'Click to filter' : 'انقر للتصفية') + '</span></div>' +
          '<div class="adm-acc-donut-layout">' +
            '<svg width="130" height="130" viewBox="0 0 130 130" role="img" aria-label="Revenue Donut">' +
              '<circle cx="65" cy="65" r="' + rDon + '" fill="none" stroke="var(--color-border-subtle)" stroke-width="16"></circle>' +
              donSegs.map(function (s) {
                if (!s.val) return '';
                return '<circle class="adm-acc-hover-target" cx="65" cy="65" r="' + rDon + '" fill="none" stroke="' + s.color + '" stroke-width="16" stroke-dasharray="' + s.len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="-' + s.offset.toFixed(1) + '" transform="rotate(-90 65 65)" data-rev-cat="' + s.key + '" data-tip-title="' + AW.esc(s.label) + '" data-tip-body="' + AW.esc(SH.formatMoney(s.val, en)) + '"></circle>';
              }).join('') +
              '<text x="65" y="62" text-anchor="middle" font-size="14" font-weight="800" fill="var(--color-text)">' + AW.formatNumber(Math.round(dash.incoming / 1000)) + (en ? 'k' : 'ألف') + '</text>' +
              '<text x="65" y="78" text-anchor="middle" font-size="9.5" fill="var(--color-text-muted)">' + AW.esc(en ? 'EGP' : 'ج.م') + '</text>' +
            '</svg>' +
            '<div class="adm-acc-donut-legend">' +
              donSegs.map(function (s) {
                return '<button type="button" class="adm-acc-legend-item" data-rev-cat="' + s.key + '"><span><i class="adm-acc-legend-dot" style="background:' + s.color + '"></i>' + AW.esc(s.label) + '</span><strong>' + AW.formatNumber(s.pct) + '%' + (s.chg ? ' (' + (s.dir === 'up' ? '▲' : '▼') + AW.esc(s.chg) + ')' : '') + '</strong></button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>' : '') +

        /* COMPONENT D: True Cumulative Waterfall Chart (Pure Arabic) */
        (hiddenComps.indexOf('D') < 0 ? '<section class="sls-card adm-pay-compact-card">' +
          '<div class="adm-acc-chart-head" style="margin-bottom:0;"><h2 class="adm-acc-chart-title">' + AW.esc(en ? 'Profit Movement' : 'حركة الأرباح بين الفترتين') + '</h2>' + semanticBadge('up', SH.formatMoney(wfEnd - wfStart, en), true, en) + '</div>' +
          '<svg viewBox="0 0 280 135" style="width:100%;height:auto;" role="img" aria-label="Profit Movement Waterfall">' +
            '<line x1="14" y1="112" x2="266" y2="112" stroke="var(--color-border)"></line>' +
            wfBars.map(function (b, i) {
              var x = 22 + i * 64, y1 = wfY(b.from), y2 = wfY(b.to);
              var top = Math.min(y1, y2), h = Math.max(6, Math.abs(y2 - y1));
              var col = b.kind === 'neg' ? 'var(--color-warning)' : (b.kind === 'pos' ? 'var(--color-accent)' : 'var(--color-primary)');
              var nextX = x + 38;
              return '<g class="adm-acc-hover-target" data-tip-title="' + AW.esc(en ? b.en : b.ar) + '" data-tip-body="' + AW.esc(SH.formatMoney(b.val, en)) + '">' +
                '<rect class="adm-prf-bar" x="' + x + '" y="' + top + '" width="38" height="' + h + '" rx="4" fill="' + col + '"></rect>' +
                (i < wfBars.length - 1 ? '<line x1="' + nextX + '" y1="' + y2 + '" x2="' + (nextX + 26) + '" y2="' + y2 + '" stroke="var(--color-border)" stroke-dasharray="3 2"></line>' : '') +
                '<text x="' + (x + 19) + '" y="128" text-anchor="middle" font-size="8.5" fill="var(--color-text-muted)">' + AW.esc(en ? b.en : b.ar) + '</text></g>';
            }).join('') +
          '</svg>' +
          '<p class="sls-card-desc" style="margin:0;font-size:0.76rem;">' + AW.esc(en ? 'Collections growth outweighed costs & transfers.' : 'نمو المتحصلات فاق أثر التكاليف والتحويلات الصادرة.') + '</p>' +
        '</section>' : '') +

        /* COMPONENT E: Compact Costs by Account Table */
        (hiddenComps.indexOf('E') < 0 ? '<section class="sls-card adm-pay-compact-card">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;">' +
            '<div><h2 class="adm-acc-chart-title">' + AW.esc(en ? 'Costs by Account' : 'التكاليف حسب الحساب') + '</h2><div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(SH.formatMoney(dash.totalCosts, en)) + ' ' + semanticBadge(costChgPct >= 0 ? 'up' : 'down', (costChgPct >= 0 ? '+' : '') + AW.formatNumber(costChgPct) + '%', costChgPct <= 0, en) + '</div></div>' +
            '<select id="p7-cost-sort" class="adm-usr-select" style="min-height:30px;padding:0.2rem 0.5rem;font-size:0.75rem;" aria-label="Sort Costs"><option value="amount_desc"' + (costSort === 'amount_desc' ? ' selected' : '') + '>' + AW.esc(en ? 'Highest' : 'الأعلى') + '</option><option value="amount_asc"' + (costSort === 'amount_asc' ? ' selected' : '') + '>' + AW.esc(en ? 'Lowest' : 'الأقل') + '</option><option value="name"' + (costSort === 'name' ? ' selected' : '') + '>' + AW.esc(en ? 'Name' : 'الاسم') + '</option></select>' +
          '</div>' +
          '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr><th>' + AW.esc(en ? 'Account' : 'الحساب') + '</th><th>' + AW.esc(en ? 'Costs' : 'التكلفة') + '</th><th>' + AW.esc(en ? 'Chg' : 'التغير') + '</th></tr></thead><tbody>' +
            accRows.map(function (a) {
              var chg = a.prev_costs > 0 ? Math.round(((a.filtered_costs - a.prev_costs) / a.prev_costs) * 100) : 0;
              return '<tr data-acc-drill="' + a.id + '"><td><strong>' + AW.esc(en ? a.name_en : a.name_ar) + '</strong></td><td>' + AW.esc(SH.formatMoney(a.filtered_costs, en)) + '</td><td>' + (chg >= 0 ? '▲ +' : '▼ ') + AW.formatNumber(chg) + '%</td></tr>';
            }).join('') +
          '</tbody></table></div>' +
          (dash.expensesPending ? '<p class="sls-card-desc" style="margin:0.4rem 0 0;">' + AW.esc(en ? ('Expenses awaiting approval: ' + SH.formatMoney(dash.expensesPendingAmount, en) + ' — not counted in the costs above') : ('مصروفات بانتظار الاعتماد: ' + SH.formatMoney(dash.expensesPendingAmount, en) + ' — غير محتسبة في التكاليف أعلاه')) + '</p>' : '') +
          '<a href="admin-payments-ledger.html" class="acc-btn acc-btn-secondary acc-btn-sm" style="align-self:flex-start;">' + AW.esc(en ? 'Compare All Accounts' : 'مقارنة جميع الحسابات') + '</a>' +
        '</section>' : '') +
      '</div>' +

      /* Lower Section: Recent Movements & Critical Alerts */
      '<div class="adm-usr-2col">' +
        '<section class="sls-card adm-pay-compact-card"><div class="adm-acc-row-actions" style="justify-content:space-between;"><h2 class="sls-card-title">' + AW.esc(en ? 'Filtered Financial Movements' : 'الحركات المالية المطابقة للتصفية') + '</h2><a href="admin-payments-ledger.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Full Ledger' : 'السجل الكامل') + '</a></div>' +
          (dash.txns.length ? dash.txns.slice(0, 3).map(function (t) {
            return '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc((en ? t.customer_en : t.customer_ar) + ' — ' + (en ? t.company_en : t.company_ar)) + '</strong>' + SH.statusPill(t.status, en) + '</div><div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(SH.formatMoney(t.amount_egp, en) + ' • ' + (en ? t.employee_en : t.employee_ar)) + '</div><a href="admin-payments-transaction.html?id=' + t.id + '" class="acc-btn acc-btn-secondary acc-btn-sm" style="align-self:flex-start;">' + AW.esc(en ? 'Details' : 'التفاصيل') + '</a></div>';
          }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No transactions match active filters.' : 'لا توجد حركات مطابقة لمعايير التصفية الحالية.') + '</p>') +
        '</section>' +
        '<section class="sls-card adm-pay-compact-card"><div class="adm-acc-row-actions" style="justify-content:space-between;"><h2 class="sls-card-title">' + AW.esc(en ? 'Backup Storage & Critical Alerts' : 'سعة النسخ الاحتياطي والتنبيهات') + '</h2><a href="admin-payments-alerts.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'All Alerts' : 'كل التنبيهات') + '</a></div>' +
          '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? 'Backup storage' : 'سعة النسخ الاحتياطي') + '</strong><span class="status-pill status-pill-amber">' + AW.esc(en ? 'not recorded' : 'غير مسجلة') + '</span></div><div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? 'No table records backup size or quota, so this card shows no percentage.' : 'لا يوجد جدول يسجّل حجم النسخ الاحتياطي أو سعتها، لذلك لا تعرض هذه البطاقة أي نسبة.') + '</div></div>' +
          st.alerts.slice(0, 2).map(function (al) { return '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? al.title_en : al.title_ar) + '</strong>' + SH.statusPill(al.priority, en) + '</div><a href="' + al.href + '" class="acc-btn acc-btn-secondary acc-btn-sm" style="align-self:flex-start;">' + AW.esc(en ? 'Open' : 'فتح') + '</a></div>'; }).join('') +
        '</section>' +
      '</div>' +
      '<div id="adm-pay-tooltip" class="adm-usr-tooltip"></div>';

    if (!kpiAnimatedOnce) {
      root.querySelectorAll('[data-kpi-idx]').forEach(function (el) {
        animateValue(el, Number(el.getAttribute('data-kpi-num')), el.getAttribute('data-kpi-suf') || '');
      });
      kpiAnimatedOnce = true;
    }

    root.querySelectorAll('[data-gf]').forEach(function (el) {
      el.addEventListener('change', function () { filters[el.getAttribute('data-gf')] = el.value; persistFilters(); render(); });
    });
    document.getElementById('p7-adv-toggle').addEventListener('click', function () { advOpen = !advOpen; render(); });
    document.getElementById('p7-f-rst').addEventListener('click', function () { filters = Object.assign({}, DEFAULT_FILTERS); persistFilters(); render(); });
    root.querySelectorAll('[data-clr-chip]').forEach(function (b) {
      b.addEventListener('click', function () { var k = b.getAttribute('data-clr-chip'); filters[k] = DEFAULT_FILTERS[k]; persistFilters(); render(); });
    });
    root.querySelectorAll('[data-apply-sf]').forEach(function (b) {
      b.addEventListener('click', function () {
        var found = savedFilterList.find(function (x) { return x.id === b.getAttribute('data-apply-sf'); });
        if (found) { filters = Object.assign({}, DEFAULT_FILTERS, found.filters); persistFilters(); render(); }
      });
    });
    document.getElementById('p7-save-flt').addEventListener('click', function () {
      SH.openModal(en ? 'Save Filter Configuration' : 'حفظ إعداد التصفية الحالي',
        '<input id="sf-name" class="adm-usr-search-input" style="padding-inline-start:0.75rem;" placeholder="' + AW.esc(en ? 'Filter preset name...' : 'اسم التصفية المحفوظة...') + '">',
        '<button type="button" class="acc-btn acc-btn-secondary" id="sf-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button><button type="button" class="acc-btn acc-btn-primary" id="sf-ok">' + AW.esc(en ? 'Save' : 'حفظ') + '</button>',
        function (dlg) {
          dlg.querySelector('#sf-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#sf-ok').addEventListener('click', function () {
            var nm = dlg.querySelector('#sf-name').value.trim();
            if (!nm) return;
            D.saveFilterConfig(nm, filters);
            SH.closeModal();
            AW.showToast(en ? 'Filter saved.' : 'تم حفظ التصفية.');
            render();
          });
        }
      );
    });

    document.getElementById('p7-pers-btn').addEventListener('click', function () {
      SH.openModal(en ? 'Personalize Dashboard Layout' : 'تخصيص تخطيط لوحة القيادة',
        '<div style="display:grid;gap:0.75rem;">' +
          '<label class="adm-usr-kpi-label">' + AW.esc(en ? 'Saved Layout' : 'التخطيط المحفوظ') + '</label>' +
          '<select id="pl-sel" class="adm-usr-select">' + (prefs.layouts || []).map(function (l) { return '<option value="' + AW.esc(l.name) + '"' + (l.name === prefs.activeLayout ? ' selected' : '') + '>' + AW.esc(l.name) + '</option>'; }).join('') + '</select>' +
          '<strong style="font-size:0.82rem;">' + AW.esc(en ? 'Visible Analytical Components' : 'المكونات التحليلية الظاهرة') + '</strong>' +
          ['A', 'B', 'C', 'D', 'E'].map(function (c) {
            var chk = (activeLayout.hiddenComponents || []).indexOf(c) < 0;
            return '<label class="adm-usr-check-label" style="display:flex;"><input type="checkbox" class="adm-usr-check pl-comp" value="' + c + '"' + (chk ? ' checked' : '') + '><span>' + AW.esc((en ? 'Component ' : 'المكون ') + c) + '</span></label>';
          }).join('') +
        '</div>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="pl-rst">' + AW.esc(en ? 'Restore Default' : 'استعادة الافتراضي') + '</button><button type="button" class="acc-btn acc-btn-primary" id="pl-ok">' + AW.esc(en ? 'Apply Layout' : 'تطبيق التخطيط') + '</button>',
        function (dlg) {
          dlg.querySelector('#pl-rst').addEventListener('click', function () {
            prefs.activeLayout = 'التنفيذي الافتراضي';
            prefs.layouts[0].hiddenComponents = [];
            D.saveDashboardPrefs(prefs); SH.closeModal(); render();
          });
          dlg.querySelector('#pl-ok').addEventListener('click', function () {
            var selName = dlg.querySelector('#pl-sel').value;
            var hid = [];
            dlg.querySelectorAll('.pl-comp').forEach(function (cb) { if (!cb.checked) hid.push(cb.value); });
            prefs.activeLayout = selName;
            var lay = prefs.layouts.find(function (l) { return l.name === selName; });
            if (lay) lay.hiddenComponents = hid;
            D.saveDashboardPrefs(prefs); SH.closeModal(); render();
          });
        }
      );
    });

    var cs = document.getElementById('p7-cost-sort');
    if (cs) cs.addEventListener('change', function (e) { costSort = e.target.value; render(); });
    root.querySelectorAll('[data-ca-mode]').forEach(function (b) { b.addEventListener('click', function () { compAMode = b.getAttribute('data-ca-mode'); render(); }); });
    root.querySelectorAll('[data-sel-per]').forEach(function (g) { g.addEventListener('click', function () { selectedPeriodIdx = Number(g.getAttribute('data-sel-per')); render(); }); });
    root.querySelectorAll('[data-rev-cat]').forEach(function (el) { el.addEventListener('click', function () { var c = el.getAttribute('data-rev-cat'); filters.method = filters.method === c ? 'all' : c; persistFilters(); render(); }); });
    root.querySelectorAll('[data-p7-href]').forEach(function (el) { el.addEventListener('click', function () { window.location.href = el.getAttribute('data-p7-href'); }); });
    root.querySelectorAll('[data-acc-drill]').forEach(function (tr) { tr.addEventListener('click', function () { window.location.href = 'admin-payments-ledger.html'; }); });

    var tip = document.getElementById('adm-pay-tooltip');
    root.querySelectorAll('[data-tip-title], [data-tip-body]').forEach(function (el) {
      el.addEventListener('mousemove', function (e) {
        if (!tip) return;
        tip.innerHTML = '<strong>' + AW.esc(el.getAttribute('data-tip-title') || '') + '</strong><div style="margin-top:0.2rem;opacity:0.9;">' + AW.esc(el.getAttribute('data-tip-body') || '') + '</div>';
        tip.style.display = 'block';
        tip.style.left = Math.min(window.innerWidth - 250, e.clientX + 12) + 'px';
        tip.style.top = Math.max(12, e.clientY - 36) + 'px';
      });
      el.addEventListener('mouseleave', function () { if (tip) tip.style.display = 'none'; });
    });
  }

  window.AdminPaymentsShell.mountPage('admin-transactions.html', render);

  // Record where each card's figures came from, once, at load. The financial
  // cards are computed by computeDashboard() over the lists admin-payments-data.js
  // synced from /api/admin/payments/overview; the backup card has no table behind
  // it and stays prototype.
  if (window.MiqatCardSources) {
    var PAY_LIVE = ['transactions', 'refunds', 'settlements', 'commissions', 'accounts', 'expenses', 'schedule'];
    [
      'الإيرادات والتكاليف / اتجاه الأرباح', 'Revenue & Costs / Profit Trend',
      'الربح التشغيلي والهوامش', 'Operating Profit & Margins',
      'توزيع الإيرادات', 'Revenue Breakdown',
      'حركة الأرباح بين الفترتين', 'Profit Movement',
      'التكاليف حسب الحساب', 'Costs by Account'
    ].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: PAY_LIVE, prototype: [] });
    });
    ['سعة النسخ الاحتياطي والتنبيهات', 'Backup Capacity & Alerts'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: [], prototype: ['alerts'] });
    });
  }
})();
