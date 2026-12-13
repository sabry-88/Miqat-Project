/* ==========================================================================
   Miqat — the employee panel (admin only)

   Reads two routes and nothing else:
     GET /api/admin/sales/employees              the list and the window
     GET /api/admin/sales/employees/:id/panel    one person's five sections

   Every number on the page comes from the response. The review window is
   whatever the settings hold: the page prints the days the server reports and
   never a period of its own. When the window is not configured the server sends
   no sections, and the page says so instead of drawing empty cards.
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  var state = { employees: [], selectedId: null, data: null, error: null };

  function en() { return AW && AW.isEn ? AW.isEn() : false; }
  function esc(v) { return AW && AW.esc ? AW.esc(v) : String(v == null ? '' : v); }
  function num(v) { return (AW && AW.formatNumber) ? AW.formatNumber(v) : String(v); }

  // A value the tables do not carry is a dash, never a zero.
  function dash(v, fmt) {
    if (v === null || v === undefined || v === '') return '—';
    return fmt ? fmt(v) : String(v);
  }

  // Stored account states are printed as words, never as the key the database holds.
  var ACCOUNT_STATUS = {
    active: { ar: 'نشط', en: 'Active' },
    pending_review: { ar: 'بانتظار المراجعة', en: 'Pending review' },
    restricted: { ar: 'مقيد', en: 'Restricted' },
    suspended: { ar: 'موقوف', en: 'Suspended' },
    disabled: { ar: 'معطل', en: 'Disabled' },
    blocked: { ar: 'محظور', en: 'Blocked' },
    rejected: { ar: 'مرفوض', en: 'Rejected' },
    inactive: { ar: 'غير نشط', en: 'Inactive' }
  };

  function statusLabel(v) {
    if (!v) return '—';
    var hit = ACCOUNT_STATUS[String(v)];
    return hit ? (en() ? hit.en : hit.ar) : String(v);
  }

  function dt(v) {
    if (!v) return '—';
    return (AW && AW.formatDateTime) ? AW.formatDateTime(v) : String(v);
  }

  function card(titleAr, titleEn, bodyHtml, descAr, descEn) {
    return '<section class="sls-card">' +
      '<header class="sls-card-head"><div>' +
      '<h2 class="sls-card-title">' + esc(en() ? titleEn : titleAr) + '</h2>' +
      (descAr || descEn ? '<p class="sls-card-desc">' + esc(en() ? (descEn || '') : (descAr || '')) + '</p>' : '') +
      '</div></header>' + bodyHtml + '</section>';
  }

  function grid(rows) {
    return '<dl class="sls-detail-grid">' + rows.map(function (r) {
      return '<div><dt>' + esc(r[0]) + '</dt><dd>' + (r[2] ? r[1] : esc(r[1])) + '</dd></div>';
    }).join('') + '</dl>';
  }

  function emptyLine(ar, en_) {
    return '<p class="sls-item-meta">' + esc(en() ? en_ : ar) + '</p>';
  }

  function renderWindowNote() {
    var note = document.getElementById('ep-window-note');
    if (!note) return;
    var w = state.data && state.data.window;
    if (!w) { note.textContent = ''; return; }
    if (!w.configured) {
      note.textContent = en()
        ? 'The review window is not set in the settings, so no period is counted and no figures are shown. Set employee_review_window_days first.'
        : 'مدة المراجعة غير مضبوطة في الإعدادات، فلا تُحتسب أي فترة ولا تُعرض أرقام. اضبط employee_review_window_days أولاً.';
      return;
    }
    note.textContent = (en() ? 'Every figure below counts the last ' : 'كل رقم أدناه يحتسب آخر ') + num(w.days) +
      (en() ? ' days, from the setting employee_review_window_days.' : ' يوماً، من إعداد employee_review_window_days.');
  }

  function renderSections() {
    var root = document.getElementById('ep-sections');
    if (!root) return;
    var d = state.data;
    if (!d) {
      root.innerHTML = '<section class="sls-card"><p class="sls-item-meta">' +
        esc(en() ? 'No employee is selected.' : 'لم يُختر موظف.') + '</p></section>';
      return;
    }
    if (!d.sections) {
      root.innerHTML = '<section class="sls-card"><p class="sls-item-meta">' +
        esc(en() ? (d.note_en || '') : (d.note_ar || '')) + '</p></section>';
      return;
    }
    var s = d.sections, emp = d.employee || {};
    var html = '';

    // 1. identity / role / department
    html += card('الهوية والدور والقسم', 'Identity, role & department', grid([
      [en() ? 'Name' : 'الاسم', (en() ? emp.name_en : emp.name_ar) || '—'],
      [en() ? 'Employee code' : 'الرقم الوظيفي', emp.employee_code || '—'],
      [en() ? 'Role' : 'المسمى', (en() ? emp.role_title_en : emp.role_title_ar) || '—'],
      [en() ? 'Department' : 'القسم', (en() ? emp.department_en : emp.department_ar) || '—'],
      [en() ? 'Account status' : 'حالة الحساب', statusLabel(emp.account_status)],
      [en() ? 'Account created' : 'تاريخ إنشاء الحساب', dt(emp.account_created_at)]
    ]));

    // 2. current workload
    var wl = s.workload;
    html += card('عبء العمل الحالي', 'Current workload', grid([
      [en() ? 'Open requests held now' : 'طلبات مفتوحة الآن', num(wl.open_assignments_now)],
      [en() ? 'Requests carried in window' : 'طلبات حُملت داخل المدة', num(wl.requests_carried_in_window)],
      [en() ? 'Follow-ups completed' : 'متابعات مكتملة', num(wl.followups_completed)],
      [en() ? 'Follow-ups overdue' : 'متابعات متأخرة', num(wl.followups_overdue)]
    ]), 'من جدول الإسناد وجدول المتابعات.', 'From the assignment and follow-up tables.');

    // 3. self-declared availability
    var av = s.availability || {};
    var avNote = (av.state === 'online_available' && av.session_live === false)
      ? (en() ? 'The flag is set but there is no live session, so it does not count as available.' : 'الخيار مضبوط لكن لا توجد جلسة حية، فلا تُحتسب الحالة متاحة.')
      : null;
    html += card('التوفر المُعلن', 'Declared availability', grid([
      [en() ? 'Declared state' : 'الحالة المعلنة', av.label_ar ? (en() ? av.label_en : av.label_ar) : '—'],
      [en() ? 'Counts as available' : 'تُحتسب متاحة', av.available === true ? (en() ? 'Yes' : 'نعم') : (av.available === false ? (en() ? 'No' : 'لا') : '—')],
      [en() ? 'Live session' : 'جلسة حية', av.session_live === true ? (en() ? 'Yes' : 'نعم') : (av.session_live === false ? (en() ? 'No' : 'لا') : '—')],
      [en() ? 'Last changed' : 'آخر تغيير', dt(av.last_changed_at)]
    ]) + (avNote ? '<p class="sls-item-meta">' + esc(avNote) + '</p>' : ''),
      'يضبطها الموظف بنفسه من شاشته، ولا تُحسب في هذه الصفحة.',
      'The employee sets this on their own screen; nothing here computes it.');

    // 4. history on the assigned requests
    var rh = s.request_history || { items: [] };
    var rowsHtml = (rh.items || []).length
      ? '<div class="sls-list">' + rh.items.map(function (it) {
          var line = (en() ? 'Assigned ' : 'أُسند ') + dt(it.assigned_at);
          if (it.unassigned_at) line += (en() ? ' • moved on ' : ' • انتقل ') + dt(it.unassigned_at);
          if (it.hours_held !== null) line += (en() ? ' • held ' : ' • حُمل ') + num(it.hours_held) + (en() ? 'h' : ' ساعة');
          var contact = it.contact_check === 'found' ? (en() ? 'a contact was recorded' : 'وُجد تواصل مسجل')
            : (it.contact_check === 'none' ? (en() ? 'no contact recorded' : 'لم يُسجل تواصل') : (en() ? 'contact check not run' : 'لم يُجرَ تحقق التواصل'));
          return '<div class="sls-list-item"><div class="sls-item-main">' +
            '<strong class="sls-item-title">' + esc(it.reference) + ' — ' + esc(it.status) + '</strong>' +
            '<span class="sls-item-meta">' + esc(line) + ' • ' + esc(contact) + (it.reason ? ' • ' + esc(it.reason) : '') + '</span>' +
            '</div></div>';
        }).join('') + '</div>'
      : emptyLine('لا يوجد طلب مسند لهذا الموظف داخل المدة.', 'No request was assigned to this employee inside the window.');
    html += card('سجل الطلبات المسندة', 'Assigned-request history',
      grid([
        [en() ? 'Assignments' : 'عدد الإسنادات', num(rh.assignments_count || 0)],
        [en() ? 'Still open' : 'ما زال مفتوحاً', num(rh.still_open || 0)],
        [en() ? 'Moved on' : 'انتقل لغيره', num(rh.moved_on || 0)]
      ]) + rowsHtml,
      'كل إسناد لهذا الموظف داخل المدة، ومن انتقل منه ولماذا.',
      'Every assignment this employee held inside the window, and what moved on.');

    // 5. recorded work inside the window
    var rw = s.recorded_work || {};
    var badges = (rw.badges_earned || []).length
      ? (rw.badges_earned.map(function (b) { return esc(en() ? b.title_en : b.title_ar); }).join(' • '))
      : (en() ? 'None earned in the window' : 'لا شيء داخل المدة');
    html += card('العمل المسجل داخل المدة', 'Recorded work in the window', grid([
      [en() ? 'Calls logged' : 'مكالمات مسجلة', num(rw.calls_logged || 0)],
      [en() ? 'Activities logged' : 'أنشطة مسجلة', num(rw.activities_logged || 0)],
      [en() ? 'Follow-ups completed' : 'متابعات مكتملة', num(rw.followups_completed || 0)],
      [en() ? 'Customers added' : 'عملاء جدد', num(rw.customers_added || 0)],
      [en() ? 'Bookings completed' : 'حجوزات مكتملة', num(rw.bookings_completed || 0)],
      [en() ? 'Contracts completed' : 'عقود مكتملة', num(rw.contracts_completed || 0)],
      [en() ? 'Points earned' : 'نقاط مكتسبة', num(rw.points_earned || 0)],
      [en() ? 'Badges earned' : 'أوسمة', badges, true]
    ]), 'ما تسجله الجداول كعمل، دون الصفوف التجريبية، ودون ترتيب أو تقييم.',
      'What the tables record as work, excluding seeded demo rows, with no ranking or score.');

    // the audit trail of this person's own actions, admin-only
    var tr = s.trail || { recent: [] };
    var trailRows = (tr.recent || []).length
      ? '<div class="sls-list">' + tr.recent.map(function (e) {
          return '<div class="sls-list-item"><div class="sls-item-main">' +
            '<strong class="sls-item-title">' + esc(e.action) + '</strong>' +
            '<span class="sls-item-meta">' + esc(dt(e.created_at)) + (e.description ? ' • ' + esc(e.description) : '') + '</span>' +
            '</div></div>';
        }).join('') + '</div>'
      : emptyLine('لا يوجد إجراء مسجل لهذا الموظف داخل المدة.', 'No recorded action by this employee inside the window.');
    html += card('سجل الإجراءات', 'Activity trail',
      grid([[en() ? 'Recorded actions' : 'إجراءات مسجلة', num(tr.events_count || 0)]]) + trailRows,
      'آخر عشرين إجراءً من سجل التدقيق داخل المدة، للإدارة فقط.',
      'The last twenty entries from the audit trail inside the window, admin only.');

    root.innerHTML = html;
  }

  function renderPicker() {
    var sel = document.getElementById('ep-employee-select');
    if (!sel) return;
    sel.innerHTML = state.employees.map(function (e) {
      var label = (en() ? e.name_en : e.name_ar) + ' — ' + e.employee_code;
      return '<option value="' + esc(e.id) + '"' + (e.id === state.selectedId ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }

  async function loadEmployee(id) {
    if (!id) return;
    state.selectedId = id;
    try {
      var res = await AW.apiFetch('/api/admin/sales/employees/' + encodeURIComponent(id) + '/panel', { method: 'GET' });
      state.data = res.data || null;
      state.error = null;
    } catch (err) {
      state.data = null;
      state.error = err && err.message ? err.message : 'REQUEST_FAILED';
    }
    renderWindowNote();
    renderSections();
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('id', id);
      window.history.replaceState(null, '', url.toString());
    } catch (_) {}
  }

  async function init() {
    if (!AW) return;
    try { await AW.init(); } catch (_) { return; }
    try {
      var res = await AW.apiFetch('/api/admin/sales/employees', { method: 'GET' });
      state.employees = (res && res.employees) || [];
    } catch (err) {
      state.employees = [];
    }
    var wanted = new URLSearchParams(window.location.search).get('id');
    var first = state.employees[0] ? state.employees[0].id : null;
    state.selectedId = (wanted && state.employees.some(function (e) { return e.id === wanted; })) ? wanted : first;
    renderPicker();
    if (!state.selectedId) {
      renderWindowNote();
      renderSections();
      return;
    }
    await loadEmployee(state.selectedId);

    var sel = document.getElementById('ep-employee-select');
    if (sel) sel.addEventListener('change', function () { loadEmployee(sel.value); });
    if (AW.onRefresh) AW.onRefresh(function () { if (state.selectedId) loadEmployee(state.selectedId); });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
