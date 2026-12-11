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

      /* Invitations & Activation Links */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Activation Invitations (Email & WhatsApp)' : 'دعوات التفعيل والروابط المؤقتة (بريد وواتساب)') + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Account' : 'الحساب') + '</th>' +
          '<th>' + AW.esc(en ? 'Channel' : 'القناة') + '</th>' +
          '<th>' + AW.esc(en ? 'Expires' : 'ينتهي في') + '</th>' +
          '<th>' + AW.esc(en ? 'Verification & MFA' : 'التحقق و MFA') + '</th>' +
          '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
          '<th>' + AW.esc(en ? 'Actions' : 'إجراءات') + '</th>' +
        '</tr></thead><tbody>' +
          st.invitations.map(function (inv) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? inv.name_en : inv.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(inv.id) + '</div></td>' +
              '<td>' + AW.esc(D.translateEnum(inv.channel, en)) + '</td>' +
              '<td>' + AW.esc(AW.formatDate(inv.expires_at)) + '</td>' +
              '<td>' + AW.esc((inv.contact_verified ? (en ? 'Verified' : 'موثق') : (en ? 'Unverified' : 'غير موثق')) + ' • ' + (inv.mfa_required ? (en ? 'Mandatory MFA' : 'MFA إلزامية') : (en ? 'Optional MFA' : 'MFA اختيارية'))) + '</td>' +
              '<td>' + SH.statusPill(inv.status, en) + '</td>' +
              '<td><div style="display:flex;gap:0.4rem;flex-wrap:wrap;">' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-inv-copy="' + AW.esc(inv.id) + '">' + AW.esc(en ? 'Copy Link' : 'نسخ الرابط') + '</button>' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-inv-act="' + AW.esc(inv.id) + '" data-act="resend">' + AW.esc(en ? 'Resend' : 'إعادة إرسال') + '</button>' +
                (inv.status !== 'activated' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-inv-act="' + AW.esc(inv.id) + '" data-act="activate">' + AW.esc(en ? 'Simulate Activate' : 'محاكاة التفعيل') + '</button>' : '') +
              '</div></td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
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
    root.querySelectorAll('[data-inv-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        SH.showToast(en ? 'Activation link copied (simulated)' : 'تم نسخ رابط التفعيل المؤقت (محاكاة)');
      });
    });
    root.querySelectorAll('[data-inv-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.updateInvitation(b.getAttribute('data-inv-act'), b.getAttribute('data-act'));
        SH.showToast(en ? 'Invitation updated (simulated)' : 'تم تحديث حالة الدعوة (محاكاة)');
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
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Saved Account Drafts (' + st.drafts.length + ')' : 'المسودات المحفوظة (' + AW.formatNumber(st.drafts.length) + ')') + '</h2>' +
        (st.drafts.length === 0
          ? '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No saved drafts.' : 'لا توجد مسودات محفوظة حالياً.') + '</div>'
          : '<div class="adm-usr-2col">' +
              st.drafts.map(function (d) {
                return '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? d.title_en : d.title_ar) + '</strong>' + SH.statusPill('draft', en) + '</div>' +
                  '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(SH.typeLabel(d.type, en) + ' • ' + AW.formatDate(d.updated_at)) + '</div>' +
                  '<div style="display:flex;gap:0.4rem;">' +
                    '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-drf-res="' + AW.esc(d.id) + '" data-drf-t="' + AW.esc(d.type) + '">' + AW.esc(en ? 'Resume Draft' : 'استكمال المسودة') + '</button>' +
                    '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-drf-del="' + AW.esc(d.id) + '">' + AW.esc(en ? 'Delete' : 'حذف') + '</button>' +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>') +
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

  window.AdminCreateShell.register('ops', renderOps);
  window.AdminCreateShell.register('audit', renderAudit);
})();
