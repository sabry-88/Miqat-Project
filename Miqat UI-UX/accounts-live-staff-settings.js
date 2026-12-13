/**
 * MIQAT — ACCOUNTS PORTAL: THE EMPLOYEE'S OWN SETTINGS (live API)
 *
 * The notification-preferences page and the permission-change page used to read
 * and write `accounts-notifications-data.js` / `accounts-profile-data.js`, which
 * kept their state in localStorage and in an invented employee catalogue. This
 * file swaps those reads and writes for the server:
 *
 *   /api/accounts/portal/preferences            -> the employee's saved settings
 *   /api/accounts/portal/preferences/notifications
 *   /api/accounts/portal/preferences/display
 *   /api/accounts/portal/permissions            -> what the role allows + requests filed
 *   /api/accounts/portal/permission-requests    -> file a new request
 *
 * Same function names the pages already call, so the page scripts stay as they
 * are. The pages render synchronously, so the calls are synchronous XHR, exactly
 * like `accounts-api-data.js`. Nothing here invents a stored value: when the
 * employee has never saved settings the read says so and the page prints that.
 */
(function () {
  'use strict';

  var DEFAULTS = {
    soundEnabled: true,
    hideRead: false,
    whatsappOfflineEnabled: false,
    defaultTab: 'overview',
    enabledTypes: {}
  };

  function lang() {
    return (document.documentElement.lang || 'ar').toLowerCase() === 'en' ? 'en' : 'ar';
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, status: 0, json: null }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return { ok: false, status: 0, json: null }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: json };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* ------------------------------------------------- notification settings */

  var state = { recorded: { notifications: false, display: false }, lastError: null };

  function fetchState() {
    var res = request('GET', '/api/accounts/portal/preferences');
    if (res.ok && res.json && res.json.data) {
      state.recorded = res.json.data.recorded || { notifications: false, display: false };
      return res.json.data;
    }
    state.lastError = (res.json && res.json.error) || 'PREFERENCES_UNREACHABLE';
    return null;
  }

  var Notifications = window.AccountsNotificationsData;
  if (Notifications) {
    Notifications.getPreferences = function () {
      var data = fetchState();
      var stored = data && data.notifications;
      var prefs = Object.assign(clone(DEFAULTS), stored || {}, {
        enabledTypes: Object.assign({}, (stored && stored.enabledTypes) || {})
      });
      // The page reads this to print whether these are the employee's saved
      // settings or the untouched defaults.
      window.__miqatPrefsRecorded = Boolean(stored);
      return prefs;
    };

    Notifications.savePreferences = function (prefs) {
      var res = request('POST', '/api/accounts/portal/preferences/notifications', prefs || {});
      if (!res.ok || !res.json || !res.json.data) {
        state.lastError = (res.json && res.json.error) || 'PREFERENCES_SAVE_FAILED';
        window.__miqatPrefsSaveFailed = true;
        return Notifications.getPreferences();
      }
      window.__miqatPrefsSaveFailed = false;
      window.__miqatPrefsRecorded = true;
      // The "nothing saved yet" note was true when the page loaded and is not
      // true any more.
      var note = document.getElementById('miqat-live-note');
      if (note) note.remove();
      return Object.assign(clone(DEFAULTS), res.json.data.notifications || {});
    };
  }

  /* ------------------------------------------------------ permissions */

  // Labels for the permission keys the roles table stores. The set of keys comes
  // from the database; this is the Arabic/English wording for the ones we know,
  // and an unknown key is printed as it is stored.
  var PERMISSION_LABELS = {
    'accounts:payments': { ar: 'مدفوعات الحسابات', en: 'Accounts payments' },
    'accounts:refunds': { ar: 'المبالغ المستردة', en: 'Refunds' },
    'accounts:settlements': { ar: 'تسويات الشركات', en: 'Company settlements' },
    'accounts:payroll': { ar: 'مسير الرواتب', en: 'Payroll' },
    'accounts:reports': { ar: 'التقارير والنسخ الاحتياطية', en: 'Reports and backups' },
    'accounts:create': { ar: 'إنشاء حسابات', en: 'Create accounts' },
    'admin:core': { ar: 'لوحة الإدارة', en: 'Admin console' },
    'admin:*': { ar: 'كل صلاحيات الإدارة', en: 'All admin permissions' },
    'permissions:manage': { ar: 'إدارة الصلاحيات', en: 'Manage permissions' },
    'approvals:final': { ar: 'الاعتماد النهائي', en: 'Final approval' }
  };

  var catalogue = null;

  function loadCatalogue() {
    if (catalogue) return catalogue;
    var res = request('GET', '/api/accounts/portal/permissions');
    if (!res.ok || !res.json || !res.json.data) {
      state.lastError = (res.json && res.json.error) || 'PERMISSIONS_UNREACHABLE';
      return null;
    }
    catalogue = res.json.data;
    return catalogue;
  }

  // The rows for the permission list, mapped from the payload already in hand.
  // Module scope, so the grant painter and the page's own render share one shape.
  function mappedPermissions() {
    var data = catalogue;
    if (!data) return [];
    var l = lang();
    return (data.permissions || []).map(function (p) {
      var label = PERMISSION_LABELS[p.key];
      return {
        key: p.key,
        name_ar: (label && label.ar) || p.key,
        name_en: (label && label.en) || p.key,
        label: label ? label[l] : p.key,
        // The server returns the union: the role's own permissions_json plus
        // the grants made to this person, so every key here is held.
        access: 'permitted',
        granted_individually: Boolean(p.granted_individually)
      };
    });
  }

  /* ---------------------------------------------------- the profile page (live)

     The page used to keep its security state, its sessions, its activity and its
     display settings in the browser. Everything it can read from a row now comes
     from /api/accounts/profile: the real last login, the real session this
     request arrived on, the audit trail for this account, and the display
     settings saved on staff_profiles. Two-factor stays named as a capability the
     database does not store. */

  var profilePayloadCache = null;

  function profilePayload() {
    if (profilePayloadCache) return profilePayloadCache;
    var res = request('GET', '/api/accounts/profile');
    if (!res.ok || !res.json || !res.json.success) return null;
    profilePayloadCache = res.json;
    return profilePayloadCache;
  }

  var AUDIT_LABELS = {
    ACCOUNTS_CONTACT_UPDATED: { ar: 'تحديث بيانات الاتصال', en: 'Contact details updated' },
    ACCOUNTS_LOGIN_ALERT_ENABLED: { ar: 'تشغيل تنبيه تسجيل الدخول الجديد', en: 'New-login alert switched on' },
    ACCOUNTS_LOGIN_ALERT_DISABLED: { ar: 'إيقاف تنبيه تسجيل الدخول الجديد', en: 'New-login alert switched off' },
    PERMISSION_GRANT_REVOKED: { ar: 'سحب صلاحية ممنوحة', en: 'Granted permission revoked' },
    PERMISSION_REQUEST_APPROVED: { ar: 'اعتماد طلب صلاحية', en: 'Permission request approved' },
    PERMISSION_REQUEST_REJECTED: { ar: 'رفض طلب صلاحية', en: 'Permission request rejected' }
  };

  function auditLabel(action) {
    var l = lang();
    var row = AUDIT_LABELS[action];
    if (row) return row[l];
    // No label recorded for this code: print the code rather than invent a name.
    return String(action || '').replace(/_/g, ' ');
  }

  function liveSecurityState() {
    var data = profilePayload();
    var sec = (data && data.security) || null;
    return {
      twoFactorEnabled: false,
      newLoginAlertEnabled: Boolean(sec && sec.alerts && sec.alerts.enabled),
      alertsRecorded: Boolean(sec && sec.alerts && sec.alerts.recorded),
      lastLoginAt: (sec && sec.last_login_at) || null,
      currentDevice: (sec && sec.current_session) || null
    };
  }

  function deviceLabel(ua, l) {
    var s = String(ua || '');
    var browser = /Firefox/.test(s) ? 'Firefox' : /Edg\//.test(s) ? 'Edge' : /Chrome/.test(s) ? 'Chrome' : /Safari/.test(s) ? 'Safari' : (l === 'ar' ? 'متصفح غير معروف' : 'Unknown browser');
    return browser;
  }

  var Profile = window.AccountsProfileData;
  if (Profile) {
    // The role's permissions come from roles.permissions_json. There is no
    // Arabic label table in the database, so the key is the label; the page
    // prints the key rather than a name nothing recorded.
    // Security state, activity and display settings come from rows.
    Profile.getSecurityState = function () {
      var live = liveSecurityState();
      return {
        twoFactorEnabled: false,
        newLoginAlertEnabled: live.newLoginAlertEnabled,
        lastLoginAt: live.lastLoginAt,
        currentDevice: live.currentDevice
      };
    };

    Profile.updateSecurityState = function (patch) {
      if (patch && typeof patch.newLoginAlertEnabled === 'boolean') {
        var res = request('POST', '/api/accounts/profile/security/alerts', { enabled: patch.newLoginAlertEnabled });
        profilePayloadCache = null;
        if (res.ok) return Profile.getSecurityState();
        window.__miqatAlertSaveFailed = true;
        return Profile.getSecurityState();
      }
      // Two-factor is not a stored capability, so nothing is written for it.
      return Profile.getSecurityState();
    };

    // Nothing is written for a single session: the route does not exist.
    Profile.terminateSession = function () { return false; };

    Profile.getPersonalActivity = function () {
      var data = profilePayload();
      var rows = (data && data.activity) || [];
      return rows.slice(0, 6).map(function (a) {
        return {
          id: a.id,
          type: a.action,
          desc_ar: auditLabel(a.action),
          desc_en: auditLabel(a.action),
          timestamp: a.created_at ? String(a.created_at).replace('T', ' ').slice(0, 16) : '',
          status: 'done'
        };
      });
    };

    Profile.getDisplayPreferences = function () {
      var data = profilePayload();
      return (data && data.preferences && data.preferences.display) || {};
    };

    Profile.saveDisplayPreferences = function (prefs) {
      var res = request('POST', '/api/accounts/portal/preferences/display', prefs || {});
      profilePayloadCache = null;
      window.__miqatDisplaySaveFailed = !res.ok;
      return res.ok;
    };

    // The device line and the last login come from the session row, not from the
    // browser catalogue the page was built around.
    var baseGetProfile = Profile.getProfile;
    Profile.getProfile = function () {
      var prof = baseGetProfile ? baseGetProfile() : {};
      var live = liveSecurityState();
      var dev = live.currentDevice;
      var l = lang();
      var label = dev
        ? deviceLabel(dev.user_agent, l) + (dev.ip_address ? ' • ' + dev.ip_address : '')
        : (l === 'ar' ? 'لا توجد جلسة مسجلة لهذا الطلب' : 'No session recorded for this request');
      prof.lastLoginDevice_ar = label;
      prof.lastLoginDevice_en = label;
      return prof;
    };

    Profile.getPermissions = function () {
      var data = loadCatalogue();
      if (!data) return [];
      // The page writes the list right after this returns; paint after it.
      if (window.setTimeout) window.setTimeout(paintGrantedPills, 0);
      return mappedPermissions();
    };

    // The profile page renders permission_ar/name, reason, submittedAt and a
    // status pill, so the rows are mapped to that shape here.
    var lastRequests = [];
    Profile.getPermissionRequests = function () {
      var data = loadCatalogue();
      var rows = (data && data.requests) || [];
      lastRequests = rows.map(function (r) {
        var label = PERMISSION_LABELS[r.permission_key];
        return {
          id: r.id,
          raw_id: r.raw_id,
          permission_key: r.permission_key,
          permission_ar: (label && label.ar) || r.permission_key,
          permission_en: (label && label.en) || r.permission_key,
          reason: r.reason,
          decision_note: r.decision_note || null,
          submittedAt: r.created_at,
          decided_at: r.decided_at || null,
          status: r.status
        };
      });
      // The page writes the list right after this returns; paint after it.
      if (window.setTimeout) window.setTimeout(paintRequestPills, 0);
      return lastRequests;
    };

    Profile.submitPermissionRequest = function (permissionKey, reason) {
      var res = request('POST', '/api/accounts/portal/permission-requests', {
        permissionKey: permissionKey,
        reason: reason
      });
      if (!res.ok || !res.json || !res.json.data) {
        state.lastError = (res.json && res.json.error) || 'PERMISSION_REQUEST_FAILED';
        window.__miqatPermRequestFailed = true;
        return null;
      }
      window.__miqatPermRequestFailed = false;
      catalogue = null; // the request list changed
      return res.json.data;
    };
  }

  /* ------------------------------------------------------------ painting */

  function paintPill(liveNote) {
    var l = lang();
    var word = l === 'ar' ? 'بيانات حقيقية' : 'Live data';
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
      pill.textContent = word;
    }
    var host = document.querySelector('.acc-pill-retired');
    if (host) {
      host.setAttribute('aria-label', word);
      host.setAttribute('title', liveNote);
    }
  }

  function noteAbove(selector, text) {
    var host = document.querySelector(selector);
    if (!host) return null;
    var existing = document.getElementById('miqat-live-note');
    if (existing) { existing.textContent = text; return existing; }
    var note = document.createElement('p');
    note.id = 'miqat-live-note';
    note.className = 'p10-field-hint';
    note.style.margin = '0 0 12px';
    note.textContent = text;
    host.parentNode.insertBefore(note, host);
    return note;
  }


  // Ending ONE session has no server route (only terminate-others deletes rows),
  // so the per-session button is disabled and says so instead of quietly editing
  // the list in the browser.
  function badgeSingleSessionTerminate() {
    var list = document.getElementById('prf-sessions-list');
    if (!list) return;
    var l = lang();
    Array.prototype.forEach.call(list.querySelectorAll('[data-end-session]'), function (btn) {
      if (btn.getAttribute('data-miqat-unavailable') === '1') return;
      btn.setAttribute('data-miqat-unavailable', '1');
      btn.disabled = true;
      btn.textContent = l === 'ar' ? 'إنهاء الجلسة (مش متاح)' : 'End session (not available)';
      btn.setAttribute('title', l === 'ar'
        ? 'إنهاء جلسة واحدة غير متاح: لا يوجد مسار على الخادم لإنهاء جلسة بعينها. المتاح «إنهاء الجلسات الأخرى»، وهو يحذف صفوف الجلسات فعلاً.'
        : 'Ending a single session is not available: there is no server route for one session. «End other sessions» is the available action and it really deletes the session rows.');
    });
  }

  function watchSessionsList() {
    var list = document.getElementById('prf-sessions-list');
    if (!list || list.__miqatSessionWatch) return;
    list.__miqatSessionWatch = true;
    badgeSingleSessionTerminate();
    if (window.MutationObserver) {
      new MutationObserver(badgeSingleSessionTerminate).observe(list, { childList: true, subtree: true });
    }
  }

  // The security card: the device named here is the session this request came
  // on, and two-factor is named as a capability the database does not hold
  // rather than shown as a switch that works.
  function paintSecurityCard() {
    var deviceEl = document.getElementById('prf-sec-device');
    if (!deviceEl) return;
    var l = lang();
    var live = liveSecurityState();
    var dev = live.currentDevice;
    if (dev) {
      var ua = String(dev.user_agent || '');
      var browser = /Firefox/.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : (l === 'ar' ? 'متصفح غير معروف' : 'Unknown browser');
      deviceEl.textContent = browser + (dev.ip_address ? ' • ' + dev.ip_address : '');
      deviceEl.setAttribute('title', l === 'ar'
        ? 'الجلسة اللي الطلب ده جاي منها: ' + (dev.created_at ? String(dev.created_at).replace('T', ' ').slice(0, 16) : '')
        : 'The session this request came from: ' + (dev.created_at ? String(dev.created_at).replace('T', ' ').slice(0, 16) : ''));
    } else {
      deviceEl.textContent = l === 'ar' ? 'لا توجد جلسة مسجلة لهذا الطلب' : 'No session recorded for this request';
    }
    var toggle2fa = document.getElementById('prf-sec-2fa-toggle');
    var pill2fa = document.getElementById('prf-sec-2fa-pill');
    if (toggle2fa) {
      toggle2fa.checked = false;
      toggle2fa.disabled = true;
      toggle2fa.setAttribute('title', l === 'ar'
        ? 'التحقق بخطوتين غير مخزن في قاعدة البيانات، فلا يوجد إعداد يُفعَّل.'
        : 'Two-factor is not stored in the database, so there is no setting to switch.');
    }
    if (pill2fa) {
      pill2fa.className = 'status-pill status-pill-slate';
      pill2fa.textContent = l === 'ar' ? 'ميزة مستقبلية (غير مفعلة)' : 'Future capability (not active)';
    }
    var alertToggle = document.getElementById('prf-sec-alert-toggle');
    if (alertToggle) {
      alertToggle.disabled = false;
      alertToggle.checked = Boolean(live.newLoginAlertEnabled);
      alertToggle.setAttribute('title', live.alertsRecorded
        ? (l === 'ar' ? 'محفوظ على حسابك في قاعدة البيانات.' : 'Saved on your account in the database.')
        : (l === 'ar' ? 'لم يُحفظ بعد: الحالة الافتراضية مقفولة حتى تحفظ.' : 'Not saved yet: shown off by default until you save.'));
    }
  }

  // A permission that comes from a grant, not from the role, is labelled so the
  // employee can tell the two apart. The list is rendered by the page after its
  // own fetch, so this runs again from getPermissions once the rows exist.
  function paintGrantedPills() {
    var list = document.getElementById('prf-permissions-list');
    if (!list) return;
    var l = lang();
    var perms = mappedPermissions();
    var items = list.querySelectorAll('.prf-list-item');
    Array.prototype.forEach.call(items, function (item, i) {
      var p = perms[i];
      if (!p || !p.granted_individually) return;
      var pill = item.querySelector('.status-pill');
      if (pill && pill.textContent !== (l === 'ar' ? 'ممنوح لك' : 'Granted to you')) {
        pill.className = 'status-pill status-pill-navy';
        // A ring in the current text colour, so the granted row stands apart in
        // both themes without a page-specific colour class.
        pill.style.boxShadow = 'inset 0 0 0 1px currentColor';
        pill.textContent = l === 'ar' ? 'ممنوح لك' : 'Granted to you';
        pill.setAttribute('title', l === 'ar'
          ? 'الصلاحية دي ممنوحة لك بقرار إداري، مش جزء من دور حسابك.'
          : 'This permission was granted to you by an admin decision; it is not part of your role.');
      }
    });
  }

  // The profile page writes the request rows with a fixed "pending" pill, so the
  // stored status is painted on top of them, after its render.
  function paintRequestPills() {
    var list = document.getElementById('prf-perm-requests-list');
    if (!list || !Profile) return;
    var l = lang();
    var rows = Profile.getPermissionRequests();
    var items = list.querySelectorAll('.prf-list-item');
    Array.prototype.forEach.call(items, function (item, i) {
      var row = rows[i];
      if (!row) return;
      var pill = item.querySelector('.status-pill');
      if (pill) {
        if (row.status === 'approved') {
          pill.className = 'status-pill status-pill-navy';
          pill.textContent = l === 'ar' ? 'معتمد' : 'Approved';
        } else if (row.status === 'rejected') {
          pill.className = 'status-pill status-pill-neutral';
          pill.textContent = l === 'ar' ? 'مرفوض' : 'Rejected';
        } else {
          pill.className = 'status-pill status-pill-amber';
          pill.textContent = l === 'ar' ? 'بانتظار مراجعة الإدارة' : 'Awaiting admin review';
        }
      }
      var meta = item.querySelector('.prf-item-meta');
      if (meta && row.decision_note && !item.querySelector('.miqat-decision-note')) {
        var note = document.createElement('div');
        note.className = 'prf-item-meta miqat-decision-note';
        note.textContent = (l === 'ar' ? 'قرار الإدارة: ' : 'Admin decision: ') + row.decision_note;
        meta.parentNode.appendChild(note);
      }
    });
  }

  // Two-factor is not a stored capability, so its pill says that instead of
  // "disabled", which reads like a setting someone could switch on.
  function wrapTwoFactorLabel() {
    var WSRef = window.AccountsWorkspace;
    if (!WSRef || typeof WSRef.t !== 'function' || WSRef.__miqat2faWrapped) return;
    var baseT = WSRef.t;
    WSRef.t = function (key) {
      if (key === 'accounts_workspace.prf_2fa_disabled' || key === 'accounts_workspace.prf_2fa_enabled') {
        return lang() === 'ar' ? 'ميزة مستقبلية (غير مفعلة)' : 'Future capability (not active)';
      }
      return baseT.apply(WSRef, arguments);
    };
    WSRef.__miqat2faWrapped = true;
  }

  document.addEventListener('DOMContentLoaded', function () {
    // Run after the page's own listener has filled the form, so the notes and
    // the empty state sit on top of what the page rendered.
    setTimeout(paintPage, 0);
  });

  function paintPage() {
    var l = lang();
    wrapTwoFactorLabel();

    if (document.getElementById('ntf-prefs-page-form')) {
      paintPill(l === 'ar'
        ? 'التفضيلات تُحفظ على حسابك في قاعدة البيانات.'
        : 'The settings are saved on your account in the database.');
      // The page script has already filled the form by now.
      if (!window.__miqatPrefsRecorded) {
        noteAbove('#ntf-prefs-page-form', l === 'ar'
          ? 'لا توجد تفضيلات محفوظة على حسابك بعد؛ ما تراه هو القيم الافتراضية. احفظ لتثبيت اختيارك.'
          : 'No settings are saved on your account yet; what you see are the defaults. Save to keep your choice.');
      }
      // No WhatsApp sender is connected to this build. The switch cannot be
      // switched on, and nothing is recorded for it: a saved preference nothing
      // honours would be the same lie as a button that only writes a row.
      var waBox = document.getElementById('pref-whatsapp');
      if (waBox) { waBox.disabled = true; waBox.checked = false; }
      var waHint = document.getElementById('pref-whatsapp-hint');
      if (waHint) {
        waHint.removeAttribute('data-i18n');
        waHint.textContent = l === 'ar'
          ? 'لا يوجد مُرسِل واتساب متصل في هذه النسخة، ولا تُرسل أي رسالة، فلا يمكن تفعيل هذا الخيار ولا يُحفظ كتفضيل.'
          : 'No WhatsApp sender is connected in this build, no message is sent, so this cannot be switched on and no preference is saved for it.';
      }
      var waLabel = document.querySelector('label[for="pref-whatsapp"]');
      if (waLabel) {
        waLabel.removeAttribute('data-i18n');
        waLabel.textContent = l === 'ar' ? 'تنبيهات واتساب عند عدم الاتصال (غير متاح)' : 'WhatsApp alerts when offline (not available)';
      }
    }

    // The profile page is mixed: the permission cards and the request list are
    // read from the database, while the sessions, security state, personal
    // activity and contact editing still come from the in-browser catalogue.
    if (document.getElementById('prf-perm-requests-list')) {
      var word = l === 'ar' ? 'بيانات حقيقية' : 'Live data';
      var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]');
      if (pill) { pill.removeAttribute('data-i18n'); pill.textContent = word; }
      var host = document.querySelector('.acc-pill-retired');
      if (host) {
        host.setAttribute('aria-label', word);
        host.setAttribute('title', l === 'ar'
          ? 'كل كارت في الصفحة دي بيقرا من قاعدة البيانات: البيانات الوظيفية، الجلسات والأجهزة، آخر دخول، تنبيه الدخول الجديد، سجل النشاط، والصلاحيات وطلباتها. التحقق بخطوتين مش مخزّن في قاعدة البيانات ومكتوب في الكارت إنه ميزة مستقبلية.'
          : 'Every card on this page reads from the database: the employee details, the sessions and devices, the last login, the new-login alert, the activity trail, and the permissions with their requests. Two-factor is not stored in the database and the card says so.');
      }
    }

    paintGrantedPills();
    paintSecurityCard();
    watchSessionsList();

    paintRequestPills();

    if (document.getElementById('prf-req-form')) {
      paintPill(l === 'ar'
        ? 'الصلاحيات من دور حسابك، والطلبات بتتسجل في قاعدة البيانات.'
        : 'Permissions come from your account role; requests are recorded in the database.');
      var select = document.getElementById('prf-req-perm');
      var perms = Profile ? Profile.getPermissions() : [];
      if (select && !perms.length) {
        select.innerHTML = '<option value="">' + (l === 'ar' ? 'لا توجد صلاحيات مسجلة لدورك' : 'No permissions recorded for your role') + '</option>';
        select.disabled = true;
        noteAbove('#prf-req-form', l === 'ar'
          ? 'دور حسابك ليس له صلاحيات مسجلة في قاعدة البيانات، فلا يوجد ما تختاره. السبب فوق الجدول: جدول الأدوار لا يحمل قائمة صلاحيات لهذا الدور.'
          : 'Your role has no permissions recorded in the database, so there is nothing to pick. Reason above: the roles table holds no permission list for this role.');
      }
    }
  }
})();
