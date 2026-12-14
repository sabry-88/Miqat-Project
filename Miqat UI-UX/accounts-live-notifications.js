/**
 * MIQAT — ACCOUNTS NOTIFICATIONS, LIVE COUNTERS
 *
 * The notifications list and the activity feed on this page read the accounts
 * portal's own notification log through /api/accounts/notifications. The four
 * counters above them now read the database too, on the owner's rules:
 *   - unread: the accounts portal's notifications with is_read = 0;
 *   - due today: an open task whose due date falls inside today in Cairo;
 *   - overdue: an open task whose due date has passed;
 *   - completed: a task with status 'completed'.
 * A cancelled task is neither due nor overdue, and is not dropped: it is
 * counted by the same call and still shows under the task list's ملغاة filter.
 *
 * The task list itself (its rows, its create form and its status buttons) is
 * still the prototype list in accounts-notifications-data.js, and the priority
 * panel beside the counters is prototype too. Both stay badged.
 */
(function () {
  'use strict';

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function get(path) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', path, false); } catch (e) { return null; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    try { xhr.send(null); } catch (e) { return null; }
    if (!(xhr.status >= 200 && xhr.status < 300)) return null;
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { return null; }
    return json || null;
  }

  var payload = get('/api/accounts/notifications');
  var counts = payload && payload.task_counts ? payload.task_counts : null;
  // The page controller reads this: it prints no counter of its own until a
  // server answer exists, and a dash when the read failed. A refused read used
  // to leave the prototype numbers standing as if they had been measured.
  window.__miqatNotifCounts = counts ? 'ok' : 'failed';
  var hasNotifications = Boolean(payload && Number(payload.count) > 0);

  function fmt(n) {
    try { return Number(n || 0).toLocaleString(lang() === 'ar' ? 'ar-EG' : 'en-US'); }
    catch (e) { return String(n || 0); }
  }

  var WORDS = {
    ar: { none: 'لا توجد مهام', noNotifications: 'لا توجد إشعارات' },
    en: { none: 'No tasks yet', noNotifications: 'No notifications yet' }
  };

  function words(key) {
    var l = lang();
    return (WORDS[l] || WORDS.ar)[key];
  }

  // The page writes its prototype numbers on every render. Put the measured
  // ones back afterwards, and say «لا توجد مهام» when the table has no rows at
  // all instead of drawing a zero that was never measured.
  function applyCounters() {
    if (!counts) return;
    var pairs = [
      ['ntf-kpi-unread-val', 'ntf-kpi-unread-pill', counts.unread, counts.unread === 0 && !hasNotifications ? words('noNotifications') : null],
      ['ntf-kpi-today-val', 'ntf-kpi-today-pill', counts.due_today, counts.empty ? words('none') : null],
      ['ntf-kpi-overdue-val', 'ntf-kpi-overdue-pill', counts.overdue, counts.empty ? words('none') : null],
      ['ntf-kpi-completed-val', 'ntf-kpi-completed-pill', counts.completed, counts.empty ? words('none') : null]
    ];
    pairs.forEach(function (pair) {
      var value = document.getElementById(pair[0]);
      var pill = document.getElementById(pair[1]);
      if (!value) return;
      var text = pair[3] || fmt(pair[2]);
      if (value.textContent !== text) value.textContent = text;
      if (pair[3]) value.style.fontSize = '15px';
      if (pill && pill.textContent !== fmt(pair[2])) pill.textContent = fmt(pair[2]);
    });

    var unreadTab = document.getElementById('ntf-tab-unread-count');
    if (unreadTab) {
      var unreadText = counts.unread === 0 && !hasNotifications ? words('noNotifications') : fmt(counts.unread);
      if (unreadTab.textContent !== unreadText) unreadTab.textContent = unreadText;
    }

    var active = document.getElementById('ntf-tab-tasks-count');
    if (active && counts.empty) {
      var word = words('none');
      if (active.textContent !== word) active.textContent = word;
    } else if (active) {
      var n = fmt(counts.open);
      if (active.textContent !== n) active.textContent = n;
    }
  }

  function paintPill() {
    var l = lang();
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
    }
    var host = document.querySelector('.acc-pill-retired');
    if (host) {
      host.setAttribute('aria-label', l === 'ar' ? 'بيانات حقيقية وجزء تجريبي' : 'Live data and a prototype part');
      host.setAttribute('title', l === 'ar'
        ? 'قائمة التنبيهات وسجل النشاط وعدادات المهام وقائمة المهام من قاعدة البيانات؛ بطاقة أهم الإشعارات غير المقروءة ما زالت تجريبية.'
        : 'The notifications list, the activity feed, the task counters and the task list come from the database; the unread-notifications panel is still prototype.');
    }
  }

  // The unread-notifications panel stays prototype: it reads the prototype
  // notification set, while the notifications list itself is live.
  function badgePriorityPanel() {
    var l = lang();
    var urgent = document.querySelector('[data-i18n="accounts_workspace.ntf_overview_urgent_notif"]');
    if (urgent && !urgent.querySelector('.adm-badge-retired')) {
      var b = document.createElement('span');
      b.className = 'adm-badge-retired';
      b.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;' +
        'margin-inline-start:6px;border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);';
      b.title = l === 'ar' ? 'هذه البطاقة من القائمة التجريبية.' : 'This panel comes from the prototype list.';
      b.textContent = l === 'ar' ? 'تجريبي' : 'Demo';
      urgent.appendChild(b);
    }
  }

  // Counters the page would otherwise print from the prototype task list keep
  // their badge only when the live call failed.
  var COUNTER_LABELS = [
    'accounts_workspace.ntf_kpi_unread',
    'accounts_workspace.ntf_kpi_due_today',
    'accounts_workspace.ntf_kpi_overdue',
    'accounts_workspace.ntf_kpi_completed'
  ];

  function badgeFailedCounters() {
    if (counts) return;
    var l = lang();
    COUNTER_LABELS.forEach(function (key) {
      var label = document.querySelector('[data-i18n="' + key + '"]');
      if (!label) return;
      var host = label.closest('.ntf-kpi-card') || label.parentNode;
      if (!host || host.querySelector('.adm-badge-retired')) return;
      var badge = document.createElement('span');
      badge.className = 'adm-badge-retired';
      badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;' +
        'margin-inline-start:6px;border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);';
      badge.title = l === 'ar' ? 'هذا الرقم من القائمة التجريبية، لا من قاعدة البيانات.' : 'This number comes from the prototype list, not the database.';
      badge.textContent = l === 'ar' ? 'تجريبي' : 'Demo';
      label.appendChild(badge);
    });
  }

  function paint() {
    paintPill();
    applyCounters();
    badgePriorityPanel();
    badgeFailedCounters();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
  window.addEventListener('accounts-lang-changed', paint);
  window.addEventListener('miqat:notifications-updated', paint);
  setTimeout(paint, 400);

  // Every render of the overview rewrites the four numbers from the prototype
  // list; write the measured ones back when that happens.
  function watchCounters() {
    var grid = document.getElementById('ntf-kpi-grid');
    if (!grid || typeof MutationObserver !== 'function') return;
    var observer = new MutationObserver(function () { applyCounters(); });
    observer.observe(grid, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchCounters);
  else watchCounters();
})();
