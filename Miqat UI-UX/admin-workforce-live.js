/**
 * MIQAT - THE REAL WORKFORCE NUMBERS
 *
 * Sits beside the prototype workforce widget and shows only what the database
 * knows: who is on the sales desk, who has a live session, how many requests
 * each person carries, and how their request clocks stand. The prototype
 * widget keeps its own prototype badge; this card is stamped live.
 */
(function () {
  'use strict';

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (_) { return ''; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return v == null || v === '' ? '—' : String(v); }

  function render(data, hostEl, bare) {
    var host = hostEl || document.getElementById('adm-workforce-live');
    if (!host) return;
    var rows = (data && data.employees) || [];
    var totals = (data && data.totals) || {};
    var close = bare ? '</div>' : '</article>';
    // The people listed here come from the tables, but the install plants the
    // first sales employees itself, so the badge follows the seed marker: live
    // rows are live, planted rows are demo rows stored in the database.
    var seeded = (data && data.seeded && data.seeded.salesEmployees) || null;
    var badge;
    if (!rows.length) {
      badge = '<span class="adm-live-badge" title="مقروء من قاعدة البيانات، وجدول موظفي المبيعات فاضي.">بيانات حقيقية</span>';
    } else if (!seeded || !seeded.total) {
      badge = '<span class="adm-live-badge" title="مقروء من قاعدة البيانات، ومفيش علامة على أصل الصفوف.">بيانات حقيقية</span>';
    } else if (seeded.seeded >= seeded.total) {
      badge = '<span class="adm-demo-badge" title="كل ' + seeded.total + ' صف وراء الكارت ده زرعهم التنصيب كصفوف تجريبية.">صفوف تجريبية في قاعدة البيانات</span>';
    } else if (seeded.seeded > 0) {
      badge = '<span class="adm-demo-badge" title="' + seeded.seeded + ' من ' + seeded.total + ' صف صفوف تجريبية من التنصيب.">مختلط: صفوف تجريبية وحقيقية</span>';
    } else {
      badge = '<span class="adm-live-badge" title="هذا الجزء مقروء من قاعدة البيانات.">بيانات حقيقية</span>';
    }
    var head = bare ? '' :
        '<header class="sls-card-head"><h3 class="sls-card-title">حمل العمل الحقيقي ' + badge + '</h3></header>';
    var desc = bare ? '' :
        '<p class="sls-card-desc">من يُسند إليه الطلبات فعلاً، وحال ساعة كل طلب. المتصل الآن من آخر ظهور خلال ' +
          num(data && data.online_window_minutes) + ' دقيقة.</p>';
    host.innerHTML = (bare ? '<div>' : '<article class="sls-card">') + head + desc +
        '<div style="overflow-x:auto;">' +
        '<table class="sls-table"><thead><tr>' +
          '<th>الموظف</th><th>متصل</th><th>طلبات مفتوحة</th><th>أسندت اليوم</th><th>ساعات تعمل</th><th>متأخرة</th>' +
          '<th>متابعات متأخرة</th><th>مكالمات اليوم</th><th>دقائق عمل</th><th>حجوزات</th><th>عقود موقعة</th><th>تحويل</th><th>متوسط الرد</th>' +
        '</tr></thead><tbody>' +
        (rows.length ? rows.map(function (e) {
          return '<tr>' +
            '<td>' + esc(e.name_ar || e.name_en || e.user_id) + '</td>' +
            '<td>' + (e.is_online ? 'نعم' : 'لا') + '</td>' +
            '<td>' + num(e.open_assignments) + '</td>' +
            '<td>' + num(e.assigned_today) + '</td>' +
            '<td>' + num(e.clocks_running) + '</td>' +
            '<td>' + num(e.clocks_overdue) + '</td>' +
            '<td>' + num(e.followups_overdue) + '</td>' +
            '<td>' + num(e.calls_today) + '</td>' +
            '<td>' + num(e.worked_minutes_today) + '</td>' +
            '<td>' + num(e.bookings) + '</td>' +
            '<td>' + num(e.contracts_signed) + '</td>' +
            '<td>' + (e.conversion_percent == null ? '—' : e.conversion_percent + '%') + '</td>' +
            '<td>' + (e.avg_first_response_minutes == null ? '—' : e.avg_first_response_minutes + ' د') + '</td>' +
          '</tr>';
        }).join('') : '<tr><td colspan="13">لا يوجد موظفو مبيعات بعد.</td></tr>') +
        '</tbody></table></div>' +
        '<p class="sls-card-desc" style="margin-top:0.5rem;">الإجمالي: ' + num(totals.employees) + ' موظف، ' +
          num(totals.online) + ' متصل، ' + num(totals.open_assignments) + ' طلب مفتوح، ' +
          num(totals.clocks_overdue) + ' ساعة متأخرة، ' + num(totals.followups_overdue) + ' متابعة متأخرة، ' +
          num(totals.calls_today) + ' مكالمة اليوم، ' + num(totals.bookings) + ' حجز، ' + num(totals.contracts_signed) + ' عقد موقع.</p>' +
        '<p class="sls-card-desc" style="margin-top:0.35rem;">ساعات الطلبات كلها: تعمل ' +
          num(totals.clocks_running) + ' (' + num(totals.clocks_assigned_running) + ' عند موظفين + ' +
          num(totals.clocks_unassigned_running) + ' بلا مالك)، ومتأخرة ' + num(totals.clocks_overdue) + ' (' +
          num(totals.clocks_assigned_overdue) + ' عند موظفين + ' + num(totals.clocks_unassigned_overdue) +
          ' بلا مالك). دي نفس أرقام كارت ساعة الطلبات الداخلية، والطلب اللي لسه محدش خده ساعته بتتحسب برضه.</p>' +
      close;
  }

  function load(hostEl, bare) {
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch('/api/admin/workforce', { headers: headers, credentials: 'include' })
      .then(function (r) { return r.json(); })
      .then(function (res) { render((res && res.data) || null, hostEl, bare); })
      .catch(function () {
        var host = hostEl || document.getElementById('adm-workforce-live');
        if (host) host.innerHTML = '<p class="sls-card-desc">تعذر قراءة حمل العمل.</p>';
      });
  }

  // Mount the live card into any page's own container, so the requests pages
  // can show the same database numbers the control centre shows.
  function mount(el, opts) {
    if (!el) return;
    var bare = !!(opts && opts.bare);
    load(el, bare);
    var AW = window.AdminWorkspace;
    if (AW && typeof AW.onRefresh === 'function') AW.onRefresh(function () { load(el, bare); });
  }

  window.AdminWorkforceLive = { mount: mount };

  function start() {
    // The control centre paints the same live numbers into its own workforce
    // widget (state.liveWorkforce), so mounting a second card beside it would
    // show the same table twice. Only pages that own a container get one.
    var host = document.getElementById('adm-workforce-live');
    if (!host) return;
    load(host);
    var AW = window.AdminWorkspace;
    if (AW && typeof AW.onRefresh === 'function') AW.onRefresh(function () { load(host); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
