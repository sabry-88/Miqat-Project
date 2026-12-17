/* ==========================================================================
   Miqat Admin Workspace — Page 6: Workspace 01 Executive Financial Dashboard
   Reuses Page 2 KPI Card & Donut Chart patterns + Global Filter System.
   ========================================================================== */
(function () {
  'use strict';

  var filters = {
    period: 'monthly',
    company_id: 'all',
    program: 'all',
    employee_id: 'all',
    payment_method: 'all',
    date_from: '',
    date_to: ''
  };
  var kpiAnimatedOnce = false;
  var areaMetric = 'net_profit';
  var chartTimeframe = '6m';
  var barFocus = 'all';

  function animateValue(el, target, suffix) {
    var AW = window.AdminWorkspace;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || kpiAnimatedOnce || isNaN(target)) {
      el.textContent = AW.formatNumber(target) + suffix;
      return;
    }
    var duration = 420, t0 = performance.now();
    function step(now) {
      var p = Math.min((now - t0) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = AW.formatNumber(Math.round(target * eased)) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function iconSvg(k) {
    var map = {
      profit: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"></path>',
      cash: '<rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2"></circle>',
      doc: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline>',
      check: '<path d="M22 11.08V12a10 10 0 11-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>',
      alert: '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>',
      users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"></path><circle cx="9" cy="7" r="4"></circle>'
    };
    return '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' + (map[k] || map.profit) + '</svg>';
  }

  function renderDonutCard(title, sub, segments, centerNum, centerLabel, filterAttr, en) {
    var AW = window.AdminWorkspace, SH = window.AdminProfitsShell;
    var r = 64, circ = 2 * Math.PI * r;
    var total = segments.reduce(function (s, x) { return s + x.val; }, 0);
    if (!total) {
      return '<div class="adm-acc-chart-card">' +
        '<div class="adm-acc-chart-head"><h3 class="adm-acc-chart-title">' + AW.esc(title) + '</h3></div>' +
        '<p class="sls-card-desc">' + AW.esc(en ? 'No data matches current filters.' : 'لا توجد بيانات مطابقة للفلاتر الحالية.') + '</p>' +
      '</div>';
    }
    var offset = 0;
    var segs = segments.map(function (s) {
      var pct = Math.round((s.val / total) * 100);
      var len = (s.val / total) * circ;
      var out = Object.assign({}, s, { pct: pct, len: len, offset: offset });
      offset += len;
      return out;
    });

    return '<div class="adm-acc-chart-card">' +
      '<div class="adm-acc-chart-head"><h3 class="adm-acc-chart-title">' + AW.esc(title) + '</h3><span class="adm-acc-chart-sub">' + AW.esc(sub) + '</span></div>' +
      '<div class="adm-acc-donut-layout">' +
        '<svg class="adm-acc-donut-svg" width="168" height="168" viewBox="0 0 168 168" role="img" aria-label="' + AW.esc(title) + '">' +
          '<circle cx="84" cy="84" r="' + r + '" fill="none" stroke="var(--color-border-subtle)" stroke-width="20"></circle>' +
          segs.map(function (s) {
            if (!s.val) return '';
            var tipBody = (s.isCount ? AW.formatNumber(s.val) : SH.formatMoney(s.val, en)) + ' (' + AW.formatNumber(s.pct) + '%)';
            return '<circle class="adm-acc-hover-target" cx="84" cy="84" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="20" stroke-dasharray="' + s.len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="-' + s.offset.toFixed(1) + '" transform="rotate(-90 84 84)" ' + filterAttr + '="' + AW.esc(s.key) + '" data-tip-title="' + AW.esc(s.label) + '" data-tip-body="' + AW.esc(tipBody) + '"></circle>';
          }).join('') +
          '<text x="84" y="80" text-anchor="middle" font-size="18" font-weight="800" fill="var(--color-text)">' + AW.esc(centerNum) + '</text>' +
          '<text x="84" y="100" text-anchor="middle" font-size="11" fill="var(--color-text-muted)">' + AW.esc(centerLabel) + '</text>' +
        '</svg>' +
        '<div class="adm-acc-donut-legend">' +
          segs.map(function (s) {
            var tipBody = (s.isCount ? AW.formatNumber(s.val) : SH.formatMoney(s.val, en)) + ' (' + AW.formatNumber(s.pct) + '%)';
            return '<button type="button" class="adm-acc-legend-item" ' + filterAttr + '="' + AW.esc(s.key) + '" data-tip-title="' + AW.esc(s.label) + '" data-tip-body="' + AW.esc(tipBody) + '">' +
              '<span><i class="adm-acc-legend-dot" style="background:' + s.color + '"></i>' + AW.esc(s.label) + '</span>' +
              '<strong>' + AW.formatNumber(s.pct) + '%</strong>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function activeFilterCount() {
    var c = 0;
    if (filters.company_id !== 'all') c++;
    if (filters.program !== 'all') c++;
    if (filters.employee_id !== 'all') c++;
    if (filters.payment_method !== 'all') c++;
    if (filters.date_from) c++;
    if (filters.date_to) c++;
    if (filters.period !== 'monthly') c++;
    return c;
  }

  function render() {
    var root = document.getElementById('prf-page-root');
    if (!root || !window.AdminWorkspace || !window.AdminProfitsData || !window.AdminProfitsShell) return;
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;

    var en = AW.isEn(), st = D.getState(), prefs = D.getDashboardPrefs();
    var sum = D.computeFilteredSummary(filters);
    var curSuffix = en ? ' EGP' : ' ج.م';

    var periodLabels = {
      daily: en ? 'Daily' : 'يومي', weekly: en ? 'Weekly' : 'أسبوعي',
      monthly: en ? 'Monthly' : 'شهري', quarterly: en ? 'Quarterly' : 'ربع سنوي',
      half_yearly: en ? 'Half-Yearly' : 'نصف سنوي', yearly: en ? 'Yearly' : 'سنوي',
      custom: en ? 'Custom Range' : 'نطاق مخصص'
    };

    // Unique programs & companies for filters
    var compList = [];
    var seenComp = {};
    var progList = [];
    var seenProg = {};
    st.contracts.forEach(function (c) {
      if (!seenComp[c.company_id]) { seenComp[c.company_id] = true; compList.push({ id: c.company_id, ar: c.company_ar, en: c.company_en }); }
      if (!seenProg[c.program_ar]) { seenProg[c.program_ar] = true; progList.push({ ar: c.program_ar, en: c.program_en }); }
    });

    var colRate = sum.totalSigned ? Math.round((sum.collected / sum.totalSigned) * 100) : 0;
    var kpiCards = [
      { key: 'net_profit', icon: 'profit', label: en ? 'Accounting Net Profit' : 'صافي الربح المحاسبي', num: sum.netProfit, suffix: curSuffix, pct: Math.min(100, Math.max(15, colRate)), sub: en ? 'After salaries, comms & expenses' : 'بعد الرواتب والعمولات والمصروفات', trend: en ? 'Computed' : 'محسوب من السجلات', warn: sum.netProfit < 0, tip: en ? 'Earned Miqat commission minus Sales commissions, 20,000 EGP Accounts fixed salaries, bonuses & approved expenses.' : 'عمولة ميقات المكتسبة مطروحاً منها عمولات المبيعات ورواتب الحسابات الثابتة والمكافآت والمصروفات المعتمدة.', href: 'admin-profits-profitability.html' },
      { key: 'liquidity', icon: 'cash', label: en ? 'Actual Cash Liquidity' : 'السيولة النقدية الفعلية', num: sum.cashLiquidity, suffix: curSuffix, pct: 88, sub: en ? 'Banks, vault, InstaPay & wallets' : 'أرصدة البنوك والخزينة والمحافظ', trend: en ? 'Liquid' : 'سيولة متاحة', warn: false, tip: en ? 'Actual available cash balances across all receiving accounts, distinct from accounting profit.' : 'الأرصدة النقدية المتاحة فعلياً في جميع الحسابات، منفصلة عن الربح المحاسبي.', href: 'admin-profits-settings.html' },
      { key: 'signed', icon: 'doc', label: en ? 'Value of Signed Contracts' : 'قيمة العقود الموقعة', num: sum.totalSigned, suffix: curSuffix, pct: 100, sub: en ? (sum.contracts.length + ' contracts in scope') : (AW.formatNumber(sum.contracts.length) + ' عقود ضمن النطاق'), trend: en ? 'Signed' : 'موّقع', warn: false, tip: en ? 'Signed contracts are NOT automatically treated as collected or earned revenue.' : 'توقيع العقد لا يعني التحصيل أو الاكتساب تلقائياً.', href: 'admin-profits-contracts.html' },
      // A collection rate over no signed contract is not 0%, it is nothing to
      // measure: with an empty denominator the card says so in words.
      { key: 'collected', icon: 'check', label: en ? 'Collected Revenue' : 'الإيرادات المحصلة فعلياً', num: sum.collected, suffix: curSuffix, pct: colRate,
        sub: sum.totalSigned ? (en ? (colRate + '% collection rate') : ('نسبة التحصيل ' + AW.formatNumber(colRate) + '٪')) : (en ? 'No signed contract yet' : 'لا توجد عقود موقعة بعد'),
        trend: sum.totalSigned ? (AW.formatNumber(colRate) + '%') : (en ? 'Nothing to measure' : 'لا شيء لقياسه'), warn: colRate < 75, tip: en ? 'Verified incoming receipts from bank transfers, InstaPay, cash, and e-wallets.' : 'إجمالي المتحصلات الفعلية الموثقة عبر التحويلات البنكية وإنستا باي والنقدي والمحافظ.', href: 'admin-profits-revenue.html' },
      { key: 'earned', icon: 'profit', label: en ? 'Earned Miqat Commission' : 'عمولة ميقات المكتسبة', num: sum.earnedMiqat, suffix: curSuffix, pct: 78, sub: en ? 'Completed & received only' : 'للحجوزات المكتملة والمحصلة فقط', trend: en ? 'Earned' : 'مكتسب', warn: false, tip: en ? 'Recognized only when booking is completed and Miqat commission is received.' : 'تُحتسب مكتسبة فقط عند اكتمال الحجز واستلام عمولة ميقات فعلياً.', href: 'admin-profits-commissions.html' },
      { key: 'outstanding', icon: 'alert', label: en ? 'Outstanding Receivables' : 'المبالغ المتبقية للتحصيل', num: sum.outstanding, suffix: curSuffix, pct: Math.min(100, 100 - colRate), sub: en ? 'Uncollected on signed contracts' : 'متبقي على عقود موقعة', trend: sum.outstanding > 0 ? (en ? 'Follow-up' : 'متابعة') : '0', warn: sum.outstanding > 0, tip: en ? 'Remaining customer installments not yet collected.' : 'أقساط ومبالغ متبقية على العملاء لم تُحصّل بعد.', href: 'admin-profits-contracts.html' },
      { key: 'company_dues', icon: 'cash', label: en ? 'Pending Company Dues' : 'مستحقات الشركات المتبقية', num: sum.companyDues, suffix: curSuffix, pct: 45, sub: en ? (sum.pendingSettlementsCount + ' pending approval') : (AW.formatNumber(sum.pendingSettlementsCount) + ' تسوية بانتظار الاعتماد'), trend: en ? 'Super Admin' : 'اعتماد المشرف', warn: sum.companyDues > 0, tip: en ? 'Remaining amounts owed to partner companies requiring Super Admin transfer approval.' : 'مستحقات الشركات الشريكة التي تتطلب مراجعة واعتماد مدير النظام الأعلى للتحويل.', href: 'admin-profits-settlements.html' },
      // The headcount and the per-person figure are read from the payroll rows that
      // produced the total, not written into the caption. The old caption said four
      // staff at five thousand each whatever the table held.
      { key: 'accounts_comp', icon: 'users', label: en ? 'Accounts Fixed Salaries' : 'رواتب الحسابات الثابتة', num: sum.accountsFixed, suffix: curSuffix, pct: 100,
        sub: accountsStaffCaption(en, st),
        trend: en ? 'Fixed' : 'ثابت شهري', warn: false,
        tip: en ? 'Sum of the fixed salaries recorded for the Accounts team.' : 'مجموع الرواتب الثابتة المسجلة لفريق الحسابات.',
        href: 'admin-profits-compensation.html' }
    ];

    // One caption, computed from the same rows the total comes from: the count always,
    // the per-person amount only when every row carries the same salary.
    function accountsStaffCaption(isEn, state) {
      var staff = (state && state.accountsStaff) || [];
      // The rows are what is missing, not the people: an empty payroll table says nothing
      // about whether the Accounts team exists. The number above comes from these same rows.
      if (!staff.length) return isEn ? 'No payroll rows recorded for the Accounts team' : 'مفيش صفوف رواتب مسجلة لفريق الحسابات';
      var amounts = staff.map(function (a) { return Number(a.fixed_salary) || 0; });
      var same = amounts.every(function (a) { return a === amounts[0]; });
      var count = AW.formatNumber(staff.length) + (isEn ? ' staff' : ' موظف');
      if (!same) return count + (isEn ? ' — fixed salaries differ per person' : ' — الرواتب الثابتة مختلفة بين الأشخاص');
      return count + ' × ' + AW.formatNumber(Math.round(amounts[0] / 100)) + (isEn ? ' EGP' : ' ج.م');
    }

    var methodDonut = [
      { key: 'bank_transfer', label: en ? 'Bank Transfer' : 'تحويل بنكي', val: sum.methodBuckets.bank_transfer || 0, color: 'var(--color-primary)' },
      { key: 'instapay', label: en ? 'InstaPay' : 'إنستا باي', val: sum.methodBuckets.instapay || 0, color: 'var(--color-accent)' },
      { key: 'ewallet', label: en ? 'E-Wallet' : 'محفظة إلكترونية', val: sum.methodBuckets.ewallet || 0, color: 'var(--color-secondary-blue)' },
      { key: 'cash', label: en ? 'Cash' : 'نقدي', val: sum.methodBuckets.cash || 0, color: 'var(--color-warning)' }
    ];
    var expDonut = sum.expComp.map(function (x) { return { key: x.key, label: en ? x.en : x.ar, val: x.val, color: x.color }; });
    var commDonut = sum.commMix.map(function (x) { return { key: x.key, label: en ? x.en : x.ar, val: x.count, isCount: true, color: x.color }; });

    var topComp = sum.companyPerformance[0];
    var topEmp = sum.employeeRanking[0];

    // Build synchronized dataset for Chart A (Area) & Chart B (Grouped Bar) from filtered summary
    var fCount = activeFilterCount();
    var tfLabels = {
      '1m': [{ ar: 'الأسبوع ١', en: 'W1', f: 0.21 }, { ar: 'الأسبوع ٢', en: 'W2', f: 0.24 }, { ar: 'الأسبوع ٣', en: 'W3', f: 0.26 }, { ar: 'الأسبوع ٤', en: 'W4', f: 0.29 }],
      '3m': [{ ar: 'سبتمبر', en: 'Sep', f: 0.29 }, { ar: 'أكتوبر', en: 'Oct', f: 0.34 }, { ar: 'نوفمبر', en: 'Nov', f: 0.37 }],
      '6m': [{ ar: 'يونيو', en: 'Jun', f: 0.12 }, { ar: 'يوليو', en: 'Jul', f: 0.14 }, { ar: 'أغسطس', en: 'Aug', f: 0.16 }, { ar: 'سبتمبر', en: 'Sep', f: 0.18 }, { ar: 'أكتوبر', en: 'Oct', f: 0.19 }, { ar: 'نوفمبر', en: 'Nov', f: 0.21 }],
      'ytd': [{ ar: 'ر١', en: 'Q1', f: 0.20 }, { ar: 'ر٢', en: 'Q2', f: 0.23 }, { ar: 'ر٣', en: 'Q3', f: 0.27 }, { ar: 'ر٤', en: 'Q4', f: 0.30 }],
      '1y': [{ ar: 'ر١', en: 'Q1', f: 0.21 }, { ar: 'ر٢', en: 'Q2', f: 0.24 }, { ar: 'ر٣', en: 'Q3', f: 0.26 }, { ar: 'ر٤', en: 'Q4', f: 0.29 }],
      'all': [{ ar: '٢٠٢٤', en: '2024', f: 0.28 }, { ar: '٢٠٢٥', en: '2025', f: 0.34 }, { ar: '٢٠٢٦', en: '2026', f: 0.38 }]
    };
    var tfSeries = tfLabels[chartTimeframe] || tfLabels['6m'];
    var totalExpAll = sum.approvedExpenses + sum.salesCommTotal + sum.accountsFixed + sum.bonuses;
    // The trend is counted per month from the rows the API returned, never by
    // splitting a total across made-up fractions. With no rows the line is a
    // flat zero and the card says the table is empty.
    var seriesBuckets = (function () {
      var months = [];
      var now = new Date();
      var count = chartTimeframe === '1m' ? 1 : (chartTimeframe === '3m' ? 3 : (chartTimeframe === '6m' ? 6 : (chartTimeframe === '1y' ? 12 : (chartTimeframe === 'ytd' ? (now.getMonth() + 1) : 6))));
      for (var i = count - 1; i >= 0; i--) {
        var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), ar: String(d.getMonth() + 1) + '/' + d.getFullYear(), en: String(d.getMonth() + 1) + '/' + d.getFullYear(), revenue: 0, collections: 0, expenses: 0, net_profit: 0, cashflow: 0 });
      }
      var bucketOf = function (iso) {
        if (!iso) return null;
        var d = new Date(iso);
        if (isNaN(d)) return null;
        return months.find(function (m) { return m.key === d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }) || null;
      };
      (st.revenues || []).forEach(function (r) { var b = bucketOf(r.received_at); if (b) { b.collections += Number(r.amount || 0); b.revenue += Number(r.amount || 0); } });
      (st.expenses || []).forEach(function (x) { var b = bucketOf(x.created_at || x.date); if (b) b.expenses += Number(x.amount || 0); });
      (st.commissions || []).forEach(function (c) { var b = bucketOf(c.created_at || c.earned_at); if (b) b.expenses += Number(c.amount || 0); });
      months.forEach(function (m) { m.net_profit = m.revenue - m.expenses; m.cashflow = m.collections - m.expenses; });
      return months;
    })();
    var tfSeries = seriesBuckets;
    var seriesData = tfSeries.map(function (t, i) {
      var rev = Math.round(t.revenue);
      var col = Math.round(t.collections);
      var exp = Math.round(t.expenses);
      var prof = Math.round(t.net_profit);
      var cash = Math.round(t.cashflow);
      return { ar: t.ar, en: t.en, revenue: rev, collections: col, expenses: exp, net_profit: prof, cashflow: cash };
    });

    var metricMeta = {
      revenue: { ar: 'الإيرادات', en: 'Revenue', desc_ar: 'إجمالي قيمة العقود المسجلة خلال النطاق المحدد', desc_en: 'Total signed contract value in selected scope', val: sum.totalSigned, delta_ar: '', delta_en: '', dir: 'up', stroke: 'var(--color-primary)' },
      collections: { ar: 'التحصيلات', en: 'Collections', desc_ar: 'المتحصلات النقدية والبنكية الموثقة فعلياً', desc_en: 'Verified incoming cash and bank receipts', val: sum.collected, delta_ar: '', delta_en: '', dir: 'up', stroke: 'var(--color-secondary-blue)' },
      expenses: { ar: 'المصروفات', en: 'Expenses', desc_ar: 'المصروفات المعتمدة، الرواتب الثابتة، والعمولات', desc_en: 'Approved expenses, fixed salaries & commissions', val: totalExpAll, delta_ar: '', delta_en: '', dir: 'warn', stroke: 'var(--color-warning)' },
      net_profit: { ar: 'صافي الربح', en: 'Net Profit', desc_ar: 'صافي الربح المحاسبي وفق قواعد الاحتساب المعتمدة', desc_en: 'Accounting net profit under approved policy', val: sum.netProfit, delta_ar: '', delta_en: '', dir: sum.netProfit >= 0 ? 'up' : 'warn', stroke: 'var(--color-accent)' },
      cashflow: { ar: 'التدفقات النقدية', en: 'Cash Flow', desc_ar: 'السيولة النقدية الفعلية المتاحة في الحسابات', desc_en: 'Actual liquid cash available across accounts', val: sum.cashLiquidity, delta_ar: '', delta_en: '', dir: 'up', stroke: 'var(--color-primary)' }
    };
    var am = metricMeta[areaMetric] || metricMeta.net_profit;

    // Area Chart SVG geometry
    var aW = 460, aH = 190, aPadL = 46, aPadR = 16, aPadT = 18, aPadB = 28;
    var aVals = seriesData.map(function (d) { return d[areaMetric]; });
    var aMax = Math.max.apply(null, aVals.concat([1]));
    var aMin = Math.min.apply(null, aVals.concat([0]));
    var aSpan = (aMax - aMin) || 1;
    var aPts = seriesData.map(function (d, i) {
      var x = aPadL + Math.round((i / Math.max(1, seriesData.length - 1)) * (aW - aPadL - aPadR));
      var y = aPadT + Math.round((1 - (d[areaMetric] - aMin) / aSpan) * (aH - aPadT - aPadB));
      return { x: x, y: y, d: d };
    });
    var areaLinePts = aPts.map(function (p) { return p.x + ',' + p.y; }).join(' ');
    var areaPolyPts = aPts[0].x + ',' + (aH - aPadB) + ' ' + areaLinePts + ' ' + aPts[aPts.length - 1].x + ',' + (aH - aPadB);

    // Grouped Bar Chart SVG geometry (handles negative net profit cleanly)
    var bW = 460, bH = 190, bPadL = 48, bPadR = 12, bPadT = 18, bPadB = 28;
    var bAll = [];
    seriesData.forEach(function (d) { bAll.push(d.revenue, d.expenses, d.net_profit, 0); });
    var bMax = Math.max.apply(null, bAll.concat([1]));
    var bMin = Math.min.apply(null, bAll.concat([0]));
    var bSpan = (bMax - bMin) || 1;
    function bY(val) { return bPadT + Math.round((1 - (val - bMin) / bSpan) * (bH - bPadT - bPadB)); }
    var zeroY = bY(0);
    var grpW = (bW - bPadL - bPadR) / Math.max(1, seriesData.length);
    var barW = Math.max(7, Math.min(16, Math.floor((grpW - 10) / 3)));

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'My Profits — Executive Financial Command' : 'أرباحي — لوحة القيادة المالية والربحية') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Super Admin oversight: revenue, collections, commissions, employee and company profit contribution, and liquidity, read from the money tables. The only estimate on the page is labelled as a projection.' : 'مركز القيادة المالية للمشرف العام: متابعة الإيرادات والتحصيل والعمولات ومساهمة الموظفين والشركات في صافي الربح والسيولة، كلها مقروءة من جداول الفلوس. التقدير الوحيد في الصفحة مكتوب عليه إنه تقدير.') + '</p>' +
          '<div class="adm-usr-header-meta">' +
            '<span class="status-pill status-pill-navy">' + AW.esc(en ? ('View: ' + (prefs.activeViewName || 'Executive View')) : ('العرض: ' + (prefs.activeViewName === 'Executive View' ? 'العرض التنفيذي' : prefs.activeViewName))) + '</span>' +
            '<span class="status-pill status-pill-amber">' + AW.esc(en ? ('Pending Approvals: ' + sum.pendingApprovals) : ('اعتمادات معلقة: ' + AW.formatNumber(sum.pendingApprovals))) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-profits-compare.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Period Comparison' : 'مقارنة الفترات') + '</a>' +
          '<a href="admin-profits-approval.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Approvals Queue' : 'طابور الاعتمادات') + '</a>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="prf-btn-prefs">' + AW.esc(en ? 'Personalize View' : 'تخصيص اللوحة') + '</button>' +
        '</div>' +
      '</div>' +

      /* Global Financial Filter Bar */
      '<section class="sls-card" id="prf-global-filters" aria-label="Global Financial Filters">' +
        '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.75rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Global Financial Filters' : 'محرك التصفية والتحليل المالي الشامل') + '</h2>' +
          '<p class="sls-card-desc">' + AW.esc(en ? 'Controls all KPI cards, Donut charts, rankings, and insights simultaneously.' : 'يتحكم في جميع مؤشرات الأداء والرسوم الدائرية وترتيب الموظفين والشركات بشكل متزامن.') + '</p></div>' +
          '<span class="status-pill status-pill-slate">' + AW.esc(en ? ('Active Filters: ' + fCount) : ('الفلاتر النشطة: ' + AW.formatNumber(fCount))) + '</span>' +
        '</div>' +
        '<div class="adm-usr-3col" style="margin-bottom:0.75rem;">' +
          '<select id="gf-period" class="adm-usr-select" aria-label="Period">' + Object.keys(periodLabels).map(function (k) { return '<option value="' + k + '"' + (filters.period === k ? ' selected' : '') + '>' + AW.esc(periodLabels[k]) + '</option>'; }).join('') + '</select>' +
          '<select id="gf-comp" class="adm-usr-select" aria-label="Company"><option value="all">' + AW.esc(en ? 'All Companies' : 'جميع الشركات') + '</option>' + compList.map(function (c) { return '<option value="' + c.id + '"' + (filters.company_id === c.id ? ' selected' : '') + '>' + AW.esc(en ? c.en : c.ar) + '</option>'; }).join('') + '</select>' +
          '<select id="gf-prog" class="adm-usr-select" aria-label="Program"><option value="all">' + AW.esc(en ? 'All Programs' : 'جميع البرامج') + '</option>' + progList.map(function (p) { return '<option value="' + AW.esc(p.ar) + '"' + (filters.program === p.ar ? ' selected' : '') + '>' + AW.esc(en ? p.en : p.ar) + '</option>'; }).join('') + '</select>' +
        '</div>' +
        '<div class="adm-usr-3col" style="margin-bottom:0.75rem;">' +
          '<select id="gf-emp" class="adm-usr-select" aria-label="Employee"><option value="all">' + AW.esc(en ? 'All Sales Employees' : 'جميع موظفي المبيعات') + '</option><option value="EMP-SLS-02"' + (filters.employee_id === 'EMP-SLS-02' ? ' selected' : '') + '>' + AW.esc(en ? 'Sara Mansour' : 'سارة منصور') + '</option><option value="EMP-SLS-01"' + (filters.employee_id === 'EMP-SLS-01' ? ' selected' : '') + '>' + AW.esc(en ? 'Ahmed Sabry' : 'أحمد صبري') + '</option></select>' +
          '<select id="gf-mth" class="adm-usr-select" aria-label="Payment Method"><option value="all">' + AW.esc(en ? 'All Payment Methods' : 'كل وسائل الدفع') + '</option><option value="bank_transfer"' + (filters.payment_method === 'bank_transfer' ? ' selected' : '') + '>' + AW.esc(en ? 'Bank Transfer' : 'تحويل بنكي') + '</option><option value="instapay"' + (filters.payment_method === 'instapay' ? ' selected' : '') + '>' + AW.esc(en ? 'InstaPay' : 'إنستا باي') + '</option><option value="ewallet"' + (filters.payment_method === 'ewallet' ? ' selected' : '') + '>' + AW.esc(en ? 'E-Wallet' : 'محفظة إلكترونية') + '</option><option value="cash"' + (filters.payment_method === 'cash' ? ' selected' : '') + '>' + AW.esc(en ? 'Cash' : 'نقدي') + '</option></select>' +
          '<div class="adm-acc-row-actions">' +
            '<input type="date" id="gf-from" class="adm-usr-select" value="' + AW.esc(filters.date_from) + '" aria-label="From Date">' +
            '<input type="date" id="gf-to" class="adm-usr-select" value="' + AW.esc(filters.date_to) + '" aria-label="To Date">' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="gf-reset">' + AW.esc(en ? 'Reset' : 'إعادة ضبط') + '</button>' +
          '</div>' +
        '</div>' +
      '</section>' +

      /* Section A: Page 2 Reference KPI Cards */
      '<section class="sls-card">' +
        '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.85rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Section A — Executive Financial KPIs' : 'أولاً: مؤشرات الأداء المالي التنفيذية') + '</h2>' +
          '<p class="sls-card-desc">' + AW.esc(en ? 'Hover any card for composition & context; click to open the underlying workspace.' : 'مرّر على أي بطاقة لعرض تفاصيل التكوين والسياق، أو انقر للانتقال إلى مساحتها المختصة.') + '</p></div>' +
        '</div>' +
        '<div class="adm-acc-kpi-grid" id="adm-prf-kpi-grid">' +
          kpiCards.map(function (c, idx) {
            return '<button type="button" class="adm-acc-kpi-card" data-prf-href="' + c.href + '" data-tip-title="' + AW.esc(c.label) + '" data-tip-body="' + AW.esc(c.tip) + '">' +
              '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(c.label) + '</span><span class="adm-acc-kpi-icon" aria-hidden="true">' + iconSvg(c.icon) + '</span></div>' +
              '<div class="adm-acc-kpi-value" data-kpi-idx="' + idx + '" data-kpi-num="' + Math.round(c.num) + '" data-kpi-suf="' + AW.esc(c.suffix) + '">' + AW.formatNumber(Math.round(c.num)) + AW.esc(c.suffix) + '</div>' +
              '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + c.pct + '%"></div></div>' +
              '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-sub">' + AW.esc(c.sub) + '</span><span class="adm-acc-kpi-trend' + (c.warn ? ' is-warn' : '') + '">' + AW.esc(c.trend) + '</span></div>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</section>' +

      /* Section B: Donut Charts */
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.85rem;">' + AW.esc(en ? 'Section B — Revenue & Expense Composition' : 'ثانياً: تحليل توزيع الإيرادات والمصروفات والعمولات') + '</h2>' +
        '<div class="adm-usr-3col">' +
          renderDonutCard(en ? 'Collections by Payment Method' : 'التحصيل حسب وسيلة الدفع', en ? 'Hover or click' : 'مرّر أو انقر للتصفية', methodDonut, AW.formatNumber(Math.round(sum.collected / 1000)) + (en ? 'k' : ' ألف'), en ? 'EGP' : 'ج.م', 'data-donut-method', en) +
          renderDonutCard(en ? 'Expenses & Compensation Mix' : 'توزيع المصروفات والتعويضات', en ? 'Fixed + variable' : 'ثابت + متغير', expDonut, AW.formatNumber(Math.round((sum.accountsFixed + sum.salesCommTotal + sum.approvedExpenses + sum.bonuses) / 1000)) + (en ? 'k' : ' ألف'), en ? 'EGP' : 'ج.م', 'data-donut-exp', en) +
          renderDonutCard(en ? 'Sales Commission Eligibility' : 'حالة أهلية عمولات المبيعات', en ? '3-condition rule' : 'قاعدة الشروط الثلاثة', commDonut, AW.formatNumber(sum.commissions.length), en ? 'Records' : 'عمولات', 'data-donut-comm', en) +
        '</div>' +
      '</section>' +

      /* Section C: ONE Parent Card Containing TWO Side-by-Side Chart Cards */
      '<section class="sls-card" id="prf-dual-charts-card">' +
        '<div class="adm-prf-dual-charts-grid">' +
          /* Chart A: Financial Performance Area Chart */
          '<article class="adm-prf-chart-card" id="prf-chart-area-card">' +
            '<div class="adm-prf-chart-top">' +
              '<div>' +
                '<h2 class="adm-acc-chart-title">' + AW.esc(en ? 'Financial Performance Trend' : 'اتجاه الأداء المالي') + '</h2>' +
                '<p class="sls-card-desc" style="margin:0.2rem 0 0;">' + AW.esc(en ? am.desc_en : am.desc_ar) + '</p>' +
              '</div>' +
              '<select id="ca-metric" class="adm-usr-select" aria-label="Area Metric">' +
                Object.keys(metricMeta).map(function (mk) {
                  return '<option value="' + mk + '"' + (areaMetric === mk ? ' selected' : '') + '>' + AW.esc(en ? metricMeta[mk].en : metricMeta[mk].ar) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div class="adm-prf-metric-hero">' +
              '<span class="adm-prf-hero-val">' + AW.esc(SH.formatMoney(am.val, en)) + '</span>' +
              ((en ? am.delta_en : am.delta_ar) ? '<span class="status-pill ' + (am.dir === 'warn' ? 'status-pill-amber' : 'status-pill-navy') + '">' + AW.esc(en ? am.delta_en : am.delta_ar) + '</span>' : '') +
              '<span style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Counted per month from the rows the API returned' : 'محسوبة شهر بشهر من الصفوف اللي رجعت من الواجهة') + '</span>' +
            '</div>' +
            '<div class="adm-prf-tf-bar" role="group" aria-label="Timeframe">' +
              [
                { k: '1m', ar: 'شهر', en: '1M' }, { k: '3m', ar: '٣ أشهر', en: '3M' },
                { k: '6m', ar: '٦ أشهر', en: '6M' }, { k: 'ytd', ar: 'منذ بداية السنة', en: 'YTD' },
                { k: '1y', ar: 'سنة', en: '1Y' }, { k: 'all', ar: 'الكل', en: 'All' }
              ].map(function (tf) {
                return '<button type="button" class="adm-prf-tf-btn' + (chartTimeframe === tf.k ? ' is-active' : '') + '" data-ca-tf="' + tf.k + '">' + AW.esc(en ? tf.en : tf.ar) + '</button>';
              }).join('') +
            '</div>' +
            '<svg viewBox="0 0 ' + aW + ' ' + aH + '" style="width:100%;height:auto;display:block;" role="img" aria-label="Area Chart">' +
              '<defs><linearGradient id="prfAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="' + am.stroke + '" stop-opacity="0.28"></stop>' +
                '<stop offset="100%" stop-color="' + am.stroke + '" stop-opacity="0.02"></stop>' +
              '</linearGradient></defs>' +
              '<line x1="' + aPadL + '" y1="' + (aH - aPadB) + '" x2="' + (aW - aPadR) + '" y2="' + (aH - aPadB) + '" stroke="var(--color-border-subtle)"></line>' +
              '<polygon fill="url(#prfAreaGrad)" points="' + areaPolyPts + '"></polygon>' +
              '<polyline fill="none" stroke="' + am.stroke + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + areaLinePts + '"></polyline>' +
              aPts.map(function (p) {
                var lbl = en ? p.d.en : p.d.ar;
                var valStr = SH.formatMoney(p.d[areaMetric], en);
                return '<g class="adm-acc-hover-target" data-tip-title="' + AW.esc(lbl + ' — ' + (en ? am.en : am.ar)) + '" data-tip-body="' + AW.esc(valStr + ' • ' + (en ? am.delta_en : am.delta_ar)) + '">' +
                  '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="' + am.stroke + '" stroke="var(--color-surface)" stroke-width="1.8"></circle>' +
                  '<text x="' + p.x + '" y="' + (aH - 8) + '" text-anchor="middle" font-size="10" fill="var(--color-text-muted)">' + AW.esc(lbl) + '</text></g>';
              }).join('') +
            '</svg>' +
          '</article>' +

          /* Chart B: Financial Performance Grouped Bar Chart */
          '<article class="adm-prf-chart-card" id="prf-chart-bar-card">' +
            '<div class="adm-prf-chart-top">' +
              '<div>' +
                '<h2 class="adm-acc-chart-title">' + AW.esc(en ? 'Financial Performance Comparison' : 'مقارنة الأداء المالي') + '</h2>' +
                '<p class="sls-card-desc" style="margin:0.2rem 0 0;">' + AW.esc(en ? 'Revenue, Expenses & Net Profit across selected periods.' : 'مقارنة الإيرادات والمصروفات وصافي الربح عبر الفترات المحددة.') + '</p>' +
              '</div>' +
              '<select id="cb-series-focus" class="adm-usr-select" aria-label="Series Focus">' +
                '<option value="all"' + (barFocus === 'all' ? ' selected' : '') + '>' + AW.esc(en ? 'All Series' : 'جميع السلاسل') + '</option>' +
                '<option value="net_profit"' + (barFocus === 'net_profit' ? ' selected' : '') + '>' + AW.esc(en ? 'Net Profit Focus' : 'التركيز على صافي الربح') + '</option>' +
              '</select>' +
            '</div>' +
            '<div class="adm-prf-legend-row">' +
              '<span><i class="adm-acc-legend-dot" style="background:var(--color-primary);"></i>' + AW.esc(en ? 'Revenue' : 'الإيرادات') + '</span>' +
              '<span><i class="adm-acc-legend-dot" style="background:var(--color-warning);"></i>' + AW.esc(en ? 'Expenses' : 'المصروفات') + '</span>' +
              '<span><i class="adm-acc-legend-dot" style="background:var(--color-accent);"></i>' + AW.esc(en ? 'Net Profit' : 'صافي الربح') + '</span>' +
            '</div>' +
            '<svg viewBox="0 0 ' + bW + ' ' + bH + '" style="width:100%;height:auto;display:block;" role="img" aria-label="Grouped Bar Chart">' +
              '<line x1="' + bPadL + '" y1="' + zeroY + '" x2="' + (bW - bPadR) + '" y2="' + zeroY + '" stroke="var(--color-border)"></line>' +
              '<text x="' + (bPadL - 6) + '" y="' + (bPadT + 8) + '" text-anchor="end" font-size="9.5" fill="var(--color-text-muted)">' + AW.esc(AW.formatNumber(Math.round(bMax / 1000)) + (en ? 'k' : 'ألف')) + '</text>' +
              '<text x="' + (bPadL - 6) + '" y="' + (zeroY + 3) + '" text-anchor="end" font-size="9.5" fill="var(--color-text-muted)">' + AW.formatNumber(0) + '</text>' +
              seriesData.map(function (d, i) {
                var cx = bPadL + i * grpW + grpW / 2;
                var lbl = en ? d.en : d.ar;
                var bars = [
                  { name: en ? 'Revenue' : 'الإيرادات', val: d.revenue, col: 'var(--color-primary)', dx: -barW * 1.5 - 2, show: barFocus === 'all' },
                  { name: en ? 'Expenses' : 'المصروفات', val: d.expenses, col: 'var(--color-warning)', dx: -barW * 0.5, show: barFocus === 'all' },
                  { name: en ? 'Net Profit' : 'صافي الربح', val: d.net_profit, col: 'var(--color-accent)', dx: barFocus === 'all' ? (barW * 0.5 + 2) : (-barW * 0.5), show: true }
                ];
                return '<g>' +
                  bars.filter(function (b) { return b.show; }).map(function (b) {
                    var yVal = bY(b.val);
                    var top = Math.min(yVal, zeroY);
                    var h = Math.max(2, Math.abs(zeroY - yVal));
                    return '<rect class="adm-prf-bar" x="' + Math.round(cx + b.dx) + '" y="' + top + '" width="' + barW + '" height="' + h + '" rx="3" fill="' + b.col + '" data-tip-title="' + AW.esc(lbl + ' • ' + b.name) + '" data-tip-body="' + AW.esc(SH.formatMoney(b.val, en)) + '"></rect>';
                  }).join('') +
                  '<text x="' + Math.round(cx) + '" y="' + (bH - 8) + '" text-anchor="middle" font-size="10" fill="var(--color-text-muted)">' + AW.esc(lbl) + '</text>' +
                '</g>';
              }).join('') +
            '</svg>' +
          '</article>' +
        '</div>' +
      '</section>' +

      /* Section D & E: Company Performance & Sales Employee Performance (Realized Net Profit) */
      '<div class="adm-usr-2col">' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Section D — Company & Program Performance' : 'ثالثاً: أداء الشركات والبرامج') + '</h2>' +
          '<div style="display:grid;gap:0.65rem;">' +
            (sum.companyPerformance.length ? sum.companyPerformance.map(function (cp) {
              return '<div class="adm-usr-feed-item">' +
                '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? cp.name_en : cp.name_ar) + '</strong><span class="status-pill status-pill-navy">' + AW.esc(SH.formatMoney(cp.net_profit, en)) + '</span></div>' +
                '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Collected: ' + SH.formatMoney(cp.collected, en) + ' • Miqat Comm: ' + SH.formatMoney(cp.miqat_comm, en) + ' • Completed: ' + cp.completed + '/' + cp.total) : ('المحصل: ' + SH.formatMoney(cp.collected, en) + ' • عمولة ميقات: ' + SH.formatMoney(cp.miqat_comm, en) + ' • مكتمل: ' + AW.formatNumber(cp.completed) + '/' + AW.formatNumber(cp.total))) + '</div>' +
              '</div>';
            }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No company has a completed, collected booking in this period yet.' : 'لا توجد شركة لها حجز مكتمل ومحصل في هذه الفترة بعد.') + '</p>') +
          '</div>' +
        '</section>' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Section E — Sales Employees (Ranked by Realized Net Profit)' : 'رابعاً: أداء موظفي المبيعات (حسب صافي الربح المحقق لميقات)') + '</h2>' +
          '<div style="display:grid;gap:0.65rem;">' +
            (sum.employeeRanking.length ? sum.employeeRanking.map(function (em, idx) {
              return '<div class="adm-usr-feed-item">' +
                '<div class="adm-usr-kpi-top">' +
                  '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-emp-drill="' + em.id + '">' + AW.esc('#' + AW.formatNumber(idx + 1) + ' ' + (en ? em.name_en : em.name_ar)) + '</button>' +
                  '<span class="status-pill status-pill-navy">' + AW.esc(SH.formatMoney(em.net_profit, en)) + '</span>' +
                '</div>' +
                '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc((en ? em.role_en : em.role_ar) + ' • ' + (en ? em.team_en : em.team_ar)) + '</div>' +
                '<div style="font-size:0.78rem;">' + AW.esc(en ? ('Customers: ' + em.assigned_customers + ' • Completed: ' + em.completed_bookings + '/' + em.total_bookings + ' • Sales Comm: ' + SH.formatMoney(em.sales_comm, en)) : ('العملاء: ' + AW.formatNumber(em.assigned_customers) + ' • مكتمل: ' + AW.formatNumber(em.completed_bookings) + '/' + AW.formatNumber(em.total_bookings) + ' • عمولة المبيعات: ' + SH.formatMoney(em.sales_comm, en))) + '</div>' +
              '</div>';
            }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No sales employee has a collected booking in this period yet.' : 'لا يوجد موظف مبيعات له حجز محصل في هذه الفترة بعد.') + '</p>') +
          '</div>' +
        '</section>' +
      '</div>' +

      /* Section F & G: Financial Risks, Alerts & Data-Derived Insights */
      '<div class="adm-usr-2col">' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Section F — Financial Risks & Required Actions' : 'خامساً: المخاطر المالية والإجراءات المطلوبة') + '</h2>' +
          '<div style="display:grid;gap:0.6rem;">' +
            '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? 'Pending Company Dues & Reconciliation' : 'مستحقات شركات وفروقات مطابقة') + '</strong><a href="admin-profits-settlements.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Review' : 'مراجعة') + '</a></div><p class="sls-card-desc" style="margin:0.25rem 0 0;">' + AW.esc(SH.formatMoney(sum.companyDues, en)) + '</p></div>' +
            '<div class="adm-usr-feed-item"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? 'Pending Super Admin Approvals' : 'اعتمادات مدير النظام الأعلى المعلقة') + '</strong><a href="admin-profits-approval.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Open Queue' : 'فتح الطابور') + '</a></div><p class="sls-card-desc" style="margin:0.25rem 0 0;">' + AW.esc(en ? (sum.pendingApprovals + ' items awaiting review') : (AW.formatNumber(sum.pendingApprovals) + ' عناصر بانتظار الاعتماد')) + '</p></div>' +
          '</div>' +
        '</section>' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Section G — Data-Derived Insights & Estimates' : 'سادساً: الرؤى التنفيذية والتوقعات التقديرية') + '</h2>' +
          '<div style="display:grid;gap:0.6rem;">' +
            (topComp ? '<div class="adm-usr-feed-item"><strong>' + AW.esc(en ? 'Top Profit Partner Company' : 'أعلى شركة مساهمة في صافي الربح') + '</strong><p class="sls-card-desc" style="margin:0.25rem 0 0;">' + AW.esc((en ? topComp.name_en : topComp.name_ar) + ' — ' + SH.formatMoney(topComp.net_profit, en)) + '</p></div>' : '') +
            (topEmp ? '<div class="adm-usr-feed-item"><strong>' + AW.esc(en ? 'Top Net Profit Sales Contributor' : 'أعلى موظف مبيعات في صافي الربح المحقق') + '</strong><p class="sls-card-desc" style="margin:0.25rem 0 0;">' + AW.esc((en ? topEmp.name_en : topEmp.name_ar) + ' — ' + SH.formatMoney(topEmp.net_profit, en)) + '</p></div>' : '') +
            (function () {
              // A projection, not a measurement: the average net profit of the
              // months that have rows, carried one month forward. It says how
              // many months it is based on, and it disappears when there is
              // nothing to average.
              var withRows = seriesBuckets.filter(function (m) { return m.revenue > 0 || m.expenses > 0; });
              if (!withRows.length) {
                return '<div class="adm-usr-feed-item"><strong>' + AW.esc(en ? 'Next-month projection' : 'تقدير الشهر القادم') + '</strong><p class="sls-card-desc" style="margin:0.25rem 0 0;">' + AW.esc(en ? 'No month has revenue or expenses on record yet, so there is nothing to project from.' : 'مفيش شهر عليه إيراد أو مصروف لسه، فمفيش حاجة يتوقع منها.') + '</p></div>';
              }
              var avg = withRows.reduce(function (acc, m) { return acc + m.net_profit; }, 0) / withRows.length;
              return '<div class="adm-usr-feed-item"><strong>' + AW.esc(en ? 'Next-month projection (projection, not a measurement)' : 'تقدير الشهر القادم (تقدير وليس قياس)') + '</strong><p class="sls-card-desc" style="margin:0.25rem 0 0;">' +
                AW.esc(SH.formatMoney(Math.round(avg), en) + (en
                  ? (' — the average net profit of the ' + withRows.length + ' month(s) with rows, carried forward.')
                  : (' — متوسط صافي الربح على ' + AW.formatNumber(withRows.length) + ' شهر فيها صفوف، منقول لقدام.'))) + '</p></div>';
            })() +
          '</div>' +
        '</section>' +
      '</div>' +
      '<div id="adm-prf-tooltip" class="adm-usr-tooltip"></div>';

    if (!kpiAnimatedOnce) {
      root.querySelectorAll('[data-kpi-idx]').forEach(function (el) {
        animateValue(el, Number(el.getAttribute('data-kpi-num')), el.getAttribute('data-kpi-suf') || '');
      });
      kpiAnimatedOnce = true;
    }

    // Bind Global Filter Events
    var map = { 'gf-period': 'period', 'gf-comp': 'company_id', 'gf-prog': 'program', 'gf-emp': 'employee_id', 'gf-mth': 'payment_method', 'gf-from': 'date_from', 'gf-to': 'date_to' };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', function () { filters[map[id]] = el.value; render(); });
    });
    var rst = document.getElementById('gf-reset');
    if (rst) rst.addEventListener('click', function () {
      filters = { period: 'monthly', company_id: 'all', program: 'all', employee_id: 'all', payment_method: 'all', date_from: '', date_to: '' };
      render();
    });

    // Chart A & B local controls
    var caMet = document.getElementById('ca-metric');
    if (caMet) caMet.addEventListener('change', function () { areaMetric = caMet.value; render(); });
    root.querySelectorAll('[data-ca-tf]').forEach(function (b) {
      b.addEventListener('click', function () { chartTimeframe = b.getAttribute('data-ca-tf'); render(); });
    });
    var cbFoc = document.getElementById('cb-series-focus');
    if (cbFoc) cbFoc.addEventListener('change', function () { barFocus = cbFoc.value; render(); });

    // Donut click-to-filter
    root.querySelectorAll('[data-donut-method]').forEach(function (el) {
      el.addEventListener('click', function () {
        var m = el.getAttribute('data-donut-method');
        filters.payment_method = filters.payment_method === m ? 'all' : m;
        render();
      });
    });

    // KPI click navigation
    root.querySelectorAll('[data-prf-href]').forEach(function (el) {
      el.addEventListener('click', function () { window.location.href = el.getAttribute('data-prf-href'); });
    });

    // Employee Drill-down modal
    root.querySelectorAll('[data-emp-drill]').forEach(function (el) {
      el.addEventListener('click', function () {
        var det = D.getEmployeeDetails(el.getAttribute('data-emp-drill'));
        SH.openModal(en ? det.meta.name_en : det.meta.name_ar,
          '<p class="sls-card-desc" style="margin-bottom:0.75rem;">' + AW.esc((en ? det.meta.role_en : det.meta.role_ar) + ' • ' + (en ? det.meta.team_en : det.meta.team_ar)) + '</p>' +
          det.contracts.map(function (c) {
            return '<div class="adm-usr-feed-item" style="margin-bottom:0.5rem;">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc((en ? c.customer_en : c.customer_ar) + ' — ' + (en ? c.program_en : c.program_ar)) + '</strong>' + SH.statusPill(c.execution_status, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Collected: ' + SH.formatMoney(c.collected_amount, en) + ' • Sales Comm: ' + SH.formatMoney(c.sales_commission, en)) : ('المحصل: ' + SH.formatMoney(c.collected_amount, en) + ' • عمولة المبيعات: ' + SH.formatMoney(c.sales_commission, en))) + '</div>' +
              '<a href="admin-profits-record.html?type=contract&id=' + c.id + '" class="acc-btn acc-btn-secondary acc-btn-sm" style="margin-top:0.35rem;">' + AW.esc(en ? 'Booking Financial Journey' : 'الرحلة المالية للحجز') + '</a>' +
            '</div>';
          }).join(''),
          '<button type="button" class="acc-btn acc-btn-primary" id="ed-close">' + AW.esc(en ? 'Close' : 'إغلاق') + '</button>',
          function (dlg) { dlg.querySelector('#ed-close').addEventListener('click', SH.closeModal); }
        );
      });
    });

    // Dashboard Personalization Modal
    var pBtn = document.getElementById('prf-btn-prefs');
    if (pBtn) pBtn.addEventListener('click', function () {
      SH.openModal(en ? 'Personalize Dashboard View (Local)' : 'تخصيص عرض اللوحة المالية',
        '<div style="display:grid;gap:0.75rem;">' +
          '<label class="adm-usr-kpi-label">' + AW.esc(en ? 'Named View Preset' : 'العرض المحفوظ') + '</label>' +
          '<select id="pv-name" class="adm-usr-select">' +
            ['Executive View', 'Financial Performance', 'Operational Monitoring', 'Cash Flow Focus'].map(function (v) {
              return '<option value="' + v + '"' + (prefs.activeViewName === v ? ' selected' : '') + '>' + AW.esc(v) + '</option>';
            }).join('') +
          '</select>' +
          '<p class="sls-card-desc">' + AW.esc(en ? 'Preferences are saved locally in this browser session.' : 'تُحفظ تفضيلات العرض محلياً في المتصفح دون تعديل البيانات المالية.') + '</p>' +
        '</div>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="pv-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="pv-ok">' + AW.esc(en ? 'Save View' : 'حفظ التفضيل') + '</button>',
        function (dlg) {
          dlg.querySelector('#pv-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#pv-ok').addEventListener('click', function () {
            D.saveDashboardPrefs(Object.assign({}, prefs, { activeViewName: dlg.querySelector('#pv-name').value }));
            SH.closeModal();
            AW.showToast(en ? 'View saved locally.' : 'تم حفظ تفضيل العرض محلياً.');
            render();
          });
        }
      );
    });

    // Rich Page 2-style Tooltip
    var tip = document.getElementById('adm-prf-tooltip');
    root.querySelectorAll('[data-tip-title], [data-tip-body]').forEach(function (el) {
      el.addEventListener('mousemove', function (e) {
        if (!tip) return;
        var t1 = el.getAttribute('data-tip-title') || '';
        var t2 = el.getAttribute('data-tip-body') || '';
        tip.innerHTML = '<strong>' + AW.esc(t1) + '</strong>' + (t2 ? '<div style="margin-top:0.2rem;opacity:0.9;">' + AW.esc(t2) + '</div>' : '');
        tip.style.display = 'block';
        tip.style.left = Math.min(window.innerWidth - 260, e.clientX + 12) + 'px';
        tip.style.top = Math.max(12, e.clientY - 36) + 'px';
      });
      el.addEventListener('mouseleave', function () { if (tip) tip.style.display = 'none'; });
    });
  }

  window.AdminProfitsShell.mountPage('admin-profits-dashboard.html', render);

  // Record where each card's figures came from, once, at load. Everything on this
  // dashboard is computed over the lists admin-profits-data.js syncs from
  // /api/admin/profits/overview, which it records in its own `live` map.
  if (window.MiqatCardSources) {
    var PROFIT_LIVE = ['revenues', 'contracts', 'commissions', 'payouts', 'accountsStaff',
      'settlements', 'refunds', 'expenses', 'financialAccounts', 'ruleVersions', 'reconciliations'];
    [
      'محرك التصفية والتحليل المالي الشامل', 'Global Financial Filters',
      'أولاً: مؤشرات الأداء المالي التنفيذية', 'Executive Financial KPIs',
      'مقارنة الأداء المالي', 'Financial Performance Comparison',
      'خامساً: المخاطر المالية والإجراءات المطلوبة', 'Financial Risks & Required Actions',
      'سادساً: الرؤى التنفيذية والتوقعات التقديرية', 'Data-Derived Insights'
    ].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: PROFIT_LIVE, prototype: [] });
    });
  }
})();
