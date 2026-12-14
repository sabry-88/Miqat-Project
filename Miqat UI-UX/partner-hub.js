/**
 * MIQAT PARTNER HUB — FRONTEND ENGINE (REFINED)
 * 
 * Features:
 * 1. Session verification & role guard for newly registered partner agencies.
 * 2. Real-time data hydration from /api/partner-hub/overview.
 * 3. 100% Arabic (RTL, Eastern Arabic-Indic numerals ٠–٩) vs 100% English (LTR, Western 0–9).
 * 4. Dual theme (Light / Dark) parity with persistent preference.
 * 5. Full Hamburger Navigation Drawer on ALL screen sizes with keyboard accessibility & scroll lock.
 * 6. Accessible account menu, mobile drawer, and session logout.
 */

(function () {
  'use strict';

  const STORAGE_LANG = 'miqat_lang';
  const STORAGE_THEME = 'miqat_theme';

  const API_BASE_URL = (function () {
    // Same origin whenever the app serves the page, whatever port it
    // listens on. Only a page opened from disk needs the local address.
    if (typeof window === 'undefined' || !window.location) return 'http://127.0.0.1:4173';
    if (window.location.protocol === 'file:') return 'http://127.0.0.1:4173';
    return '';
  })();

  let currentLang = localStorage.getItem(STORAGE_LANG) || 'ar';
  let currentTheme = localStorage.getItem(STORAGE_THEME) || 'light';
  let currentDict = null;
  let currentUser = null;
  let currentOverviewData = null;

  const html = document.documentElement;

  // --- Authenticated Fetch Helper ---
  async function apiFetch(endpoint, options) {
    options = options || {};
    const url = endpoint.startsWith('http') ? endpoint : (API_BASE_URL + endpoint);
    const token = localStorage.getItem('miqat_token');

    const headers = Object.assign({}, options.headers || {});
    if (token && !headers['Authorization']) {
      headers['Authorization'] = 'Bearer ' + token;
    }
    if (!headers['Content-Type'] && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    return fetch(url, Object.assign({}, options, { headers }));
  }

  // --- Translation Loader ---
  async function loadTranslations(lang) {
    try {
      const res = await fetch('./locales/' + lang + '.json');
      if (!res.ok) throw new Error('Failed to load translations for ' + lang);
      return await res.json();
    } catch (e) {
      console.warn('Fallback loading translations for ' + lang + ':', e);
      return {};
    }
  }

  function getTranslation(keyPath, dict) {
    if (!dict || !keyPath) return keyPath;
    const parts = keyPath.split('.');
    let curr = dict;
    for (let i = 0; i < parts.length; i++) {
      if (curr && typeof curr === 'object' && parts[i] in curr) {
        curr = curr[parts[i]];
      } else {
        return keyPath;
      }
    }
    return typeof curr === 'string' ? curr : keyPath;
  }

  // Convert Western digits (0-9) to Eastern Arabic-Indic digits (٠-٩)
  function toArabicIndicDigits(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[0-9]/g, function (d) {
      return String.fromCharCode(1632 + parseInt(d, 10));
    });
  }

  // Convert Eastern Arabic-Indic digits (٠-٩) to Western digits (0-9)
  function toWesternDigits(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[٠-٩]/g, function (d) {
      return String(d.charCodeAt(0) - 1632);
    });
  }

  function formatNumericText(val, lang) {
    if (val === null || val === undefined) return '';
    if (lang === 'ar') {
      return toArabicIndicDigits(val);
    }
    return toWesternDigits(val);
  }

  function applyTranslations(dict, lang) {
    currentDict = dict;
    currentLang = lang;
    localStorage.setItem(STORAGE_LANG, lang);

    html.setAttribute('lang', lang);
    html.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');

    // Document title
    const pageTitle = getTranslation('partner_hub.page_title', dict);
    if (pageTitle && pageTitle !== 'partner_hub.page_title') {
      document.title = pageTitle;
    }

    // Text elements with data-i18n
    const elements = document.querySelectorAll('[data-i18n]');
    elements.forEach(function (el) {
      const key = el.getAttribute('data-i18n');
      const text = getTranslation(key, dict);
      if (text && text !== key) {
        if (el.classList.contains('font-numeric') || el.hasAttribute('data-numeric')) {
          el.textContent = formatNumericText(text, lang);
        } else {
          el.textContent = text;
        }
      }
    });

    // Attribute translations (title, aria-label, placeholder)
    const attrElements = document.querySelectorAll('[data-i18n-attr]');
    attrElements.forEach(function (el) {
      const spec = el.getAttribute('data-i18n-attr');
      const pairs = spec.split('|');
      pairs.forEach(function (pair) {
        const [attr, key] = pair.split(':');
        if (attr && key) {
          const text = getTranslation(key, dict);
          if (text && text !== key) {
            el.setAttribute(attr, text);
          }
        }
      });
    });

    // Language Toggle Button (Short codes: EN / AR)
    const langLabelEl = document.getElementById('hubLangLabel');
    const langBtn = document.getElementById('hubLangToggle');
    if (langLabelEl) {
      // Arabic mode -> display 'EN' to switch to English
      // English mode -> display 'AR' to switch to Arabic
      langLabelEl.textContent = lang === 'ar' ? 'EN' : 'AR';
    }
    if (langBtn) {
      const targetTitle = lang === 'ar' ? 'التبديل إلى اللغة الإنجليزية (EN)' : 'Switch to Arabic (AR)';
      langBtn.setAttribute('title', targetTitle);
      langBtn.setAttribute('aria-label', targetTitle);
      langBtn.setAttribute('data-current-lang', lang);
      langBtn.setAttribute('data-target-lang', lang === 'ar' ? 'en' : 'ar');
    }

    // Re-hydrate dynamic overview data if already loaded or available in session cache
    if (currentOverviewData) {
      renderOverviewData(currentOverviewData, lang);
    } else {
      try {
        const cachedUser = localStorage.getItem('miqat_user');
        if (cachedUser) {
          renderOverviewData({ user: JSON.parse(cachedUser) }, lang);
        }
      } catch (e) {}
    }
  }

  // --- Theme Controller ---
  function applyTheme(theme) {
    currentTheme = theme;
    localStorage.setItem(STORAGE_THEME, theme);
    html.setAttribute('data-theme', theme);

    const iconMoon = document.getElementById('hubIconMoon');
    const iconSun = document.getElementById('hubIconSun');

    if (iconMoon && iconSun) {
      if (theme === 'dark') {
        iconMoon.style.display = 'none';
        iconSun.style.display = 'block';
      } else {
        iconMoon.style.display = 'block';
        iconSun.style.display = 'none';
      }
    }
  }

  // --- Authentication & Role Guard ---
  async function checkAuth() {
    const token = localStorage.getItem('miqat_token');
    let serverUser = null;
    let serverResponded = false;

    try {
      const meRes = await apiFetch('/api/auth/me');
      if (meRes.ok) {
        serverResponded = true;
        const meJson = await meRes.json();
        if (meJson.authenticated && meJson.user) {
          serverUser = meJson.user;
          try { localStorage.setItem('miqat_user', JSON.stringify(serverUser)); } catch (e) {}
        }
      }
    } catch (e) {
      console.warn('Partner Hub /api/auth/me check error:', e);
    }

    if (serverUser) {
      currentUser = serverUser;
    } else if (!serverResponded && token) {
      try {
        const userStr = localStorage.getItem('miqat_user');
        if (userStr) currentUser = JSON.parse(userStr);
      } catch (e) {}
    }

    if (!currentUser) {
      try {
        localStorage.removeItem('miqat_token');
        localStorage.removeItem('miqat_user');
      } catch (e) {}
      window.location.replace('login.html?redirect=new-company-overview.html');
      return;
    }

    // Role Guard: Partner Hub is strictly for applicant companies under review
    if (currentUser.role === 'customer') {
      window.location.replace('programs.html');
      return;
    }
    if (currentUser.role === 'accounts_employee' || currentUser.role === 'accountant') {
      window.location.replace('accounts-dashboard.html');
      return;
    }
    if (currentUser.role === 'sales_employee' || currentUser.role === 'sales_agent') {
      window.location.replace('sales-dashboard.html');
      return;
    }
    if (currentUser.role === 'admin' || currentUser.role === 'super_admin') {
      window.location.replace('admin-control-center.html');
      return;
    }
    if ((currentUser.role === 'company' || currentUser.role === 'partner_company') && (currentUser.contract_status === 'active' || currentUser.application_status === 'approved')) {
      window.location.replace('company-dashboard.html');
      return;
    }
    if (currentUser.role !== 'new_company' && currentUser.role !== 'company') {
      window.location.replace('login.html');
      return;
    }

    // The overview's six network figures are counts from the database, not
    // numbers painted into the page. Read them now the guard has let the
    // visitor through; an empty install shows zeros.
    loadNetworkStats();

    try {
      const res = await apiFetch('/api/partner-hub/overview');
      if (res.status === 401) {
        localStorage.removeItem('miqat_token');
        localStorage.removeItem('miqat_user');
        window.location.replace('login.html?redirect=new-company-overview.html');
        return;
      }
      if (res.status === 403) {
        let redirectTarget = 'login.html';
        try {
          const errData = await res.json();
          if (errData && errData.redirect_url) redirectTarget = errData.redirect_url;
        } catch (e) {}
        window.location.replace(redirectTarget);
        return;
      }
      if (!res.ok) {
        throw new Error('Failed to load overview data');
      }
      const json = await res.json();
      const payload = (json && json.data) ? json.data : json;
      currentOverviewData = payload;
      renderOverviewData(payload, currentLang);
      renderDocuments(payload, currentLang);
    } catch (err) {
      console.warn('API error, using cached user data:', err);
      currentOverviewData = { user: currentUser };
      renderOverviewData({ user: currentUser }, currentLang);
      renderDocuments({ user: currentUser }, currentLang);
    }
  }

  // --- Render Overview Data ---
  function renderOverviewData(data, lang) {
    if (!data) return;
    const payload = data.data || data;
    if (!payload.user) return;
    const user = payload.user;
    const app = payload.application || {};

    const isAr = lang === 'ar';
    const compName = isAr
      ? (user.company_name || user.name || 'شركة سياحة')
      : (user.company_name_en || 'New Travel Agency');
    const initial = isAr
      ? compName.charAt(0)
      : (user.company_name_en ? user.company_name_en.charAt(0) : 'T');

    // Top Bar Account Menu
    const avatarInitialEl = document.getElementById('hubAvatarInitial');
    if (avatarInitialEl) avatarInitialEl.textContent = initial;

    const accountNameEl = document.getElementById('hubAccountName');
    if (accountNameEl) accountNameEl.textContent = compName;

    const menuCompanyEl = document.getElementById('hubMenuCompany');
    if (menuCompanyEl) menuCompanyEl.textContent = compName;

    const menuPhoneEl = document.getElementById('hubMenuPhone');
    if (menuPhoneEl) {
      menuPhoneEl.textContent = formatNumericText(user.phone, lang);
    }

    const menuStatusEl = document.getElementById('hubMenuStatus');
    if (menuStatusEl) {
      menuStatusEl.textContent = isAr ? 'قيد المراجعة الإدارية' : 'Pending Administrative Review';
    }

    // Status Section Card (Task 5)
    const statusCompanyEl = document.getElementById('statusCompName');
    if (statusCompanyEl) statusCompanyEl.textContent = compName;

    const statusRespEl = document.getElementById('statusResponsible');
    if (statusRespEl) {
      statusRespEl.textContent = isAr
        ? (user.responsible_person || 'مقدم الطلب (حساب تجريبي)')
        : 'Applicant (Test Account)';
    }

    const advAvatarEl = document.querySelector('.hub-advisor-avatar');
    if (advAvatarEl) {
      advAvatarEl.textContent = isAr ? 'أ' : 'A';
    }

    const statusPhoneEl = document.getElementById('statusPhone');
    if (statusPhoneEl) statusPhoneEl.textContent = formatNumericText(user.phone, lang);

    const statusDateEl = document.getElementById('statusDate');
    if (statusDateEl) {
      statusDateEl.textContent = isAr ? '١ نوفمبر ٢٠٢٦' : '1 November 2026';
    }

    const statusSlaEl = document.getElementById('statusSla');
    if (statusSlaEl) {
      statusSlaEl.textContent = isAr ? '٤٨ ساعة عمل' : '48 Business Hours';
    }

    // Advisor Info in Support Section
    const adv = app.advisor || {};
    const advNameEl = document.getElementById('advName');
    if (advNameEl) advNameEl.textContent = isAr ? (adv.name_ar || 'أ/ أحمد محمود الشريف') : (adv.name_en || 'Mr. Ahmed Al-Sharif');

    const advTitleEl = document.getElementById('advTitle');
    if (advTitleEl) advTitleEl.textContent = isAr ? (adv.title_ar || 'مستشار علاقات الشركاء وشركات السياحة') : (adv.title_en || 'Partner Relations Advisor');

    const advPhoneEl = document.getElementById('advPhone');
    if (advPhoneEl) advPhoneEl.textContent = formatNumericText(adv.phone || '01022334455', lang);

    const advWhatsappEl = document.getElementById('advWhatsapp');
    if (advWhatsappEl) advWhatsappEl.textContent = formatNumericText(adv.whatsapp || '01022334455', lang);

    const advEmailEl = document.getElementById('advEmail');
    if (advEmailEl) advEmailEl.textContent = adv.email || 'partners@miqat.me';

    const advHotlineEl = document.getElementById('advHotline');
    if (advHotlineEl) advHotlineEl.textContent = formatNumericText(adv.hotline || '19800', lang);

    const advHoursEl = document.getElementById('advHours');
    if (advHoursEl) advHoursEl.textContent = isAr ? 'الأحد - الخميس: ٩:٠٠ ص حتى ٥:٠٠ م بتوقيت القاهرة' : 'Sunday – Thursday: 9:00 AM – 5:00 PM (Cairo Time)';
  }

  // --- Scrollspy & Navigation Active State ---
  function initScrollspy() {
    const navLinks = document.querySelectorAll('.hub-drawer-link, .hub-nav-link');
    const sections = [];

    navLinks.forEach(function (link) {
      const href = link.getAttribute('href');
      if (href && href.startsWith('#sec-')) {
        const sec = document.querySelector(href);
        if (sec && !sections.includes(sec)) sections.push(sec);
      }
    });

    if (!('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute('id');
          navLinks.forEach(function (link) {
            if (link.getAttribute('href') === ('#' + id)) {
              link.classList.add('is-active');
            } else {
              link.classList.remove('is-active');
            }
          });
        }
      });
    }, {
      rootMargin: '-15% 0px -75% 0px',
      threshold: 0
    });

    sections.forEach(function (s) {
      observer.observe(s);
    });

    // Smooth scroll support
    navLinks.forEach(function (link) {
      link.addEventListener('click', function (e) {
        const href = this.getAttribute('href');
        if (href && href.startsWith('#sec-')) {
          const target = document.querySelector(href);
          if (target) {
            e.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            history.pushState(null, null, href);
            closeMobileDrawer(); // Close drawer after clicking any link
          }
        }
      });
    });
  }

  // --- Account Dropdown ---
  function initAccountDropdown() {
    const btn = document.getElementById('hubAccountBtn');
    const menu = document.getElementById('hubDropdownMenu');
    if (!btn || !menu) return;

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const isOpen = menu.classList.contains('is-open');
      if (isOpen) {
        menu.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
      } else {
        menu.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });

    document.addEventListener('click', function (e) {
      if (!btn.contains(e.target) && !menu.contains(e.target)) {
        menu.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) {
        menu.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    });
  }

  // --- Task 1: Navigation Drawer Controller (Works on ALL Screen Sizes) ---
  function openMobileDrawer() {
    const drawer = document.getElementById('hubMobileDrawer');
    const backdrop = document.getElementById('hubDrawerBackdrop');
    const toggle = document.getElementById('hubMenuToggle') || document.getElementById('hubMobileToggle');
    if (drawer && backdrop) {
      drawer.classList.add('is-open');
      backdrop.classList.add('is-open');
      document.body.classList.add('hub-drawer-open');
      document.body.style.overflow = 'hidden';
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
      
      // Accessibility focus on close button
      const closeBtn = document.getElementById('hubDrawerCloseBtn') || document.getElementById('hubDrawerClose');
      if (closeBtn) closeBtn.focus();
    }
  }

  function closeMobileDrawer() {
    const drawer = document.getElementById('hubMobileDrawer');
    const backdrop = document.getElementById('hubDrawerBackdrop');
    const toggle = document.getElementById('hubMenuToggle') || document.getElementById('hubMobileToggle');
    if (drawer && backdrop) {
      drawer.classList.remove('is-open');
      backdrop.classList.remove('is-open');
      document.body.classList.remove('hub-drawer-open');
      document.body.style.overflow = '';
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    }
  }

  function initMobileDrawer() {
    const toggle = document.getElementById('hubMenuToggle') || document.getElementById('hubMobileToggle');
    const closeBtn = document.getElementById('hubDrawerCloseBtn') || document.getElementById('hubDrawerClose');
    const backdrop = document.getElementById('hubDrawerBackdrop');

    if (toggle) {
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        openMobileDrawer();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        closeMobileDrawer();
        if (toggle) toggle.focus();
      });
    }
    if (backdrop) {
      backdrop.addEventListener('click', function () {
        closeMobileDrawer();
        if (toggle) toggle.focus();
      });
    }

    // Keyboard support: Escape closes drawer and restores focus
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        const drawer = document.getElementById('hubMobileDrawer');
        if (drawer && drawer.classList.contains('is-open')) {
          closeMobileDrawer();
          if (toggle) toggle.focus();
        }
      }
    });

    // Close drawer when any drawer link is clicked
    const drawerLinks = document.querySelectorAll('.hub-drawer-link');
    drawerLinks.forEach(function (link) {
      link.addEventListener('click', function () {
        closeMobileDrawer();
      });
    });
  }

  // --- Logout Handler ---
  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {}

    localStorage.removeItem('miqat_token');
    localStorage.removeItem('miqat_user');

    if (window.location.replace) {
      window.location.replace('login.html');
    } else {
      window.location.href = 'login.html';
    }
  }

  // ---------------------------------------------------------------------------
  // Every figure and row in the overview below reads the database. The numbers
  // start at zero in the markup, the loaders replace them with counts, and a
  // figure with no data says so instead of showing a placeholder.
  // ---------------------------------------------------------------------------
  var networkStats = null;

  function arNum(v) {
    var n = Number(v || 0);
    var txt = n.toLocaleString('en-US');
    return currentLang === 'en' ? txt : toArabicIndicDigits(txt);
  }

  function setFigure(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function paintNetworkStats() {
    var st = networkStats;
    if (!st) return;
    setFigure('net-kpi-companies', arNum(st.companies_contracted));
    setFigure('net-kpi-reached', arNum(st.pilgrims_reached));
    setFigure('net-kpi-requests', arNum(st.requests_received));
    setFigure('net-kpi-directed', arNum(st.requests_directed));
    setFigure('net-kpi-completed', arNum(st.bookings_completed));
    setFigure('net-kpi-agreements', arNum(st.agreements_signed));
    setFigure('net-act-requests', arNum(st.requests_received));
    setFigure('net-act-programs', arNum(st.active_programs));

    var slaEl = document.getElementById('net-act-sla');
    if (slaEl) {
      if (st.response_sla_minutes == null) {
        slaEl.textContent = currentLang === 'en' ? 'Not recorded' : 'غير مسجل';
      } else {
        var hrs = Math.round((st.response_sla_minutes / 60) * 10) / 10;
        slaEl.textContent = arNum(hrs);
      }
    }

    var share = st.companies_contracted > 0
      ? Math.round((st.companies_with_license / st.companies_contracted) * 100)
      : null;
    var shareTxt = share == null
      ? (currentLang === 'en' ? 'Not recorded' : 'غير مسجل')
      : arNum(share) + (currentLang === 'en' ? '%' : '٪');
    setFigure('net-licensed-share', shareTxt);
    setFigure('net-licensed-share-hero', shareTxt);

    renderMonthChart();
    renderFunnel();
    renderRegions();

    // The section note says where the figures come from, in the reader's language.
    var note = document.getElementById('net-stats-note');
    if (note) {
      note.textContent = currentLang === 'en'
        ? 'Every figure in this section is read from the database: contracted companies, pilgrims reached, booking requests received and directed, completed bookings, signed partnership agreements, and the month and governorate breakdowns.'
        : 'كل رقم في القسم ده مقروء من قاعدة البيانات: الشركات المتعاقدة، والمعتمرين اللي وصلوا، وطلبات الحجز المستلمة والمحالة، والحجوزات المكتملة، واتفاقيات الشراكة الموقعة، وتوزيع الشهور والمحافظات.';
    }
  }

  // The six-month bar chart, drawn from the monthly request counts the route
  // returns. A month with no requests draws a zero-height bar with its label.
  function renderMonthChart() {
    var svg = document.getElementById('net-month-chart');
    if (!svg || !networkStats) return;
    var rows = networkStats.monthly_requests || [];
    var monthsAr = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    var monthsEn = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.count) || 0); }, 0);
    var base = 180;
    var height = 135;
    var slot = 500 / Math.max(rows.length, 1);
    var out = '';
    rows.forEach(function (r, i) {
      var idx = Number(String(r.month).slice(5, 7)) - 1;
      var label = currentLang === 'en' ? monthsEn[idx] : monthsAr[idx];
      var v = Number(r.count) || 0;
      var h = max > 0 ? Math.round((v / max) * height) : 0;
      var x = 60 + i * slot + slot * 0.15;
      var w = slot * 0.7;
      var y = base - h;
      out += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1)
        + '" height="' + h + '" rx="6" fill="url(#barGrad)"/>';
      out += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (y - 8).toFixed(1)
        + '" text-anchor="middle" fill="var(--color-text)" font-size="12" font-weight="700" class="font-numeric">'
        + arNum(v) + '</text>';
      out += '<text x="' + (x + w / 2).toFixed(1) + '" y="202" text-anchor="middle" fill="var(--color-text-muted)" font-size="12" font-weight="600">'
        + label + '</text>';
    });
    // Keep the gridlines and gradient definition, replace only the bars.
    var defs = svg.querySelector('defs');
    var grid = svg.querySelectorAll('line');
    var keep = '';
    grid.forEach(function (l) { keep += l.outerHTML; });
    svg.innerHTML = (defs ? defs.outerHTML : '') + keep + out;
  }

  // The funnel: requests received, how many were directed to a program, and how
  // many bookings closed. Percentages are computed, never typed in.
  function renderFunnel() {
    if (!networkStats) return;
    var rec = Number(networkStats.requests_received || 0);
    var dir = Number(networkStats.requests_directed || 0);
    var done = Number(networkStats.bookings_completed || 0);
    var pct = function (n) {
      if (!rec) return currentLang === 'en' ? 'Not recorded' : 'غير مسجل';
      return arNum(Math.round((n / rec) * 100)) + (currentLang === 'en' ? '%' : '٪');
    };
    setFigure('net-funnel-received', arNum(rec));
    setFigure('net-funnel-directed', arNum(dir));
    setFigure('net-funnel-completed', arNum(done));
    setFigure('net-funnel-received-pct', pct(rec));
    setFigure('net-funnel-directed-pct', pct(dir));
    setFigure('net-funnel-completed-pct', pct(done));
  }

  // Companies per governorate, from the companies table. No rows means the list
  // says the network has no active company yet.
  function renderRegions() {
    var list = document.getElementById('net-regions-list');
    if (!list || !networkStats) return;
    var rows = networkStats.governorates || [];
    var en = currentLang === 'en';
    if (!rows.length) {
      list.innerHTML = '<div class="hub-region-item"><span class="hub-region-dot"></span><span>'
        + (en ? 'No active company in the network yet' : 'مفيش شركة نشطة في الشبكة لحد الآن') + '</span></div>';
      return;
    }
    list.innerHTML = rows.map(function (r) {
      var name = r.governorate === 'غير مسجل' && en ? 'not recorded' : r.governorate;
      return '<div class="hub-region-item"><span class="hub-region-dot"></span><span>'
        + name + ' (' + arNum(r.companies) + (en ? ' active companies)' : ' شركة نشطة)') + '</span></div>';
    }).join('');
  }

  function loadNetworkStats() {
    return apiFetch('/api/network-stats')
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (j) {
        if (!j || !j.stats) return;
        networkStats = j.stats;
        paintNetworkStats();
        renderPartners();
      })
      .catch(function () {});
  }

  // The network section lists the companies that are actually active in the
  // database. No rows means an empty state, not a sample partner.
  function renderPartners() {
    var box = document.getElementById('hubFeaturedPartner');
    if (!box || !networkStats) return;
    var partners = networkStats.partners || [];
    if (!partners.length) {
      box.innerHTML = '<div class="hub-partner-badge-row"><span class="hub-partner-active-tag" style="background:rgba(148,163,184,0.18);color:var(--color-text-muted);">'
        + (currentLang === 'en' ? 'No active partner yet' : 'مفيش شركة نشطة في الشبكة')
        + '</span></div>'
        + '<h3 class="hub-partner-name">' + (currentLang === 'en' ? 'No company row yet' : 'مفيش صف شركة في قاعدة البيانات') + '</h3>'
        + '<p class="hub-partner-type">' + (currentLang === 'en'
          ? 'This card reads the companies table. It is empty until a company is activated.'
          : 'الكارت ده بيقرأ من جدول الشركات، ويفضل فاضي لحد ما يتم تفعيل شركة.') + '</p>';
      return;
    }
    var first = partners[0];
    var name = currentLang === 'en' ? (first.name_en || first.name_ar) : (first.name_ar || first.name_en);
    var lic = first.license_number
      ? (currentLang === 'en' ? 'License ' : 'ترخيص رقم ') + first.license_number
      : (currentLang === 'en' ? 'No license number recorded' : 'رقم الترخيص غير مسجل');
    var gov = first.governorate || (currentLang === 'en' ? 'governorate not recorded' : 'المحافظة غير مسجلة');
    var rows = partners.slice(0, 6).map(function (p) {
      var nm = currentLang === 'en' ? (p.name_en || p.name_ar) : (p.name_ar || p.name_en);
      return '<li class="hub-partner-feature-item"><span>' + nm + ' — ' + arNum(p.active_programs)
        + (currentLang === 'en' ? ' active programs' : ' برنامج نشط') + '</span></li>';
    }).join('');
    box.innerHTML = '<div class="hub-partner-badge-row">'
      + '<span class="hub-partner-active-tag">' + (currentLang === 'en' ? 'Active partner' : 'شريك معتمد — نشط') + '</span>'
      + '<span class="font-numeric" style="font-size:0.80rem;color:var(--color-text-muted);">' + (currentLang === 'en' ? 'From the companies table' : 'مقروء من جدول الشركات') + '</span>'
      + '</div>'
      + '<h3 class="hub-partner-name">' + name + '</h3>'
      + '<p class="hub-partner-type">' + gov + ' • ' + lic + '</p>'
      + '<p class="hub-partner-desc">' + (currentLang === 'en'
        ? 'Companies shown here are the rows the database marks active. The list below is the rest of the active network.'
        : 'الشركات المعروضة هنا هي الصفوف اللي قاعدة البيانات معلمة عليها نشطة، والقائمة تحت هي باقي الشبكة النشطة.') + '</p>'
      + '<ul class="hub-partner-features-list">' + rows + '</ul>';
  }

  // The documents section lists the files this applicant actually uploaded.
  // No rows means nothing was uploaded, and the section says that plainly.
  function renderDocuments(data, lang) {
    var grid = document.getElementById('hubDocsGrid');
    if (!grid) return;
    var payload = data && (data.data || data);
    // The overview route files the uploaded documents under the application.
    var docs = (payload && payload.documents)
      || (payload && payload.application && payload.application.documents)
      || [];
    var en = (lang || currentLang) === 'en';
    if (!docs.length) {
      grid.innerHTML = '<div class="hub-doc-item"><div class="hub-doc-content">'
        + '<div class="hub-doc-header-row"><h3 class="hub-doc-title">'
        + (en ? 'No documents uploaded' : 'مفيش مستندات مرفوعة')
        + '</h3><span class="hub-doc-tag" style="opacity:.75;">'
        + (en ? 'Empty' : 'فاضي') + '</span></div>'
        + '<p class="hub-doc-desc">'
        + (en ? 'This section reads the documents table for your account. It stays empty until a file is uploaded.'
              : 'القسم ده بيقرأ جدول المستندات لحسابكم، ويفضل فاضي لحد ما يتم رفع ملف.')
        + '</p></div></div>';
      return;
    }
    grid.innerHTML = docs.map(function (d) {
      var title = en ? (d.name_en || d.name_ar) : (d.name_ar || d.name_en);
      var status = en ? (d.status_en || d.status) : (d.status_ar || d.status);
      var size = en ? d.size_en : d.size_ar;
      var fileLine = [d.file_name, size].filter(Boolean).join(' — ');
      return '<div class="hub-doc-item"><div class="hub-doc-content">'
        + '<div class="hub-doc-header-row"><h3 class="hub-doc-title">' + (title || '') + '</h3>'
        + '<span class="hub-doc-tag">' + (status || '') + '</span></div>'
        + '<p class="hub-doc-desc">' + (en ? 'Uploaded file on this account.' : 'ملف مرفوع على الحساب ده.') + '</p>'
        + '<span class="hub-doc-file-info font-numeric">' + (fileLine || (en ? 'file name not recorded' : 'اسم الملف غير مسجل')) + '</span>'
        + '</div></div>';
    }).join('');
  }

  // --- Initialization ---
  async function init() {
    // 1. Initial Theme
    applyTheme(currentTheme);

    // 2. Load Translations
    const dict = await loadTranslations(currentLang);
    applyTranslations(dict, currentLang);

    // 3. Setup Lang Switcher
    const langBtn = document.getElementById('hubLangToggle');
    if (langBtn) {
      langBtn.addEventListener('click', async function () {
        const nextLang = currentLang === 'ar' ? 'en' : 'ar';
        const newDict = await loadTranslations(nextLang);
        applyTranslations(newDict, nextLang);
      });
    }

    // 4. Setup Theme Switcher
    const themeBtn = document.getElementById('hubThemeToggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
        applyTheme(nextTheme);
      });
    }

    // 5. Setup Account Menu & Navigation Drawer
    initAccountDropdown();
    initMobileDrawer();

    // 6. Setup Logout Buttons
    const logoutBtns = document.querySelectorAll('.js-hub-logout');
    logoutBtns.forEach(function (btn) {
      btn.addEventListener('click', handleLogout);
    });

    // 7. Scrollspy
    initScrollspy();

    // 8. Auth Check & Data Hydration
    await checkAuth();
  }

  async function switchLanguage(lang) {
    const nextLang = lang || (currentLang === 'ar' ? 'en' : 'ar');
    const newDict = await loadTranslations(nextLang);
    applyTranslations(newDict, nextLang);
    if (currentOverviewData) {
      renderOverviewData(currentOverviewData, nextLang);
      renderDocuments(currentOverviewData, nextLang);
    }
    paintNetworkStats();
    renderPartners();
    return nextLang;
  }

  // Expose on window for debugging or extension
  window.MiqatPartnerHub = {
    init,
    checkAuth,
    applyTranslations,
    applyTheme,
    switchLanguage,
    loadNetworkStats,
    paintNetworkStats,
    openMobileDrawer,
    closeMobileDrawer,
    handleLogout,
    get currentDict() { return currentDict; },
    get currentLang() { return currentLang; },
    get currentTheme() { return currentTheme; }
  };

  // Run on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
