/**
 * MIQAT ACCOUNTS EMPLOYEE WORKSPACE — CONTROLLER ENGINE
 * Strict UI/UX Revision — 9 Mandatory Changes Implementation
 * 
 * Features:
 * 1. Horizontal Navbar with authentic dual-theme Miqat logo, refined controls, and profile hover.
 * 2. Direction-aware sticky sidebar (>=1024px) & mobile off-canvas drawer (<1024px).
 * 3. Calendar Date Picker inside advanced filters with exact day filtering, bilingual support, and clear action.
 * 4. Enterprise UI typography (IBM Plex Sans Arabic & Inter) with strict weight hierarchy.
 * 5. Interactive Donut Chart (collections by channel) + Distinctive Analytical Graph (recorded vs verified).
 * 6. Redesigned compact "مباشرة التدقيق" action button with icon and refined hover states.
 * 7. Redesigned compact "عرض الإيصال" action button in transactions table with receipt icon.
 * 8. Redesigned Daily Operations & Financial Activity Log with structured visual cards.
 * 9. Comprehensive Dark Mode visibility audit across all components, badges, tooltips, and surfaces.
 */

(function () {
  'use strict';

  const STORAGE_LANG = 'miqat_lang';
  const STORAGE_THEME = 'miqat_theme';
  const STORAGE_USER = 'miqat_user';
  const STORAGE_TOKEN = 'miqat_token';

  const API_BASE_URL = (function () {
    // Same origin whenever the app serves the page, whatever port it
    // listens on. Only a page opened from disk needs the local address.
    if (typeof window === 'undefined' || !window.location) return 'http://127.0.0.1:4173';
    if (window.location.protocol === 'file:') return 'http://127.0.0.1:4173';
    return '';
  })();

  async function apiFetch(endpoint, options) {
    const opts = Object.assign({ credentials: 'include' }, options || {});
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    try {
      const tok = localStorage.getItem(STORAGE_TOKEN);
      if (tok && !opts.headers.Authorization) {
        opts.headers.Authorization = 'Bearer ' + tok;
      }
    } catch (_) {}
    const url = endpoint.startsWith('http') ? endpoint : (API_BASE_URL + endpoint);
    return fetch(url, opts);
  }

  let currentLang = localStorage.getItem(STORAGE_LANG) || 'ar';
  let currentTheme = localStorage.getItem(STORAGE_THEME) || 'light';
  let currentDict = null;
  let currentUser = null;

  // Immediately apply language direction & theme attributes to <html>
  try {
    document.documentElement.setAttribute('lang', currentLang);
    document.documentElement.setAttribute('dir', currentLang === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('data-theme', currentTheme);
  } catch (e) {}
  
  let activeFilters = {
    dateRange: 'all',
    exactDate: null,
    paymentMethod: 'all',
    verificationStatus: 'all',
    bookingStatus: 'all',
    refundStatus: 'all',
    assignedEmployee: 'all'
  };

  // Calendar State (Defaults to November 2026, the simulated operational period)
  let calState = {
    year: 2026,
    month: 10, // 0-indexed (10 = November)
    isOpen: false
  };

  const refreshListeners = [];

  const html = document.documentElement;

  // --- 1. Arabic-Indic & Western Numerals Helpers ---
  function toArabicIndicDigits(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[0-9]/g, function (d) {
      return String.fromCharCode(1632 + parseInt(d, 10));
    });
  }

  function toWesternDigits(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/[٠-٩]/g, function (d) {
        return String(d.charCodeAt(0) - 1632);
      })
      .replace(/،/g, ',');
  }

  function formatNumber(val, lang) {
    if (val === null || val === undefined) return '';
    const formatted = typeof val === 'number' ? val.toLocaleString('en-US') : String(val);
    if (lang === 'ar') {
      return toArabicIndicDigits(formatted).replace(/,/g, '،');
    }
    return toWesternDigits(formatted);
  }

  function formatCurrency(amount, lang) {
    const numStr = formatNumber(amount, lang);
    const currStr = lang === 'ar' ? 'ج.م' : 'EGP';
    return lang === 'ar' ? (numStr + ' ' + currStr) : (currStr + ' ' + numStr);
  }

  // --- 2. Localization Loader ---
  async function loadTranslations(lang) {
    try {
      const res = await fetch('./locales/' + lang + '.json');
      if (!res.ok) throw new Error('Failed to load ' + lang + '.json');
      return await res.json();
    } catch (e) {
      console.warn('Fallback loading translations for ' + lang + ':', e);
      return {};
    }
  }

  function t(keyPath, defaultText) {
    if (!currentDict || !keyPath) return defaultText || '';
    const parts = keyPath.split('.');
    let curr = currentDict;
    let found = true;
    for (let i = 0; i < parts.length; i++) {
      if (curr && typeof curr === 'object' && parts[i] in curr) {
        curr = curr[parts[i]];
      } else {
        found = false;
        break;
      }
    }
    if (found && typeof curr === 'string') return curr;

    // Cross-namespace fallback between accounts_workspace and modifications
    if (keyPath.startsWith('accounts_workspace.') && currentDict.modifications) {
      const subKey = keyPath.replace('accounts_workspace.', '');
      if (typeof currentDict.modifications[subKey] === 'string') {
        return currentDict.modifications[subKey];
      }
    }
    if (keyPath.startsWith('modifications.') && currentDict.accounts_workspace) {
      const subKey = keyPath.replace('modifications.', '');
      if (typeof currentDict.accounts_workspace[subKey] === 'string') {
        return currentDict.accounts_workspace[subKey];
      }
    }

    // Never leak raw keyPath if lookup fails
    return defaultText || null;
  }

  function applyTranslations() {
    html.setAttribute('lang', currentLang);
    html.setAttribute('dir', currentLang === 'ar' ? 'rtl' : 'ltr');

    const isCustPage = document.body && document.body.classList.contains('accounts-customers-page');
    const isProfilePage = document.body && document.body.classList.contains('accounts-customer-details-page');
    const isBookingsPage = document.body && document.body.classList.contains('accounts-bookings-page');
    const isBookingDetailsPage = document.body && document.body.classList.contains('accounts-booking-details-page');
    const isBookingActivityPage = document.body && document.body.classList.contains('accounts-booking-activity-page');
    const isCancellationsPage = document.body && document.body.classList.contains('accounts-cancellations-page');
    const isCancellationDetailsPage = document.body && document.body.classList.contains('accounts-cancellation-details-page');
    const isCollectionsPage = document.body && document.body.classList.contains('accounts-collections-page');
    const isCollectionDetailsPage = document.body && document.body.classList.contains('accounts-collection-details-page');
    const isSettlementDetailsPage = document.body && document.body.classList.contains('accounts-settlement-details-page');
    const isRefundsPage = document.body && document.body.classList.contains('accounts-refunds-page');
    const isRefundDetailsPage = document.body && document.body.classList.contains('accounts-refund-details-page');
    const isReportsBackupPage = document.body && document.body.classList.contains('accounts-reports-backup-page');
    const isReportDetailsPage = document.body && document.body.classList.contains('accounts-report-details-page');
    const isNotificationsPage = document.body && document.body.classList.contains('accounts-notifications-page');
    const isTaskDetailsPage = document.body && document.body.classList.contains('accounts-task-details-page');
    const isTaskFormPage = document.body && document.body.classList.contains('accounts-task-form-page');
    const isNotifPrefsPage = document.body && document.body.classList.contains('accounts-notification-preferences-page');
    const isProfileSettingsPage = document.body && document.body.classList.contains('accounts-profile-page');
    const isPermRequestPage = document.body && document.body.classList.contains('accounts-permission-request-page');

    if (isPermRequestPage) {
      document.title = (currentLang === 'ar' ? 'طلب تعديل صلاحية | ميقات' : 'Permission Change Request | Miqat');
    } else if (isProfileSettingsPage) {
      document.title = (currentLang === 'ar' ? 'الملف الشخصي وإعدادات الحساب | ميقات' : 'Profile & Account Settings | Miqat');
    } else if (isTaskFormPage) {
      document.title = (currentLang === 'ar' ? 'نموذج المهمة | ميقات' : 'Task Form | Miqat');
    } else if (isNotifPrefsPage) {
      document.title = (currentLang === 'ar' ? 'تفضيلات الإشعارات | ميقات' : 'Notification Preferences | Miqat');
    } else if (isTaskDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل المهمة | ميقات' : 'Task Details | Miqat');
    } else if (isNotificationsPage) {
      document.title = (currentLang === 'ar' ? 'الإشعارات وقائمة المهام | ميقات' : 'Notifications & Task List | Miqat');
    } else if (isReportDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل ومعاينة التقرير | منصة ميقات' : 'Report Details & Preview | Miqat Platform');
    } else if (isReportsBackupPage) {
      document.title = (currentLang === 'ar' ? 'التقارير اليومية والنسخ الاحتياطي | منصة ميقات' : 'Daily Reports & Backup | Miqat Platform');
    } else if (isRefundDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل طلب الاسترداد المالي | منصة ميقات' : 'Refund Request Details | Miqat');
    } else if (isRefundsPage) {
      document.title = (currentLang === 'ar' ? 'إدارة طلبات الاسترداد | منصة ميقات' : 'Refund Requests Management | Miqat');
    } else if (isCollectionDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل التحصيل الإلكتروني | ميقات' : 'Collection Details | Miqat');
    } else if (isSettlementDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل تسوية شركة السياحة | ميقات' : 'Company Settlement Details | Miqat');
    } else if (isCollectionsPage) {
      document.title = (currentLang === 'ar' ? 'التحصيلات والإيداعات النقدية | ميقات' : 'Collections & Cash Deposits | Miqat');
    } else if (isCancellationDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل طلب الإلغاء والتسوية | ميقات' : 'Cancellation & Settlement Request Details | Miqat');
    } else if (isCancellationsPage) {
      document.title = (currentLang === 'ar' ? 'سجل الإلغاءات والتسوية | ميقات' : 'Cancellations & Settlements Register | Miqat');
    } else if (isProfilePage) {
      document.title = (currentLang === 'ar' ? 'ملف العميل | ميقات' : 'Customer Profile | Miqat');
    } else if (isCustPage) {
      document.title = (currentLang === 'ar' ? 'دليل العملاء والمعتمرين | ميقات' : 'Customers Directory | Miqat');
    } else if (isBookingsPage) {
      document.title = (currentLang === 'ar' ? 'سجل الحجوزات الموحد | ميقات' : 'Unified Bookings Register | Miqat');
    } else if (isBookingDetailsPage) {
      document.title = (currentLang === 'ar' ? 'تفاصيل الحجز والعمليات المالية | ميقات' : 'Booking Details & Financial Operations | Miqat');
    } else if (isBookingActivityPage) {
      document.title = (currentLang === 'ar' ? 'السجل الكامل لنشاط الحجز | ميقات' : 'Full Booking Activity Log | Miqat');
    } else {
      document.title = (currentLang === 'ar' ? 'لوحة تحكم العمليات المالية والحسابات | ميقات' : 'Financial Operations & Accounts Dashboard | Miqat');
    }

    // Active navigation state enforcement for Refund Requests pages
    if (isRefundsPage || isRefundDetailsPage) {
      const refundsNav = document.getElementById('acc-nav-refunds');
      if (refundsNav) {
        document.querySelectorAll('.acc-nav-item').forEach(el => {
          if (el !== refundsNav) {
            el.classList.remove('is-active', 'active');
            el.removeAttribute('aria-current');
          }
        });
        refundsNav.classList.add('is-active', 'active');
        refundsNav.setAttribute('aria-current', 'page');
      }
    }

    // Active navigation state enforcement for Daily Reports & Backup page and details view
    if (isReportsBackupPage || isReportDetailsPage) {
      const reportsNav = document.getElementById('acc-nav-reports');
      if (reportsNav) {
        document.querySelectorAll('.acc-nav-item').forEach(el => {
          if (el !== reportsNav) {
            el.classList.remove('is-active', 'active');
            el.removeAttribute('aria-current');
          }
        });
        reportsNav.classList.add('is-active', 'active');
        reportsNav.setAttribute('aria-current', 'page');
      }
    }

    // Active navigation state enforcement for Notifications & Task List + dedicated sub-pages
    if (isNotificationsPage || isTaskDetailsPage || isTaskFormPage || isNotifPrefsPage) {
      const notifNav = document.getElementById('acc-nav-notifications');
      if (notifNav) {
        document.querySelectorAll('.acc-nav-item').forEach(el => {
          if (el !== notifNav) {
            el.classList.remove('is-active', 'active');
            el.removeAttribute('aria-current');
          }
        });
        notifNav.classList.add('is-active', 'active');
        notifNav.setAttribute('aria-current', 'page');
      }
    }

    // Active navigation state enforcement for Profile & Account Settings + Permission Request
    if (isProfileSettingsPage || isPermRequestPage) {
      const profNav = document.getElementById('acc-nav-profile');
      if (profNav) {
        document.querySelectorAll('.acc-nav-item').forEach(el => {
          if (el !== profNav) {
            el.classList.remove('is-active', 'active');
            el.removeAttribute('aria-current');
          }
        });
        profNav.classList.add('is-active', 'active');
        profNav.setAttribute('aria-current', 'page');
      }
    }

    syncHeaderNotificationBadge();

    // Helper to test if a resolved value is valid and not a raw key path
    function isValidTranslation(val, key) {
      if (!val || typeof val !== 'string') return false;
      if (val === key) return false;
      if (val.startsWith('accounts_workspace.') || val.startsWith('modifications.') || val.startsWith('company.') || val.startsWith('nav.')) return false;
      return true;
    }

    // Translate all [data-i18n]
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = t(key);
      if (isValidTranslation(val, key)) {
        if (el.tagName === 'INPUT') {
          el.setAttribute('placeholder', val);
        } else if (el.tagName === 'TEXTAREA') {
          el.value = val;
          el.textContent = val;
        } else {
          el.textContent = val;
        }
      }
    });

    // Translate all [data-i18n-placeholder]
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      const val = t(key);
      if (isValidTranslation(val, key)) el.setAttribute('placeholder', val);
    });

    // Translate all [data-i18n-aria]
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const key = el.getAttribute('data-i18n-aria');
      const val = t(key);
      if (isValidTranslation(val, key)) el.setAttribute('aria-label', val);
    });

    // Translate all [data-i18n-title]
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const key = el.getAttribute('data-i18n-title');
      const val = t(key);
      if (isValidTranslation(val, key)) el.setAttribute('title', val);
    });

    // Translate shared workspace shell elements explicitly
    const isAr = currentLang === 'ar';

    // 1. Employee identity card
    const empCard = document.getElementById('acc-employee-card');
    if (empCard) {
      empCard.setAttribute('aria-label', isAr ? 'بيانات الموظف ومسؤول الحسابات' : 'Accounts Officer Profile');
      empCard.setAttribute('title', isAr ? 'ملف موظف الحسابات | Accounts Officer Profile' : 'Accounts Officer Profile');
    }
    const empRole = document.getElementById('acc-employee-role');
    if (empRole) {
      empRole.textContent = isAr
        ? ((currentUser && (currentUser.title || currentUser.role_title_ar)) || 'موظف حسابات مالية')
        : ((currentUser && (currentUser.title_en || currentUser.role_title_en)) || 'Financial Accounts Officer');
    }
    const empName = document.getElementById('acc-employee-name');
    const resolvedName = isAr
      ? ((currentUser && (currentUser.name_ar || currentUser.name)) || 'أحمد صبري')
      : ((currentUser && (currentUser.name_en || currentUser.name)) || 'Ahmed Sabry');
    const userAvatars = document.querySelectorAll('.acc-user-avatar, .acc-employee-avatar');
    userAvatars.forEach(av => { av.textContent = resolvedName.trim().charAt(0).toUpperCase(); });
    if (empName) empName.textContent = resolvedName;

    // 2. Brand Link
    const brandLinks = document.querySelectorAll('.acc-brand-link, #btn-portal-brand');
    brandLinks.forEach(b => {
      b.setAttribute('aria-label', isAr ? 'منصة ميقات للحسابات المالية' : 'Miqat Financial Accounts Platform');
    });

    // 3. Demo badge
    const demoPills = document.querySelectorAll('.acc-pill-retired');
    demoPills.forEach(d => {
      d.setAttribute('aria-label', isAr ? 'منصة ميقات للحسابات' : 'Miqat Accounts Platform');
    });

    // 4. Sidebar nav & status
    const sidebar = document.getElementById('acc-sidebar');
    if (sidebar) {
      sidebar.setAttribute('aria-label', isAr ? 'قائمة التنقل المحاسبية' : 'Accounts Navigation Menu');
    }
    // The connection line says only what the page can see for itself: the scheme
    // it was loaded over. Nothing here claims the system is safe, because nothing
    // on the page checks that.
    const statusTexts = document.querySelectorAll('.acc-status-text');
    const protocol = (window.location && window.location.protocol) || '';
    const host = (window.location && window.location.hostname) || '';
    let connectionLine = '';
    if (protocol === 'https:') {
      connectionLine = isAr ? 'الاتصال مشفر' : 'The connection is encrypted';
    } else if (protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost' || host === '::1')) {
      connectionLine = isAr ? 'اتصال محلي على هذا الجهاز' : 'Local connection on this machine';
    } else if (protocol === 'http:') {
      connectionLine = isAr ? 'الاتصال غير مشفر' : 'The connection is not encrypted';
    }
    statusTexts.forEach(st => {
      st.textContent = connectionLine;
      const dot = st.parentElement && st.parentElement.querySelector('.acc-status-dot');
      if (dot) dot.hidden = !connectionLine;
      if (!connectionLine && st.parentElement) st.parentElement.hidden = true;
    });

    // 5. Drawer buttons
    const hamburgerBtn = document.getElementById('acc-hamburger-btn');
    if (hamburgerBtn) hamburgerBtn.setAttribute('aria-label', isAr ? 'فتح قائمة التنقل الجانبية' : 'Open Navigation Menu');
    const drawerCloseBtns = document.querySelectorAll('.acc-drawer-close-btn, .acc-sidebar-close-btn');
    drawerCloseBtns.forEach(btn => btn.setAttribute('aria-label', isAr ? 'إغلاق القائمة' : 'Close Menu'));

    // 6. Breadcrumbs & Back buttons
    const breadcrumbNavs = document.querySelectorAll('.acc-profile-breadcrumb-bar, nav[aria-label="مسار التنقل"], nav[aria-label="Breadcrumb Navigation"]');
    breadcrumbNavs.forEach(nav => nav.setAttribute('aria-label', isAr ? 'مسار التنقل' : 'Breadcrumb Navigation'));

    const btnBackReg = document.getElementById('btn-back-to-register');
    if (btnBackReg) {
      btnBackReg.setAttribute('aria-label', isAr ? 'العودة إلى سجل الحجوزات' : 'Back to Bookings Register');
      const lbl = btnBackReg.querySelector('span');
      if (lbl) lbl.textContent = isAr ? 'العودة إلى سجل الحجوزات' : 'Back to Bookings Register';
    }
    const btnBackDir = document.getElementById('cust-btn-back-dir');
    if (btnBackDir) {
      btnBackDir.setAttribute('aria-label', isAr ? 'العودة إلى دليل العملاء' : 'Back to Customers Directory');
      const lbl = btnBackDir.querySelector('span');
      if (lbl) lbl.textContent = isAr ? 'العودة إلى دليل العملاء' : 'Back to Customers Directory';
    }
    const btnBackBook = document.getElementById('btn-back-to-booking');
    if (btnBackBook) {
      btnBackBook.setAttribute('aria-label', isAr ? 'العودة إلى تفاصيل الحجز' : 'Back to Booking Details');
    }

    // 7. Safe Logout Modal Labels
    const logoutModal = document.getElementById('acc-logout-modal');
    if (logoutModal) {
      const title = logoutModal.querySelector('#modal-logout-title, .acc-logout-title');
      if (title) title.textContent = isAr ? 'تسجيل الخروج الآمن' : 'Safe Sign Out';
      const desc = logoutModal.querySelector('.acc-logout-desc');
      if (desc) desc.textContent = isAr 
        ? 'هل أنت متأكد من رغبتك في تسجيل الخروج من مساحة الحسابات؟ سيتم حفظ كافة التغييرات والبيانات المدخلة بشكل تلقائي قبل المغادرة.'
        : 'Are you sure you want to sign out from the Accounts Workspace? All changes and unsaved drafts are safely preserved.';
      const stayBtn = logoutModal.querySelector('#modal-btn-stay');
      if (stayBtn) stayBtn.textContent = isAr ? 'البقاء في مساحة الحسابات' : 'Stay in Workspace';
      const saveBtn = logoutModal.querySelector('#modal-btn-save');
      if (saveBtn) saveBtn.textContent = isAr ? 'حفظ وتأكيد تسجيل الخروج' : 'Save & Confirm Sign Out';
    }

    // 8. Dynamic Page & Section Aria Labels (Complete English-Only Assurance)
    // Quick filters
    document.querySelectorAll('.acc-chips-row[role="group"], .acc-quick-filters-wrap[role="group"]').forEach(el => {
      el.setAttribute('aria-label', isAr ? 'الفترات الزمنية السريعة' : 'Quick Time Periods');
    });

    // Datepicker trigger
    const dpTrigger = document.getElementById('acc-datepicker-trigger');
    if (dpTrigger) dpTrigger.setAttribute('aria-label', isAr ? 'اختر التاريخ من التقويم' : 'Select Date from Calendar');

    // KPI & Analytics grids
    document.querySelectorAll('.acc-kpi-grid, .acc-bkg-kpi-grid, .acc-cust-kpi-row, .acc-cust-summary-grid, .acc-summary-section').forEach(el => {
      el.setAttribute('aria-label', isAr ? 'مؤشرات الأداء المالي والتشغيلي' : 'Financial & Operational KPI Indicators');
    });
    const summaryGrid = document.getElementById('cust-summary-grid');
    if (summaryGrid) summaryGrid.setAttribute('aria-label', isAr ? 'ملخص المؤشرات المالية للعميل' : 'Customer Financial Indicators Summary');
    const analyticsGrid = document.querySelector('.acc-analytics-grid');
    if (analyticsGrid) analyticsGrid.setAttribute('aria-label', isAr ? 'تحليلات العمليات والتحصيلات المالية' : 'Operations & Collections Analytics');

    // SVG charts
    const donutSvg = document.getElementById('acc-donut-svg');
    if (donutSvg) donutSvg.setAttribute('aria-label', isAr ? 'مخطط دائري مجوف لتوزيع التحصيلات' : 'Collections distribution donut chart');
    const graphSvg = document.getElementById('acc-graph-svg');
    if (graphSvg) graphSvg.setAttribute('aria-label', isAr ? 'رسم بياني لتحليلات التحصيلات اليومية والمطابقة' : 'Daily collections and reconciliation graph chart');

    // Buttons: export, reset filters, pagination
    const btnCustExport = document.getElementById('cust-btn-export');
    if (btnCustExport) btnCustExport.setAttribute('aria-label', isAr ? 'تصدير السجلات المحددة' : 'Export Selected Records');
    const btnCustReset = document.getElementById('cust-btn-reset');
    if (btnCustReset) btnCustReset.setAttribute('aria-label', isAr ? 'إعادة ضبط الفلاتر' : 'Reset Filters');
    const btnProfileReset = document.getElementById('btn-reset-profile-filters');
    if (btnProfileReset) btnProfileReset.setAttribute('aria-label', isAr ? 'إعادة ضبط عوامل التصفية' : 'Reset Filters');

    const pgPrev = document.getElementById('cust-pg-prev');
    if (pgPrev) pgPrev.setAttribute('aria-label', isAr ? 'الصفحة السابقة' : 'Previous Page');
    const pgNext = document.getElementById('cust-pg-next');
    if (pgNext) pgNext.setAttribute('aria-label', isAr ? 'الصفحة التالية' : 'Next Page');

    // Table containers
    const custTableSec = document.querySelector('.acc-cust-table-card');
    if (custTableSec) custTableSec.setAttribute('aria-label', isAr ? 'جدول دليل العملاء والمعتمرين' : 'Customers Directory Table');
    const bkgTableSec = document.querySelector('.acc-bookings-table-card, .acc-table-section');
    if (bkgTableSec) bkgTableSec.setAttribute('aria-label', isAr ? 'جدول سجل الحجوزات الموحد' : 'Unified Bookings Register Table');

    // Search inputs
    const bkgSearch = document.getElementById('acc-bookings-search');
    if (bkgSearch) bkgSearch.setAttribute('aria-label', isAr ? 'بحث في الحجوزات' : 'Search in Bookings');
    const actSearch = document.getElementById('act-search-input');
    if (actSearch) actSearch.setAttribute('aria-label', isAr ? 'بحث في سجل النشاط' : 'Search in Activity Log');

    // Hero cards
    const custHero = document.getElementById('cust-hero-section');
    if (custHero) custHero.setAttribute('aria-label', isAr ? 'بيانات هوية وتواصل العميل' : 'Customer Identity & Contact Information');
    const filterCard = document.querySelector('.acc-filter-card, .acc-profile-filter-toolbar');
    if (filterCard) filterCard.setAttribute('aria-label', isAr ? 'أدوات التصفية والبحث في سجلات العميل' : 'Customer Records Filtering & Search');
    const bkgFilterCard = document.querySelector('.acc-bkg-filter-card, .acc-toolbar-section');
    if (bkgFilterCard) bkgFilterCard.setAttribute('aria-label', isAr ? 'أدوات البحث والتصفية' : 'Search & Filter Tools');
    const bkgHero = document.getElementById('sec-booking-header');
    if (bkgHero) bkgHero.setAttribute('aria-label', isAr ? 'الملخص الثابت للحجز' : 'Persistent Booking Summary');
    const actHero = document.getElementById('sec-activity-context-card');
    if (actHero) actHero.setAttribute('aria-label', isAr ? 'بيانات الحجز الحالية' : 'Current Booking Information');

    // WhatsApp badges and buttons
    document.querySelectorAll('.acc-btn-wa span, .acc-cust-wa-btn span, #bhero-customer-wa span').forEach(sp => {
      sp.textContent = isAr ? 'واتساب' : 'WhatsApp';
    });
    document.querySelectorAll('#bhero-customer-wa, .acc-btn-wa, .acc-cust-wa-btn').forEach(btn => {
      btn.setAttribute('aria-label', isAr ? 'مراسلة عبر واتساب' : 'Chat via WhatsApp');
    });

    // KPI Subtitles in dashboard
    document.querySelectorAll('.acc-kpi-sub').forEach(el => {
      if (el.textContent.includes('بانتظار كشف الحساب') || el.textContent.includes('Pending bank')) {
        el.textContent = isAr ? 'بانتظار كشف الحساب والتحويل' : 'Pending bank statement & transfer';
      }
    });

    // Tabs nav
    const tabsNav = document.querySelector('.acc-tabs-nav-bar');
    if (tabsNav) tabsNav.setAttribute('aria-label', isAr ? 'أقسام تفاصيل الحجز' : 'Booking Details Sections');

    // Update Language switcher label
    const langBtn = document.getElementById('acc-lang-switcher') || document.getElementById('acc-lang-btn');
    if (langBtn) {
      const labelEl = langBtn.querySelector('.lang-btn-text, .acc-lang-label');
      if (labelEl) {
        labelEl.textContent = currentLang === 'ar' ? 'EN' : 'AR';
      }
      langBtn.setAttribute('aria-label', currentLang === 'ar' ? 'التحويل إلى اللغة الإنجليزية' : 'Switch to Arabic');
      langBtn.setAttribute('title', currentLang === 'ar' ? 'التحويل إلى اللغة الإنجليزية' : 'Switch to Arabic');
    }

    // Update Theme toggle button aria
    updateThemeToggleUI();

    // Re-render Calendar Date Picker labels & grid
    renderCalendarPicker();

    // Re-render dynamic components with localized numbers
    renderAllDashboardComponents();

    // Notify registered page controllers (e.g. Customers Directory)
    refreshListeners.forEach(cb => {
      try { cb({ lang: currentLang, theme: currentTheme }); } catch (err) { console.error(err); }
    });

    // Dispatch global event for all listeners
    window.dispatchEvent(new CustomEvent('accounts-lang-changed', {
      detail: { lang: currentLang, theme: currentTheme }
    }));
  }

  async function setLanguage(newLang) {
    currentLang = newLang;
    try {
      localStorage.setItem(STORAGE_LANG, currentLang);
    } catch (e) {}
    currentDict = await loadTranslations(currentLang);
    applyTranslations();
  }

  // --- 3. Theme Management ---
  function updateThemeToggleUI() {
    const btn = document.getElementById('acc-theme-toggle') || document.getElementById('acc-theme-btn');
    if (!btn) return;
    const isDark = currentTheme === 'dark';
    const isAr = currentLang === 'ar';
    const ariaText = isDark
      ? (isAr ? 'تفعيل الوضع الفاتح' : 'Switch to Light Mode')
      : (isAr ? 'تفعيل الوضع الداكن' : 'Switch to Dark Mode');

    btn.setAttribute('aria-label', ariaText);
    btn.setAttribute('title', ariaText);

    const sun = btn.querySelector('.icon-sun, .theme-icon-sun');
    const moon = btn.querySelector('.icon-moon, .theme-icon-moon');
    if (sun && moon) {
      sun.style.display = isDark ? 'block' : 'none';
      moon.style.display = isDark ? 'none' : 'block';
    }
  }

  function setTheme(theme) {
    currentTheme = theme;
    html.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch (e) {}
    updateThemeToggleUI();

    // Re-render SVG charts so their stroke colors match the active theme
    if (window.AccountsMockData && document.getElementById('acc-donut-chart')) {
      try {
        const breakdown = window.AccountsMockData.getCollectionsBreakdown(activeFilters);
        const trends = window.AccountsMockData.getDailyActivityTrends(activeFilters);
        if (typeof renderDonutChart === 'function') renderDonutChart(breakdown);
        if (typeof renderAnalyticalGraph === 'function') renderAnalyticalGraph(trends);
      } catch (e) {
        console.warn('Chart render skipped on non-dashboard page', e);
      }
    }

    refreshListeners.forEach(cb => {
      try { cb({ lang: currentLang, theme: currentTheme }); } catch (err) { console.error(err); }
    });
  }

  // --- 4. Authentication & Session Verification (Server-Authoritative) ---
  async function initUserSession() {
    let storedUser = null;
    const token = localStorage.getItem(STORAGE_TOKEN);
    let serverResponded = false;

    try {
      const res = await apiFetch('/api/auth/me', { method: 'GET' });
      if (res.ok) {
        serverResponded = true;
        const data = await res.json();
        if (data.authenticated && data.user) {
          storedUser = data.user;
          try { localStorage.setItem(STORAGE_USER, JSON.stringify(storedUser)); } catch (e) {}
        }
      }
    } catch (e) {
      console.warn('Accounts workspace /api/auth/me check error:', e);
    }

    if (!storedUser && !serverResponded && token) {
      try {
        const raw = localStorage.getItem(STORAGE_USER);
        if (raw) storedUser = JSON.parse(raw);
      } catch (e) {}
    }

    if (!storedUser) {
      try {
        localStorage.removeItem(STORAGE_TOKEN);
        localStorage.removeItem(STORAGE_USER);
      } catch (e) {}
      const page = window.location.pathname.split('/').pop() || 'accounts-dashboard.html';
      const targetUrl = 'login.html?redirect=' + encodeURIComponent(page);
      if (window.location.replace) {
        window.location.replace(targetUrl);
      } else {
        window.location.href = targetUrl;
      }
      return false;
    }

    // Role guard: Only active accounts employees or admins may access the accounts workspace
    if (storedUser.role === 'accounts_employee' || storedUser.role === 'accountant' || storedUser.role === 'admin' || storedUser.role === 'super_admin') {
      currentUser = storedUser;
    } else {
      let target = 'login.html';
      if (storedUser.role === 'customer') {
        target = 'programs.html';
      } else if (storedUser.role === 'sales_employee' || storedUser.role === 'sales_agent') {
        target = 'sales-dashboard.html';
      } else if (storedUser.role === 'new_company') {
        target = 'new-company-overview.html';
      } else if (storedUser.role === 'company' || storedUser.role === 'partner_company') {
        if (storedUser.contract_status === 'active' || storedUser.application_status === 'approved') {
          target = 'company-dashboard.html';
        } else {
          target = 'new-company-overview.html';
        }
      }
      if (window.location.replace) {
        window.location.replace(target);
      } else {
        window.location.href = target;
      }
      return false;
    }

    // Hydrate User UI from authoritative session
    const nameEl = document.getElementById('acc-employee-name');
    const roleEl = document.getElementById('acc-employee-role');
    const avatarEl = document.getElementById('acc-employee-avatar');

    const displayName = currentLang === 'ar'
      ? (currentUser.name_ar || currentUser.name || 'موظف الحسابات')
      : (currentUser.name_en || currentUser.name || 'Accounts Officer');
    if (nameEl) nameEl.textContent = displayName;
    if (roleEl) roleEl.textContent = currentLang === 'ar' ? (currentUser.role_title_ar || 'إدارة الحسابات المالية') : (currentUser.role_title_en || 'Financial Accounts Officer');
    if (avatarEl) avatarEl.textContent = displayName.trim().charAt(0).toUpperCase() || (currentLang === 'ar' ? 'أ' : 'A');
    return true;
  }

  // --- 5. Direction-Aware Sidebar & Mobile Drawer Handling ---
  function initDrawer() {
    const sidebar = document.getElementById('acc-sidebar');
    const backdrop = document.getElementById('acc-drawer-backdrop') || document.getElementById('acc-sidebar-backdrop');
    const menuToggle = document.getElementById('acc-hamburger-btn');
    const closeBtn = document.getElementById('acc-drawer-close-btn') || document.getElementById('acc-sidebar-close-btn');

    function openDrawer() {
      if (!sidebar) return;
      sidebar.classList.add('is-open');
      if (backdrop) backdrop.classList.add('is-visible');
      if (menuToggle) menuToggle.setAttribute('aria-expanded', 'true');
      document.body.classList.add('acc-drawer-locked');
    }

    function closeDrawer() {
      if (!sidebar) return;
      sidebar.classList.remove('is-open');
      if (backdrop) backdrop.classList.remove('is-visible');
      if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('acc-drawer-locked');
    }

    if (menuToggle) {
      menuToggle.addEventListener('click', function (e) {
        e.stopPropagation();
        if (sidebar && sidebar.classList.contains('is-open')) {
          closeDrawer();
        } else {
          openDrawer();
        }
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        closeDrawer();
      });
    }

    if (backdrop) {
      backdrop.addEventListener('click', closeDrawer);
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (sidebar && sidebar.classList.contains('is-open')) {
          closeDrawer();
        }
        closeSafeLogoutModal();
        closeReceiptModal();
        closeCalendarPopover();
      }
    });

    // Close drawer when clicking any link
    if (sidebar) {
      sidebar.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => {
          if (window.innerWidth < 1024) {
            closeDrawer();
          }
        });
      });
    }

    // Smart Customer Profile sidebar navigation with customer context resolution
    const profileNavBtn = document.getElementById('acc-nav-customer-profile');
    if (profileNavBtn) {
      profileNavBtn.addEventListener('click', function (e) {
        e.preventDefault();
        // 1. Resolve selected customer ID from current URL
        const params = new URLSearchParams(window.location.search);
        let selectedId = params.get('id');
        // 2. If not in URL, resolve from session storage
        if (!selectedId) {
          try {
            selectedId = sessionStorage.getItem('miqat_selected_customer_id');
          } catch (err) {}
        }

        if (selectedId) {
          window.location.href = 'accounts-customer-details.html?id=' + encodeURIComponent(selectedId);
        } else {
          // No customer context selected -> safely navigate to Customers Directory to choose a customer
          window.location.href = 'accounts-customers.html';
        }
      });
    }

    // Coming soon items notify politely
    sidebar.querySelectorAll('.is-coming-soon').forEach(item => {
      item.addEventListener('click', function (e) {
        e.preventDefault();
        showToast(currentLang === 'ar' ? 'هذا القسم قيد التطوير وسيتاح في المرحلة القادمة' : 'This section is coming soon in the next phase');
      });
    });
  }

  // --- 6. Safe Centered Logout Modal (Shared Across Workspace) ---
  function openSafeLogoutModal() {
    const modal = document.getElementById('acc-logout-modal');
    if (!modal) return;
    modal.classList.add('is-visible');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('acc-modal-locked');

    const cancelBtn = document.getElementById('modal-btn-stay') || modal.querySelector('.acc-btn-logout-cancel');
    if (cancelBtn) {
      try {
        cancelBtn.focus({ preventScroll: true });
      } catch (e) {
        cancelBtn.focus();
      }
    }
  }

  function closeSafeLogoutModal() {
    const modal = document.getElementById('acc-logout-modal');
    if (!modal) return;
    modal.classList.remove('is-visible');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('acc-modal-locked');
  }

  function handleLogout(saveFirst) {
    if (saveFirst) {
      showToast(currentLang === 'ar' ? 'جاري تسجيل الخروج الآمن...' : 'Signing out safely...');
      setTimeout(executeSignOut, 400);
    } else {
      executeSignOut();
    }
  }

  function executeSignOut() {
    apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {}).finally(() => {
      try {
        localStorage.removeItem(STORAGE_TOKEN);
        localStorage.removeItem(STORAGE_USER);
      } catch (e) {}
      window.location.href = 'login.html';
    });
  }

  function initLogoutModal() {
    const logoutBtn = document.getElementById('acc-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function (e) {
        e.preventDefault();
        openSafeLogoutModal();
      });
    }

    const stayBtn = document.getElementById('modal-btn-stay');
    if (stayBtn) {
      stayBtn.addEventListener('click', closeSafeLogoutModal);
    }

    const cancelBtns = document.querySelectorAll('.acc-btn-logout-cancel');
    cancelBtns.forEach(btn => {
      btn.addEventListener('click', closeSafeLogoutModal);
    });

    const discardBtn = document.getElementById('modal-btn-discard');
    if (discardBtn) {
      discardBtn.addEventListener('click', function () {
        handleLogout(false);
      });
    }

    const saveBtn = document.getElementById('modal-btn-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        handleLogout(false);
      });
    }

    const confirmBtns = document.querySelectorAll('.acc-btn-logout-confirm');
    confirmBtns.forEach(btn => {
      btn.addEventListener('click', function () {
        handleLogout(false);
      });
    });

    const modalBackdrop = document.querySelector('#acc-logout-modal .acc-modal-backdrop-inner') || document.getElementById('modal-logout-backdrop');
    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', closeSafeLogoutModal);
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        const modal = document.getElementById('acc-logout-modal');
        if (modal && modal.classList.contains('is-visible')) {
          closeSafeLogoutModal();
        }
      }
    });
  }

  // --- 7. Simple Toast Notification ---
  function showToast(message) {
    let toast = document.getElementById('acc-global-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'acc-global-toast';
      toast.className = 'acc-global-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 3200);
  }

  // --- 8. Receipt Modal Preview (Change 3) ---
  function openReceiptModal(tx) {
    const modal = document.getElementById('acc-receipt-modal');
    if (!modal) return;
    const lang = currentLang;

    // Apply translations to all data-i18n elements inside the modal
    modal.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = t(key);
      if (val) el.textContent = val;
    });
    modal.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const key = el.getAttribute('data-i18n-aria');
      const val = t(key);
      if (val) el.setAttribute('aria-label', val);
    });

    const isVerified = tx.status === 'verified';
    const statusText = isVerified 
      ? t('accounts_workspace.rcpt_status_verified', 'معتمد وموثق بنكياً') 
      : t('accounts_workspace.rcpt_status_review', 'قيد المراجعة والتدقيق');

    const idEl = document.getElementById('rcpt-modal-id');
    if (idEl) idEl.textContent = tx.id;

    const refEl = document.getElementById('rcpt-modal-ref');
    if (refEl) refEl.textContent = tx.receipt_ref;

    const custEl = document.getElementById('rcpt-modal-cust');
    if (custEl) custEl.textContent = lang === 'ar' ? (tx.customer_name_ar || tx.customer_name_en) : (tx.customer_name_en || tx.customer_name_ar);

    const compEl = document.getElementById('rcpt-modal-company');
    if (compEl) compEl.textContent = lang === 'ar' ? (tx.company_name_ar || tx.company_name_en) : (tx.company_name_en || tx.company_name_ar);

    const bkgEl = document.getElementById('rcpt-modal-bkg');
    if (bkgEl) bkgEl.textContent = tx.booking_ref;

    const amountEl = document.getElementById('rcpt-modal-amount');
    if (amountEl) amountEl.textContent = formatCurrency(tx.amount, lang);

    const methodEl = document.getElementById('rcpt-modal-method');
    if (methodEl) methodEl.textContent = (lang === 'ar'
      ? (tx.method_name_ar || tx.payment_method_ar || tx.method_name_en || tx.payment_method_en)
      : (tx.method_name_en || tx.payment_method_en || tx.method_name_ar || tx.payment_method_ar)) || (lang === 'ar' ? 'غير مسجل' : 'Not recorded');

    const dateEl = document.getElementById('rcpt-modal-date');
    if (dateEl) dateEl.textContent = formatNumber(tx.date, lang);

    const statusBanner = document.getElementById('rcpt-banner-status-text');
    if (statusBanner) statusBanner.textContent = statusText;

    const statusBadge = document.getElementById('rcpt-banner-status');
    if (statusBadge) {
      statusBadge.className = 'rcpt-banner-badge ' + (isVerified ? 'is-verified' : 'is-review');
    }

    modal.classList.add('is-visible');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('acc-modal-locked');
  }

  function closeReceiptModal() {
    const modal = document.getElementById('acc-receipt-modal');
    if (!modal) return;
    modal.classList.remove('is-visible');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('acc-modal-locked');
  }

  // --- 9. Calendar Date Picker Controller (Requirement 3) ---
  const MONTH_NAMES_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAYS_AR = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
  const WEEKDAYS_EN = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  function openCalendarPopover() {
    const popover = document.getElementById('acc-calendar-popover');
    const trigger = document.getElementById('acc-datepicker-trigger');
    if (!popover) return;
    calState.isOpen = true;
    popover.style.display = 'block';
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    renderCalendarPicker();
  }

  function closeCalendarPopover() {
    const popover = document.getElementById('acc-calendar-popover');
    const trigger = document.getElementById('acc-datepicker-trigger');
    if (!popover) return;
    calState.isOpen = false;
    popover.style.display = 'none';
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function renderCalendarPicker() {
    const popover = document.getElementById('acc-calendar-popover');
    if (!popover) return;

    const titleEl = document.getElementById('acc-cal-title');
    const weekdaysEl = document.getElementById('acc-cal-weekdays');
    const daysEl = document.getElementById('acc-cal-days');
    const displayEl = document.getElementById('acc-datepicker-display');
    const clearBtn = document.getElementById('acc-datepicker-clear');
    const lang = currentLang;

    // 1. Update Title (Month + Year)
    if (titleEl) {
      const monthName = lang === 'ar' ? MONTH_NAMES_AR[calState.month] : MONTH_NAMES_EN[calState.month];
      titleEl.textContent = monthName + ' ' + formatNumber(calState.year, lang);
    }

    // 2. Render Weekdays
    if (weekdaysEl) {
      const names = lang === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
      weekdaysEl.innerHTML = names.map(w => '<span class="acc-cal-weekday">' + w + '</span>').join('');
    }

    // 3. Days Grid for Month
    if (daysEl) {
      daysEl.innerHTML = '';
      const year = calState.year;
      const month = calState.month;
      
      const firstDayDate = new Date(year, month, 1);
      const jsDay = firstDayDate.getDay();
      const firstWeekdayOffset = (jsDay + 1) % 7; 
      const totalDaysInMonth = new Date(year, month + 1, 0).getDate();

      for (let p = 0; p < firstWeekdayOffset; p++) {
        const emptyCell = document.createElement('div');
        emptyCell.className = 'acc-cal-day is-empty';
        emptyCell.setAttribute('aria-hidden', 'true');
        daysEl.appendChild(emptyCell);
      }

      const activeMockDates = ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'];

      for (let d = 1; d <= totalDaysInMonth; d++) {
        const dayStr = String(d).padStart(2, '0');
        const monthStr = String(month + 1).padStart(2, '0');
        const fullDateStr = year + '-' + monthStr + '-' + dayStr;

        const dayBtn = document.createElement('button');
        dayBtn.type = 'button';
        dayBtn.className = 'acc-cal-day';
        dayBtn.textContent = formatNumber(d, lang);
        dayBtn.setAttribute('data-date', fullDateStr);

        if (activeFilters.exactDate === fullDateStr) {
          dayBtn.classList.add('is-selected');
          dayBtn.setAttribute('aria-selected', 'true');
        }

        if (fullDateStr === '2026-11-03') {
          dayBtn.classList.add('is-today');
          dayBtn.setAttribute('title', lang === 'ar' ? 'اليوم' : 'Today');
        }

        if (activeMockDates.includes(fullDateStr)) {
          dayBtn.classList.add('has-data');
        }

        dayBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          selectCalendarDate(fullDateStr, d, month, year);
        });

        daysEl.appendChild(dayBtn);
      }
    }

    // 4. Update Trigger Button Display Text & Clear Button Visibility
    if (displayEl) {
      if (activeFilters.exactDate) {
        const parts = activeFilters.exactDate.split('-');
        const selYear = parseInt(parts[0], 10);
        const selMonth = parseInt(parts[1], 10) - 1;
        const selDay = parseInt(parts[2], 10);
        const monthName = lang === 'ar' ? MONTH_NAMES_AR[selMonth] : MONTH_NAMES_EN[selMonth];
        displayEl.textContent = formatNumber(selDay, lang) + ' ' + monthName + ' ' + formatNumber(selYear, lang);
        if (clearBtn) clearBtn.style.display = 'inline-flex';
      } else {
        displayEl.textContent = t('accounts_workspace.datepicker_placeholder', 'اختر يوماً من التقويم...');
        if (clearBtn) clearBtn.style.display = 'none';
      }
    }
  }

  function selectCalendarDate(fullDateStr, day, month, year) {
    activeFilters.exactDate = fullDateStr;
    const chips = document.querySelectorAll('.acc-chip-btn');
    chips.forEach(c => c.classList.remove('is-active'));
    
    closeCalendarPopover();
    renderCalendarPicker();
    renderAllDashboardComponents();

    const lang = currentLang;
    const monthName = lang === 'ar' ? MONTH_NAMES_AR[month] : MONTH_NAMES_EN[month];
    const formatted = formatNumber(day, lang) + ' ' + monthName + ' ' + formatNumber(year, lang);
    showToast(lang === 'ar' ? ('تمت الفلترة وفق التاريخ: ' + formatted) : ('Filtered by date: ' + formatted));
  }

  function clearCalendarDate() {
    activeFilters.exactDate = null;
    closeCalendarPopover();
    renderCalendarPicker();
    renderAllDashboardComponents();
    showToast(currentLang === 'ar' ? 'تم مسح تاريخ الفلترة' : 'Date filter cleared');
  }

  function initCalendarDatePicker() {
    const trigger = document.getElementById('acc-datepicker-trigger');
    const popover = document.getElementById('acc-calendar-popover');
    const clearBtn = document.getElementById('acc-datepicker-clear');
    const calClearBtn = document.getElementById('acc-cal-clear-btn');
    const calTodayBtn = document.getElementById('acc-cal-today-btn');
    const prevBtn = document.getElementById('acc-cal-prev');
    const nextBtn = document.getElementById('acc-cal-next');

    if (trigger) {
      trigger.addEventListener('click', function (e) {
        if (e.target.closest('#acc-datepicker-clear')) return;
        if (calState.isOpen) {
          closeCalendarPopover();
        } else {
          openCalendarPopover();
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        clearCalendarDate();
      });
      clearBtn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          clearCalendarDate();
        }
      });
    }

    if (calClearBtn) {
      calClearBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        clearCalendarDate();
      });
    }

    if (calTodayBtn) {
      calTodayBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        calState.year = 2026;
        calState.month = 10;
        selectCalendarDate('2026-11-03', 3, 10, 2026);
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (calState.month === 0) {
          calState.month = 11;
          calState.year--;
        } else {
          calState.month--;
        }
        renderCalendarPicker();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (calState.month === 11) {
          calState.month = 0;
          calState.year++;
        } else {
          calState.month++;
        }
        renderCalendarPicker();
      });
    }

    document.addEventListener('click', function (e) {
      if (calState.isOpen && popover && !popover.contains(e.target) && trigger && !trigger.contains(e.target)) {
        closeCalendarPopover();
      }
    });
  }

  // --- 10. Dynamic Rendering of Dashboard Components ---
  function renderKPIs(kpis) {
    const lang = currentLang;

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setVal('kpi-val-customers', formatNumber(kpis.totalCustomers, lang));
    setVal('kpi-val-customers-today', formatNumber(kpis.newCustomersToday, lang));
    setVal('kpi-val-bookings', formatNumber(kpis.totalBookings, lang));
    setVal('kpi-val-bookings-today', formatNumber(kpis.newBookingsToday, lang));
    setVal('kpi-val-contracts', formatNumber(kpis.contractsCreated, lang));

    setVal('kpi-val-recorded-collections', formatCurrency(kpis.totalRecordedCollections, lang));
    setVal('kpi-val-verified-collections', formatCurrency(kpis.verifiedCollections, lang));
    setVal('kpi-val-pending-collections', formatCurrency(kpis.pendingVerification, lang));
    setVal('kpi-val-pending-approvals', formatNumber(kpis.pendingAdminApprovals, lang));
    setVal('kpi-val-refunds', formatNumber(kpis.refundRequests, lang) + ' (' + formatCurrency(kpis.refundRequestsValue, lang) + ')');
  }

  // --- Requirement 5A: Interactive Donut Chart ---
  function renderDonutChart(breakdown) {
    const svg = document.getElementById('acc-donut-svg');
    const totalValEl = document.getElementById('acc-donut-total-val');
    const legendEl = document.getElementById('acc-donut-legend');
    const tooltipEl = document.getElementById('acc-donut-tooltip');
    if (!svg || !breakdown) return;

    const lang = currentLang;
    const isDark = currentTheme === 'dark';

    // 1. Center Total
    if (totalValEl) {
      totalValEl.textContent = formatCurrency(breakdown.total, lang);
    }

    // 2. SVG Geometry: Center (140, 140), Radius = 88, Circumference = 2 * PI * 88 ~= 552.92
    const cx = 140;
    const cy = 140;
    const r = 88;
    const c = 2 * Math.PI * r;

    const trackColor = isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 30, 48, 0.07)';
    let svgHtml = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + trackColor + '" stroke-width="26" />';

    let accumulatedOffset = 0;
    const items = breakdown.items || [];

    items.forEach((item, idx) => {
      const segPct = item.percentage !== undefined ? item.percentage : item.pct;
      const segLength = (segPct / 100) * c;
      const gap = items.length > 1 ? 2 : 0;
      const dashLength = Math.max(0, segLength - gap);
      const dashArray = dashLength.toFixed(2) + ' ' + (c - dashLength).toFixed(2);
      const dashOffset = (-accumulatedOffset).toFixed(2);

      const color = isDark ? (item.colorDark || item.color) : (item.colorLight || item.color);
      const name = lang === 'ar' ? (item.label_ar || item.name_ar) : (item.label_en || item.name_en);

      svgHtml += '<circle class="acc-donut-segment" data-index="' + idx + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '" ' +
                 'fill="none" stroke="' + color + '" stroke-width="26" ' +
                 'stroke-dasharray="' + dashArray + '" stroke-dashoffset="' + dashOffset + '" ' +
                 'transform="rotate(-90 ' + cx + ' ' + cy + ')" tabindex="0" role="graphics-symbol" ' +
                 'aria-label="' + name + ': ' + formatCurrency(item.amount, lang) + ' (' + formatNumber(segPct, lang) + '%)" />';

      accumulatedOffset += segLength;
    });

    svg.innerHTML = svgHtml;

    // 3. Render Legend
    if (legendEl) {
      legendEl.innerHTML = items.map((item, idx) => {
        const name = lang === 'ar' ? (item.label_ar || item.name_ar) : (item.label_en || item.name_en);
        const segPct = item.percentage !== undefined ? item.percentage : item.pct;
        const color = isDark ? (item.colorDark || item.color) : (item.colorLight || item.color);
        const val = formatCurrency(item.amount, lang);
        const pct = formatNumber(segPct, lang) + '%';

        return '<div class="acc-donut-legend-item" data-index="' + idx + '" tabindex="0" role="listitem">' +
                 '<span class="acc-legend-dot" style="background-color: ' + color + ';"></span>' +
                 '<div class="acc-legend-info">' +
                   '<span class="acc-legend-name">' + name + '</span>' +
                   '<span class="acc-legend-val">' + val + '</span>' +
                 '</div>' +
                 '<span class="acc-legend-pct">' + pct + '</span>' +
               '</div>';
      }).join('');
    }

    // 4. Attach Interactive Hover & Focus Handlers (Mandatory Interaction)
    function highlightIndex(index, eventTarget, clientX, clientY) {
      if (index === null || index < 0 || index >= items.length) {
        svg.querySelectorAll('.acc-donut-segment').forEach(s => s.classList.remove('is-active', 'is-dimmed'));
        if (legendEl) legendEl.querySelectorAll('.acc-donut-legend-item').forEach(l => l.classList.remove('is-active'));
        if (tooltipEl) tooltipEl.style.display = 'none';
        return;
      }

      const item = items[index];
      const name = lang === 'ar' ? (item.label_ar || item.name_ar) : (item.label_en || item.name_en);
      const segPct = item.percentage !== undefined ? item.percentage : item.pct;
      const color = isDark ? (item.colorDark || item.color) : (item.colorLight || item.color);
      const val = formatCurrency(item.amount, lang);
      const pct = formatNumber(segPct, lang) + '%';

      // Highlight SVG segment
      const segs = svg.querySelectorAll('.acc-donut-segment');
      segs.forEach((s, i) => {
        if (i === index) {
          s.classList.add('is-active');
          s.classList.remove('is-dimmed');
        } else {
          s.classList.remove('is-active');
          s.classList.add('is-dimmed');
        }
      });

      // Highlight Legend row
      if (legendEl) {
        const legRows = legendEl.querySelectorAll('.acc-donut-legend-item');
        legRows.forEach((l, i) => {
          if (i === index) l.classList.add('is-active');
          else l.classList.remove('is-active');
        });
      }

      // Show and position Tooltip
      if (tooltipEl) {
        tooltipEl.innerHTML = '<div class="acc-tooltip-header">' +
                                '<span class="acc-tooltip-dot" style="background-color: ' + color + ';"></span>' +
                                '<strong>' + name + '</strong>' +
                              '</div>' +
                              '<div class="acc-tooltip-body">' +
                                '<span class="acc-tooltip-val">' + val + '</span> ' +
                                '<span class="acc-tooltip-pct">(' + pct + ')</span>' +
                              '</div>';
        tooltipEl.style.display = 'block';

        const card = document.getElementById('card-donut-chart');
        if (card) {
          const cardRect = card.getBoundingClientRect();
          let leftPos, topPos;
          if (clientX && clientY) {
            leftPos = clientX - cardRect.left + 15;
            topPos = clientY - cardRect.top - 10;
          } else {
            leftPos = 140;
            topPos = 90;
          }

          const tipWidth = 190;
          if (leftPos + tipWidth > cardRect.width - 15) {
            leftPos = cardRect.width - tipWidth - 15;
          }
          if (leftPos < 15) leftPos = 15;
          if (topPos < 15) topPos = 15;

          tooltipEl.style.left = leftPos + 'px';
          tooltipEl.style.top = topPos + 'px';
        }
      }
    }

    svg.querySelectorAll('.acc-donut-segment').forEach(seg => {
      const idx = parseInt(seg.getAttribute('data-index'), 10);
      seg.addEventListener('pointerenter', function (e) {
        highlightIndex(idx, this, e.clientX, e.clientY);
      });
      seg.addEventListener('pointermove', function (e) {
        highlightIndex(idx, this, e.clientX, e.clientY);
      });
      seg.addEventListener('pointerleave', function () {
        highlightIndex(null);
      });
      seg.addEventListener('focus', function () {
        highlightIndex(idx, this);
      });
      seg.addEventListener('blur', function () {
        highlightIndex(null);
      });
    });

    if (legendEl) {
      legendEl.querySelectorAll('.acc-donut-legend-item').forEach(leg => {
        const idx = parseInt(leg.getAttribute('data-index'), 10);
        leg.addEventListener('pointerenter', function (e) {
          highlightIndex(idx, this, e.clientX, e.clientY);
        });
        leg.addEventListener('pointerleave', function () {
          highlightIndex(null);
        });
        leg.addEventListener('focus', function () {
          highlightIndex(idx, this);
        });
        leg.addEventListener('blur', function () {
          highlightIndex(null);
        });
      });
    }
  }

  // --- Requirement 5B: Distinctive Interactive Analytical Graph ---
  function renderAnalyticalGraph(trends) {
    const svg = document.getElementById('acc-graph-svg');
    const tooltipEl = document.getElementById('acc-graph-tooltip');
    if (!svg || !trends || trends.length === 0) return;

    const lang = currentLang;
    const isDark = currentTheme === 'dark';

    const w = 620;
    const h = 250;
    const padL = lang === 'ar' ? 45 : 70;
    const padR = lang === 'ar' ? 70 : 45;
    const padTop = 28;
    const padBottom = 45;

    const plotW = w - padL - padR;
    const plotH = h - padTop - padBottom;

    let maxVal = 0;
    trends.forEach(d => {
      if (d.recorded > maxVal) maxVal = d.recorded;
      if (d.verified > maxVal) maxVal = d.verified;
    });
    maxVal = Math.ceil((maxVal * 1.15) / 100000) * 100000 || 800000;

    let svgHtml = '';

    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 30, 48, 0.08)';
    const textMuted = isDark ? '#9CB0C3' : '#627D98';
    const ySteps = 4;

    for (let s = 0; s <= ySteps; s++) {
      const stepVal = (maxVal / ySteps) * s;
      const yPos = padTop + plotH - (s / ySteps) * plotH;

      svgHtml += '<line x1="' + padL + '" y1="' + yPos + '" x2="' + (padL + plotW) + '" y2="' + yPos + '" ' +
                 'stroke="' + gridColor + '" stroke-width="1" stroke-dasharray="3,3" />';

      const yLabelText = formatNumber(Math.round(stepVal / 1000), lang) + ' ' + (lang === 'ar' ? 'ألف' : 'k');
      const textX = lang === 'ar' ? (padL + plotW + 10) : (padL - 10);
      const textAnchor = lang === 'ar' ? 'start' : 'end';

      svgHtml += '<text x="' + textX + '" y="' + (yPos + 4) + '" fill="' + textMuted + '" ' +
                 'font-size="11" font-family="inherit" text-anchor="' + textAnchor + '">' + yLabelText + '</text>';
    }

    const n = trends.length;
    const colStep = plotW / n;
    const barW = 14;
    const barGap = 3;

    const recColor = isDark ? '#5B8CB9' : '#1C3B57';
    const verColor = isDark ? '#DFBF7A' : '#875F20';

    trends.forEach((d, i) => {
      const cx = lang === 'ar' ? (padL + plotW - (i + 0.5) * colStep) : (padL + (i + 0.5) * colStep);

      const hRec = Math.max(4, (d.recorded / maxVal) * plotH);
      const hVer = Math.max(4, (d.verified / maxVal) * plotH);

      const yRec = padTop + plotH - hRec;
      const yVer = padTop + plotH - hVer;

      const xRec = cx - barW - (barGap / 2);
      const xVer = cx + (barGap / 2);

      const isSelected = d.isSelected ? ' is-selected-date' : '';

      svgHtml += '<g class="acc-graph-col' + isSelected + '" data-index="' + i + '">';
      
      svgHtml += '<rect class="acc-bar bar-recorded" x="' + xRec + '" y="' + yRec + '" width="' + barW + '" height="' + hRec + '" ' +
                 'rx="3" ry="3" fill="' + recColor + '" />';

      svgHtml += '<rect class="acc-bar bar-verified" x="' + xVer + '" y="' + yVer + '" width="' + barW + '" height="' + hVer + '" ' +
                 'rx="3" ry="3" fill="' + verColor + '" />';

      const dayLabel = lang === 'ar' ? d.day_ar : d.day_en;
      const weekdayLabel = lang === 'ar' ? d.weekday_ar : d.weekday_en;

      svgHtml += '<text x="' + cx + '" y="' + (padTop + plotH + 18) + '" fill="' + (d.isSelected ? '#DFBF7A' : textMuted) + '" ' +
                 'font-size="11" font-weight="' + (d.isSelected ? '700' : '500') + '" font-family="inherit" text-anchor="middle">' + dayLabel + '</text>';
      svgHtml += '<text x="' + cx + '" y="' + (padTop + plotH + 32) + '" fill="' + textMuted + '" ' +
                 'font-size="10" font-family="inherit" text-anchor="middle">' + weekdayLabel + '</text>';

      svgHtml += '<rect class="acc-graph-hover-zone" data-index="' + i + '" x="' + (cx - colStep / 2) + '" y="' + padTop + '" ' +
                 'width="' + colStep + '" height="' + (plotH + padBottom) + '" fill="transparent" cursor="pointer" tabindex="0" role="graphics-symbol" ' +
                 'aria-label="' + dayLabel + ' ' + weekdayLabel + ': ' + (lang === 'ar' ? 'مقيد ' : 'Rec ') + formatCurrency(d.recorded, lang) + ', ' + (lang === 'ar' ? 'معتمد ' : 'Ver ') + formatCurrency(d.verified, lang) + '" />';

      svgHtml += '</g>';
    });

    svgHtml += '<line class="acc-graph-guide" id="acc-graph-guide" x1="0" y1="' + padTop + '" x2="0" y2="' + (padTop + plotH) + '" ' +
               'stroke="' + (isDark ? '#DFBF7A' : '#1C3B57') + '" stroke-width="1.5" stroke-dasharray="3,3" opacity="0" pointer-events="none" />';

    svg.innerHTML = svgHtml;

    const guideEl = document.getElementById('acc-graph-guide');

    function highlightGraphDay(index, targetEl, clientX, clientY) {
      if (index === null || index < 0 || index >= trends.length) {
        if (guideEl) guideEl.setAttribute('opacity', '0');
        svg.querySelectorAll('.acc-graph-col').forEach(c => c.classList.remove('is-hovered'));
        if (tooltipEl) tooltipEl.style.display = 'none';
        return;
      }

      const d = trends[index];
      const cx = lang === 'ar' ? (padL + plotW - (index + 0.5) * colStep) : (padL + (index + 0.5) * colStep);

      if (guideEl) {
        guideEl.setAttribute('x1', cx);
        guideEl.setAttribute('x2', cx);
        guideEl.setAttribute('opacity', '1');
      }

      svg.querySelectorAll('.acc-graph-col').forEach((c, idx) => {
        if (idx === index) c.classList.add('is-hovered');
        else c.classList.remove('is-hovered');
      });

      if (tooltipEl) {
        const dayTitle = (lang === 'ar' ? d.weekday_ar : d.weekday_en) + '، ' + (lang === 'ar' ? d.day_ar : d.day_en) + ' ' + formatNumber(2026, lang);
        const recText = formatCurrency(d.recorded, lang);
        const verText = formatCurrency(d.verified, lang);
        const ratePct = formatNumber(d.rate, lang);

        tooltipEl.innerHTML = '<div class="acc-tooltip-header">' +
                                '<strong>' + dayTitle + '</strong>' +
                              '</div>' +
                              '<div class="acc-graph-tip-row">' +
                                '<span class="pill-dot dot-recorded"></span>' +
                                '<span class="tip-lbl">' + (lang === 'ar' ? 'التحصيلات المقيدة:' : 'Recorded:') + '</span>' +
                                '<strong class="tip-val">' + recText + '</strong>' +
                              '</div>' +
                              '<div class="acc-graph-tip-row">' +
                                '<span class="pill-dot dot-verified"></span>' +
                                '<span class="tip-lbl">' + (lang === 'ar' ? 'التحصيلات المعتمدة:' : 'Verified:') + '</span>' +
                                '<strong class="tip-val">' + verText + '</strong>' +
                              '</div>' +
                              '<div class="acc-graph-tip-row tip-match-rate">' +
                                '<span class="tip-lbl">' + (lang === 'ar' ? 'نسبة المطابقة البنكية:' : 'Match Rate:') + '</span>' +
                                '<span class="acc-badge-success">' + ratePct + '</span>' +
                              '</div>';

        tooltipEl.style.display = 'block';

        const stage = document.getElementById('acc-graph-stage');
        if (stage) {
          const stageRect = stage.getBoundingClientRect();
          let leftPos, topPos;

          if (clientX && clientY) {
            leftPos = clientX - stageRect.left + 15;
            topPos = clientY - stageRect.top - 20;
          } else {
            leftPos = cx - 90;
            topPos = padTop + 20;
          }

          const tipW = 210;
          if (leftPos + tipW > stageRect.width - 15) {
            leftPos = stageRect.width - tipW - 15;
          }
          if (leftPos < 15) leftPos = 15;
          if (topPos < 10) topPos = 10;

          tooltipEl.style.left = leftPos + 'px';
          tooltipEl.style.top = topPos + 'px';
        }
      }
    }

    svg.querySelectorAll('.acc-graph-hover-zone').forEach(zone => {
      const idx = parseInt(zone.getAttribute('data-index'), 10);
      zone.addEventListener('pointerenter', function (e) {
        highlightGraphDay(idx, this, e.clientX, e.clientY);
      });
      zone.addEventListener('pointermove', function (e) {
        highlightGraphDay(idx, this, e.clientX, e.clientY);
      });
      zone.addEventListener('pointerleave', function () {
        highlightGraphDay(null);
      });
      zone.addEventListener('focus', function () {
        highlightGraphDay(idx, this);
      });
      zone.addEventListener('blur', function () {
        highlightGraphDay(null);
      });
    });
  }

  // --- Requirement 6: Redesigned Action Button in Urgent Tasks ---
  function renderPendingActions(actions) {
    const list = document.getElementById('acc-pending-list');
    if (!list) return;
    const lang = currentLang;

    if (!actions || actions.length === 0) {
      list.innerHTML = '<div class="acc-empty-state">' +
                         '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg>' +
                         '<p>' + t('accounts_workspace.pending_empty', 'لا توجد مهام معلقة تطابق شروط الفلترة المحددة.') + '</p>' +
                       '</div>';
      return;
    }

    // Only the fields the row actually carries are drawn. The live queue returns a
    // title, a customer, a reference and a status; it has no priority, no amount and
    // no SLA figure, and the card used to print "أولوية معيارية undefined" and
    // "القيمة: ج.م" for them.
    const notRecorded = lang === 'ar' ? 'غير مسجّل' : 'Not recorded';
    list.innerHTML = actions.map(act => {
      const title = act.title_ar || act.title_en || notRecorded;
      const desc = (lang === 'ar' ? (act.desc_ar || act.status_ar) : (act.desc_en || act.status_en)) || '';
      const source = (lang === 'ar' ? (act.source_name_ar || act.customer_name_ar) : (act.source_name_en || act.customer_name_en)) || act.ref_id || notRecorded;
      const hasPriority = act.priority === 'high' || act.priority === 'normal';
      const priorityClass = act.priority === 'high' ? 'priority-high' : 'priority-medium';
      const priorityText = act.priority === 'high' ? (lang === 'ar' ? 'أولوية عاجلة' : 'High Priority') : (lang === 'ar' ? 'أولوية معيارية' : 'Normal Priority');
      const hasAmount = act.amount !== null && act.amount !== undefined && act.amount !== '';
      const hasSla = act.sla_hours !== null && act.sla_hours !== undefined && act.sla_hours !== '';

      return '<div class="acc-pending-item ' + priorityClass + '">' +
               '<div class="acc-pending-icon-wrap">' +
                 '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
                   '<path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path>' +
                 '</svg>' +
               '</div>' +
               '<div class="acc-pending-content">' +
                 '<div class="acc-pending-header">' +
                   '<h4 class="acc-pending-title">' + title + '</h4>' +
                   (hasPriority ? '<span class="acc-priority-badge ' + priorityClass + '">' + priorityText + '</span>' : '') +
                 '</div>' +
                 '<p class="acc-pending-desc">' + desc + '</p>' +
                 '<div class="acc-pending-meta">' +
                   '<span class="acc-meta-item">' +
                     '<strong>' + (lang === 'ar' ? 'الطرف المعني:' : 'Party:') + '</strong> ' + source +
                   '</span>' +
                   (hasAmount ? '<span class="acc-meta-item">' +
                     '<strong>' + (lang === 'ar' ? 'القيمة:' : 'Amount:') + '</strong> ' + formatCurrency(act.amount, lang) +
                   '</span>' : '') +
                   (hasSla ? '<span class="acc-meta-item sla-item">' +
                     '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>' +
                     (lang === 'ar' ? 'مهلة المعالجة:' : 'SLA Limit:') + ' ' + formatNumber(act.sla_hours, lang) + ' ' + (lang === 'ar' ? 'ساعة' : 'hrs') +
                   '</span>' : '') +
                 '</div>' +
               '</div>' +
               '<div class="acc-pending-actions">' +
                 '<button type="button" class="acc-btn-audit" onclick="window.AccountsWorkspace.handleAuditAction(\'' + act.id + '\')" aria-label="' + (lang === 'ar' ? 'مباشرة تدقيق المهمة' : 'Audit action') + '">' +
                   '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"></path></svg>' +
                   '<span>' + (lang === 'ar' ? 'مباشرة التدقيق' : 'Audit Now') + '</span>' +
                 '</button>' +
               '</div>' +
             '</div>';
    }).join('');
  }

  function renderRecentCustomers(customers) {
    const tbody = document.getElementById('acc-cust-tbody');
    if (!tbody) return;
    const lang = currentLang;

    if (!customers || customers.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="acc-td-empty">' +
                          t('accounts_workspace.empty_table_msg', 'لا توجد سجلات تطابق معايير الفلترة المحددة.') +
                        '</td></tr>';
      return;
    }

    tbody.innerHTML = customers.map(c => {
      const name = lang === 'ar' ? c.name_ar : c.name_en;
      const prog = lang === 'ar' ? c.program_ar : c.program_en;
      let statusClass = 'status-confirmed';
      let statusLabel = lang === 'ar' ? 'مؤكد' : 'Confirmed';

      if (c.booking_status === 'deposit_paid') {
        statusClass = 'status-pending';
        statusLabel = lang === 'ar' ? 'عربون مدفوع' : 'Deposit Paid';
      } else if (c.booking_status === 'no_booking') {
        statusClass = 'status-pending';
        statusLabel = lang === 'ar' ? 'لا يوجد حجز' : 'No booking';
      } else if (c.booking_status === 'cancelled') {
        statusClass = 'status-cancelled status-rejected';
        statusLabel = lang === 'ar' ? 'ملغي' : 'Cancelled';
      }

      return '<tr>' +
               '<td><span class="acc-code-pill" dir="ltr">' + String(c.id) + '</span></td>' +
               '<td>' +
                 '<div class="acc-cust-cell">' +
                   '<span class="acc-cust-name">' + name + '</span>' +
                   '<span class="acc-cust-sub">' + (lang === 'ar' ? c.governorate_ar : c.governorate_en) + '</span>' +
                 '</div>' +
               '</td>' +
               '<td dir="ltr" class="acc-td-phone">' + formatNumber(c.phone, lang) + '</td>' +
               '<td><span class="acc-text-truncate" title="' + prog + '">' + prog + '</span></td>' +
               '<td><span class="acc-status-pill ' + statusClass + '">' + statusLabel + '</span></td>' +
               '<td><span class="acc-amount-cell">' + formatCurrency(c.paid_amount, lang) + '</span></td>' +
               '<td><span class="acc-date-muted">' + formatNumber(c.last_activity, lang) + '</span></td>' +
             '</tr>';
    }).join('');
  }

  // --- Requirement 7: Redesigned "عرض الإيصال" Button in Recent Transactions ---
  function renderRecentTransactions(transactions) {
    const tbody = document.getElementById('acc-txn-tbody');
    if (!tbody) return;
    const lang = currentLang;

    if (!transactions || transactions.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="acc-td-empty">' +
                          t('accounts_workspace.empty_table_msg', 'لا توجد سجلات تطابق معايير الفلترة المحددة.') +
                        '</td></tr>';
      return;
    }

    tbody.innerHTML = transactions.map(tx => {
      const custName = lang === 'ar' ? tx.customer_name_ar : tx.customer_name_en;
      // The mock rows carry payment_method_ar/en, not method_name_ar/en, so the
      // column printed «undefined» on every row. Fall back through both names.
      const methodName = (lang === 'ar'
        ? (tx.method_name_ar || tx.payment_method_ar)
        : (tx.method_name_en || tx.payment_method_en)) || (lang === 'ar' ? 'غير مسجل' : 'Not recorded');
      const isVerified = tx.status === 'verified';
      const statusClass = isVerified ? 'status-confirmed' : (tx.status === 'refunded' ? 'status-refunded' : 'status-pending');
      const statusLabel = isVerified ? (lang === 'ar' ? 'موثق ومعتمد' : 'Verified') : (tx.status === 'refunded' ? (lang === 'ar' ? 'مسترد بالكامل' : 'Refunded') : (lang === 'ar' ? 'قيد المراجعة' : 'Pending'));

      return '<tr>' +
               '<td><span class="acc-code-pill">' + formatNumber(tx.id, lang) + '</span></td>' +
               '<td><span class="acc-ref-link">' + formatNumber(tx.receipt_ref, lang) + '</span></td>' +
               '<td>' +
                 '<div class="acc-cust-cell">' +
                   '<span class="acc-cust-name">' + custName + '</span>' +
                   '<span class="acc-cust-sub">' + formatNumber(tx.booking_ref, lang) + '</span>' +
                 '</div>' +
               '</td>' +
               '<td><span class="acc-method-pill method-' + tx.payment_method + '">' + methodName + '</span></td>' +
               '<td><span class="acc-amount-cell bold">' + formatCurrency(tx.amount, lang) + '</span></td>' +
               '<td><span class="acc-status-pill ' + statusClass + '">' + statusLabel + '</span></td>' +
               '<td>' +
                 '<button type="button" class="acc-btn-receipt" onclick="window.AccountsWorkspace.viewReceipt(\'' + tx.id + '\')" aria-label="' + (lang === 'ar' ? 'عرض إيصال السجل ' + tx.id : 'View receipt for ' + tx.id) + '">' +
                   '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>' +
                   '<span>' + (lang === 'ar' ? 'عرض الإيصال' : 'View Receipt') + '</span>' +
                 '</button>' +
               '</td>' +
             '</tr>';
    }).join('');
  }

  // --- The daily operations feed, read from activity_events -------------------
  // Every row here was written when somebody actually did something: a payment
  // verified, a refund prepared, a settlement approved. The page draws only what
  // it read from that table, and says so when the table is empty.
  var ACTION_LABELS = {
    payment_verified: { ar: 'اعتماد دفعة', en: 'Payment verified' },
    payment_rejected: { ar: 'رفض دفعة', en: 'Payment rejected' },
    payment_comment: { ar: 'تعليق على دفعة', en: 'Comment on a payment' },
    refund_prepared: { ar: 'تجهيز استرداد', en: 'Refund prepared' },
    refund_approved: { ar: 'اعتماد استرداد', en: 'Refund approved' },
    refund_rejected: { ar: 'رفض استرداد', en: 'Refund rejected' },
    refund_note_added: { ar: 'ملاحظة داخلية على استرداد', en: 'Internal note on a refund' },
    refund_adjustment_requested: { ar: 'طلب تعديل استرداد', en: 'Refund adjustment requested' },
    refund_adjustment_approved: { ar: 'اعتماد تعديل استرداد', en: 'Refund adjustment approved' },
    refund_adjustment_rejected: { ar: 'رفض تعديل استرداد', en: 'Refund adjustment rejected' },
    refund_dispute_opened: { ar: 'فتح نزاع على استرداد', en: 'Refund dispute opened' },
    refund_dispute_resolved: { ar: 'تسوية نزاع استرداد', en: 'Refund dispute resolved' },
    refund_transfer_recorded: { ar: 'تسجيل تحويل استرداد', en: 'Refund transfer recorded' },
    refund_receipt_confirmed: { ar: 'تأكيد استلام استرداد', en: 'Refund receipt confirmed' },
    refund_reminder_scheduled: { ar: 'جدولة تذكير استرداد', en: 'Refund reminder scheduled' },
    settlement_prepared: { ar: 'تجهيز تسوية شركة', en: 'Company settlement prepared' },
    payroll_approved: { ar: 'اعتماد مسير رواتب', en: 'Payroll approved' },
    collection_recorded: { ar: 'تسجيل تحصيل', en: 'Collection recorded' }
  };

  var ENTITY_LABELS = {
    payment: { ar: 'دفعة', en: 'Payment' },
    refund: { ar: 'استرداد', en: 'Refund' },
    company_settlement: { ar: 'تسوية شركة', en: 'Settlement' },
    payroll_record: { ar: 'رواتب', en: 'Payroll' },
    collection: { ar: 'تحصيل', en: 'Collection' },
    booking: { ar: 'حجز', en: 'Booking' }
  };

  function actionLabel(action, lang) {
    var row = ACTION_LABELS[action];
    if (row) return row[lang] || row.en;
    // No label recorded for this code: print the code, never an invented name.
    return String(action || '').replace(/_/g, ' ');
  }

  function entityLabel(type, lang) {
    var row = ENTITY_LABELS[type];
    if (row) return row[lang] || row.en;
    return String(type || '').replace(/_/g, ' ');
  }

  var liveActivity = { loaded: false, loading: false, rows: [], error: null };

  function loadActivity(done) {
    if (liveActivity.loading) return;
    liveActivity.loading = true;
    apiFetch('/api/accounts/portal/activity?limit=50', { method: 'GET' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (json) {
        liveActivity.rows = (json && json.rows) || [];
        liveActivity.error = json ? null : 'READ_FAILED';
      })
      .catch(function () {
        liveActivity.rows = [];
        liveActivity.error = 'READ_FAILED';
      })
      .then(function () {
        liveActivity.loaded = true;
        liveActivity.loading = false;
        if (typeof done === 'function') done();
      });
  }

  function activityInRange(rows, filters) {
    if (!filters || filters.dateRange === 'all') return rows;
    var now = new Date();
    var startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var from = null;
    if (filters.dateRange === 'today') from = startOfToday;
    else if (filters.dateRange === 'yesterday') from = startOfToday - 86400000;
    else if (filters.dateRange === 'last_7_days') from = startOfToday - 6 * 86400000;
    else if (filters.dateRange === 'this_month') from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    if (from === null) return rows;
    var to = filters.dateRange === 'yesterday' ? startOfToday : null;
    return rows.filter(function (r) {
      var at = new Date(String(r.created_at || '').replace(' ', 'T')).getTime();
      if (isNaN(at)) return false;
      if (to !== null) return at >= from && at < to;
      return at >= from;
    });
  }

  function activityTime(iso, lang) {
    var at = new Date(String(iso || '').replace(' ', 'T'));
    if (isNaN(at.getTime())) return lang === 'ar' ? 'وقت غير مسجل' : 'Time not recorded';
    var mins = Math.floor((Date.now() - at.getTime()) / 60000);
    if (mins < 1) return lang === 'ar' ? 'الآن' : 'Just now';
    if (mins < 60) return lang === 'ar' ? ('منذ ' + formatNumber(mins, 'ar') + ' دقيقة') : (mins + (mins === 1 ? ' minute ago' : ' minutes ago'));
    var hours = Math.floor(mins / 60);
    if (hours < 24) return lang === 'ar' ? ('منذ ' + formatNumber(hours, 'ar') + ' ساعة') : (hours + (hours === 1 ? ' hour ago' : ' hours ago'));
    var days = Math.floor(hours / 24);
    if (days < 30) return lang === 'ar' ? ('منذ ' + formatNumber(days, 'ar') + ' يوم') : (days + (days === 1 ? ' day ago' : ' days ago'));
    return formatNumber(String(at).slice(0, 10), lang);
  }

  function renderActivityFeed() {
    const list = document.getElementById('acc-activity-list');
    if (!list) return;
    const lang = currentLang;

    if (!liveActivity.loaded) {
      list.innerHTML = '<div class="acc-empty-state"><p>' +
        (lang === 'ar' ? 'جارٍ قراءة سجل العمليات…' : 'Reading the activity log…') + '</p></div>';
      return;
    }
    if (liveActivity.error) {
      list.innerHTML = '<div class="acc-empty-state"><p>' +
        (lang === 'ar' ? 'تعذّرت قراءة سجل العمليات. أعد تحميل الصفحة.' : 'The activity log could not be read. Reload the page.') + '</p></div>';
      return;
    }

    const rows = activityInRange(liveActivity.rows, activeFilters);
    if (!rows.length) {
      list.innerHTML = '<div class="acc-empty-state">' +
                         '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>' +
                         '<p>' + (lang === 'ar' ? 'لا توجد حركة مسجلة بعد.' : 'No activity has been recorded yet.') + '</p>' +
                       '</div>';
      return;
    }

    list.innerHTML = rows.map(function (act) {
      const typeLabel = entityLabel(act.entity_type, lang);
      const title = actionLabel(act.action, lang);
      const refId = act.entity_id || (lang === 'ar' ? 'غير مرتبط بسجل' : 'Not tied to a record');
      const actor = act.actor_name || act.actor_name_en || (lang === 'ar' ? 'منفذ غير مسجل' : 'Actor not recorded');
      const timeRel = activityTime(act.created_at, lang);
      const detail = act.description || '';
      const statusLabel = lang === 'ar' ? 'مسجّل' : 'Recorded';

      return '<div class="acc-activity-card-item">' +
               '<div class="acc-act-header-row">' +
                 '<div class="acc-act-type-title">' +
                   '<span class="acc-act-type-badge type-default">' + typeLabel + '</span>' +
                   '<h4 class="acc-act-title">' + title + '</h4>' +
                 '</div>' +
                 '<div class="acc-act-time">' +
                   '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>' +
                   '<span>' + timeRel + '</span>' +
                 '</div>' +
               '</div>' +
               '<div class="acc-act-details-row">' +
                 '<div class="acc-act-meta-group">' +
                   '<div class="acc-act-meta-col">' +
                     '<span class="acc-act-meta-label">' + (lang === 'ar' ? 'المنفذ:' : 'Actor:') + '</span>' +
                     '<span class="acc-act-meta-val bold">' + actor + '</span>' +
                   '</div>' +
                   '<div class="acc-act-meta-col">' +
                     '<span class="acc-act-meta-label">' + (lang === 'ar' ? 'الرمز المرجعي:' : 'Reference Code:') + '</span>' +
                     '<span class="acc-act-ref-pill">' + refId + '</span>' +
                   '</div>' +
                   '<div class="acc-act-meta-col">' +
                     '<span class="acc-act-meta-label">' + (lang === 'ar' ? 'التفاصيل:' : 'Detail:') + '</span>' +
                     '<span class="acc-act-meta-val">' + detail + '</span>' +
                   '</div>' +
                 '</div>' +
                 '<div class="acc-act-status-col">' +
                   '<span class="acc-act-status-badge badge-act-completed">' + statusLabel + '</span>' +
                 '</div>' +
               '</div>' +
             '</div>';
    }).join('');
  }

  function renderAllDashboardComponents() {
    if (!document.getElementById('kpi-val-recorded-collections')) return;
    if (!window.AccountsMockData) return;

    const kpis = window.AccountsMockData.getDashboardKPIs(activeFilters);
    const breakdown = window.AccountsMockData.getCollectionsBreakdown(activeFilters);
    const trends = window.AccountsMockData.getDailyActivityTrends(activeFilters);
    const actions = window.AccountsMockData.getPendingActions(activeFilters);
    const customers = window.AccountsMockData.getFilteredCustomers(activeFilters);
    const transactions = window.AccountsMockData.getFilteredTransactions(activeFilters);

    renderKPIs(kpis);
    renderDonutChart(breakdown);
    renderAnalyticalGraph(trends);
    renderPendingActions(actions);
    renderRecentCustomers(customers);
    renderRecentTransactions(transactions);
    loadActivity(renderActivityFeed);
    renderActivityFeed();
    updateActiveFilterBadge();
  }

  // --- 11. Filter Handlers ---
  function updateActiveFilterBadge() {
    let count = 0;
    if (activeFilters.dateRange !== 'all') count++;
    if (activeFilters.exactDate) count++;
    if (activeFilters.paymentMethod !== 'all') count++;
    if (activeFilters.verificationStatus !== 'all') count++;
    if (activeFilters.bookingStatus !== 'all') count++;
    if (activeFilters.refundStatus !== 'all') count++;
    if (activeFilters.assignedEmployee !== 'all') count++;

    const badge = document.getElementById('active-filter-badge');
    if (badge) {
      if (count > 0) {
        badge.style.display = 'inline-flex';
        badge.textContent = currentLang === 'ar' ? ('(' + formatNumber(count, 'ar') + ')') : ('(' + count + ')');
      } else {
        badge.style.display = 'none';
      }
    }
  }

  function initFilterPanel() {
    const chips = document.querySelectorAll('.acc-chip-btn');
    chips.forEach(chip => {
      chip.addEventListener('click', function () {
        chips.forEach(c => c.classList.remove('is-active'));
        this.classList.add('is-active');
        activeFilters.dateRange = this.getAttribute('data-range') || 'all';
        activeFilters.exactDate = null;
        renderCalendarPicker();
        renderAllDashboardComponents();
      });
    });

    const form = document.getElementById('acc-filter-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const paySel = document.getElementById('filter-payment-method');
        const verSel = document.getElementById('filter-verification-status');
        const bkgSel = document.getElementById('filter-booking-status');
        const refSel = document.getElementById('filter-refund-status');
        const empSel = document.getElementById('filter-employee');

        if (paySel) activeFilters.paymentMethod = paySel.value;
        if (verSel) activeFilters.verificationStatus = verSel.value;
        if (bkgSel) activeFilters.bookingStatus = bkgSel.value;
        if (refSel) activeFilters.refundStatus = refSel.value;
        if (empSel) activeFilters.assignedEmployee = empSel.value;

        renderAllDashboardComponents();
        showToast(currentLang === 'ar' ? 'تم تطبيق معايير الفلترة المحددة' : 'Search filters applied successfully');
      });
    }

    const resetBtn = document.getElementById('btn-clear-filters');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        activeFilters = {
          dateRange: 'all',
          exactDate: null,
          paymentMethod: 'all',
          verificationStatus: 'all',
          bookingStatus: 'all',
          refundStatus: 'all',
          assignedEmployee: 'all'
        };

        chips.forEach(c => {
          if (c.getAttribute('data-range') === 'all') c.classList.add('is-active');
          else c.classList.remove('is-active');
        });

        const selects = document.querySelectorAll('.acc-filter-select');
        selects.forEach(s => s.value = 'all');

        renderCalendarPicker();
        renderAllDashboardComponents();
        showToast(currentLang === 'ar' ? 'تمت إعادة ضبط كافة الفلاتر' : 'All filters reset');
      });
    }
  }

  // --- 12. Global Public API for workspace ---
  window.AccountsWorkspace = {
    apiFetch,
    getCurrentUser: () => currentUser,
    setLanguage,
    setTheme,
    t,
    formatNumber,
    formatCurrency,
    showToast,
    getLang: () => currentLang,
    getCurrentLang: () => currentLang,
    registerRefreshListener: function (cb) {
      if (typeof cb === 'function') refreshListeners.push(cb);
    },
    onPageRefresh: function (cb) {
      if (typeof cb === 'function') refreshListeners.push(cb);
    },
    onRefresh: function (cb) {
      if (typeof cb === 'function') refreshListeners.push(cb);
    },
    toggleLanguage: function () {
      const nextLang = currentLang === 'ar' ? 'en' : 'ar';
      return setLanguage(nextLang);
    },
    toggleTheme: function () {
      const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
      return setTheme(nextTheme);
    },
    handleAuditAction: function (actionId) {
      showToast(currentLang === 'ar' ? ('مباشرة التدقيق والمطابقة للمهمة: ' + actionId) : ('Initiating audit review for: ' + actionId));
    },
    viewReceipt: function (txId) {
      if (!window.AccountsMockData) return;
      const tx = window.AccountsMockData.TRANSACTIONS.find(t => t.id === txId);
      if (tx) {
        openReceiptModal(tx);
      }
    },
    closeReceiptModal
  };

  function getDerivedUnreadNotificationsCount() {
    if (window.AccountsNotificationsData && typeof window.AccountsNotificationsData.getUnreadCount === 'function') {
      return window.AccountsNotificationsData.getUnreadCount();
    }
    try {
      const raw = localStorage.getItem('miqat_notifications_state');
      if (!raw) return 5;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(n => n && !n.deleted && n.status === 'unread').length;
      }
    } catch (_) {}
    return 0;
  }

  function syncHeaderNotificationBadge() {
    const actionsEl = document.querySelector('.acc-header-actions');
    if (!actionsEl) return;

    let btn = document.getElementById('acc-header-notif-btn');
    if (!btn) {
      btn = document.createElement('a');
      btn.id = 'acc-header-notif-btn';
      btn.href = 'accounts-notifications.html';
      btn.className = 'acc-icon-btn acc-header-notif-btn';
      btn.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
          '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"></path>' +
          '<path d="M13.73 21a2 2 0 01-3.46 0"></path>' +
        '</svg>' +
        '<span class="acc-header-notif-badge" id="acc-header-notif-badge" hidden>0</span>';
      const langAnchor = document.getElementById('acc-lang-switcher') || document.getElementById('acc-lang-btn');
      if (langAnchor && langAnchor.parentNode === actionsEl) {
        actionsEl.insertBefore(btn, langAnchor);
      } else {
        actionsEl.prepend(btn);
      }
    }

    const count = getDerivedUnreadNotificationsCount();
    const badge = document.getElementById('acc-header-notif-badge');
    if (badge) {
      badge.textContent = formatNumber(count);
      badge.hidden = count <= 0;
    }
    const baseLabel = currentLang === 'ar' ? 'الإشعارات وقائمة المهام' : 'Notifications & Task List';
    const unreadLabel = currentLang === 'ar' ? 'إشعارات غير مقروءة' : 'unread notifications';
    btn.setAttribute('aria-label', count > 0 ? `${baseLabel} (${formatNumber(count)} ${unreadLabel})` : baseLabel);
    btn.title = baseLabel;
  }

  function applyEmployeeDisplayPrefsFromStorage() {
    if (window.AccountsProfileData && typeof window.AccountsProfileData.applyDisplayPreferencesToDocument === 'function') {
      window.AccountsProfileData.applyDisplayPreferencesToDocument();
      return;
    }
    try {
      const rawUser = localStorage.getItem(STORAGE_USER);
      const user = rawUser ? JSON.parse(rawUser) : null;
      const empId = (user && user.id) ? String(user.id) : 'EMP-2026-088';
      const rawPrefs = localStorage.getItem('miqat_emp_display_prefs_' + empId);
      if (rawPrefs) {
        const p = JSON.parse(rawPrefs);
        html.setAttribute('data-acc-font-size', p.fontSize || 'medium');
        html.setAttribute('data-acc-density', p.density || 'comfortable');
        html.setAttribute('data-acc-table-style', p.tableDisplay || 'standard');
        html.setAttribute('data-acc-date-format', p.dateFormat || 'iso');
        html.setAttribute('data-acc-number-format', p.numberFormat || 'locale');
      }
    } catch (_) {}
  }

  // --- 13. Initialization on DOMContentLoaded ---
  document.addEventListener('DOMContentLoaded', async function () {
    html.setAttribute('data-theme', currentTheme);
    const ok = await initUserSession();
    if (!ok) return;
    applyEmployeeDisplayPrefsFromStorage();
    syncHeaderNotificationBadge();
    const empCardNav = document.getElementById('acc-employee-card');
    if (empCardNav && !document.body.classList.contains('accounts-profile-page')) {
      empCardNav.style.cursor = 'pointer';
      empCardNav.addEventListener('click', function () { window.location.href = 'accounts-profile.html'; });
      empCardNav.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          window.location.href = 'accounts-profile.html';
        }
      });
    }
    currentDict = await loadTranslations(currentLang);
    applyTranslations();
    syncHeaderNotificationBadge();
    window.addEventListener('miqat:notifications-updated', syncHeaderNotificationBadge);
    window.addEventListener('storage', function (e) {
      if (!e || e.key === 'miqat_notifications_state') syncHeaderNotificationBadge();
    });
    initDrawer();
    initLogoutModal();
    initCalendarDatePicker();
    initFilterPanel();

    const langBtn = document.getElementById('acc-lang-switcher') || document.getElementById('acc-lang-btn');
    if (langBtn) {
      langBtn.addEventListener('click', function () {
        const nextLang = currentLang === 'ar' ? 'en' : 'ar';
        setLanguage(nextLang);
      });
    }

    const themeBtn = document.getElementById('acc-theme-toggle') || document.getElementById('acc-theme-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
        setTheme(nextTheme);
      });
    }

    const receiptCloseBtn = document.getElementById('rcpt-modal-close-btn');
    if (receiptCloseBtn) {
      receiptCloseBtn.addEventListener('click', closeReceiptModal);
    }
    const receiptCloseIcon = document.getElementById('rcpt-modal-close-icon');
    if (receiptCloseIcon) {
      receiptCloseIcon.addEventListener('click', closeReceiptModal);
    }
    const receiptBackdrop = document.querySelector('#acc-receipt-modal .acc-modal-backdrop-inner') || document.getElementById('rcpt-backdrop');
    if (receiptBackdrop) {
      receiptBackdrop.addEventListener('click', closeReceiptModal);
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeReceiptModal();
      }
    });
  });

})();
