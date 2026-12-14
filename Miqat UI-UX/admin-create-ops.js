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

      /* Pending account approvals: the pending accounts already in the users
         table, and the two decisions Sabry specified. No new table: it is the
         existing pending list, and only the super admin may decide. */
      '<section class="sls-card" style="display:grid;gap:0.75rem;" id="ops-approvals-host">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Pending Account Approvals' : 'طابور الاعتمادات والمراجعة') + '</h2>' +
        '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the pending accounts…' : 'جارٍ قراءة الحسابات المعلقة…') + '</p>' +
      '</section>' +

      /* Live sessions. The sessions table records the token, the user, the device
         the request came from, the address, the last activity and the expiry, so
         this block is read from the database. Ending one session ends exactly that
         row: the same account stays signed in on its other devices. */
      '<section class="sls-card" style="display:grid;gap:0.75rem;" id="ops-sessions-host">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Devices, Active Sessions & Remote Logout' : 'الأجهزة والجلسات النشطة وإنهاء الجلسات عن بُعد') + '</h2>' +
        '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the live sessions…' : 'جارٍ قراءة الجلسات النشطة…') + '</p>' +
      '</section>';

    mountApprovalsQueue(root, AW, SH, en);
    mountSessionsCard(root, AW, SH, en);
    mountInvitesCard(root, AW, SH, en);

    document.getElementById('ops-back').addEventListener('click', function () { SH.navigate('dashboard'); });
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
        var rMap = { admin: 'wizard_admin', super_admin: 'wizard_admin', accounts_employee: 'wizard_accounts', sales_employee: 'wizard_sales', company: 'wizard_company' };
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

  // --- live sessions ---------------------------------------------------------
  // Read from the sessions table. The route hands out an opaque id per session and
  // never the token, and the revoke route deletes exactly one row.
  var liveSessions = { loaded: false, loading: false, items: null };

  function loadSessions(then) {
    var AW = window.AdminWorkspace;
    if (!AW || !AW.apiFetch) return;
    liveSessions.loading = true;
    AW.apiFetch('/api/admin/sessions', { method: 'GET' }).then(function (r) {
      liveSessions.items = (r && r.success && Array.isArray(r.sessions)) ? r.sessions : [];
    }).catch(function () { liveSessions.items = null; }).then(function () {
      liveSessions.loaded = true;
      liveSessions.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function sessionsCardHtml(AW, SH, en) {
    var head = '<h2 class="sls-card-title">' + AW.esc(en ? 'Devices, Active Sessions & Remote Logout' : 'الأجهزة والجلسات النشطة وإنهاء الجلسات عن بُعد') + '</h2>' +
      '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
        ? 'Ending a session signs that one device out and leaves the same account signed in on its other devices. No geolocation service is connected in this build, so the table shows the address the session came from and no city.'
        : 'إنهاء الجلسة يُخرج ذلك الجهاز وحده ويُبقي الحساب نفسه داخلاً على أجهزته الأخرى. لا يوجد مزوّد تحديد موقع مربوط في هذا الإصدار، فالجلسة تُظهر العنوان الذي جاءت منه ولا تُظهر مدينة.') + '</p>';
    if (!liveSessions.loaded) {
      return head + '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the live sessions…' : 'جارٍ قراءة الجلسات النشطة…') + '</p>';
    }
    if (liveSessions.items === null) {
      return head + '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'The sessions could not be read from the database.' : 'تعذّرت قراءة الجلسات من قاعدة البيانات.') + '</p>';
    }
    if (!liveSessions.items.length) {
      return head + '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No live session in the database.' : 'لا توجد جلسة نشطة في قاعدة البيانات.') + '</p>';
    }
    return head +
      '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
        '<th>' + AW.esc(en ? 'User' : 'المستخدم') + '</th>' +
        '<th>' + AW.esc(en ? 'Device' : 'الجهاز') + '</th>' +
        '<th>' + AW.esc(en ? 'Address' : 'العنوان') + '</th>' +
        '<th>' + AW.esc(en ? 'Last activity' : 'آخر نشاط') + '</th>' +
        '<th>' + AW.esc(en ? 'Expires' : 'تنتهي') + '</th>' +
        '<th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th>' +
      '</tr></thead><tbody>' + (function () {
      // No button the server would refuse: a regular administrator sees the rows
      // and a line saying whose decision ending a session is, and no control.
      var viewer = null;
      try { viewer = AW.getUser ? AW.getUser() : null; } catch (e) { viewer = null; }
      var isSuper = Boolean(viewer && viewer.role === 'super_admin');
      return liveSessions.items.map(function (s2) {
        var who = en ? (s2.name_en || s2.name) : s2.name;
        return '<tr><td><strong>' + AW.esc(who) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(s2.phone || '') + '</div></td>' +
          '<td>' + AW.esc(s2.device || (en ? 'unknown device' : 'جهاز غير معروف')) + '</td>' +
          '<td>' + AW.esc(s2.ip || (en ? 'unknown address' : 'عنوان غير معروف')) + '</td>' +
          '<td>' + AW.esc(s2.last_seen_at ? AW.formatDateTime(s2.last_seen_at) : '—') + '</td>' +
          '<td>' + AW.esc(s2.expires_at ? AW.formatDateTime(new Date(Number(s2.expires_at) * 1000).toISOString()) : '—') + '</td>' +
          '<td>' + (isSuper
            ? '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="sessions.revoke" data-ses-end="' + AW.esc(s2.id) + '">' + AW.esc(en ? 'End this session' : 'إنهاء هذه الجلسة') + '</button>' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="sessions.revoke" data-ses-end-all="' + AW.esc(s2.user_id) + '" data-ses-who="' + AW.esc(who) + '">' + AW.esc(en ? 'Sign out everywhere' : 'الخروج من كل الأجهزة') + '</button>' +
              '</div>'
            : '<span style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Only the Super Admin ends sessions' : 'إنهاء الجلسات من صلاحية مدير النظام الأعلى') + '</span>') + '</td></tr>';
      }).join('');
      })() + '</tbody></table></div>';
  }

  function mountSessionsCard(root, AW, SH, en) {
    var host = document.getElementById('ops-sessions-host');
    if (!host) return;
    host.innerHTML = sessionsCardHtml(AW, SH, en);
    if (!liveSessions.loaded && !liveSessions.loading) {
      loadSessions(function () {
        if (document.getElementById('ops-sessions-host') === host) mountSessionsCard(root, AW, SH, en);
      });
      return;
    }
    // Ending every session of a person is the most destructive control here, so it
    // asks first, and the question names the account it will sign out.
    host.querySelectorAll('[data-ses-end-all]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var userId = btn.getAttribute('data-ses-end-all');
        var who = btn.getAttribute('data-ses-who') || userId;
        SH.openModal(
          (en ? 'Sign out everywhere: ' : 'الخروج من كل الأجهزة: ') + who,
          '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
            ? 'This ends every live session of ' + who + ', on every device. They will have to sign in again everywhere. Nothing else about the account changes.'
            : 'سيُنهي هذا كل جلسة نشطة لـ' + who + ' على كل الأجهزة، وسيلزمه تسجيل الدخول من جديد في كل مكان. ولا يتغير أي شيء آخر في الحساب.') + '</p>',
          '<button type="button" class="acc-btn acc-btn-secondary" id="ses-all-cancel">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-primary" id="ses-all-confirm">' + AW.esc(en ? 'Sign out everywhere' : 'الخروج من كل الأجهزة') + '</button>',
          function (dlg) {
            dlg.querySelector('#ses-all-cancel').addEventListener('click', SH.closeModal);
            dlg.querySelector('#ses-all-confirm').addEventListener('click', function () {
              AW.apiFetch('/api/admin/sessions/revoke-all', { method: 'POST', body: JSON.stringify({ user_id: userId }) })
                .then(function (res) {
                  SH.closeModal();
                  var ended = (res && res.revoked && res.revoked.ended) || 0;
                  AW.showToast(en ? ('Ended ' + ended + ' session(s) for ' + who + '.') : ('أُنهيت ' + ended + ' جلسة لـ' + who + '.'));
                  liveSessions.loaded = false;
                  mountSessionsCard(root, AW, SH, en);
                })
                .catch(function (err) {
                  AW.showToast((en ? 'Not ended: ' : 'لم تُنهَ الجلسات: ') + ((err && err.message) || '—'));
                });
            });
          }
        );
      });
    });

    host.querySelectorAll('[data-ses-end]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        AW.apiFetch('/api/admin/sessions/' + encodeURIComponent(btn.getAttribute('data-ses-end')) + '/revoke', { method: 'POST', body: JSON.stringify({}) })
          .then(function () {
            AW.showToast(en ? 'That session ended. The same account stays signed in elsewhere.' : 'أُنهيت تلك الجلسة، ويبقى الحساب نفسه داخلاً في مكان آخر.');
            liveSessions.loaded = false;
            mountSessionsCard(root, AW, SH, en);
          })
          .catch(function (err) {
            btn.disabled = false;
            AW.showToast((en ? 'Not ended: ' : 'لم تُنهَ الجلسة: ') + ((err && err.message) || '—'));
          });
      });
    });
  }

  // --- pending account approvals ---------------------------------------------
  // Sabry's rule: only the super admin approves or rejects a new account, and the
  // list is the pending accounts already in the database. The server enforces the
  // restriction; this card only draws what the route returned.
  var liveApprovals = { loaded: false, loading: false, items: null };

  function loadApprovals(then) {
    var AW = window.AdminWorkspace;
    if (!AW || !AW.apiFetch) return;
    liveApprovals.loading = true;
    AW.apiFetch('/api/admin/account-approvals', { method: 'GET' }).then(function (r) {
      liveApprovals.items = (r && r.success && Array.isArray(r.accounts)) ? r.accounts : [];
    }).catch(function () { liveApprovals.items = null; }).then(function () {
      liveApprovals.loaded = true;
      liveApprovals.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function approvalsQueueHtml(AW, SH, en) {
    var head = '<h2 class="sls-card-title">' + AW.esc(en ? 'Pending Account Approvals' : 'طابور الاعتمادات والمراجعة') + '</h2>' +
      '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
        ? 'Approving makes the account active and rejecting records the decision and keeps the row. No mail or messaging provider is connected in this build, so approving sends the person nothing: the account simply stops being pending.'
        : 'الاعتماد يجعل الحساب نشطاً، والرفض يسجّل القرار ويُبقي الصف. لا يوجد مزوّد بريد أو رسائل مربوط في هذا الإصدار، فالاعتماد لا يرسل للشخص أي رسالة: الحساب يتوقف عن كونه معلّقاً فقط.') + '</p>';
    if (!liveApprovals.loaded) {
      return head + '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the pending accounts…' : 'جارٍ قراءة الحسابات المعلقة…') + '</p>';
    }
    if (liveApprovals.items === null) {
      return head + '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'The pending accounts could not be read from the database.' : 'تعذّرت قراءة الحسابات المعلقة من قاعدة البيانات.') + '</p>';
    }
    if (!liveApprovals.items.length) {
      return head + '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No account is pending in the database.' : 'لا يوجد حساب معلّق في قاعدة البيانات.') + '</p>';
    }
    return head +
      '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
        '<th>' + AW.esc(en ? 'Name' : 'الاسم') + '</th>' +
        '<th>' + AW.esc(en ? 'Phone' : 'الهاتف') + '</th>' +
        '<th>' + AW.esc(en ? 'Role requested' : 'الدور المطلوب') + '</th>' +
        '<th>' + AW.esc(en ? 'Requested on' : 'تاريخ الطلب') + '</th>' +
        '<th>' + AW.esc(en ? 'Decision' : 'القرار') + '</th>' +
      '</tr></thead><tbody>' + (function () {
      // The route is the Super Admin's alone, so a regular administrator sees the
      // queue and a line saying whose decision it is, and no button it would refuse.
      var viewer = null;
      try { viewer = AW.getUser ? AW.getUser() : null; } catch (e) { viewer = null; }
      var isSuper = Boolean(viewer && viewer.role === 'super_admin');
      return liveApprovals.items.map(function (a) {
        var role = en ? (a.role_title_en || a.role) : (a.role_title_ar || a.role);
        return '<tr><td><strong>' + AW.esc(en ? (a.name_en || a.name) : a.name) + '</strong></td>' +
          '<td>' + AW.esc(a.phone || '—') + '</td>' +
          '<td>' + AW.esc(role) + '</td>' +
          '<td>' + AW.esc(a.created_at ? AW.formatDateTime(a.created_at) : '—') + '</td>' +
          '<td>' + (isSuper
            ? '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;">' +
                '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="accounts.approve" data-acc-decide="approve" data-acc-id="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Approve' : 'اعتماد') + '</button>' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="accounts.approve" data-acc-decide="reject" data-acc-id="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Reject' : 'رفض') + '</button>' +
              '</div>'
            : '<span style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Only the Super Admin decides an account' : 'قرار الحساب من صلاحية مدير النظام الأعلى') + '</span>') + '</td></tr>';
      }).join('');
      })() + '</tbody></table></div>';
  }

  function mountApprovalsQueue(root, AW, SH, en) {
    var host = document.getElementById('ops-approvals-host');
    if (!host) return;
    host.innerHTML = approvalsQueueHtml(AW, SH, en);
    if (!liveApprovals.loaded && !liveApprovals.loading) {
      loadApprovals(function () {
        if (document.getElementById('ops-approvals-host') === host) mountApprovalsQueue(root, AW, SH, en);
      });
      return;
    }
    host.querySelectorAll('[data-acc-decide]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var decision = btn.getAttribute('data-acc-decide');
        var id = btn.getAttribute('data-acc-id');
        btn.disabled = true;
        AW.apiFetch('/api/admin/account-approvals/' + encodeURIComponent(id) + '/' + decision, { method: 'POST', body: JSON.stringify({}) })
          .then(function () {
            AW.showToast(decision === 'approve'
              ? (en ? 'Account approved. No message was sent.' : 'اعتُمد الحساب، ولم تُرسل أي رسالة.')
              : (en ? 'Account rejected and the decision recorded.' : 'رُفض الحساب وسُجّل القرار.'));
            liveApprovals.loaded = false;
            mountApprovalsQueue(root, AW, SH, en);
          })
          .catch(function (err) {
            btn.disabled = false;
            AW.showToast((en ? 'Not recorded: ' : 'لم يُسجَّل القرار: ') + ((err && err.message) || '—'));
          });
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
            '<td>' + (open ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="invitations.revoke" data-inv-revoke="' + AW.esc(v.id) + '">' + AW.esc(en ? 'Revoke' : 'سحب') + '</button>' : '—') + '</td>' +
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
