/**
 * MIQAT - THE AUTO-ASSIGNMENT RULE, ON THE REQUESTS PAGE
 *
 * Reads GET /api/admin/requests/assignment-rule and writes the same two settings
 * with POST: whether a new request is handed to the rule, and the daily capacity
 * each employee may reach. The employee the rule picks is the one with the fewest
 * open requests, ties broken by employee id, which is what crmRepo.pickAssignee
 * does on the server. Every number on this card comes from that rule.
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
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return v == null || v === '' ? '—' : String(v); }
  function liveBadge() {
    return '<span class="adm-live-badge" title="هذا الجزء مقروء من قاعدة البيانات.">بيانات حقيقية</span>';
  }

  function render(rule) {
    var wrap = document.getElementById('adm-assign-wrap');
    if (!wrap) return;
    var on = !!(rule && rule.auto_assign_on_create);
    var capacity = rule && rule.daily_capacity != null ? Number(rule.daily_capacity) : 0;
    var pick = (rule && rule.pick) || null;
    var candidates = (rule && rule.candidates) || [];

    wrap.innerHTML =
      '<article class="sls-card">' +
        '<header class="sls-card-head"><h3 class="sls-card-title">قاعدة التوزيع التلقائي ' + liveBadge() + '</h3></header>' +
        '<p class="sls-card-desc">تأخذ القاعدة الموظف الأقل عدداً في الطلبات المفتوحة، وبالترتيب الثابت عند التعادل. ' +
          'السعة اليومية ٠ تعني بلا حد.</p>' +
        '<div class="sls-grid-4" style="display:grid;grid-template-columns:repeat(4,1fr);gap:0.6rem;">' +
          '<div class="sls-kpi"><span class="sls-kpi-label">القاعدة عند إنشاء الطلب</span><span class="sls-kpi-value">' + (on ? 'مفعّلة' : 'معطّلة') + '</span></div>' +
          '<div class="sls-kpi"><span class="sls-kpi-label">السعة اليومية للموظف</span><span class="sls-kpi-value">' + (capacity > 0 ? num(capacity) : 'بلا حد') + '</span></div>' +
          '<div class="sls-kpi"><span class="sls-kpi-label">تختار الآن</span><span class="sls-kpi-value">' + (pick ? esc(pick.name_ar || pick.name_en) : 'لا أحد') + '</span></div>' +
          '<div class="sls-kpi"><span class="sls-kpi-label">موظفون تدخلهم القاعدة</span><span class="sls-kpi-value">' + num(candidates.length) + '</span></div>' +
        '</div>' +
        (pick
          ? '<p class="sls-card-desc" style="margin-top:0.6rem;">الطلب القادم يذهب إلى <strong>' + esc(pick.name_ar || pick.name_en) + '</strong> ولديه ' + num(pick.open) + ' طلب مفتوح.</p>'
          : '<p class="sls-card-desc" style="margin-top:0.6rem;color:var(--color-text-muted);">لا يوجد موظف متاح الآن: كل من في القاعدة بلغ السعة أو لا يوجد موظف نشط.</p>') +
        '<div style="overflow-x:auto;margin-top:0.6rem;"><table class="sls-table" style="width:100%;border-collapse:collapse;font-size:0.82rem;">' +
          '<thead><tr><th style="text-align:start;padding:0.35rem;">الموظف</th><th style="text-align:start;padding:0.35rem;">طلبات مفتوحة</th><th style="text-align:start;padding:0.35rem;">الحالة</th></tr></thead><tbody>' +
          (candidates.length
            ? candidates.map(function (c) {
                return '<tr>' +
                  '<td style="padding:0.35rem;"><strong>' + esc(c.name_ar || c.name_en) + '</strong></td>' +
                  '<td style="padding:0.35rem;font-variant-numeric:tabular-nums;">' + num(c.open) + '</td>' +
                  '<td style="padding:0.35rem;">' + (c.at_capacity ? 'بلغ السعة' : 'متاح') + '</td>' +
                '</tr>';
              }).join('')
            : '<tr><td colspan="3" style="padding:0.35rem;color:var(--color-text-muted);">لا يوجد موظف نشط في القاعدة.</td></tr>') +
        '</tbody></table></div>' +
        '<form id="adm-assign-form" style="display:flex;gap:0.5rem;align-items:end;flex-wrap:wrap;margin-top:0.8rem;">' +
          '<label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.82rem;">' +
            '<input type="checkbox" id="adm-assign-auto"' + (on ? ' checked' : '') + '><span>توزيع الطلب الجديد بالقاعدة</span></label>' +
          '<label style="display:grid;gap:0.2rem;font-size:0.8rem;">السعة اليومية (٠ = بلا حد)' +
            '<input type="number" min="0" step="1" id="adm-assign-cap" class="adm-usr-input" style="max-width:9rem;" value="' + esc(capacity) + '"></label>' +
          '<button type="submit" class="acc-btn acc-btn-primary acc-btn-sm" id="adm-assign-save">حفظ القاعدة</button>' +
          '<span id="adm-assign-msg" style="font-size:0.8rem;"></span>' +
        '</form>' +
      '</article>';

    var form = document.getElementById('adm-assign-form');
    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var msg = document.getElementById('adm-assign-msg');
        var capRaw = document.getElementById('adm-assign-cap').value;
        var capacityValue = capRaw === '' ? 0 : Number(capRaw);
        if (!Number.isFinite(capacityValue) || capacityValue < 0 || Math.round(capacityValue) !== capacityValue) {
          if (msg) { msg.style.color = 'var(--color-danger, #b42318)'; msg.textContent = 'السعة يجب أن تكون عدداً صحيحاً صفراً أو أكثر.'; }
          return;
        }
        if (msg) { msg.style.color = 'var(--color-text-muted)'; msg.textContent = 'جارٍ الحفظ…'; }
        api('/api/admin/requests/assignment-rule', {
          method: 'POST',
          body: JSON.stringify({ auto_assign_on_create: document.getElementById('adm-assign-auto').checked, daily_capacity: capacityValue })
        }).then(function (res) {
          if (res.status !== 200 || !res.body || !res.body.success) {
            if (msg) { msg.style.color = 'var(--color-danger, #b42318)'; msg.textContent = 'لم يُحفظ: ' + ((res.body && res.body.error) || 'خطأ غير معروف'); }
            return;
          }
          render(res.body.data);
          var fresh = document.getElementById('adm-assign-msg');
          if (fresh) { fresh.style.color = 'var(--color-success, #067647)'; fresh.textContent = 'حُفظت القاعدة.'; }
          var AW = window.AdminWorkspace;
          if (AW && typeof AW.toast === 'function') AW.toast('حُفظت قاعدة التوزيع');
        }).catch(function (err) {
          if (msg) { msg.style.color = 'var(--color-danger, #b42318)'; msg.textContent = 'لم يُحفظ: ' + err.message; }
        });
      });
    }
  }

  function load() {
    if (!document.getElementById('adm-assign-wrap')) return;
    api('/api/admin/requests/assignment-rule').then(function (res) {
      if (res.status === 200 && res.body && res.body.success) render(res.body.data);
    });
  }

  var registered = false;
  function start() {
    if (!document.getElementById('adm-assign-wrap')) return;
    load();
    var AW = window.AdminWorkspace;
    if (!registered && AW && typeof AW.onRefresh === 'function') { AW.onRefresh(load); registered = true; }
  }

  window.AdminAssignCard = { mount: start };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
