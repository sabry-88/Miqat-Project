/* ==========================================================================
   Miqat Admin Workspace — Page 8: Approvals, Invitations, Security & Audit
   ========================================================================== */
(function () {
  'use strict';

  var auditQ = '';
  var auditType = 'all';

  function renderOps() {
    var root = document.getElementById('crt-page-root');
    var AW = window.AdminWorkspace, D = window.AdminCreateData, SH = window.AdminCreateShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Approvals, Invitations & Security Governance' : 'الاعتمادات والدعوات وحوكمة الأمان') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Manage pending account approvals, expiring Email/WhatsApp activation links, MFA policies, and remote session logout.' : 'إدارة طلبات الاعتماد، روابط التفعيل المؤقتة عبر البريد والواتساب، سياسات المصادقة الثنائية، وإنهاء الجلسات عن بُعد.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="ops-back">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</button></div>' +
      '</div>' +

      /* Approval Queue */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Pending Account Approvals (' + st.approvals.length + ')' : 'طابور الاعتمادات والمراجعة (' + AW.formatNumber(st.approvals.length) + ')') + '</h2>' +
        '<div class="adm-usr-2col">' +
          st.approvals.map(function (a) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;"><strong>' + AW.esc(en ? a.name_en : a.name_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(SH.typeLabel(a.type, en) + ' • ' + AW.formatDate(a.created_at) + ' • ' + (en ? a.requested_by_en : a.requested_by_ar)) + '</div>' +
              '<div style="font-size:0.8rem;">' + AW.esc(en ? a.reason_en : a.reason_ar) + '</div>' +
              (a.status !== 'approved' && a.status !== 'rejected'
                ? '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;padding-top:0.25rem;">' +
                    '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-apr-ok="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Super Admin Approve' : 'اعتماد المشرف العام') + '</button>' +
                    '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-apr-rej="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Reject' : 'رفض') + '</button>' +
                  '</div>'
                : '') +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>' +

      /* Active Sessions & Remote Logout */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Devices, Active Sessions & Remote Logout' : 'الأجهزة والجلسات النشطة وإنهاء الجلسات عن بُعد') + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'User' : 'المستخدم') + '</th>' +
          '<th>' + AW.esc(en ? 'Device & IP' : 'الجهاز و IP') + '</th>' +
          '<th>' + AW.esc(en ? 'Last Seen' : 'آخر نشاط') + '</th>' +
          '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
          '<th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th>' +
        '</tr></thead><tbody>' +
          st.sessions.map(function (s) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? s.user_en : s.user_ar) + '</strong></td>' +
              '<td>' + AW.esc(s.device + ' • ' + s.ip) + '</td>' +
              '<td>' + AW.esc(s.last_seen) + '</td>' +
              '<td>' + SH.statusPill(s.status, en) + '</td>' +
              '<td>' + (s.status === 'active' ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ses-rev="' + AW.esc(s.id) + '">' + AW.esc(en ? 'Remote Logout' : 'خروج عن بُعد') + '</button>' : '-') + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    mountInvitesCard(root, AW, SH, en);

    document.getElementById('ops-back').addEventListener('click', function () { SH.navigate('dashboard'); });
    root.querySelectorAll('[data-apr-ok]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.updateApproval(b.getAttribute('data-apr-ok'), 'approved');
        SH.showToast(en ? 'Account approved & activated in Page 5' : 'تم اعتماد الحساب وتفعيله في صفحة ٥');
        renderOps();
      });
    });
    root.querySelectorAll('[data-apr-rej]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.updateApproval(b.getAttribute('data-apr-rej'), 'rejected');
        SH.showToast(en ? 'Request rejected' : 'تم رفض الطلب وتسجيله في التدقيق');
        renderOps();
      });
    });
    root.querySelectorAll('[data-ses-rev]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.revokeSession(b.getAttribute('data-ses-rev'));
        SH.showToast(en ? 'Session terminated remotely' : 'تم إنهاء الجلسة عن بُعد');
        renderOps();
      });
    });
  }

  function renderAudit() {
    var root = document.getElementById('crt-page-root');
    var AW = window.AdminWorkspace, D = window.AdminCreateData, SH = window.AdminCreateShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    var logs = st.audit.filter(function (a) {
      if (auditType !== 'all' && a.type !== auditType) return false;
      if (auditQ.trim()) {
        var q = auditQ.trim().toLowerCase();
        var hay = (a.account_ar + ' ' + a.account_en + ' ' + a.action_ar + ' ' + a.action_en + ' ' + a.actor_ar).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Saved Drafts & Creation Audit Trail' : 'المسودات المحفوظة وسجل تدقيق الإنشاء') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Resume incomplete drafts and inspect immutable creation, permission, and security audit events.' : 'استكمال المسودات غير المكتملة ومراجعة سجل التدقيق الشامل لعمليات الإنشاء والصلاحيات والأمان.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="aud-back">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</button></div>' +
      '</div>' +

      /* Saved Drafts */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Saved Account Drafts' : 'المسودات المحفوظة') + '</h2>' +
        '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en
          ? 'No drafts table exists yet, so nothing is listed here.'
          : 'مفيش جدول بيحفظ المسودات لسه، فمفيش حاجة معروضة هنا.') + '</div>' +
      '</section>' +

      /* Audit Trail */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Creation & Security Audit Log (' + logs.length + ')' : 'سجل تدقيق الإنشاء والأمان (' + AW.formatNumber(logs.length) + ')') + '</h2>' +
          '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">' +
            '<div style="min-width:220px;">' + SH.renderSearchInput('aud-q', auditQ, en ? 'Search audit...' : 'بحث في السجل...') + '</div>' +
            '<select id="aud-type" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Types' : 'كل الأنواع') + '</option><option value="admin"' + (auditType === 'admin' ? ' selected' : '') + '>' + AW.esc(en ? 'Admin' : 'إداري') + '</option><option value="accounts_employee"' + (auditType === 'accounts_employee' ? ' selected' : '') + '>' + AW.esc(en ? 'Accounts' : 'حسابات') + '</option><option value="sales_employee"' + (auditType === 'sales_employee' ? ' selected' : '') + '>' + AW.esc(en ? 'Sales' : 'مبيعات') + '</option><option value="company"' + (auditType === 'company' ? ' selected' : '') + '>' + AW.esc(en ? 'Company' : 'شركة') + '</option></select>' +
          '</div>' +
        '</div>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Timestamp' : 'الوقت') + '</th>' +
          '<th>' + AW.esc(en ? 'Actor' : 'المنفذ') + '</th>' +
          '<th>' + AW.esc(en ? 'Account' : 'الحساب') + '</th>' +
          '<th>' + AW.esc(en ? 'Action' : 'الإجراء') + '</th>' +
          '<th>' + AW.esc(en ? 'Change' : 'التغيير') + '</th>' +
          '<th>' + AW.esc(en ? 'Reason' : 'السبب') + '</th>' +
        '</tr></thead><tbody>' +
          logs.map(function (l) {
            return '<tr>' +
              '<td>' + AW.esc(AW.formatDateTime(l.ts)) + '</td>' +
              '<td>' + AW.esc(en ? l.actor_en : l.actor_ar) + '</td>' +
              '<td><strong>' + AW.esc(en ? l.account_en : l.account_ar) + '</strong></td>' +
              '<td>' + AW.esc(en ? l.action_en : l.action_ar) + '</td>' +
              '<td>' + AW.esc(D.translateEnum(l.prev_val, en) + ' → ' + D.translateEnum(l.new_val, en)) + '</td>' +
              '<td>' + AW.esc(en ? l.reason_en : l.reason_ar) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    document.getElementById('aud-back').addEventListener('click', function () { SH.navigate('dashboard'); });
    document.getElementById('aud-q').addEventListener('input', function (e) { auditQ = e.target.value; renderAudit(); });
    document.getElementById('aud-type').addEventListener('change', function (e) { auditType = e.target.value; renderAudit(); });

    root.querySelectorAll('[data-drf-res]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-drf-t');
        var rMap = { admin: 'wizard_admin', accounts_employee: 'wizard_accounts', sales_employee: 'wizard_sales', company: 'wizard_company' };
        SH.navigate(rMap[t] || 'wizard_sales', { draftId: b.getAttribute('data-drf-res') });
      });
    });
    root.querySelectorAll('[data-drf-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.deleteDraft(b.getAttribute('data-drf-del'));
        SH.showToast(en ? 'Draft deleted' : 'تم حذف المسودة');
        renderAudit();
      });
    });
  }

  // --- invitations -----------------------------------------------------------
  // This card records an invitation row. Nothing in this build sends mail or a
  // message, so a recorded invitation stays 'pending' and the card says it was
  // not sent: a pill that claims delivery next to a button that only inserts a
  // row would be the same lie as a KPI with an invented number.
  var liveInvites = { loaded: false, loading: false, items: null, roles: null };

  function loadInvites(then) {
    var AW = window.AdminWorkspace;
    if (!AW || !AW.apiFetch) return;
    liveInvites.loading = true;
    Promise.all([
      AW.apiFetch('/api/admin/invitations', { method: 'GET' }).then(function (r) {
        liveInvites.items = (r && r.success && Array.isArray(r.invitations)) ? r.invitations : [];
      }).catch(function () { liveInvites.items = null; }),
      AW.apiFetch('/api/admin/roles', { method: 'GET' }).then(function (r) {
        liveInvites.roles = (r && r.success && Array.isArray(r.roles)) ? r.roles : [];
      }).catch(function () { liveInvites.roles = null; })
    ]).then(function () {
      liveInvites.loaded = true;
      liveInvites.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function defaultExpiry() {
    var d = new Date(Date.now() + 7 * 86400000);
    return d.toISOString().slice(0, 10);
  }

  function invitesCardHtml(AW, SH, en) {
    if (!liveInvites.loaded) {
      return '<section class="sls-card"><p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the invitations…' : 'جارٍ قراءة الدعوات…') + '</p></section>';
    }
    var roleOptions = (liveInvites.roles || []).map(function (r) {
      return '<option value="' + AW.esc(r.id) + '">' + AW.esc(en ? (r.title_en || r.id) : (r.title_ar || r.id)) + '</option>';
    }).join('');
    var listHtml;
    if (liveInvites.items === null) {
      listHtml = '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'The invitations could not be read from the database.' : 'تعذّرت قراءة الدعوات من قاعدة البيانات.') + '</p>';
    } else if (!liveInvites.items.length) {
      listHtml = '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No invitation has been recorded yet.' : 'لم تُسجَّل أي دعوة بعد.') + '</p>';
    } else {
      listHtml = '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
        '<th>' + AW.esc(en ? 'Reference' : 'المرجع') + '</th>' +
        '<th>' + AW.esc(en ? 'Phone' : 'الهاتف') + '</th>' +
        '<th>' + AW.esc(en ? 'Role' : 'الدور') + '</th>' +
        '<th>' + AW.esc(en ? 'State' : 'الحالة') + '</th>' +
        '<th>' + AW.esc(en ? 'Expires' : 'تنتهي') + '</th>' +
        '<th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th>' +
        '</tr></thead><tbody>' + liveInvites.items.map(function (v) {
          var open = v.status === 'pending' || v.status === 'sent';
          return '<tr><td>' + AW.esc(v.reference) + '</td>' +
            '<td>' + AW.esc(v.phone) + '</td>' +
            '<td>' + AW.esc(v.role) + '</td>' +
            '<td>' + SH.statusPill(v.status, en) + (v.status === 'pending'
              ? ' <span style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(en ? 'recorded, not sent' : 'مسجّلة، لم تُرسل') + '</span>'
              : '') + '</td>' +
            '<td>' + AW.esc(AW.formatDate(v.expires_at)) + '</td>' +
            '<td>' + (open ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-inv-revoke="' + AW.esc(v.id) + '">' + AW.esc(en ? 'Revoke' : 'سحب') + '</button>' : '—') + '</td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>';
    }
    return '<section class="sls-card" style="display:grid;gap:0.7rem;">' +
      '<h2 class="sls-card-title">' + AW.esc(en ? 'Invitations recorded in the database' : 'الدعوات المسجّلة في قاعدة البيانات') + '</h2>' +
      '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
        ? 'No mail or messaging provider is connected in this build, so a recorded invitation stays pending and no message is sent. Nothing here claims a delivery.'
        : 'لا يوجد مزوّد بريد أو رسائل مربوط في هذا الإصدار، فالدعوة المسجّلة تبقى قيد الانتظار ولا تُرسل أي رسالة. لا شيء هنا يدّعي تسليماً.') + '</p>' +
      '<div class="adm-crt-filter-grid">' +
        '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="inv-phone">' + AW.esc(en ? 'Phone' : 'الهاتف') + '</label>' +
          '<input type="tel" id="inv-phone" class="adm-usr-input" placeholder="01xxxxxxxxx"></div>' +
        '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="inv-role">' + AW.esc(en ? 'Role' : 'الدور') + '</label>' +
          '<select id="inv-role" class="adm-usr-select">' + roleOptions + '</select></div>' +
        '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="inv-expiry">' + AW.esc(en ? 'Expires on' : 'تنتهي في') + '</label>' +
          '<input type="date" id="inv-expiry" class="adm-usr-input" value="' + AW.esc(defaultExpiry()) + '"></div>' +
      '</div>' +
      '<div><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="inv-create">' + AW.esc(en ? 'Record the invitation' : 'تسجيل الدعوة') + '</button></div>' +
      listHtml +
    '</section>';
  }

  function mountInvitesCard(root, AW, SH, en) {
    var host = document.createElement('div');
    host.id = 'adm-invites-host';
    host.innerHTML = invitesCardHtml(AW, SH, en);
    root.appendChild(host);
    if (!liveInvites.loaded && !liveInvites.loading) {
      loadInvites(function () { if (document.getElementById('crt-page-root') === root) redrawInvites(root, AW, SH, en); });
      return;
    }
    var createBtn = document.getElementById('inv-create');
    if (createBtn) {
      createBtn.addEventListener('click', function () {
        var phoneEl = document.getElementById('inv-phone');
        var roleEl = document.getElementById('inv-role');
        var expEl = document.getElementById('inv-expiry');
        var phone = phoneEl ? phoneEl.value : '';
        var role = roleEl ? roleEl.value : '';
        var expiry = expEl ? expEl.value : '';
        createBtn.disabled = true;
        AW.apiFetch('/api/admin/invitations', { method: 'POST', body: JSON.stringify({
          phone: phone.trim(), role: role, expires_at: new Date(expiry + 'T23:59:59').toISOString()
        }) }).then(function () {
          AW.showToast(en ? 'Invitation recorded as pending. No message was sent.' : 'سُجّلت الدعوة قيد الانتظار، ولم تُرسل أي رسالة.');
          liveInvites.loaded = false;
          redrawInvites(root, AW, SH, en);
        }).catch(function (err) {
          createBtn.disabled = false;
          AW.showToast((en ? 'Not recorded: ' : 'لم تُسجَّل الدعوة: ') + ((err && err.message) || '—'));
        });
      });
    }
    host.querySelectorAll('[data-inv-revoke]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        AW.apiFetch('/api/admin/invitations/' + encodeURIComponent(btn.getAttribute('data-inv-revoke')) + '/revoke', { method: 'POST', body: JSON.stringify({}) })
          .then(function () {
            AW.showToast(en ? 'Invitation revoked.' : 'سُحبت الدعوة.');
            liveInvites.loaded = false;
            redrawInvites(root, AW, SH, en);
          })
          .catch(function (err) {
            btn.disabled = false;
            AW.showToast((en ? 'Not revoked: ' : 'لم تُسحب الدعوة: ') + ((err && err.message) || '—'));
          });
      });
    });
  }

  function redrawInvites(root, AW, SH, en) {
    var old = document.getElementById('adm-invites-host');
    if (old) old.remove();
    mountInvitesCard(root, AW, SH, en);
  }

  window.AdminCreateShell.register('ops', renderOps);
  window.AdminCreateShell.register('audit', renderAudit);
})();
