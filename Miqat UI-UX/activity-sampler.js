/* ==========================================================================
   Miqat Accounts Workspace — presence sampler

   The employee's own screen reports what it saw: pointer movement, typing,
   scrolling, clicks and page navigation, counted in a fixed sample window and
   posted to /api/accounts/activity/sample. Nothing is posted while the tab is
   hidden, and a session that posts nothing reads as "no signals recorded" on the
   pages that show it. No idle time is computed anywhere from the gaps.

   The screen also says, in one line, that the session is being measured.
   ========================================================================== */
(function () {
  'use strict';

  var SAMPLE_MS = 15000;          // one sample window every 15 seconds
  var ENDPOINT = '/api/accounts/activity/sample';
  var SESSION_KEY = 'miqat_activity_session';

  var counts = { pointer_moves: 0, key_presses: 0, scroll_events: 0, clicks: 0, navigations: 0 };
  var started = false;
  var timer = null;
  var notice = null;

  function sessionId() {
    try {
      var existing = sessionStorage.getItem(SESSION_KEY);
      if (existing) return existing;
      var made = 'as_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      sessionStorage.setItem(SESSION_KEY, made);
      return made;
    } catch (e) {
      return 'as_sessionless';
    }
  }

  function token() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function bump(key) {
    if (Object.prototype.hasOwnProperty.call(counts, key)) counts[key] += 1;
  }

  function post() {
    if (document.visibilityState !== 'visible') return;
    var body = {
      session_id: sessionId(),
      interval_ms: SAMPLE_MS,
      pointer_moves: counts.pointer_moves,
      key_presses: counts.key_presses,
      scroll_events: counts.scroll_events,
      clicks: counts.clicks,
      navigations: counts.navigations,
      visible: true
    };
    counts = { pointer_moves: 0, key_presses: 0, scroll_events: 0, clicks: 0, navigations: 0 };
    var t = token();
    if (!t) return;
    try {
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t },
        body: JSON.stringify(body),
        keepalive: true
      }).catch(function () { /* a failed sample is a missing row, not a fake one */ });
    } catch (e) { /* ignore */ }
  }

  function drawNotice() {
    var en = false;
    try { en = (localStorage.getItem('miqat_lang') || 'ar') === 'en'; } catch (e) {}
    notice = document.createElement('div');
    notice.id = 'activity-sampling-notice';
    notice.setAttribute('role', 'status');
    notice.style.cssText = 'position:fixed;inset-inline-start:1rem;bottom:1rem;z-index:60;' +
      'display:flex;align-items:center;gap:0.45rem;padding:0.4rem 0.7rem;border-radius:999px;' +
      'font-size:0.72rem;font-weight:600;background:var(--color-surface,#fff);color:var(--color-text-muted,#666);' +
      'border:1px solid var(--color-border-subtle,#e5e5e5);box-shadow:0 2px 8px rgba(0,0,0,0.06);';
    notice.innerHTML = '<span aria-hidden="true" style="width:7px;height:7px;border-radius:50%;background:#16a34a;display:inline-block;"></span>' +
      '<span>' + (en
        ? 'This session is measuring presence signals (pointer, typing, scroll, clicks, navigation)'
        : 'هذه الجلسة تقيس إشارات الحضور (حركة المؤشر، الكتابة، التمرير، النقر، التنقل)') + '</span>';
    document.body.appendChild(notice);
  }

  function start() {
    if (started) return;
    started = true;
    if (!token()) return;
    drawNotice();
    document.addEventListener('pointermove', function () { bump('pointer_moves'); }, { passive: true });
    document.addEventListener('keydown', function () { bump('key_presses'); }, { passive: true });
    document.addEventListener('scroll', function () { bump('scroll_events'); }, { passive: true, capture: true });
    document.addEventListener('click', function () { bump('clicks'); }, { passive: true, capture: true });
    window.addEventListener('popstate', function () { bump('navigations'); });
    window.addEventListener('hashchange', function () { bump('navigations'); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { post(); } else { post(); }
    });
    window.addEventListener('pagehide', post);
    timer = setInterval(post, SAMPLE_MS);
  }

  window.MiqatActivitySampler = { start: start, sampleNow: post, sessionId: sessionId };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
