/* ==========================================================================
   Miqat Admin Workspace — Page 9: Permission Requests (incoming queue)
   ==========================================================================

   The employees file permission requests from their own page
   (accounts-permission-request.html). This is the administration's side of that
   queue: who asked, for which permission, why, the reference, where it stands
   and when, plus the decision itself.

   Every number on this page is counted from the rows the list shows; nothing
   here comes from a prototype list.

   One queue for both sources: requests filed by an accounts employee and
   requests filed from the sales workspace, each row carrying where it came
   from. Approving records the decision and grants that permission to the person
   who asked, in employee_permission_grants, on top of their role;
   roles.permissions_json is never written. The grant can be revoked from the
   same row, and the row keeps the record of the revoke.
   ========================================================================== */
(function () {
  'use strict';

  // The page can be opened pre-filtered: ?view=permissions&source=sales&status=open
  function param(name) {
    try { return new URLSearchParams(window.location.search).get(name) || ''; } catch (e) { return ''; }
  }
  var initialSource = param('source');
  var initialStatus = param('status');
  var state = {
    status: ['open', 'approved', 'rejected'].indexOf(initialStatus) !== -1 ? initialStatus : 'all',
    source: ['accounts', 'sales'].indexOf(initialSource) !== -1 ? initialSource : 'all',
    q: param('q'),
    page: 1,
    limit: 10,
    data: null,
    error: null,
    loading: false
  };

  function AW() { return window.AdminWorkspace; }
  function SH() { return window.AdminRequestsShell; }

  function liveTag(en) {
    return '<span class="adm-live-badge" title="' +
      (en ? 'This list is read from the database.' : 'هذه القائمة مقروءة من قاعدة البيانات.') + '">' +
      (en ? 'Live data' : 'بيانات حقيقية') + '</span>';
  }

  var STATUS_LABELS = {
    open: { ar: 'بانتظار المراجعة', en: 'Awaiting review', cls: 'status-pill-gold' },
    approved: { ar: 'معتمد', en: 'Approved', cls: 'status-pill-navy' },
    rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'status-pill-neutral' }
  };

  function statusPill(status, en) {
    var cfg = STATUS_LABELS[status] || { ar: status, en: status, cls: 'status-pill-neutral' };
    return '<span class="status-pill ' + cfg.cls + '">' + AW().esc(en ? cfg.en : cfg.ar) + '</span>';
  }

  function kpiCards(data, en) {
    var c = data.counts || {};
    var cards = [
      { val: c.open, ar: 'بانتظار المراجعة', en: 'Awaiting review' },
      { val: c.approved, ar: 'معتمدة', en: 'Approved' },
      { val: c.rejected, ar: 'مرفوضة', en: 'Rejected' },
      { val: c.total, ar: 'إجمالي الطلبات', en: 'All requests' }
    ];
    return '<div class="adm-usr-kpi-grid">' + cards.map(function (card) {
      return '<div class="adm-usr-kpi-card">' +
        '<div class="adm-usr-kpi-val">' + AW().formatNumber(card.val || 0) + '</div>' +
        '<div class="adm-usr-kpi-label">' + AW().esc(en ? card.en : card.ar) + '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  var SOURCE_LABELS = {
    accounts: { ar: 'الحسابات', en: 'Accounts' },
    sales: { ar: 'المبيعات', en: 'Sales' }
  };

  function sourceCell(row, en) {
    var cfg = SOURCE_LABELS[row.source] || { ar: row.source, en: row.source };
    return '<span class="status-pill status-pill-slate">' + AW().esc(en ? cfg.en : cfg.ar) + '</span>';
  }

  function permissionCell(row, en) {
    var label = en ? (row.permission_label_en || null) : (row.permission_label_ar || null);
    return '<bdi dir="ltr">' + AW().esc(row.permission_key) + '</bdi>' +
      (label ? '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW().esc(label) + '</div>' : '');
  }

  function rowActions(row, en) {
    if (row.status !== 'open') {
      if (row.status === 'approved' && row.grant_id) {
        return '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-perm-revoke="' + AW().esc(row.grant_id) + '" data-perm-ref="' + AW().esc(row.id) + '">' + AW().esc(en ? 'Revoke the grant' : 'سحب الصلاحية') + '</button>';
      }
      if (row.status === 'approved' && row.grant_revoked_at) {
        var who = row.grant_revoked_by_name || (en ? 'Not recorded' : 'غير مسجّل');
        return '<span class="status-pill status-pill-slate">' + AW().esc(en ? 'Grant revoked' : 'الصلاحية مسحوبة') + '</span>' +
          '<div style="font-size:0.72rem;color:var(--color-text-muted);"><bdi dir="ltr">' + AW().esc(row.grant_revoked_at) + '</bdi> • ' + AW().esc(who) + '</div>' +
          (row.grant_revoke_note ? '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW().esc(row.grant_revoke_note) + '</div>' : '');
      }
      return row.decided_by_name
        ? '<span style="font-size:0.72rem;color:var(--color-text-muted);">' + AW().esc(row.decided_by_name) + '</span>'
        : '<span style="font-size:0.72rem;color:var(--color-text-muted);">' + AW().esc(en ? 'Decision not recorded' : 'القرار غير مسجّل') + '</span>';
    }
    return '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' +
      '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-perm-approve="' + AW().esc(row.raw_id) + '" data-perm-ref="' + AW().esc(row.id) + '">' + AW().esc(en ? 'Approve' : 'اعتماد') + '</button>' +
      '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-perm-reject="' + AW().esc(row.raw_id) + '" data-perm-ref="' + AW().esc(row.id) + '">' + AW().esc(en ? 'Reject' : 'رفض') + '</button>' +
    '</div>';
  }

  function tableHtml(data, en) {
    var rows = data.rows || [];
    if (!rows.length) {
      return '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
        '<th>' + AW().esc(en ? 'Reference' : 'المرجع') + '</th>' +
        '<th>' + AW().esc(en ? 'Source' : 'المصدر') + '</th>' +
        '<th>' + AW().esc(en ? 'Requester' : 'مقدّم الطلب') + '</th>' +
        '<th>' + AW().esc(en ? 'Permission' : 'الصلاحية') + '</th>' +
        '<th>' + AW().esc(en ? 'Reason' : 'السبب') + '</th>' +
        '<th>' + AW().esc(en ? 'Status' : 'الحالة') + '</th>' +
        '<th>' + AW().esc(en ? 'Date' : 'التاريخ') + '</th>' +
        '<th>' + AW().esc(en ? 'Decision' : 'القرار') + '</th>' +
      '</tr></thead><tbody><tr><td colspan="8" style="text-align:center;color:var(--color-text-muted);">' +
        AW().esc(state.q || state.status !== 'all'
          ? (en ? 'No requests match this filter.' : 'لا توجد طلبات مطابقة للتصفية.')
          : (en ? 'No permission requests have been filed yet.' : 'مفيش طلبات صلاحيات متسجلة لسه.')) +
      '</td></tr></tbody></table></div>';
    }
    return '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
      '<th>' + AW().esc(en ? 'Reference' : 'المرجع') + '</th>' +
      '<th>' + AW().esc(en ? 'Source' : 'المصدر') + '</th>' +
      '<th>' + AW().esc(en ? 'Requester' : 'مقدّم الطلب') + '</th>' +
      '<th>' + AW().esc(en ? 'Permission' : 'الصلاحية') + '</th>' +
      '<th>' + AW().esc(en ? 'Reason' : 'السبب') + '</th>' +
      '<th>' + AW().esc(en ? 'Status' : 'الحالة') + '</th>' +
      '<th>' + AW().esc(en ? 'Date' : 'التاريخ') + '</th>' +
      '<th>' + AW().esc(en ? 'Decision' : 'القرار') + '</th>' +
    '</tr></thead><tbody>' + rows.map(function (r) {
      var who = r.requester_name || (en ? 'Not recorded' : 'غير مسجّل');
      var meta = [r.employee_code, en ? r.department_en : r.department_ar, r.requester_phone].filter(Boolean).join(' • ');
      var decision = r.status === 'open' ? '' :
        (r.decision_note ? '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW().esc(r.decision_note) + '</div>' : '');
      return '<tr>' +
        '<td><bdi dir="ltr">' + AW().esc(r.id) + '</bdi></td>' +
        '<td>' + sourceCell(r, en) + '</td>' +
        '<td><strong>' + AW().esc(who) + '</strong>' + (meta ? '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW().esc(meta) + '</div>' : '') + '</td>' +
        '<td>' + permissionCell(r, en) + '</td>' +
        '<td style="max-width:22rem;">' + AW().esc(r.reason) + '</td>' +
        '<td>' + statusPill(r.status, en) + decision + '</td>' +
        '<td><bdi dir="ltr">' + AW().esc(r.created_at) + '</bdi></td>' +
        '<td>' + rowActions(r, en) + '</td>' +
      '</tr>';
    }).join('') + '</tbody></table></div>';
  }

  function pagerHtml(data, en) {
    var shown = (data.rows || []).length;
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">' +
      '<span class="adm-usr-kpi-label">' + AW().esc(en
        ? 'Showing ' + AW().formatNumber(shown) + ' of ' + AW().formatNumber(data.total) + ' requests'
        : 'عرض ' + AW().formatNumber(shown) + ' من إجمالي ' + AW().formatNumber(data.total) + ' طلب') + '</span>' +
      '<div style="display:flex;align-items:center;gap:0.5rem;">' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="perm-prev"' + (data.page <= 1 ? ' disabled' : '') + '>' + AW().esc(en ? 'Previous' : 'السابق') + '</button>' +
        '<span class="adm-usr-kpi-label">' + AW().esc(en
          ? 'Page ' + AW().formatNumber(data.page) + ' of ' + AW().formatNumber(data.pages)
          : 'صفحة ' + AW().formatNumber(data.page) + ' من ' + AW().formatNumber(data.pages)) + '</span>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="perm-next"' + (data.page >= data.pages ? ' disabled' : '') + '>' + AW().esc(en ? 'Next' : 'التالي') + '</button>' +
      '</div>' +
    '</div>';
  }

  function load(then) {
    var en = AW().isEn();
    AW().apiFetch('/api/admin/permission-requests?status=' + encodeURIComponent(state.status) +
      '&source=' + encodeURIComponent(state.source) +
      '&q=' + encodeURIComponent(state.q) + '&page=' + state.page + '&limit=' + state.limit)
      .then(function (res) {
        state.data = (res && res.data) || null;
        state.error = null;
        state.loading = false;
        render();
        if (then) then();
      })
      .catch(function (err) {
        state.data = null;
        state.loading = false;
        state.error = (err && (err.error || err.message)) || (en ? 'The list could not be read.' : 'مقدرناش نقرأ القائمة.');
        render();
      });
  }

  function decide(rowId, decision, reference) {
    var en = AW().isEn();
    var noteLabel = decision === 'rejected'
      ? (en ? 'Why is it rejected? (required)' : 'سبب الرفض (مطلوب)')
      : (en ? 'Note on the decision (optional)' : 'ملاحظة على القرار (اختياري)');
    SH().openModal(
      (decision === 'rejected' ? (en ? 'Reject request ' : 'رفض الطلب ') : (en ? 'Approve request ' : 'اعتماد الطلب ')) + reference,
      '<div class="adm-crt-field" style="display:grid;gap:0.4rem;">' +
        '<label class="adm-usr-kpi-label" for="perm-note">' + AW().esc(noteLabel) + '</label>' +
        '<textarea id="perm-note" class="adm-usr-input" rows="4" style="resize:vertical;"></textarea>' +
        '<p class="adm-usr-kpi-label" id="perm-note-error" style="color:#b42318;" hidden></p>' +
      '</div>',
      '<button type="button" class="acc-btn acc-btn-secondary" id="perm-cancel">' + AW().esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
      '<button type="button" class="acc-btn acc-btn-primary" id="perm-confirm">' + AW().esc(decision === 'rejected' ? (en ? 'Reject' : 'رفض') : (en ? 'Approve' : 'اعتماد')) + '</button>',
      function (dlg) {
        var noteEl = dlg.querySelector('#perm-note');
        var errEl = dlg.querySelector('#perm-note-error');
        dlg.querySelector('#perm-cancel').addEventListener('click', SH().closeModal);
        dlg.querySelector('#perm-confirm').addEventListener('click', function () {
          var note = String(noteEl.value || '').trim();
          if (decision === 'rejected' && note.length < 3) {
            errEl.hidden = false;
            errEl.textContent = en ? 'A rejection needs a written reason.' : 'الرفض محتاج سبب مكتوب.';
            noteEl.focus();
            return;
          }
          AW().apiFetch('/api/admin/permission-requests/' + encodeURIComponent(rowId) + '/decide', {
            method: 'POST',
            body: JSON.stringify({ decision: decision, note: note })
          }).then(function (res) {
            SH().closeModal();
            var saved = (res && res.data) || {};
            SH().showToast((decision === 'rejected'
              ? (en ? 'Rejected ' : 'تم رفض ')
              : (en ? 'Approved ' : 'تم اعتماد ')) + (saved.id || reference));
            load();
          }).catch(function (err) {
            errEl.hidden = false;
            errEl.textContent = (err && (err.error || err.message)) || (en ? 'The decision was not recorded.' : 'القرار ما اتسجلش.');
          });
        });
      }
    );
  }

  function revokeGrant(grantId, reference) {
    var en = AW().isEn();
    SH().openModal(
      (en ? 'Revoke the granted permission from ' : 'سحب الصلاحية الممنوحة من ') + reference,
      '<div class="adm-crt-field" style="display:grid;gap:0.4rem;">' +
        '<label class="adm-usr-kpi-label" for="grant-note">' + AW().esc(en ? 'Why is it revoked? (optional)' : 'سبب السحب (اختياري)') + '</label>' +
        '<textarea id="grant-note" class="adm-usr-input" rows="3" style="resize:vertical;"></textarea>' +
        '<p class="adm-usr-kpi-label" id="grant-note-error" style="color:#b42318;" hidden></p>' +
      '</div>',
      '<button type="button" class="acc-btn acc-btn-secondary" id="grant-cancel">' + AW().esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
      '<button type="button" class="acc-btn acc-btn-primary" id="grant-confirm">' + AW().esc(en ? 'Revoke' : 'سحب') + '</button>',
      function (dlg) {
        var noteEl = dlg.querySelector('#grant-note');
        var errEl = dlg.querySelector('#grant-note-error');
        dlg.querySelector('#grant-cancel').addEventListener('click', SH().closeModal);
        dlg.querySelector('#grant-confirm').addEventListener('click', function () {
          AW().apiFetch('/api/admin/permission-grants/' + encodeURIComponent(grantId) + '/revoke', {
            method: 'POST',
            body: JSON.stringify({ note: String(noteEl.value || '').trim() })
          }).then(function () {
            SH().closeModal();
            SH().showToast(en ? 'The grant was revoked' : 'تم سحب الصلاحية');
            load();
          }).catch(function (err) {
            errEl.hidden = false;
            errEl.textContent = (err && (err.error || err.message)) || (en ? 'The revoke was not recorded.' : 'السحب ما اتسجلش.');
          });
        });
      }
    );
  }

  function bind(root, en) {
    var q = root.querySelector('#perm-q');
    if (q) {
      var timer = null;
      q.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.q = q.value.trim();
          state.page = 1;
          load(function () {
            var again = document.getElementById('perm-q');
            if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
          });
        }, 350);
      });
    }
    var src = root.querySelector('#perm-source');
    if (src) {
      src.addEventListener('change', function () {
        state.source = src.value;
        state.page = 1;
        load();
      });
    }
    var st = root.querySelector('#perm-status');
    if (st) {
      st.addEventListener('change', function () {
        state.status = st.value;
        state.page = 1;
        load();
      });
    }
    var prev = root.querySelector('#perm-prev');
    if (prev) prev.addEventListener('click', function () { if (state.page > 1) { state.page -= 1; load(); } });
    var next = root.querySelector('#perm-next');
    if (next) next.addEventListener('click', function () {
      if (state.data && state.page < state.data.pages) { state.page += 1; load(); }
    });
    root.querySelectorAll('[data-perm-approve]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        decide(btn.getAttribute('data-perm-approve'), 'approved', btn.getAttribute('data-perm-ref'));
      });
    });
    root.querySelectorAll('[data-perm-revoke]').forEach(function (btn) {
      btn.addEventListener('click', function () { revokeGrant(btn.getAttribute('data-perm-revoke'), btn.getAttribute('data-perm-ref')); });
    });
    root.querySelectorAll('[data-perm-reject]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        decide(btn.getAttribute('data-perm-reject'), 'rejected', btn.getAttribute('data-perm-ref'));
      });
    });
  }

  function render() {
    var root = document.getElementById('req-page-root');
    if (!root || !AW() || !SH()) return;
    var en = AW().isEn();
    var data = state.data || { rows: [], counts: {}, total: 0, page: 1, pages: 1 };

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW().esc(en ? 'Permission Requests' : 'طلبات الصلاحيات') + ' ' + liveTag(en) + '</h1>' +
        '<p class="acc-page-subtitle">' + AW().esc(en
          ? 'Requests employees filed from their own page or from the sales workspace. Approving records the decision and grants that permission to the person who asked, on top of their role; the grant can be revoked from the same row.'
          : 'طلبات قدّمها الموظفون من صفحتهم أو من مساحة المبيعات. الاعتماد بيسجّل القرار وبيمنح الصلاحية لنفس الموظف فوق صلاحيات دوره، وينفع تسحبها من نفس الصف.') + '</p></div>' +
      '</div>' +
      kpiCards(data, en) +
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div class="adm-crt-filter-grid">' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="perm-q">' + AW().esc(en ? 'Search' : 'بحث') + '</label>' +
            SH().renderSearchInput('perm-q', state.q, en ? 'Reference, permission, reason, requester...' : 'المرجع، الصلاحية، السبب، مقدّم الطلب...') + '</div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="perm-source">' + AW().esc(en ? 'Source' : 'المصدر') + '</label>' +
            '<select id="perm-source" class="adm-usr-select">' +
              '<option value="all"' + (state.source === 'all' ? ' selected' : '') + '>' + AW().esc(en ? 'All sources' : 'كل المصادر') + '</option>' +
              '<option value="accounts"' + (state.source === 'accounts' ? ' selected' : '') + '>' + AW().esc(en ? 'Accounts' : 'الحسابات') + '</option>' +
              '<option value="sales"' + (state.source === 'sales' ? ' selected' : '') + '>' + AW().esc(en ? 'Sales' : 'المبيعات') + '</option>' +
            '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="perm-status">' + AW().esc(en ? 'Status' : 'الحالة') + '</label>' +
            '<select id="perm-status" class="adm-usr-select">' +
              '<option value="all"' + (state.status === 'all' ? ' selected' : '') + '>' + AW().esc(en ? 'All statuses' : 'كل الحالات') + '</option>' +
              '<option value="open"' + (state.status === 'open' ? ' selected' : '') + '>' + AW().esc(en ? 'Awaiting review' : 'بانتظار المراجعة') + '</option>' +
              '<option value="approved"' + (state.status === 'approved' ? ' selected' : '') + '>' + AW().esc(en ? 'Approved' : 'معتمد') + '</option>' +
              '<option value="rejected"' + (state.status === 'rejected' ? ' selected' : '') + '>' + AW().esc(en ? 'Rejected' : 'مرفوض') + '</option>' +
            '</select></div>' +
        '</div>' +
      '</section>' +
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        (state.error
          ? '<p class="adm-usr-kpi-label" style="color:#b42318;">' + AW().esc(state.error) + '</p>'
          : tableHtml(data, en)) +
        (state.error ? '' : pagerHtml(data, en)) +
      '</section>';

    bind(root, en);

    // The first paint has no rows yet; read them now.
    if (!state.data && !state.error && !state.loading) {
      state.loading = true;
      load();
    }
  }

  var SHref = window.AdminRequestsShell;
  if (SHref && SHref.register) SHref.register('permissions', render);
})();
