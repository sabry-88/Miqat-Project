/* ==========================================================================
   Miqat Admin Workspace — Page 8: Add Account Shell, Sub-Nav, Modals & Toasts
   ========================================================================== */
(function () {
  'use strict';

  var ROUTES = [
    { id: 'dashboard', ar: 'لوحة الإنشاء', en: 'Dashboard' },
    { id: 'wizard_admin', ar: 'حساب إداري', en: 'Admin Account' },
    { id: 'wizard_accounts', ar: 'موظف حسابات', en: 'Accounts Employee' },
    { id: 'wizard_sales', ar: 'موظف مبيعات', en: 'Sales Employee' },
    { id: 'wizard_company', ar: 'حساب شركة', en: 'Company Account' },
    { id: 'permissions', ar: 'منشئ الصلاحيات والمعاينة', en: 'Permissions & Preview' },
    { id: 'ops', ar: 'الاعتماد والدعوات والأمان', en: 'Approvals, Invites & Security' },
    { id: 'audit', ar: 'المسودات والتدقيق', en: 'Drafts & Audit' }
  ];

  var currentRoute = 'dashboard';
  var handlers = {};
  var activeDraftId = null;

  function isSuperAdmin() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    if (!u) return true;
    return u.id === 'ADM-1' || u.sub_type === 'super_admin' || u.is_super_admin === true || u.role === 'admin' || u.role === 'super_admin';
  }

  function typeLabel(t, en) {
    var map = {
      admin: en ? 'Admin' : 'إداري',
      accounts_employee: en ? 'Accounts Employee' : 'موظف حسابات',
      sales_employee: en ? 'Sales Employee' : 'موظف مبيعات',
      company: en ? 'Company' : 'شركة',
      other: en ? 'Other' : 'أخرى'
    };
    return map[t] || t;
  }

  function statusPill(st, en) {
    var map = {
      active: { cls: 'status-pill-navy', ar: 'نشط', en: 'Active' },
      approved: { cls: 'status-pill-navy', ar: 'معتمد', en: 'Approved' },
      activated: { cls: 'status-pill-navy', ar: 'مفعّل', en: 'Activated' },
      pending_activation: { cls: 'status-pill-gold', ar: 'بانتظار التفعيل', en: 'Pending Activation' },
      under_review: { cls: 'status-pill-gold', ar: 'قيد المراجعة', en: 'Under Review' },
      needs_info: { cls: 'status-pill-gold', ar: 'يحتاج استكمال', en: 'Needs Info' },
      sent_expiring: { cls: 'status-pill-gold', ar: 'مرسلة (تنتهي قريباً)', en: 'Sent (Expiring)' },
      draft: { cls: 'status-pill-neutral', ar: 'مسودة', en: 'Draft' },
      restricted: { cls: 'status-pill-gold', ar: 'مقيد', en: 'Restricted' },
      suspended: { cls: 'status-pill-neutral', ar: 'معلق', en: 'Suspended' },
      rejected: { cls: 'status-pill-neutral', ar: 'مرفوض', en: 'Rejected' },
      revoked: { cls: 'status-pill-neutral', ar: 'ملغاة', en: 'Revoked' },
      no_login: { cls: 'status-pill-neutral', ar: 'بدون دخول', en: 'No Login' }
    };
    var cfg = map[st] || { cls: 'status-pill-neutral', ar: st, en: st };
    return '<span class="status-pill ' + cfg.cls + '">' + window.AdminWorkspace.esc(en ? cfg.en : cfg.ar) + '</span>';
  }

  function renderSubNav() {
    var nav = document.getElementById('adm-crt-hybrid-nav');
    if (!nav || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace, en = AW.isEn();
    nav.innerHTML =
      '<div class="adm-crt-subnav-row">' +
        ROUTES.map(function (r) {
          var act = r.id === currentRoute ? ' is-active' : '';
          return '<button type="button" class="adm-crt-subnav-link' + act + '" data-crt-nav="' + r.id + '">' + AW.esc(en ? r.en : r.ar) + '</button>';
        }).join('') +
      '</div>';

    nav.querySelectorAll('[data-crt-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigate(btn.getAttribute('data-crt-nav'));
      });
    });
  }

  function navigate(routeId, opts) {
    if (!ROUTES.some(function (r) { return r.id === routeId; })) routeId = 'dashboard';
    currentRoute = routeId;
    activeDraftId = opts && opts.draftId ? opts.draftId : null;
    document.body.setAttribute('data-crt-route', routeId);
    renderSubNav();
    dispatch();
  }

  function register(routeId, fn) {
    handlers[routeId] = fn;
  }

  function dispatch(isRefresh) {
    var AW = window.AdminWorkspace;
    var root = document.getElementById('crt-page-root');
    if (!root || !AW) return;

    if (!isSuperAdmin()) {
      var en = AW.isEn();
      root.innerHTML =
        '<section class="sls-card">' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Add Account — Super Admin Only' : 'إنشاء حساب — صلاحية مقيدة للمشرف العام') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Only Super Admin users may create accounts and configure sensitive permissions.' : 'إنشاء الحسابات وتعديل الصلاحيات الحساسة متاح للمشرف العام (Super Admin) فقط.') + '</p>' +
          '<a href="admin-users-dashboard.html" class="acc-btn acc-btn-primary acc-btn-sm" style="margin-top:0.75rem;">' + AW.esc(en ? 'Back to All Users' : 'العودة إلى جميع المستخدمين') + '</a>' +
        '</section>';
      return;
    }

    var fn = handlers[currentRoute] || handlers.dashboard;
    if (fn) fn({ route: currentRoute, draftId: activeDraftId, isRefresh: !!isRefresh });
    enhanceControls(root);
  }

  function enhanceControls(root) {
    if (!root || !window.AdminWorkspace) return;
    enhanceDates(root);
    bindTooltips(root);
    bindSearchClear(root);
  }

  function bindSearchClear(root) {
    root.querySelectorAll('.adm-crt-search-wrap').forEach(function (wrap) {
      var inp = wrap.querySelector('input');
      var clr = wrap.querySelector('.adm-crt-search-clr');
      if (!inp || !clr || clr.dataset.bound) return;
      clr.dataset.bound = '1';
      clr.style.display = inp.value ? 'inline-flex' : 'none';
      inp.addEventListener('input', function () {
        clr.style.display = inp.value ? 'inline-flex' : 'none';
      });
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

  function enhanceDates(root) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    var calSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>';
    var monthsAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var monthsEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var wkAr = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
    var wkEn = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

    root.querySelectorAll('input[type="date"], input[type="datetime-local"]').forEach(function (inp) {
      if (inp.id === 'crt-f-from' || inp.hasAttribute('data-crt-protected-date')) return;
      if (inp.dataset.crtDateEnhanced) return;
      inp.dataset.crtDateEnhanced = '1';
      var isDT = inp.type === 'datetime-local';
      inp.type = 'hidden';

      var wrap = document.createElement('div');
      wrap.className = 'adm-crt-date-wrap';
      inp.parentNode.insertBefore(wrap, inp.nextSibling);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'adm-crt-date-btn';
      btn.setAttribute('aria-haspopup', 'dialog');
      wrap.appendChild(btn);

      function fmtLabel(v) {
        if (!v) return en ? (isDT ? 'Select date & time...' : 'Select date...') : (isDT ? 'اختر التاريخ والوقت...' : 'اختر التاريخ...');
        return isDT ? v.replace('T', ' • ') : v;
      }
      function updateBtn() {
        btn.innerHTML = '<span>' + AW.esc(fmtLabel(inp.value)) + '</span>' + calSvg;
      }
      updateBtn();

      var pop = null;
      var viewYear, viewMonth;

      function closePop() {
        if (pop && pop.parentNode) pop.remove();
        pop = null;
      }

      function renderPop() {
        if (!pop) return;
        var curDate = inp.value ? inp.value.slice(0, 10) : '';
        var curTime = (isDT && inp.value && inp.value.indexOf('T') > 0) ? inp.value.slice(11, 16) : '09:00';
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
          '<div class="adm-crt-cal-grid">' +
            (en ? wkEn : wkAr).map(function (w) { return '<div class="adm-crt-cal-wk">' + w + '</div>'; }).join('') +
            cells +
          '</div>' +
          (isDT ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding-top:0.35rem;border-top:1px solid var(--color-border-subtle);"><label style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Time' : 'الوقت') + '</label><input type="time" class="adm-usr-input" style="max-width:130px;min-height:32px;padding:0.2rem 0.5rem;" data-cal-time value="' + AW.esc(curTime) + '"></div>' : '') +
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
            var dIso = db.getAttribute('data-cal-d');
            var tEl = pop.querySelector('[data-cal-time]');
            inp.value = isDT ? (dIso + 'T' + (tEl ? tEl.value : '09:00')) : dIso;
            updateBtn();
            inp.dispatchEvent(new Event('change', { bubbles: true }));
            closePop();
          });
        });

        pop.querySelector('[data-cal-today]').addEventListener('click', function (ev) {
          ev.stopPropagation();
          inp.value = isDT ? (todayIso + 'T09:00') : todayIso;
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

    if (!window._crtCalDocBound) {
      window._crtCalDocBound = true;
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
    var old = document.getElementById('adm-crt-modal');
    if (old) old.remove();
    var dlg = document.createElement('dialog');
    dlg.id = 'adm-crt-modal';
    dlg.className = 'sls-dialog adm-confirm-modal';
    dlg.style.maxWidth = 'min(660px, calc(100vw - 2rem))';
    dlg.style.width = '100%';
    dlg.innerHTML =
      '<div class="adm-dialog-head" style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + window.AdminWorkspace.esc(title) + '</h2>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-crt-modal-x">✕</button>' +
      '</div>' +
      '<div class="adm-dialog-body" style="max-height:70vh;overflow-y:auto;">' + bodyHtml + '</div>' +
      '<div class="adm-dialog-actions">' + (footerHtml || '') + '</div>';
    document.body.appendChild(dlg);
    dlg.querySelector('#adm-crt-modal-x').addEventListener('click', closeModal);
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeModal(); });
    if (onBind) onBind(dlg);
    if (dlg.showModal) dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function closeModal() {
    var dlg = document.getElementById('adm-crt-modal');
    if (!dlg) return;
    if (dlg.close) dlg.close();
    dlg.remove();
  }

  function boot() {
    if (!window.AdminWorkspace) return;
    window.AdminWorkspace.init({
      onRefresh: function () { renderSubNav(); dispatch(true); }
    });
    var root = document.getElementById('crt-page-root');
    if (root && window.MutationObserver) {
      var obs = new MutationObserver(function () { enhanceControls(root); });
      obs.observe(root, { childList: true });
    }
    renderSubNav();
    // Read the accounts, people and companies from the database before the
    // first paint of this page. Without this the register, the filters and the
    // two status cards drew the prototype lists in the page data file while the
    // page reported the accounts as live, and the independent-account form had
    // no real identity to link to.
    if (window.AdminUsersData && typeof window.AdminUsersData.syncFromBackend === 'function') {
      var drawn = false;
      var drawOnce = function () { if (drawn) return; drawn = true; dispatch(); };
      try {
        Promise.resolve(window.AdminUsersData.syncFromBackend()).then(drawOnce).catch(drawOnce);
      } catch (e) { drawOnce(); }
      setTimeout(drawOnce, 4000);
    } else {
      dispatch();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.AdminCreateShell = {
    navigate: navigate,
    register: register,
    dispatch: dispatch,
    isSuperAdmin: isSuperAdmin,
    typeLabel: typeLabel,
    statusPill: statusPill,
    showToast: showToast,
    openModal: openModal,
    closeModal: closeModal,
    enhanceControls: enhanceControls,
    renderSearchInput: renderSearchInput
  };
})();
