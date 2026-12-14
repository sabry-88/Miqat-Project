/* ==========================================================================
   Miqat Admin Workspace — Page 9: Daily Requests Shell, Navigation & Permissions
   ========================================================================== */
(function () {
  'use strict';

  var NAV_ITEMS = [
    { id: 'dashboard', href: 'admin-daily-requests.html', ar: 'لوحة التحكم التنفيذية', en: 'Executive Dashboard' },
    { id: 'leads', href: 'admin-daily-requests.html?view=leads', ar: 'مساحة العملاء المحتملين', en: 'Leads Workspace' },
    { id: 'distribution', href: 'admin-requests-distribution.html', ar: 'مركز التوزيع ومهلة الطلب', en: 'Distribution and request deadline' },
    { id: 'crm', href: 'admin-daily-requests.html?view=crm', ar: 'إدارة رحلة العميل CRM', en: 'CRM & Journey' },
    { id: 'marketing', href: 'admin-daily-requests.html?view=marketing', ar: 'التسويق والحملات', en: 'Marketing & Campaigns' },
    { id: 'ai', href: 'admin-requests-ai.html', ar: 'ذكاء التسويق AI', en: 'Unified AI Marketing' },
    { id: 'reports', href: 'admin-requests-reports.html', ar: 'التقارير والتصدير', en: 'Reports & Export' },
    { id: 'compare', href: 'admin-requests-compare.html', ar: 'مقارنة الفترات', en: 'Period Comparison' },
    { id: 'automation', href: 'admin-daily-requests.html?view=automation', ar: 'الإشعارات والأتمتة', en: 'Notifications & Tasks' },
    { id: 'integrations', href: 'admin-daily-requests.html?view=integrations', ar: 'التكاملات والاستيراد', en: 'Integrations & Import' },
    { id: 'permissions', href: 'admin-daily-requests.html?view=permissions', ar: 'طلبات الصلاحيات', en: 'Permission Requests' }
  ];

  var currentView = document.body.getAttribute('data-req-route') || 'dashboard';
  var handlers = {};

  function getPermissions() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    var role = u && (u.sub_type || u.role) ? (u.sub_type || u.role) : 'super_admin';
    var isSuper = !u || u.id === 'ADM-1' || role === 'super_admin' || role === 'admin';
    var isSalesAdmin = isSuper || role === 'sales_admin' || role === 'super_sales' || role === 'executive_admin';
    return {
      roleLabelAr: isSuper ? 'مدير النظام الأعلى / إدارة عليا' : (isSalesAdmin ? 'مشرف مبيعات (Sales Admin)' : 'مشاهد مقيد'),
      roleLabelEn: isSuper ? 'Super Admin' : (isSalesAdmin ? 'Sales Admin / Super Sales' : 'Restricted Viewer'),
      canViewLeads: true,
      canAssignLeads: isSalesAdmin,
      canReclaimOverdue: isSalesAdmin,
      canApproveBudgets: isSuper,
      canExecuteAi: isSalesAdmin,
      canApproveAiMaterial: isSuper,
      canExport: isSalesAdmin
    };
  }

  function statusPill(st, en) {
    var map = {
      new_lead: { cls: 'status-pill-gold', ar: 'طلب جديد', en: 'New Lead' },
      assigned: { cls: 'status-pill-navy', ar: 'تم التوزيع', en: 'Assigned' },
      contact_attempted: { cls: 'status-pill-gold', ar: 'محاولة تواصل', en: 'Contact Attempted' },
      contacted: { cls: 'status-pill-navy', ar: 'تم التواصل', en: 'Contacted' },
      interested: { cls: 'status-pill-navy', ar: 'مهتم', en: 'Interested' },
      qualified: { cls: 'status-pill-navy', ar: 'مؤهل', en: 'Qualified' },
      opportunity: { cls: 'status-pill-navy', ar: 'فرصة بيعية', en: 'Opportunity' },
      follow_up: { cls: 'status-pill-gold', ar: 'متابعة', en: 'Follow-up' },
      booking_in_progress: { cls: 'status-pill-gold', ar: 'جاري الحجز', en: 'Booking in Progress' },
      booked: { cls: 'status-pill-navy', ar: 'محجوز', en: 'Booked' },
      completed: { cls: 'status-pill-navy', ar: 'حجز مكتمل', en: 'Completed' },
      lost: { cls: 'status-pill-neutral', ar: 'مفقود', en: 'Lost' },
      re_engagement: { cls: 'status-pill-gold', ar: 'إعادة استهداف', en: 'Re-engagement' },
      hot: { cls: 'status-pill-gold', ar: 'ساخن', en: 'Hot' },
      warm: { cls: 'status-pill-navy', ar: 'دافئ', en: 'Warm' },
      cold: { cls: 'status-pill-neutral', ar: 'بارد', en: 'Cold' },
      available: { cls: 'status-pill-navy', ar: 'متاح', en: 'Available' },
      busy: { cls: 'status-pill-gold', ar: 'مشغول', en: 'Busy' },
      away: { cls: 'status-pill-neutral', ar: 'بالخارج', en: 'Away' },
      offline: { cls: 'status-pill-neutral', ar: 'غير متصل', en: 'Offline' },
      active: { cls: 'status-pill-navy', ar: 'نشطة', en: 'Active' },
      attention_needed: { cls: 'status-pill-gold', ar: 'تحتاج تدخل', en: 'Needs Attention' },
      pending_approval: { cls: 'status-pill-gold', ar: 'بانتظار الاعتماد', en: 'Pending Approval' },
      approved_ready: { cls: 'status-pill-navy', ar: 'معتمد للتنفيذ', en: 'Approved Ready' },
      executed: { cls: 'status-pill-navy', ar: 'تم التنفيذ', en: 'Executed' },
      rolled_back: { cls: 'status-pill-neutral', ar: 'تم التراجع', en: 'Rolled Back' },
      rejected: { cls: 'status-pill-neutral', ar: 'مرفوض', en: 'Rejected' },
      requires_auth: { cls: 'status-pill-gold', ar: 'يتطلب تصريح API', en: 'Requires Auth' },
      config_incomplete: { cls: 'status-pill-gold', ar: 'محاكاة / إعداد ناقص', en: 'Simulated / Incomplete' },
      connected_local: { cls: 'status-pill-navy', ar: 'متصل محلياً (نموذج)', en: 'Connected (Local Demo)' }
    };
    var cfg = map[st] || { cls: 'status-pill-neutral', ar: st, en: st };
    return '<span class="status-pill ' + cfg.cls + '">' + window.AdminWorkspace.esc(en ? cfg.en : cfg.ar) + '</span>';
  }

  function formatMoney(n, en) {
    var v = Math.round(Number(n) || 0);
    return window.AdminWorkspace.formatNumber(v) + (en ? ' EGP' : ' ج.م');
  }

  function renderSubNav() {
    var nav = document.getElementById('adm-req-hybrid-nav');
    if (!nav || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace, en = AW.isEn();
    nav.innerHTML =
      '<div class="adm-crt-subnav-row">' +
        NAV_ITEMS.map(function (item) {
          var act = item.id === currentView ? ' is-active' : '';
          var isSamePage = item.href.indexOf('admin-daily-requests.html') === 0 && (document.body.getAttribute('data-req-route') === 'dashboard' || window.location.pathname.indexOf('admin-daily-requests.html') >= 0);
          if (isSamePage && item.href.indexOf('admin-daily-requests.html') === 0) {
            return '<button type="button" class="adm-crt-subnav-link' + act + '" data-req-tab="' + item.id + '">' + AW.esc(en ? item.en : item.ar) + '</button>';
          }
          return '<a class="adm-crt-subnav-link' + act + '" href="' + item.href + '">' + AW.esc(en ? item.en : item.ar) + '</a>';
        }).join('') +
      '</div>';

    nav.querySelectorAll('[data-req-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigate(btn.getAttribute('data-req-tab'));
      });
    });
  }

  function navigate(viewId, params) {
    var standalone = {
      distribution: 'admin-requests-distribution.html',
      profile: 'admin-requests-profile.html',
      ai: 'admin-requests-ai.html',
      reports: 'admin-requests-reports.html',
      compare: 'admin-requests-compare.html'
    };
    if (standalone[viewId] && document.body.getAttribute('data-req-route') !== viewId) {
      var qs = params && params.id ? ('?id=' + encodeURIComponent(params.id)) : '';
      window.location.href = standalone[viewId] + qs;
      return;
    }
    currentView = viewId;
    renderSubNav();
    dispatch();
  }

  function register(id, fn) { handlers[id] = fn; }

  function dispatch() {
    var root = document.getElementById('req-page-root');
    if (!root) return;
    // One gate for every page in the requests module. The views below are built
    // from AdminRequestsData, whose state falls back to prototype rows; a read
    // that did not answer must not be painted as numbers. The permissions view
    // reads its own queue and refuses on its own read, so it is not gated here.
    var live = window.ADMIN_REQUESTS_LIVE || 'unknown';
    if (live !== 'ok' && currentView !== 'permissions') {
      var AW = window.AdminWorkspace;
      var en = AW && AW.isEn ? AW.isEn() : false;
      root.innerHTML = '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
        (live === 'failed'
          ? (en ? 'The data could not be read from the database. No figure is shown in its place.'
                : 'تعذّرت قراءة البيانات من قاعدة البيانات. لا يُعرض أي رقم بدلاً منها.')
          : (en ? 'Reading the data…' : 'جارٍ قراءة البيانات…')) +
        '</p></section>';
      return;
    }
    var fn = handlers[currentView] || handlers.dashboard;
    if (fn) {
      fn();
      bindTooltips(root);
      bindSearchClear(root);
      enhanceDates(root);
    }
  }

  function enhanceDates(root) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    var calSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
    var monthsAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var monthsEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var wkAr = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
    var wkEn = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

    root.querySelectorAll('input[type="date"]').forEach(function (inp) {
      if (inp.dataset.reqDateEnhanced) return;
      inp.dataset.reqDateEnhanced = '1';
      inp.type = 'hidden';

      var wrap = document.createElement('div');
      wrap.className = 'adm-crt-date-wrap';
      inp.parentNode.insertBefore(wrap, inp.nextSibling);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'adm-crt-date-btn';
      btn.setAttribute('aria-haspopup', 'dialog');
      wrap.appendChild(btn);

      function updateBtn() {
        btn.innerHTML = '<span>' + AW.esc(inp.value || (en ? 'Select date...' : 'اختر التاريخ...')) + '</span>' + calSvg;
      }
      updateBtn();

      var pop = null, viewYear, viewMonth;
      function closePop() { if (pop && pop.parentNode) pop.remove(); pop = null; }

      function renderPop() {
        if (!pop) return;
        var curDate = inp.value ? inp.value.slice(0, 10) : '';
        var firstDay = new Date(viewYear, viewMonth, 1).getDay();
        var daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        var todayIso = new Date().toISOString().slice(0, 10);
        var cells = '';
        for (var e = 0; e < firstDay; e++) cells += '<span></span>';
        for (var d = 1; d <= daysInMonth; d++) {
          var iso = viewYear + '-' + String(viewMonth + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
          var cls = 'adm-crt-cal-day' + (iso === curDate ? ' is-selected' : '') + (iso === todayIso ? ' is-today' : '');
          cells += '<button type="button" class="' + cls + '" data-cal-d="' + iso + '">' + AW.formatNumber(d) + '</button>';
        }
        pop.innerHTML =
          '<div class="adm-crt-cal-head">' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-cal-nav="-1">‹</button>' +
            '<strong style="font-size:0.82rem;">' + AW.esc((en ? monthsEn[viewMonth] : monthsAr[viewMonth]) + ' ' + AW.formatNumber(viewYear)) + '</strong>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-cal-nav="1">›</button>' +
          '</div>' +
          '<div class="adm-crt-cal-grid">' + (en ? wkEn : wkAr).map(function (w) { return '<div class="adm-crt-cal-wk">' + w + '</div>'; }).join('') + cells + '</div>' +
          '<div style="display:flex;justify-content:space-between;gap:0.4rem;padding-top:0.35rem;border-top:1px solid var(--color-border-subtle);">' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-cal-today>' + AW.esc(en ? 'Today' : 'اليوم') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-cal-clr>' + AW.esc(en ? 'Clear' : 'مسح') + '</button>' +
          '</div>';
        pop.querySelectorAll('[data-cal-nav]').forEach(function (nb) {
          nb.addEventListener('click', function (ev) {
            ev.stopPropagation();
            viewMonth += Number(nb.getAttribute('data-cal-nav'));
            if (viewMonth < 0) { viewMonth = 11; viewYear--; }
            if (viewMonth > 11) { viewMonth = 0; viewYear++; }
            renderPop();
          });
        });
        pop.querySelectorAll('[data-cal-d]').forEach(function (db) {
          db.addEventListener('click', function (ev) {
            ev.stopPropagation();
            inp.value = db.getAttribute('data-cal-d');
            updateBtn();
            inp.dispatchEvent(new Event('change', { bubbles: true }));
            closePop();
          });
        });
        pop.querySelector('[data-cal-today]').addEventListener('click', function (ev) {
          ev.stopPropagation();
          inp.value = todayIso;
          updateBtn();
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          closePop();
        });
        pop.querySelector('[data-cal-clr]').addEventListener('click', function (ev) {
          ev.stopPropagation();
          inp.value = '';
          updateBtn();
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          closePop();
        });
      }

      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (pop) { closePop(); return; }
        root.querySelectorAll('.adm-crt-cal-pop').forEach(function (p) { p.remove(); });
        var base = inp.value ? new Date(inp.value.slice(0, 10) + 'T12:00:00') : new Date(2026, 11, 1);
        if (isNaN(base.getTime())) base = new Date(2026, 11, 1);
        viewYear = base.getFullYear();
        viewMonth = base.getMonth();
        pop = document.createElement('div');
        pop.className = 'adm-crt-cal-pop';
        pop.setAttribute('role', 'dialog');
        wrap.appendChild(pop);
        renderPop();
      });
    });

    if (!window._reqCalDocBound) {
      window._reqCalDocBound = true;
      document.addEventListener('click', function (ev) {
        if (!ev.target.closest('.adm-crt-date-wrap')) {
          document.querySelectorAll('.adm-crt-cal-pop').forEach(function (p) { p.remove(); });
        }
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
          document.querySelectorAll('.adm-crt-cal-pop').forEach(function (p) { p.remove(); });
        }
      });
    }
  }

  function bindSearchClear(root) {
    root.querySelectorAll('.adm-crt-search-wrap').forEach(function (wrap) {
      var inp = wrap.querySelector('input');
      var clr = wrap.querySelector('.adm-crt-search-clr');
      if (!inp || !clr || clr.dataset.bound) return;
      clr.dataset.bound = '1';
      clr.style.display = inp.value ? 'inline-flex' : 'none';
      inp.addEventListener('input', function () { clr.style.display = inp.value ? 'inline-flex' : 'none'; });
      clr.addEventListener('click', function () {
        inp.value = '';
        clr.style.display = 'none';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.focus();
      });
    });
  }

  function bindTooltips(root) {
    var tipEl = document.getElementById('adm-crt-tooltip');
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'adm-crt-tooltip';
      tipEl.className = 'adm-crt-tooltip';
      tipEl.style.display = 'none';
      document.body.appendChild(tipEl);
    }
    root.querySelectorAll('[data-tip-title]').forEach(function (el) {
      if (el.dataset.tipBound) return;
      el.dataset.tipBound = '1';
      el.addEventListener('mouseenter', function () {
        var t = el.getAttribute('data-tip-title') || '';
        var b = el.getAttribute('data-tip-body') || '';
        tipEl.innerHTML = '<strong>' + window.AdminWorkspace.esc(t) + '</strong>' + (b ? '<div style="margin-top:2px;opacity:0.9;">' + window.AdminWorkspace.esc(b) + '</div>' : '');
        tipEl.style.display = 'block';
        var r = el.getBoundingClientRect();
        tipEl.style.top = Math.max(8, r.bottom + 8) + 'px';
        tipEl.style.left = Math.min(window.innerWidth - 250, Math.max(8, r.left)) + 'px';
      });
      el.addEventListener('mouseleave', function () { tipEl.style.display = 'none'; });
    });
  }

  function renderSearchInput(id, val, ph) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-crt-search-wrap">' +
      '<span class="adm-crt-search-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
      '<input id="' + AW.esc(id) + '" type="search" class="adm-usr-input adm-crt-search-input" value="' + AW.esc(val || '') + '" placeholder="' + AW.esc(ph || '') + '">' +
      '<button type="button" class="adm-crt-search-clr" aria-label="Clear">✕</button>' +
    '</div>';
  }

  function showToast(msg) {
    var old = document.getElementById('adm-crt-toast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'adm-crt-toast';
    el.className = 'adm-crt-toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, 3400);
  }

  function openModal(title, bodyHtml, footerHtml, onBind) {
    var old = document.getElementById('adm-req-modal');
    if (old) old.remove();
    var dlg = document.createElement('dialog');
    dlg.id = 'adm-req-modal';
    dlg.className = 'sls-dialog adm-confirm-modal';
    dlg.style.maxWidth = 'min(660px, calc(100vw - 2rem))';
    dlg.style.width = '100%';
    dlg.innerHTML =
      '<div class="adm-dialog-head" style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + window.AdminWorkspace.esc(title) + '</h2>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-req-modal-x">✕</button>' +
      '</div>' +
      '<div class="adm-dialog-body" style="max-height:70vh;overflow-y:auto;">' + bodyHtml + '</div>' +
      '<div class="adm-dialog-actions">' + (footerHtml || '') + '</div>';
    document.body.appendChild(dlg);
    dlg.querySelector('#adm-req-modal-x').addEventListener('click', closeModal);
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeModal(); });
    if (onBind) onBind(dlg);
    if (dlg.showModal) dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function closeModal() {
    var dlg = document.getElementById('adm-req-modal');
    if (!dlg) return;
    if (dlg.close) dlg.close();
    dlg.remove();
  }

  function boot() {
    if (!window.AdminWorkspace) return;
    var urlParams = new URLSearchParams(window.location.search);
    var qView = urlParams.get('view');
    if (qView && document.body.getAttribute('data-req-route') === 'dashboard') {
      currentView = qView;
    }
    // AdminWorkspace.init() ignores its argument, so the redraw has to be
    // registered on its own. Without this the data layer's sync resolves after
    // the first render and the page keeps showing the prototype list while the
    // note at the top says the page is read from the database.
    var redraw = function () { renderSubNav(); dispatch(); };
    if (window.AdminWorkspace.onRefresh) window.AdminWorkspace.onRefresh(redraw);
    var ready = window.AdminWorkspace.init();
    if (ready && ready.then) ready.then(redraw, redraw);
    renderSubNav();
    dispatch();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.AdminRequestsShell = {
    navigate: navigate,
    register: register,
    dispatch: dispatch,
    getPermissions: getPermissions,
    statusPill: statusPill,
    formatMoney: formatMoney,
    renderSearchInput: renderSearchInput,
    showToast: showToast,
    openModal: openModal,
    closeModal: closeModal
  };
})();
