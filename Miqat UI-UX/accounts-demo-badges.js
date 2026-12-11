/**
 * MIQAT — SAYING WHICH NUMBERS ARE REAL
 *
 * A page that mixes live numbers with prototype numbers has to tell the reader
 * which is which, or the whole page reads as one truth. This file marks the
 * prototype parts with a small "بيانات تجريبية / Demo data" badge and puts one
 * line at the top of the page naming what is live and what is not.
 *
 * Nothing is removed and no behaviour changes: it only labels.
 */
(function () {
  'use strict';

  var LABEL_AR = 'بيانات تجريبية';
  var LABEL_EN = 'Demo data';

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function badge(kind) {
    var el = document.createElement('span');
    el.className = kind === 'live' ? 'acc-live-badge' : 'acc-demo-badge';
    el.textContent = kind === 'live'
      ? (lang() === 'en' ? 'Live data' : 'بيانات حقيقية')
      : (lang() === 'en' ? LABEL_EN : LABEL_AR);
    el.setAttribute('title', kind === 'live'
      ? (lang() === 'en' ? 'This number is read from the database.' : 'هذا الرقم مقروء من قاعدة البيانات.')
      : (lang() === 'en' ? 'This part still shows prototype data, not the database.' : 'هذا الجزء ما زال يعرض بيانات تجريبية وليس قاعدة البيانات.'));
    return el;
  }

  function mark(selector, headerSelector, kind) {
    var target = document.querySelector(selector);
    if (!target) return;
    if (target.querySelector('.acc-demo-badge') || target.querySelector('.acc-live-badge')) return;
    // a tbody or a list cannot carry a badge itself: label the card around it
    if (!headerSelector && /^(TBODY|UL|OL|DIV)$/.test(target.tagName)) {
      var card = target.closest('section, .ref-table-card, .ref-section, .acc-table-card, .ref-kpi-card');
      if (card && card !== target) {
        var head = card.querySelector('h2, h3, .ref-table-title, .ref-section-title, .ref-kpi-title');
        if (head) { head.parentNode.insertBefore(badge(kind || 'live'), head.nextSibling); return; }
      }
    }
    var header = headerSelector ? target.querySelector(headerSelector) : target;
    if (!header) return;
    header.appendChild(badge(kind || 'demo'));
  }

  function note(anchorSelector, html) {
    var anchor = document.querySelector(anchorSelector);
    if (!anchor || document.querySelector('.acc-live-note')) return;
    var p = document.createElement('p');
    p.className = 'acc-live-note';
    p.innerHTML = html;
    if (anchor.parentNode) anchor.parentNode.insertBefore(p, anchor.nextSibling);
  }

  var PAGES = {
    'accounts-dashboard.html': {
      demo: [],
      live: [
        ['.acc-kpi-card:has(#kpi-val-customers)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-customers-today)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-bookings)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-bookings-today)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-contracts)', '.acc-kpi-header'],
        ['#card-donut-chart', '.acc-chart-header'],
        ['#card-activity-graph', '.acc-chart-header'],
        ['section[aria-labelledby="recent-customers-title"]', '.acc-table-card-header'],
        ['section[aria-labelledby="recent-txn-title"]', '.acc-table-card-header'],
        ['section[aria-labelledby="activity-feed-title"]', '.acc-section-header'],
        ['.acc-kpi-card:has(#kpi-val-recorded-collections)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-verified-collections)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-pending-collections)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-pending-approvals)', '.acc-kpi-header'],
        ['.acc-kpi-card:has(#kpi-val-refunds)', '.acc-kpi-header'],
        ['#acc-verify-section', '.acc-table-card-header'],
        ['.acc-pending-section', '.acc-section-header']
      ],
      note: 'كل بطاقات هذه الصفحة وجداولها ومخططيها وسجل النشاط مقروءة من قاعدة البيانات: العملاء والحجوزات والعقود من جداولها، والتحصيلات والاسترداد من جدول الدفعات، والمخطط الدائري من طرق الدفع، والمخطط اليومي من المدفوعات على سبعة أيام. '
          + 'لا توجد بيانات تجريبية على هذه الصفحة.'
    },
    'accounts-notifications.html': {
      demo: [],
      live: [],
      note: 'قائمة التنبيهات وسجل النشاط وعدادات المهام الأربعة وقائمة المهام مقروءة من قاعدة البيانات: الإشعارات من جدول التنبيهات، والمهام من جدول المهام، وأزرار «بدء» و«إتمام» و«إعادة الفتح» و«إلغاء» ونموذج «مهمة جديدة» كلها بتكتب في الجدول. '
          + 'المهمة الملغاة بتظهر في فلتر «ملغاة» ومش بتتحسب مستحقة ولا متأخرة. أما بطاقة «أهم الإشعارات غير المقروءة» فما زالت <strong>بيانات تجريبية</strong> ومسوّمة بشارة «تجريبي».'
    },
    'accounts-refunds.html': {
      demo: [],
      live: [
        ['.ref-kpi-grid .ref-kpi-card:first-child', '.ref-kpi-title'],
        ['#ref-activity-list', null]
      ],
      note: 'كل ما في هذه الصفحة — طلبات الاسترداد، وبطاقات الأرقام، وسجل النشاط — مقروء من قاعدة البيانات. لا توجد بيانات تجريبية هنا.'
    },
    'accounts-refund-details.html': {
      demo: [],
      live: [
        ['#ref-stepper-container', null],
        ['#ref-current-action-box', null],
        ['#ref-stage-1-box', null],
        ['#ref-stage-2-box', null],
        ['#ref-reminders-panel', null],
        ['#ref-timeline-container', null]
      ],
      noteAnchor: '.ref-sticky-header',
      note: 'كل ما في هذه الصفحة مقروء من قاعدة البيانات: بيانات الطلب والحجز والعميل، والأرقام المالية، وأوامر التحويل، وتأكيد العميل، والتذكيرات، والنزاعات، وسجل النشاط. '
          + 'لا توجد بيانات تجريبية هنا.'
    }
  };

  function run() {
    var page = window.location.pathname.split('/').pop() || 'accounts-dashboard.html';
    var config = PAGES[page];
    if (!config) return;
    (config.demo || []).forEach(function (pair) { mark(pair[0], pair[1], 'demo'); });
    (config.live || []).forEach(function (pair) { mark(pair[0], pair[1], 'live'); });
    var anchor = config.noteAnchor || '.acc-page-header';
    if (config.note && document.querySelector(anchor)) note(anchor, config.note);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
