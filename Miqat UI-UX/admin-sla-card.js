/**
 * MIQAT - THE INTERNAL REQUEST CLOCK, ON THE ADMIN SURFACE
 *
 * Reads /api/admin/sla/board and /api/admin/sla/settings: the clocks running
 * right now, the two targets, the Cairo working week and the holidays. Every
 * number here comes from request_sla, so the card is stamped live.
 */
(function () {
  'use strict';

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }
  function api(path, options) {
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(path, Object.assign({ headers: headers, credentials: 'include' }, options || {}))
      .then(function (r) { return r.json(); });
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return v == null || v === '' ? '—' : String(v); }
  var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];


  function render(board, settings) {
    var wrap = document.getElementById('adm-sla-wrap');
    if (!wrap) return;
    var byRule = (board && board.by_rule) || {};
    var first = byRule.first_response_2h || { met: 0, breached: 0 };
    var reassign = byRule.reassignment_12h || { met: 0, breached: 0 };
    var hours = (settings && settings.working_hours) || [];
    var holidays = (settings && settings.holidays) || [];

    wrap.innerHTML =
      '<article class="sls-card">' +
        '<header class="sls-card-head"><h3 class="sls-card-title">مهلة الطلب</h3></header>' +
        // The two windows are settings under review, and the clock no longer
        // follows the working week, so the sentence says both things.
        '<p class="sls-card-desc">المهلتان أدناه قيم محفوظة الآن وقابلة للتغيير، لا قيم ثابتة معتمدة، ' +
          'وتُحسبان بالساعة على مدار الأربع والعشرين ساعة.</p>' +
        '<div class="sls-grid-4" style="display:grid;grid-template-columns:repeat(4,1fr);gap:0.6rem;">' +
          '<div class="sls-kpi"><span class="sls-kpi-label">عدادات مهلة الطلب الجارية (عدد)</span><span class="sls-kpi-value">' + num(board && board.running) + '</span></div>' +
          '<div class="sls-kpi"><span class="sls-kpi-label">متأخرة عن مهلة الطلب (عدد)</span><span class="sls-kpi-value">' + num(board && board.overdue) + '</span></div>' +
          '<div class="sls-kpi"><span class="sls-kpi-label">مهلة الطلب: تنتهي خلال ٣٠ دقيقة عمل</span><span class="sls-kpi-value">' + num(board && board.due_soon) + '</span></div>' +
          '<div class="sls-kpi"><span class="sls-kpi-label">نسبة الالتزام بمهلة الطلب</span><span class="sls-kpi-value">' +
            (board && board.compliance_percent == null ? '—' : board.compliance_percent + '%') + '</span></div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:0.6rem;margin-top:0.7rem;">' +
          '<div class="sls-list-item"><span>مهلة الطلب، الرد الأول: ' + num(first.met) + ' في الوقت / ' + num(first.breached) + ' متأخر</span></div>' +
          '<div class="sls-list-item"><span>مهلة الطلب، إعادة التوزيع: ' + num(reassign.met) + ' في الوقت / ' + num(reassign.breached) + ' متأخر</span></div>' +
        '</div>' +
        '<form id="adm-sla-form" style="display:flex;gap:0.5rem;align-items:end;flex-wrap:wrap;margin-top:0.8rem;">' +
          '<label style="display:grid;gap:0.2rem;font-size:0.8rem;">مهلة الطلب، الرد الأول (دقيقة عمل)' +
            '<input class="acc-filter-input" type="number" min="1" name="first" value="' + esc(settings && settings.first_response_minutes) + '"></label>' +
          '<label style="display:grid;gap:0.2rem;font-size:0.8rem;">مهلة الطلب، إعادة التوزيع (دقيقة عمل)' +
            '<input class="acc-filter-input" type="number" min="1" name="reassign" value="' + esc(settings && settings.reassignment_minutes) + '"></label>' +
          '<button type="submit" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="settings.sla">حفظ أهداف مهلة الطلب</button>' +
          '<span id="adm-sla-msg" style="font-size:0.8rem;"></span>' +
        '</form>' +
        '<table class="sls-table" style="margin-top:0.8rem;"><thead><tr><th>اليوم</th><th>يعمل؟</th><th>من</th><th>إلى</th></tr></thead><tbody>' +
          hours.map(function (h) {
            return '<tr><td>' + DAYS[h.day_of_week] + '</td><td>' + (h.is_working_day ? 'نعم' : 'لا') + '</td><td>' + esc(h.open_time) + '</td><td>' + esc(h.close_time) + '</td></tr>';
          }).join('') +
        '</tbody></table>' +
        '<p class="sls-card-desc" style="margin-top:0.5rem;">مواعيد الطلبات الداخلية تُحسب بالساعة على مدار ٢٤ ساعة، ولا تتأثر بساعات العمل هذه: لا توقف ليلي ولا نهاية أسبوع ولا عطلة.</p>' +
        '<p class="sls-card-desc" style="margin-top:0.5rem;">العطلات المسجلة: ' +
          (holidays.length ? holidays.map(function (h) { return esc(h.holiday_date) + ' (' + esc(h.name_ar) + ')'; }).join('، ') : 'لا توجد') + '</p>' +
      '</article>';

    var form = document.getElementById('adm-sla-form');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var msg = document.getElementById('adm-sla-msg');
        api('/api/admin/sla/settings', {
          method: 'POST',
          body: JSON.stringify({
            first_response_minutes: Number(form.first.value),
            reassignment_minutes: Number(form.reassign.value)
          })
        }).then(function (res) {
          if (msg) msg.textContent = res && res.success ? 'تم الحفظ.' : 'تعذر الحفظ: ' + ((res && res.error) || '');
          return load();
        });
      });
    }
  }

  function load() {
    return Promise.all([api('/api/admin/sla/board'), api('/api/admin/sla/settings')])
      .then(function (out) {
        render((out[0] && out[0].data) || null, (out[1] && out[1].data) || null);
      })
      .catch(function () {
        var wrap = document.getElementById('adm-sla-wrap');
        if (wrap) wrap.innerHTML = '<article class="sls-card"><p class="sls-card-desc">تعذر قراءة ساعة الطلبات.</p></article>';
      });
  }

  function start() {
    if (!document.getElementById('adm-sla-wrap')) return;
    load();
    var AW = window.AdminWorkspace;
    if (AW && typeof AW.onRefresh === 'function') AW.onRefresh(load);
  }

  // A page that renders its content after first paint (the requests pages build
  // their DOM from a data layer) calls mount() once the wrapper exists.
  window.AdminSlaCard = { mount: start };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
