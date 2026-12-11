/* ==========================================================================
   Miqat Admin — Live companies & Miqat commission
   Reads GET /api/admin/companies and writes the rate with
   PATCH /api/admin/companies/:id/commission. Nothing here uses localStorage.
   ========================================================================== */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  ready(function () {
    var AW = window.AdminWorkspace;
    var main = document.getElementById('main-content');
    if (!AW || !AW.apiFetch || !main) return;
    if (document.getElementById('adm-live-companies-card')) return;

    var card = document.createElement('section');
    card.className = 'sls-card';
    card.id = 'adm-live-companies-card';
    card.style.marginTop = '1rem';
    main.appendChild(card);

    function en() { return AW.isEn ? AW.isEn() : false; }

    function shell() {
      var e = en();
      card.innerHTML =
        '<header class="sls-card-head">' +
          '<div>' +
            '<h2 class="sls-card-title">' + esc(e ? 'Registered companies & Miqat commission' : 'الشركات المسجلة وعمولة ميقات') +
              '<span class="adm-live-badge" title="' + esc(e ? 'Read from the companies table.' : 'مقروءة من جدول الشركات في قاعدة البيانات.') + '">' + esc(e ? 'Live data' : 'بيانات حقيقية') + '</span></h2>' +
            '<p class="sls-card-desc">' + esc(e
              ? 'Read from the database. Changing the rate here applies from today; bookings already made keep the rate they were priced with.'
              : 'تُقرأ من قاعدة البيانات. تعديل النسبة هنا يسري من اليوم، والحجوزات السابقة تحتفظ بنسبتها.') + '</p>' +
          '</div>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-lc-refresh">' + esc(e ? 'Refresh' : 'تحديث') + '</button>' +
        '</header>' +
        '<div id="adm-lc-body" style="padding:0.75rem;"><p class="sls-item-meta">' + esc(e ? 'Loading...' : 'جارٍ التحميل...') + '</p></div>';
      document.getElementById('adm-lc-refresh').addEventListener('click', load);
    }

    function rows(list) {
      var e = en();
      if (!list.length) return '<p class="sls-item-meta">' + esc(e ? 'No companies yet.' : 'لا توجد شركات بعد.') + '</p>';
      return '<div style="display:grid;gap:0.5rem;">' + list.map(function (c) {
        var rate = c.commission_rate_percent;
        var pending = c.application_status === 'pending_review';
        return '<div class="adm-crt-inner-card" style="display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:0.75rem;align-items:end;" data-company-row="' + esc(c.id) + '">' +
          '<div><strong>' + esc(c.company_name || c.name) + '</strong>' +
            '<div class="sls-item-meta">' + esc(c.company_name_en || '') + '</div>' +
            '<div class="sls-item-meta">' + esc(e ? 'Contract: ' : 'العقد: ') + esc(c.contract_number || c.contract_status || '-') +
            ' • ' + esc(e ? 'Status: ' : 'الحالة: ') + esc(pending ? (e ? 'pending application' : 'طلب قيد المراجعة') : c.status) + '</div></div>' +
          '<div><label class="adm-usr-kpi-label">' + esc(e ? 'Deposit %' : 'العربون %') + '</label>' +
            '<div>' + esc(c.default_deposit_percent != null ? c.default_deposit_percent : '-') + '</div></div>' +
          '<div><label class="adm-usr-kpi-label" for="adm-lc-rate-' + esc(c.id) + '">' + esc(e ? 'Miqat commission %' : 'عمولة ميقات %') + '</label>' +
            '<input type="number" min="0" max="100" step="0.01" class="adm-usr-input" id="adm-lc-rate-' + esc(c.id) + '" value="' + esc(rate != null ? rate : '') + '"' + (pending ? ' disabled' : '') + '></div>' +
          '<div><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-save="' + esc(c.id) + '"' + (pending ? ' disabled' : '') + '>' + esc(e ? 'Save' : 'حفظ') + '</button></div>' +
          '</div>';
      }).join('') + '</div>' +
      '<p class="sls-item-meta" id="adm-lc-msg" style="margin-top:0.5rem;"></p>';
    }

    function message(text, bad) {
      var el = document.getElementById('adm-lc-msg');
      if (!el) return;
      el.textContent = text;
      el.style.color = bad ? '#b42318' : '#027a48';
    }

    function save(companyId) {
      var e = en();
      var input = document.getElementById('adm-lc-rate-' + companyId);
      if (!input) return;
      var value = Number(input.value);
      if (isNaN(value) || value < 0 || value > 100) { message(e ? 'Enter a rate between 0 and 100.' : 'أدخل نسبة بين ٠ و ١٠٠.', true); return; }
      AW.apiFetch('/api/admin/companies/' + encodeURIComponent(companyId) + '/commission', {
        method: 'PATCH',
        body: JSON.stringify({ rate_percent: value })
      }).then(function (res) {
        message(e ? 'Saved: commission is now ' + res.company.commission_rate_percent + '%.' : 'تم الحفظ: العمولة الآن ' + res.company.commission_rate_percent + '٪.', false);
        load();
      }).catch(function (err) {
        message((e ? 'Not saved: ' : 'لم يتم الحفظ: ') + (err && err.message ? err.message : 'REQUEST_FAILED'), true);
      });
    }

    function load() {
      AW.apiFetch('/api/admin/companies', { method: 'GET' }).then(function (res) {
        var body = document.getElementById('adm-lc-body');
        if (!body) return;
        body.innerHTML = rows(res.data || []);
        Array.prototype.forEach.call(body.querySelectorAll('[data-save]'), function (btn) {
          btn.addEventListener('click', function () { save(btn.getAttribute('data-save')); });
        });
      }).catch(function (err) {
        var body = document.getElementById('adm-lc-body');
        if (body) body.innerHTML = '<p class="sls-item-meta" style="color:#b42318;">' + esc((en() ? 'Could not load companies: ' : 'تعذر تحميل الشركات: ') + (err && err.message ? err.message : 'REQUEST_FAILED')) + '</p>';
      });
    }

    shell();
    load();
  });
})();
