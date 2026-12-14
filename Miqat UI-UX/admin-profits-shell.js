/* ==========================================================================
   Miqat Admin Workspace — Page 6: My Profits Shared Hybrid Shell & UI Helpers
   Reuses AdminWorkspace; enforces Super Admin visibility; zero duplicate shells.
   ========================================================================== */
(function () {
  'use strict';

  var GROUPS = [
    {
      id: 'exec', ar: '١. القيادة والربحية', en: '1. Dashboard & Profitability',
      links: [
        { href: 'admin-profits-dashboard.html', ar: 'لوحة الأرباح المالية', en: 'Financial Dashboard' },
        { href: 'admin-profits-revenue.html', ar: 'مركز الإيرادات والتحصيل', en: 'Revenue & Income' },
        { href: 'admin-profits-profitability.html', ar: 'تحليل الربحية', en: 'Profitability Analysis' },
        { href: 'admin-profits-compare.html', ar: 'مقارنة الفترات', en: 'Period Comparison' }
      ]
    },
    {
      id: 'comm', ar: '٢. العمولات والرواتب والصرف', en: '2. Commissions & Compensation',
      links: [
        { href: 'admin-profits-commissions.html', ar: 'إدارة العمولات', en: 'Commission Management' },
        { href: 'admin-profits-compensation.html', ar: 'رواتب ومكافآت الموظفين', en: 'Staff Compensation' },
        { href: 'admin-profits-payouts.html', ar: 'صرف العمولات والمكافآت', en: 'Commission & Bonus Payouts' }
      ]
    },
    {
      id: 'ops', ar: '٣. التسويات والمرتجعات والعقود', en: '3. Settlements, Refunds & Contracts',
      links: [
        { href: 'admin-profits-settlements.html', ar: 'تسويات وتحويلات الشركات', en: 'Company Settlements' },
        { href: 'admin-profits-refunds.html', ar: 'المرتجعات والخسائر المالية', en: 'Refunds & Losses' },
        { href: 'admin-profits-contracts.html', ar: 'العقود والالتزامات المالية', en: 'Contracts & Obligations' },
        { href: 'admin-profits-expenses.html', ar: 'المصروفات التشغيلية', en: 'Operating Expenses' }
      ]
    },
    {
      id: 'gov', ar: '٤. المطابقة والتقارير والحوكمة', en: '4. Reconciliation, Reports & Governance',
      links: [
        { href: 'admin-profits-reconciliation.html', ar: 'المطابقة المالية', en: 'Financial Reconciliation' },
        { href: 'admin-profits-reports.html', ar: 'التقارير والتحليلات', en: 'Reports & Analytics' },
        { href: 'admin-profits-governance.html', ar: 'الحوكمة والتدقيق المالي', en: 'Governance & Audit' },
        { href: 'admin-profits-settings.html', ar: 'الإعدادات وسلامة البيانات', en: 'Settings & Integrity' }
      ]
    }
  ];

  var EXTRA_TITLES = {
    'admin-profits-record.html': { ar: 'تفاصيل السجل المالي', en: 'Financial Record Details' },
    'admin-profits-approval.html': { ar: 'تفاصيل المراجعة والاعتماد', en: 'Approval & Review Details' }
  };

  var navExpanded = true;

  function isSuperAdmin() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    if (!u) return true;
    return u.id === 'ADM-1' || u.sub_type === 'super_admin' || u.is_super_admin === true || u.role === 'admin' || u.role === 'super_admin';
  }

  function renderHybridNav(activeHref) {
    var host = document.getElementById('adm-prf-hybrid-nav');
    if (!host || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace, en = AW.isEn();

    var activeGroup = GROUPS[0];
    var activeLink = EXTRA_TITLES[activeHref] || GROUPS[0].links[0];
    GROUPS.forEach(function (g) {
      g.links.forEach(function (l) {
        if (l.href === activeHref) { activeGroup = g; activeLink = l; }
      });
    });

    host.innerHTML =
      '<nav class="adm-usr-breadcrumbs" aria-label="Breadcrumb">' +
        '<a href="admin-control-center.html">' + AW.esc(en ? 'Control Center' : 'مركز التحكم') + '</a>' +
        '<span aria-hidden="true">/</span>' +
        '<a href="admin-profits-dashboard.html">' + AW.esc(en ? 'My Profits' : 'أرباحي') + '</a>' +
        '<span aria-hidden="true">/</span>' +
        '<span>' + AW.esc(en ? activeLink.en : activeLink.ar) + '</span>' +
      '</nav>' +
      '<div class="adm-acc-row-actions" style="justify-content:space-between;">' +
        '<div class="adm-usr-group-bar">' +
          GROUPS.map(function (g) {
            var act = g.id === activeGroup.id ? ' is-active' : '';
            return '<a href="' + g.links[0].href + '" class="adm-usr-group-btn' + act + '">' + AW.esc(en ? g.en : g.ar) + '</a>';
          }).join('') +
        '</div>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-prf-nav-toggle">' +
          (navExpanded ? (en ? 'Collapse Sub-links' : 'طي الروابط الفرعية') : (en ? 'Expand Sub-links' : 'توسيع الروابط الفرعية')) +
        '</button>' +
      '</div>' +
      '<div class="adm-usr-sublinks' + (navExpanded ? '' : ' is-collapsed') + '">' +
        activeGroup.links.map(function (l) {
          var cur = l.href === activeHref;
          return '<a href="' + l.href + '" class="adm-sec-link' + (cur ? ' is-active' : '') + '"' + (cur ? ' aria-current="page"' : '') + '>' + AW.esc(en ? l.en : l.ar) + '</a>';
        }).join('') +
      '</div>';

    var btn = document.getElementById('adm-prf-nav-toggle');
    if (btn) btn.addEventListener('click', function () { navExpanded = !navExpanded; renderHybridNav(activeHref); });
  }

  function formatMoney(amount, en) {
    var AW = window.AdminWorkspace;
    var num = Number(amount || 0);
    return AW.formatNumber(Math.round(num)) + ' ' + (en ? 'EGP' : 'ج.م');
  }

  function statusPill(status, en) {
    var map = {
      paid: { ar: 'مصروف / مدفوع', en: 'Paid', cls: 'status-pill-navy' },
      approved: { ar: 'معتمد', en: 'Approved', cls: 'status-pill-navy' },
      completed: { ar: 'مكتمل', en: 'Completed', cls: 'status-pill-navy' },
      verified: { ar: 'موثق ومطابق', en: 'Verified', cls: 'status-pill-navy' },
      payout_eligible: { ar: 'مستحق للصرف', en: 'Payout-Eligible', cls: 'status-pill-navy' },
      resolved: { ar: 'تمت التسوية', en: 'Resolved', cls: 'status-pill-navy' },
      awaiting_approval: { ar: 'بانتظار الاعتماد', en: 'Awaiting Approval', cls: 'status-pill-blue' },
      pending: { ar: 'قيد المراجعة', en: 'Pending', cls: 'status-pill-blue' },
      pending_approval: { ar: 'بانتظار الاعتماد', en: 'Awaiting Approval', cls: 'status-pill-blue' },
      draft: { ar: 'مسودة', en: 'Draft', cls: 'status-pill-slate' },
      in_review: { ar: 'قيد الفحص', en: 'In Review', cls: 'status-pill-blue' },
      earned: { ar: 'مكتسب', en: 'Earned', cls: 'status-pill-blue' },
      not_eligible: { ar: 'غير مستحق للصرف بعد', en: 'Not Yet Eligible', cls: 'status-pill-amber' },
      discrepancy: { ar: 'فرق مطابقة', en: 'Discrepancy', cls: 'status-pill-amber' },
      high: { ar: 'مرتفع', en: 'High', cls: 'status-pill-amber' },
      medium: { ar: 'متوسط', en: 'Medium', cls: 'status-pill-blue' },
      low: { ar: 'منخفض', en: 'Low', cls: 'status-pill-navy' },
      returned: { ar: 'مرتجع للمراجعة', en: 'Returned', cls: 'status-pill-amber' },
      rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'status-pill-slate' },
      // A rule version that an newer one replaced was never refused: it ran its
      // window and ended the day before the next version started.
      superseded: { ar: 'مستبدلة', en: 'Superseded', cls: 'status-pill-slate' },
      // the contract's own states (one contract per booking, scan or e-signature)
      draft: { ar: 'مسودة', en: 'Draft', cls: 'status-pill-slate' },
      sent: { ar: 'مُرسل للعميل', en: 'Sent', cls: 'status-pill-blue' },
      signed: { ar: 'موقّع', en: 'Signed', cls: 'status-pill-navy' },
      cancelled: { ar: 'ملغي', en: 'Cancelled', cls: 'status-pill-slate' }
    };
    var m = map[status] || { ar: status, en: status, cls: 'status-pill-slate' };
    return '<span class="status-pill ' + m.cls + '">' + window.AdminWorkspace.esc(en ? m.en : m.ar) + '</span>';
  }

  function renderSearchBox(id, value, placeholder) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-usr-search-wrap">' +
      '<span class="adm-usr-search-icon" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
      '<input type="search" id="' + AW.esc(id) + '" class="adm-usr-search-input" value="' + AW.esc(value || '') + '" placeholder="' + AW.esc(placeholder) + '" aria-label="' + AW.esc(placeholder) + '">' +
      (value ? '<button type="button" class="adm-usr-search-clear" id="' + AW.esc(id + '-clear') + '" aria-label="Clear">&#10005;</button>' : '') +
    '</div>';
  }

  function ensureModal() {
    var dlg = document.getElementById('adm-prf-modal');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'adm-prf-modal';
    dlg.className = 'adm-usr-dialog';
    dlg.setAttribute('aria-labelledby', 'adm-prf-modal-title');
    dlg.innerHTML =
      '<div class="adm-usr-dialog-head">' +
        '<h1 id="adm-prf-modal-title" class="sls-card-title">--</h1>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-prf-modal-x">&#10005;</button>' +
      '</div>' +
      '<div class="adm-usr-dialog-body" id="adm-prf-modal-body"></div>' +
      '<div class="adm-usr-dialog-foot" id="adm-prf-modal-foot"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () { dlg.returnValue = ''; });
    dlg.querySelector('#adm-prf-modal-x').addEventListener('click', function () { dlg.close('cancel'); });
    return dlg;
  }

  function openModal(title, bodyHtml, footHtml, onMount) {
    var dlg = ensureModal();
    dlg.querySelector('#adm-prf-modal-title').textContent = title;
    dlg.querySelector('#adm-prf-modal-body').innerHTML = bodyHtml;
    dlg.querySelector('#adm-prf-modal-foot').innerHTML = footHtml || '';
    if (typeof onMount === 'function') onMount(dlg);
    if (!dlg.open) dlg.showModal();
  }

  function closeModal() {
    var dlg = document.getElementById('adm-prf-modal');
    if (dlg && dlg.open) dlg.close('close');
  }

  function downloadCsv(filename, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  function mountPage(routeHref, renderFn) {
    document.addEventListener('DOMContentLoaded', async function () {
      var AW = window.AdminWorkspace;
      if (!AW) return;
      try { await AW.init({ pageTitleAr: 'أرباحي — الإدارة المالية | مركز تحكم ميقات', pageTitleEn: 'My Profits — Financial Oversight | Miqat Admin' }); } catch (_) {}

      function draw() {
        renderHybridNav(routeHref);
        var root = document.getElementById('prf-page-root');
        if (!isSuperAdmin() && root) {
          var en = AW.isEn();
          root.innerHTML =
            '<section class="sls-card">' +
              '<h1 class="acc-page-title">' + AW.esc(en ? 'My Profits — Restricted to Super Admin' : 'أرباحي — وصول مقيد للمشرف العام') + '</h1>' +
              '<p class="acc-page-subtitle">' + AW.esc(en ? 'Financial profit oversight is strictly restricted to Super Admin.' : 'الاطلاع المالي وإدارة الأرباح مقصور حصرياً على مدير النظام الأعلى.') + '</p>' +
              '<a href="admin-control-center.html" class="acc-btn acc-btn-primary acc-btn-sm" style="margin-top:0.75rem;">' + AW.esc(en ? 'Back to Control Center' : 'العودة إلى مركز التحكم') + '</a>' +
            '</section>';
          return;
        }
        // The live-only gate. Nothing on a profits page may be painted until a
        // read has answered: the page used to draw its prototype state at once
        // and keep it when the read failed, so a refused API left prototype
        // names, amounts and invoice numbers on the screen. Now the first paint
        // is the unmeasured state, the answer draws the page, and a failure says
        // so in one line.
        var live = window.ADMIN_PROFITS_LIVE || 'unknown';
        if (live !== 'ok') {
          var enLive = AW.isEn();
          if (root) {
            root.innerHTML =
              '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
                AW.esc(live === 'failed'
                  ? (enLive ? 'The data could not be read from the database. No figure is shown in its place.'
                            : 'تعذّرت قراءة البيانات من قاعدة البيانات. لا يُعرض أي رقم بدلاً منها.')
                  : (enLive ? 'Reading the data…' : 'جارٍ قراءة البيانات…')) +
              '</p></section>';
          }
          return;
        }
        if (typeof renderFn === 'function') renderFn();
      }
      AW.onRefresh(draw);
      draw();
    });
  }

  window.AdminProfitsShell = {
    GROUPS: GROUPS,
    isSuperAdmin: isSuperAdmin,
    renderHybridNav: renderHybridNav,
    formatMoney: formatMoney,
    statusPill: statusPill,
    renderSearchBox: renderSearchBox,
    openModal: openModal,
    closeModal: closeModal,
    downloadCsv: downloadCsv,
    mountPage: mountPage
  };
})();
