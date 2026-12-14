/* ==========================================================================
   Miqat Admin Workspace — Page 5: Roles, Security, Audit, Requests, Reports & Import
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-usr-route') || '';

  // What a refused write in this module says. The server's code is the truth.
  function userFailureText(code, en) {
    var AR = {
      NO_API: 'تعذّر الوصول إلى الخادم.',
      REQUEST_FAILED: 'رفض الخادم الطلب.',
      NOT_FOUND: 'لا يوجد سجل بهذا الرقم.',
      TASK_NOT_FOUND: 'لا توجد مهمة بهذا الرقم.',
      DECISION_NOT_SUPPORTED: 'هذا القرار غير مدعوم.',
      DECISION_INVALID: 'القرار غير صحيح.',
      CAPABILITY_HIDDEN: 'هذا الإجراء غير متاح لهذا الحساب.'
    };
    var EN = {
      NO_API: 'the server was unreachable.',
      REQUEST_FAILED: 'the server refused the request.',
      NOT_FOUND: 'no record with that id.',
      TASK_NOT_FOUND: 'no task with that id.',
      DECISION_NOT_SUPPORTED: 'that decision is not supported.',
      DECISION_INVALID: 'that decision is not valid.',
      CAPABILITY_HIDDEN: 'this action is not available on this account.'
    };
    var map = en ? EN : AR;
    return map[code] || ((en ? 'refused (' : 'رُفض الطلب (') + (code || 'REQUEST_FAILED') + ')');
  }

  function renderHeader(titleAr, titleEn, subAr, subEn, actionsHtml) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header">' +
      '<div><h1 class="acc-page-title">' + AW.esc(en ? titleEn : titleAr) + '</h1>' +
      '<p class="acc-page-subtitle">' + AW.esc(en ? subEn : subAr) + '</p></div>' +
      '<div class="adm-usr-header-actions">' + (actionsHtml || '') + '</div>' +
    '</div>';
  }

  /* --------------------------------------------------------------------------
     PHASE 6: ROLES & PERMISSIONS CENTER
     -------------------------------------------------------------------------- */
  function renderRoles() {
    if (!liveSod.loaded && !liveSod.loading) {
      loadSod(function () { if (window.location.pathname.indexOf('admin-users-roles') !== -1) renderRoles(); });
    }
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();

    if (!SH.isSuperAdmin()) {
      root.innerHTML =
        '<section class="sls-card">' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Roles & Permissions — Restricted Access' : 'مركز الأدوار والصلاحيات — وصول مقيد') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Detailed role and permission configuration is restricted exclusively to Super Admin.' : 'إعدادات الأدوار والصلاحيات التفصيلية مقصورة حصرياً على مدير النظام الأعلى.') + '</p>' +
          '<a href="admin-users-dashboard.html" class="acc-btn acc-btn-primary acc-btn-sm" style="margin-top:0.75rem;">' + AW.esc(en ? 'Back to All Users' : 'العودة إلى جميع المستخدمين') + '</a>' +
        '</section>';
      return;
    }

    var scopeAr = { global: 'شامل للنظام', organization: 'على مستوى المؤسسة', team: 'على مستوى الفريق', assigned_customers: 'العملاء المعينون', financial_desk: 'مكتب الحسابات', read_all: 'قراءة وتدقيق', company: 'على مستوى الشركة', branch: 'على مستوى الفرع', self: 'ذاتي', none: 'بدون صلاحيات' };
    var modAr = { all: 'كافة الوحدات', users: 'المستخدمون', companies: 'الشركات', reports: 'التقارير', approvals: 'الاعتمادات', sales: 'المبيعات', customers: 'العملاء', accounts: 'الحسابات', settlements: 'التسويات', audit: 'التدقيق', security_read: 'مراقبة الأمن', company_portal: 'بوابة الشركة', programs: 'البرامج', bookings: 'الحجوزات', customer_portal: 'بوابة العميل' };

    root.innerHTML =
      renderHeader('مركز الأدوار والصلاحيات وفصل المهام', 'Roles, Permissions & Segregation of Duties',
        'معاينة أثر الصلاحيات قبل التنفيذ، حماية موافقة مدير النظام الأعلى للتغييرات الحساسة، وكشف تعارض الواجبات.',
        'Permission impact preview, Super Admin approval gate for sensitive changes, and SoD conflict detection.',
        '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="rol-change-btn">' + AW.esc(en ? 'Test Permission Change' : 'تعديل صلاحية / معاينة الأثر') + '</button>') +
      '<section class="sls-card" style="margin-bottom:1rem;">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Segregation of Duties (SoD) Conflict Rules' : 'قواعد كشف تعارض الواجبات وفصل المهام') + '</h2>' +
        '<div class="adm-usr-2col">' +
          (liveSod.loaded
            ? ((liveSod.items || []).length
              ? liveSod.items.map(function (c) {
                  return '<div class="adm-usr-feed-item">' +
                    '<div class="adm-usr-kpi-top"><strong>' + AW.esc(c.permission_a + ' ↔ ' + c.permission_b) + '</strong></div>' +
                    '<p class="sls-card-desc" style="margin:0.4rem 0 0;">' + AW.esc((en ? c.note_en : c.note_ar) || (en ? 'These two permissions may not be held by one account.' : 'الصلاحيتان دول ما ينفعش يكونوا في حساب واحد.')) + '</p>' +
                  '</div>';
                }).join('')
              : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No segregation-of-duties rule is on record.' : 'لا توجد قواعد فصل مهام مسجلة.') + '</p>')
            : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the rules...' : 'بيقرا القواعد...') + '</p>') +
        '</div>' +
      '</section>' +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Roles & 7-Dimension Scope Matrix' : 'الأدوار ومصفوفة النطاقات السبعة') + '</h2>' +
        '<div class="adm-usr-3col">' +
          st.roles.map(function (r) {
            var count = st.accounts.filter(function (a) { return a.role_id === r.id; }).length;
            var modsTxt = r.modules.length ? r.modules.map(function (m) { return en ? m : (modAr[m] || m); }).join('، ') : (en ? 'none' : 'لا يوجد');
            return '<div class="adm-usr-cat-card">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? r.name_en : r.name_ar) + '</strong><span class="status-pill ' + (r.sensitive ? 'status-pill-amber' : 'status-pill-navy') + '">' + AW.formatNumber(count) + '</span></div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Scope: ' + r.scope + ' • Modules: ' + modsTxt) : ('النطاق: ' + (scopeAr[r.scope] || r.scope) + ' • الوحدات: ' + modsTxt)) + '</div>' +
              '<div style="font-size:0.75rem;">' + (r.sensitive ? AW.esc(en ? 'Requires Super Admin approval' : 'يتطلب موافقة مدير النظام الأعلى') : AW.esc(en ? 'Standard workflow' : 'اعتماد تشغيلي قياسي')) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';

    var btn = document.getElementById('rol-change-btn');
    if (btn) btn.addEventListener('click', function () {
      SH.openModal(en ? 'Permission Change & Impact Preview' : 'تعديل الصلاحية ومعاينة الأثر',
        '<div style="display:grid;gap:0.75rem;">' +
          '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Target Account' : 'الحساب المستهدف') + '</label>' +
            '<select id="pc-acc" class="adm-usr-select" style="width:100%;margin-top:0.25rem;">' +
              st.accounts.map(function (a) { return '<option value="' + a.id + '">' + AW.esc(a.id + ' (' + a.role_id + ')') + '</option>'; }).join('') +
            '</select></div>' +
          '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Proposed Role' : 'الدور المقترح') + '</label>' +
            '<select id="pc-role" class="adm-usr-select" style="width:100%;margin-top:0.25rem;">' +
              st.roles.map(function (r) { return '<option value="' + r.id + '">' + AW.esc((en ? r.name_en : r.name_ar) + (r.sensitive ? ' [Sensitive]' : '')) + '</option>'; }).join('') +
            '</select></div>' +
          '<div class="adm-usr-feed-item" id="pc-impact"></div>' +
          '<label class="adm-usr-check-label"><input type="checkbox" id="pc-sa" class="adm-usr-check"><span>' + AW.esc(en ? 'Acting as Super Admin (Direct Approval)' : 'التنفيذ بصلاحية Super Admin (اعتماد مباشر)') + '</span></label>' +
          '<textarea id="pc-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Permission change justification...' : 'مبرر تعديل الصلاحية...') + '"></textarea>' +
        '</div>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="pc-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="pc-go">' + AW.esc(en ? 'Submit Change' : 'تقديم التعديل') + '</button>',
        function (dlg) {
          function updImpact() {
            var rId = dlg.querySelector('#pc-role').value;
            var r = D.getRole(st, rId);
            dlg.querySelector('#pc-impact').innerHTML = '<strong>' + AW.esc(en ? 'Impact Preview:' : 'معاينة الأثر:') + '</strong> ' +
              AW.esc(r ? ((en ? 'Modules: ' : 'الوحدات: ') + (r.modules.join(', ') || 'none') + (r.sensitive ? (en ? ' — Sensitive: Super Admin approval required if not Super Admin.' : ' — صلاحية حساسة: تتطلب موافقة Super Admin.') : '')) : '');
          }
          updImpact();
          dlg.querySelector('#pc-role').addEventListener('change', updImpact);
          dlg.querySelector('#pc-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#pc-go').addEventListener('click', function () {
            D.submitPermissionChange(dlg.querySelector('#pc-acc').value, dlg.querySelector('#pc-role').value, dlg.querySelector('#pc-rsn').value.trim(), dlg.querySelector('#pc-sa').checked).then(function (res) {
              SH.closeModal();
              if (res && res.ok) {
                AW.showToast(en ? 'Role updated.' : 'تم تحديث الدور.');
              } else {
                var code = (res && res.error) || 'REQUEST_FAILED';
                var msg = {
                  SUPER_ADMIN_REQUIRED: en ? 'a sensitive role needs the Super Admin.' : 'الصلاحية الحساسة تتطلب مدير النظام الأعلى.',
                  NO_API: en ? 'the server was unreachable.' : 'تعذّر الوصول إلى الخادم.',
                  INVALID_ROLE: en ? 'unknown role.' : 'الدور غير معروف.',
                  CANNOT_DEMOTE_SELF: en ? 'you cannot change your own role.' : 'لا يمكنك تغيير دورك أنت.',
                  SUPER_ADMIN_ASSIGNMENT_RESTRICTED: en ? 'the Super Admin tier is designated by a recorded decision, not from this screen.' : 'تعيين مدير النظام الأعلى يتم بقرار موثّق، لا من هذه الشاشة.',
                  USER_NOT_FOUND: en ? 'no user with that id.' : 'لا يوجد مستخدم بهذا الرقم.',
                  NOT_FOUND: en ? 'no record with that id.' : 'لا يوجد سجل بهذا الرقم.',
                  REQUEST_FAILED: en ? 'the server refused the request.' : 'رفض الخادم الطلب.'
                }[code] || ((en ? 'refused (' : 'رُفض الطلب (') + code + ')');
                AW.showToast((en ? 'Not changed: ' : 'لم يتغير الدور: ') + msg);
              }
              renderRoles();
            });
          });
        }
      );
    });
  }

  /* --------------------------------------------------------------------------
     PHASE 7: SECURITY, SESSIONS, ACCESS REVIEWS, BREAK-GLASS & AUDIT
     -------------------------------------------------------------------------- */
  // The break-glass log and the access review campaigns come from their own
  // tables. Until they arrive the two cards say so; nothing on them falls back
  // to the prototype lists.
  var liveSec = { loaded: false, loading: false, breakGlass: null, campaigns: null };

  function loadSecurityLive(then) {
    if (liveSec.loading) return;
    liveSec.loading = true;
    var AW = window.AdminWorkspace;
    var p1 = AW.apiFetch('/api/admin/break-glass', { method: 'GET' }).then(function (r) {
      liveSec.breakGlass = (r && r.success && Array.isArray(r.entries)) ? r.entries : [];
    }).catch(function () { liveSec.breakGlass = []; });
    var p2 = AW.apiFetch('/api/admin/access-reviews', { method: 'GET' }).then(function (r) {
      liveSec.campaigns = (r && r.success && Array.isArray(r.campaigns)) ? r.campaigns : [];
    }).catch(function () { liveSec.campaigns = []; });
    Promise.all([p1, p2]).then(function () {
      liveSec.loaded = true;
      liveSec.loading = false;
      // The badge pass reads this, so it knows the two cards are on real rows.
      window.MiqatUsersSecurityLive = { breakGlass: liveSec.breakGlass !== null, accessReviews: liveSec.campaigns !== null };
      if (typeof then === 'function') then();
    });
  }

  function renderSecurity() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();

    if (!liveSec.loaded && !liveSec.loading) {
      loadSecurityLive(function () { if (window.location.pathname.indexOf('admin-users-security') !== -1) renderSecurity(); });
    }

    root.innerHTML =
      renderHeader('مركز الأمن والجلسات والوصول الطارئ', 'Security, Sessions & Emergency Access Center',
        'الجلسات الحية مقروءة من جدول sessions، وسجل الوصول الطارئ من جدول break_glass_log. حملات مراجعة الصلاحيات تُقرأ من جدولها.',
        'Live sessions are read from the sessions table, and the break-glass log from break_glass_log. Access review campaigns still come from their own table.',
        '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="sec-bg-btn">' + AW.esc(en ? 'Break-Glass Emergency Access' : 'تفعيل الوصول الطارئ') + '</button>') +
      '<section class="sls-card" style="margin-bottom:0.9rem;">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? ('Active Sessions (' + st.sessions.length + ')') : ('الجلسات النشطة (' + AW.formatNumber(st.sessions.length) + ')')) + '</h2>' +
        '<p class="sls-card-desc" style="margin:0 0 0.6rem;">' + AW.esc(en ? 'Read from the sessions table: the account, the device and the address of each live session. Ending a session from here needs a server route that does not exist yet, so this list is read-only.' : 'مقروءة من جدول sessions: الحساب والجهاز وعنوان كل جلسة حية. إنهاء جلسة من هنا يحتاج مسارًا في الخادم لم يُبنَ بعد، فالقائمة للعرض فقط.') + '</p>' +
        (st.sessions.length
          ? '<div class="adm-usr-3col">' + st.sessions.map(function (s) {
              return '<div class="adm-usr-dir-card">' +
                '<div class="adm-usr-kpi-top"><strong>' + AW.esc(s.account_name || s.account_id) + '</strong>' + SH.statusPill(s.status, en) + '</div>' +
                '<div style="font-size:0.78rem;">' + AW.esc(s.device) + '</div>' +
                '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(s.ip + (s.last_seen_at ? ' • ' + AW.formatDateTime(s.last_seen_at) : '')) + '</div>' +
              '</div>';
            }).join('') + '</div>'
          : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'The sessions table holds no live session right now.' : 'لا توجد جلسة حية في جدول sessions الآن.') + '</p>') +
      '</section>' +
      '<div class="adm-usr-2col">' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Access Review Campaigns' : 'حملات مراجعة الصلاحيات') + '</h2>' +
          ((liveSec.campaigns || []).length
            ? liveSec.campaigns.map(function (rv) {
                return '<div class="adm-usr-feed-item" style="margin-bottom:0.55rem;">' +
                  '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? rv.title_en : rv.title_ar) + '</strong>' + SH.statusPill(rv.status, en) + '</div>' +
                  '<div style="font-size:0.76rem;color:var(--color-text-muted);margin-top:0.25rem;">' + AW.esc((rv.owner_name || '—') +
                    ' • ' + (en ? 'items: ' : 'عناصر: ') + AW.formatNumber(rv.item_count) +
                    ' • ' + (rv.progress_pct === null ? (en ? 'no decisions yet' : 'لا قرارات بعد') : AW.formatNumber(rv.progress_pct) + '%') +
                    (rv.due_at ? ' • ' + AW.formatDateTime(rv.due_at) : '')) + '</div>' +
                '</div>';
              }).join('')
            : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(liveSec.loaded ? (en ? 'No access review campaign has been created yet.' : 'لم تُسجَّل حملة مراجعة صلاحيات بعد.') : (en ? 'Reading the campaigns...' : 'جارٍ قراءة الحملات...')) + '</p>') +
        '</section>' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Break-Glass & Security Incidents' : 'سجل الوصول الطارئ والحوادث الأمنية') + '</h2>' +
          ((liveSec.breakGlass || []).length
            ? liveSec.breakGlass.map(function (bg) {
                return '<div class="adm-usr-feed-item" style="margin-bottom:0.55rem;">' +
                  '<div class="adm-usr-kpi-top"><strong>' + AW.esc((bg.actor_name || bg.actor_user_id || '—') + (bg.target_name ? ' → ' + bg.target_name : '')) + '</strong>' + SH.statusPill(bg.status, en) + '</div>' +
                  '<div style="font-size:0.78rem;margin-top:0.25rem;">' + AW.esc(bg.reason) + '</div>' +
                  '<div style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc(AW.formatDateTime(bg.granted_at) + (bg.expires_at ? ' • ' + (en ? 'expires ' : 'ينتهي ') + AW.formatDateTime(bg.expires_at) : '')) + '</div>' +
                '</div>';
              }).join('')
            : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(liveSec.loaded ? (en ? 'No break-glass entry has been logged.' : 'لم يُسجَّل وصول طارئ بعد.') : (en ? 'Reading the log...' : 'جارٍ قراءة السجل...')) + '</p>') +
        '</section>' +
      '</div>';


    var bgBtn = document.getElementById('sec-bg-btn');
    if (bgBtn) bgBtn.addEventListener('click', function () {
      SH.openModal(en ? 'Break-Glass Emergency Access' : 'تفعيل الوصول الطارئ المحدود (Break-Glass)',
        '<div style="display:grid;gap:0.75rem;">' +
          '<p class="sls-card-desc">' + AW.esc(en ? 'Temporary scoped access with mandatory reason and post-use audit review.' : 'صلاحية طارئة مؤقتة بمبرر إلزامي ومراجعة إلزامية بعد الانتهاء.') + '</p>' +
          '<select id="bg-tgt" class="adm-usr-select">' + st.accounts.map(function (a) { return '<option value="' + a.id + '">' + a.id + '</option>'; }).join('') + '</select>' +
          '<select id="bg-dur" class="adm-usr-select"><option value="15">' + AW.esc(en ? '15 min' : '١٥ دقيقة') + '</option><option value="30" selected>' + AW.esc(en ? '30 min' : '٣٠ دقيقة') + '</option><option value="60">' + AW.esc(en ? '60 min' : '٦٠ دقيقة') + '</option></select>' +
          '<textarea id="bg-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Mandatory emergency justification...' : 'مبرر الطوارئ الإلزامي...') + '"></textarea>' +
        '</div>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="bg-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="bg-go">' + AW.esc(en ? 'Log & Activate' : 'تسجيل وتفعيل') + '</button>',
        function (dlg) {
          dlg.querySelector('#bg-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#bg-go').addEventListener('click', function () {
            var rsn = dlg.querySelector('#bg-rsn').value.trim();
            if (!rsn) { AW.showToast(en ? 'Reason is required.' : 'المبرر إلزامي.'); return; }
            AW.apiFetch('/api/admin/break-glass', {
              method: 'POST',
              body: JSON.stringify({
                targetUserId: dlg.querySelector('#bg-tgt').value || null,
                reason: rsn,
                minutes: Number(dlg.querySelector('#bg-dur').value) || 30
              })
            }).then(function (res) {
              if (!res || !res.success) throw new Error('REQUEST_FAILED');
              SH.closeModal();
              AW.showToast(en ? 'Break-glass entry written to the log.' : 'تم تسجيل الوصول الطارئ في السجل.');
              liveSec.loaded = false;
              renderSecurity();
            }).catch(function () {
              AW.showToast(en ? 'Could not write the break-glass entry.' : 'تعذر تسجيل الوصول الطارئ.');
            });
            renderSecurity();
          });
        }
      );
    });
  }

  function renderAudit() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();
    var logs = st.auditLogs || [];

    root.innerHTML =
      renderHeader('مركز النشاط وسجلات التدقيق', 'Activity & Immutable Audit Center',
        'سجلات تدقيق محمية ضد التعديل العشوائي توضح الفاعل، الإجراء، الهدف، النتيجة، وحالة الاعتماد.',
        'Protected audit records showing actor, action, target identity, result, and approval status.',
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="aud-exp">' + AW.esc(en ? 'Export Audit CSV' : 'تصدير سجل التدقيق') + '</button>') +
      '<section class="sls-card"><div style="display:flex;flex-direction:column;gap:0.55rem;">' +
        (logs.length
          ? logs.map(function (a) {
              return '<div class="adm-usr-feed-item">' +
                '<div class="adm-usr-kpi-top"><strong>' + AW.esc(a.id + ' • ' + (en ? a.actor_en : a.actor_ar)) + '</strong>' +
                  '<div class="adm-acc-row-actions"><span class="status-pill status-pill-navy">' + AW.esc(a.actor_role || (en ? 'System' : 'النظام')) + '</span></div></div>' +
                '<div style="font-size:0.83rem;margin:0.25rem 0;">' + AW.esc(en ? a.action_en : a.action_ar) + '</div>' +
                '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((a.entity_type || '—') + ' • ' + (a.entity_id || a.target || '—') + ' • ' + AW.formatDateTime(a.at)) + '</div>' +
                (a.reason ? '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(a.reason) + '</div>' : '') +
              '</div>';
            }).join('')
          : '<p class="sls-card-desc" style="margin:0;">' + (en ? 'No audit records yet. The audit_log table is empty.' : 'لا توجد سجلات تدقيق بعد. جدول audit_log فاضي.') + '</p>') +
      '</div></section>';

    var exp = document.getElementById('aud-exp');
    if (exp) exp.addEventListener('click', function () {
      SH.downloadCsv('miqat-users-audit.csv', [['ID', 'Actor', 'Role', 'Action', 'Entity', 'Entity id', 'Reason', 'Time']].concat(
        logs.map(function (a) { return [a.id, en ? a.actor_en : a.actor_ar, a.actor_role || '', en ? a.action_en : a.action_ar, a.entity_type || '', a.entity_id || a.target || '', a.reason || '', a.at]; })
      ));
      AW.showToast(en ? 'Audit CSV exported.' : 'تم تصدير سجل التدقيق.');
    });
  }

  /* --------------------------------------------------------------------------
     PHASE 8: REQUESTS, REPORTS & BULK IMPORT / TASKS
     -------------------------------------------------------------------------- */
  // The requests card listed the prototype requests, so its Approve buttons
  // carried ids the server has never heard of. It now reads the queue the
  // permission requests route serves, and a refused read says so in one line.
  var livePermReqs = { loaded: false, loading: false, failed: false, rows: [] };
  function loadPermReqs(then) {
    if (livePermReqs.loading) return;
    livePermReqs.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/permission-requests?status=all&limit=50', { method: 'GET' })
      .then(function (r) {
        var data = (r && r.success && r.data) ? r.data : null;
        livePermReqs.rows = (data && Array.isArray(data.rows)) ? data.rows : [];
        livePermReqs.failed = !data;
      })
      .catch(function () { livePermReqs.rows = []; livePermReqs.failed = true; })
      .then(function () {
        livePermReqs.loaded = true;
        livePermReqs.loading = false;
        if (typeof then === 'function') then();
      });
  }

  function renderRequests() {
    if (!livePermReqs.loaded && !livePermReqs.loading) {
      loadPermReqs(function () {
        if (window.location.pathname.indexOf('admin-users-requests') !== -1) renderRequests();
      });
    }
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn();
    var rows = livePermReqs.rows;

    if (!livePermReqs.loaded) {
      root.innerHTML = renderHeader('مركز الطلبات والاعتمادات', 'Requests & Approvals Center',
        'لا يتم تنفيذ الطلبات الحساسة تلقائياً؛ تتطلب موافقة مدير النظام الأعلى عند تصعيد الصلاحيات.',
        'Requests requiring approval never auto-execute; privilege escalations enforce Super Admin approval.') +
        '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
        AW.esc(en ? 'Reading the queue...' : 'جارٍ قراءة الطلبات...') + '</p></section>';
      return;
    }
    if (livePermReqs.failed) {
      root.innerHTML = renderHeader('مركز الطلبات والاعتمادات', 'Requests & Approvals Center',
        'لا يتم تنفيذ الطلبات الحساسة تلقائياً؛ تتطلب موافقة مدير النظام الأعلى عند تصعيد الصلاحيات.',
        'Requests requiring approval never auto-execute; privilege escalations enforce Super Admin approval.') +
        '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
        AW.esc(en ? 'The requests could not be read from the database. No request is shown in their place.'
                  : 'تعذّرت قراءة الطلبات من قاعدة البيانات. لا يُعرض أي طلب بدلاً منها.') + '</p></section>';
      return;
    }

    var statusLabel = { open: en ? 'Open' : 'مفتوح', approved: en ? 'Approved' : 'معتمد', rejected: en ? 'Rejected' : 'مرفوض' };
    root.innerHTML =
      renderHeader('مركز الطلبات والاعتمادات', 'Requests & Approvals Center',
        'لا يتم تنفيذ الطلبات الحساسة تلقائياً؛ تتطلب موافقة مدير النظام الأعلى عند تصعيد الصلاحيات.',
        'Requests requiring approval never auto-execute; privilege escalations enforce Super Admin approval.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        (rows.length ? rows.map(function (r) {
          var who = en ? (r.sales_name_en || r.requester_name || r.user_id) : (r.sales_name_ar || r.requester_name || r.user_id);
          var perm = en ? (r.permission_label_en || r.permission_key) : (r.permission_label_ar || r.permission_key);
          return '<div class="adm-usr-feed-item">' +
            '<div class="adm-usr-feed-top">' + SH.statusPill(r.status, en) + '<span>' + AW.esc(who) + '</span></div>' +
            '<strong>' + AW.esc(perm) + '</strong>' +
            '<p class="adm-acc-kpi-sub" style="margin:0.35rem 0;">' + AW.esc(r.reason || '') + '</p>' +
            '<p class="adm-acc-kpi-sub" style="margin:0;">' + AW.esc(r.reference || '') + ' • ' + AW.esc(AW.formatDate(r.created_at)) + '</p>' +
            (r.status === 'open' ? '<div class="adm-acc-row-actions" style="margin-top:0.35rem;">' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="companies.applications.decide" data-req="' + AW.esc(r.id) + '" data-dec="approved">' + AW.esc(en ? 'Approve' : 'اعتماد') + '</button>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="companies.applications.decide" data-req="' + AW.esc(r.id) + '" data-dec="rejected">' + AW.esc(en ? 'Reject' : 'رفض') + '</button>' +
            '</div>' : '') +
          '</div>';
        }).join('') : '<p class="adm-acc-kpi-sub">' + AW.esc(en ? 'No permission request is waiting.' : 'لا توجد طلبات صلاحيات مفتوحة.') + '</p>') +
      '</div></section>';

    root.querySelectorAll('[data-req]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        D.decideRequest(b.getAttribute('data-req'), b.getAttribute('data-dec'), '', true).then(function (res) {
          b.disabled = false;
          if (!res || !res.ok) {
            AW.showToast((en ? 'Not decided: ' : 'لم يُحفظ القرار: ') + userFailureText(res && res.error, en));
            return;
          }
          AW.showToast(en ? 'Decision saved.' : 'تم حفظ القرار.');
          livePermReqs.loaded = false;
          renderRequests();
        });
      });
    });
  }

  function renderReports() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      renderHeader('مركز التقارير والتحليلات ومنشئ التقارير', 'Reports, Analytics & Report Builder',
        'قوالب عربية وإنجليزية مع تطبيق فحص الصلاحيات وإخفاء البيانات الحساسة قبل التصدير.',
        'Bilingual report templates with permission checks and data masking before CSV/Print export.') +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Configurable Report Builder' : 'منشئ التقارير القابل للتخصيص') + '</h2>' +
        '<div class="adm-usr-3col" style="margin-bottom:0.75rem;">' +
          '<select id="rep-src" class="adm-usr-select"><option value="accounts">' + AW.esc(en ? 'Users & Accounts' : 'المستخدمون والحسابات') + '</option><option value="audit">' + AW.esc(en ? 'Audit & Security' : 'التدقيق والأمن') + '</option></select>' +
          '<select id="rep-cat" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Categories' : 'كل الفئات') + '</option><option value="company_rep">' + AW.esc(en ? 'Company Reps' : 'ممثلو الشركات') + '</option><option value="admin">' + AW.esc(en ? 'Admins' : 'الإدارة') + '</option></select>' +
          '<label class="adm-usr-check-label"><input type="checkbox" id="rep-mask" class="adm-usr-check" checked><span>' + AW.esc(en ? 'Mask PII (Email/Phone)' : 'إخفاء البيانات الشخصية الحساسة') + '</span></label>' +
        '</div>' +
        '<div class="adm-acc-row-actions">' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="rep-csv">' + AW.esc(en ? 'Generate & Export CSV' : 'توليد وتصدير التقرير') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="rep-print">' + AW.esc(en ? 'Print / PDF View' : 'نسخة الطباعة') + '</button>' +
        '</div>' +
      '</section>';

    document.getElementById('rep-csv').addEventListener('click', function () {
      var cat = document.getElementById('rep-cat').value;
      var mask = document.getElementById('rep-mask').checked;
      var rows = st.accounts.filter(function (a) { return cat === 'all' || a.category === cat; }).map(function (a) {
        var p = D.getPerson(st, a.person_id) || {};
        return [a.id, en ? p.name_en : p.name_ar, mask ? '***masked***' : p.email, a.category, a.status];
      });
      SH.downloadCsv('miqat-custom-report.csv', [['AccountID', 'Name', 'Email', 'Category', 'Status']].concat(rows));
      AW.showToast(en ? 'Report exported.' : 'تم تصدير التقرير.');
    });
    document.getElementById('rep-print').addEventListener('click', function () { window.print(); });
  }

  // Import batches and their rejected lines, read from import_batches and
  // import_batch_errors. The history used to be a list held on the page; every
  // row below is a database row, and the error list is that batch's own rows.
  var liveBatches = { loaded: false, loading: false, items: null, errors: {}, open: null };
  function loadBatches(then) {
    if (liveBatches.loading) return;
    liveBatches.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/import-batches', { method: 'GET' }).then(function (r) {
      liveBatches.items = (r && r.success && Array.isArray(r.batches)) ? r.batches : [];
    }).catch(function () { liveBatches.items = null; }).then(function () {
      liveBatches.loaded = true;
      liveBatches.loading = false;
      if (typeof then === 'function') then();
    });
  }
  function loadBatchErrors(id, then) {
    window.AdminWorkspace.apiFetch('/api/admin/import-batches?id=' + encodeURIComponent(id), { method: 'GET' }).then(function (r) {
      liveBatches.errors[id] = (r && r.success && Array.isArray(r.errors)) ? r.errors : [];
      liveBatches.open = id;
    }).catch(function () { liveBatches.errors[id] = null; liveBatches.open = id; }).then(function () {
      if (typeof then === 'function') then();
    });
  }

  function renderImportTasks() {
    if (!liveTasks.loaded && !liveTasks.loading) {
      loadTasks(function () { if (window.location.pathname.indexOf('admin-users-import-tasks') !== -1) renderImportTasks(); });
    }
    if (!liveBatches.loaded && !liveBatches.loading) {
      loadBatches(function () { if (window.location.pathname.indexOf('admin-users-import-tasks') !== -1) renderImportTasks(); });
    }
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();

    // The batch history, as import_batches holds it.
    var historyHtml;
    if (liveBatches.items === null && !liveBatches.loaded) {
      historyHtml = '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the batches…' : 'جارٍ قراءة الدفعات…') + '</p>';
    } else if (liveBatches.items === null) {
      historyHtml = '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'The batches could not be read from the database.' : 'تعذّرت قراءة الدفعات من قاعدة البيانات.') + '</p>';
    } else if (!liveBatches.items.length) {
      historyHtml = '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No import batch has been recorded yet.' : 'لم تُسجَّل أي دفعة استيراد بعد.') + '</p>';
    } else {
      historyHtml = liveBatches.items.map(function (b) {
        var counts = en
          ? ('Rows: ' + b.total_rows + ' • Valid: ' + b.valid_rows + ' • Duplicate: ' + b.duplicate_rows + ' • Rejected: ' + b.error_rows)
          : ('الصفوف: ' + b.total_rows + ' • صالح: ' + b.valid_rows + ' • مكرر: ' + b.duplicate_rows + ' • مرفوض: ' + b.error_rows);
        var errs = liveBatches.errors[b.id];
        var errHtml = '';
        if (liveBatches.open === b.id) {
          if (errs === null) {
            errHtml = '<p class="sls-card-desc" style="margin:0.35rem 0 0;">' + AW.esc(en ? 'The rejected lines could not be read.' : 'تعذّرت قراءة الصفوف المرفوضة.') + '</p>';
          } else if (!errs.length) {
            errHtml = '<p class="sls-card-desc" style="margin:0.35rem 0 0;">' + AW.esc(en ? 'No rejected line in this batch.' : 'لا يوجد صف مرفوض في هذه الدفعة.') + '</p>';
          } else {
            errHtml = '<div style="overflow-x:auto;margin-top:0.35rem;"><table class="sls-table"><thead><tr>' +
              '<th>' + AW.esc(en ? 'Row' : 'الصف') + '</th><th>' + AW.esc(en ? 'Column' : 'العمود') + '</th><th>' + AW.esc(en ? 'Reason' : 'السبب') + '</th><th>' + AW.esc(en ? 'Raw line' : 'السطر كما ورد') + '</th>' +
              '</tr></thead><tbody>' + errs.map(function (e) {
                return '<tr><td>' + AW.esc(String(e.row_number)) + '</td><td>' + AW.esc(e.column_name || '—') + '</td><td>' + AW.esc(e.message) + '</td><td>' + AW.esc(e.raw_line || '—') + '</td></tr>';
              }).join('') + '</tbody></table></div>';
          }
        }
        return '<div class="adm-usr-feed-item" style="margin-top:0.45rem;">' +
          '<div class="adm-usr-kpi-top"><strong>' + AW.esc(b.reference + ' — ' + b.file_name) + '</strong>' + SH.statusPill(b.status, en) + '</div>' +
          '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(counts) + (b.created_at ? ' • ' + AW.esc(AW.formatDateTime(b.created_at)) : '') + '</div>' +
          '<button type="button" class="acc-btn acc-btn-sm" data-capability="imports.batches" data-imp-errors="' + AW.esc(b.id) + '" style="margin-top:0.3rem;">' +
            AW.esc(liveBatches.open === b.id ? (en ? 'Hide rejected lines' : 'إخفاء الصفوف المرفوضة') : (en ? 'Rejected lines' : 'الصفوف المرفوضة')) +
          '</button>' + errHtml +
        '</div>';
      }).join('');
    }

    root.innerHTML =
      renderHeader('مركز الاستيراد الجماعي ومهام الإدارة', 'Bulk Import & Administration Tasks',
        'التحقق من البيانات وكشف التكرار والمعاينة قبل التنفيذ، مع منع استيراد السجلات غير الصالحة بصمت.',
        'Field validation, duplicate detection, preview before execution, and Admin task tracking.') +
      '<div class="adm-usr-2col">' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.55rem;">' + AW.esc(en ? 'Controlled Bulk Import' : 'الاستيراد الجماعي المتحكم به') + '</h2>' +
          '<p class="sls-card-desc">' + AW.esc(en
            ? 'Runs three sample rows through the duplicate check against the users this page reads, records the batch and its rejected lines in the database, then commits it. The counts below are what that run found, not a promised outcome.'
            : 'يُجري ثلاثة صفوف تجريبية على فحص التكرار مقابل المستخدمين الذين تقرأهم هذه الصفحة، ويسجّل الدفعة وصفوفها المرفوضة في قاعدة البيانات ثم ينفّذها. الأعداد أدناه هي ما وجده ذلك التشغيل فعلاً، وليست نتيجة موعودة.') + '</p>' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="imp-run" style="margin:0.55rem 0;">' + AW.esc(en ? 'Run and record a sample batch' : 'تشغيل دفعة تجريبية وتسجيلها') + '</button>' +
          '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
            ? 'Uploading your own file is not in this version: there is no file picker here, and this control only runs the three sample rows below it.'
            : 'رفع ملفك الخاص غير متاح في هذا الإصدار: لا يوجد منتقي ملفات هنا، وهذا الزر يشغّل الصفوف التجريبية الثلاثة فقط.') + '</p>' +
          historyHtml +
        '</section>' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.55rem;">' + AW.esc(en ? 'User Administration Tasks' : 'مهام إدارة المستخدمين') + '</h2>' +
          (liveTasks.loaded
            ? ((liveTasks.items || []).length
              ? liveTasks.items.map(function (t) {
                  // The tick is the control that completes the task: the handler for
                  // .tsk-cb was here with no checkbox drawn, so the task route had no
                  // control on the page at all.
                  return '<div class="adm-usr-feed-item" style="margin-bottom:0.45rem;">' +
                    '<div class="adm-usr-kpi-top"><label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;">' +
                      '<input type="checkbox" class="tsk-cb" value="' + AW.esc(t.id) + '">' +
                      '<strong>' + AW.esc(t.title) + '</strong></label>' + SH.statusPill(t.status, en) + '</div>' +
                    '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc((t.assignee_name || '—') + (t.due_at ? ' • ' + AW.formatDateTime(t.due_at) : '')) + '</div>' +
                  '</div>';
                }).join('')
              : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No open administration task.' : 'لا توجد مهام إدارة مفتوحة.') + '</p>')
            : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the tasks...' : 'جارٍ قراءة المهام…') + '</p>') +
        '</section>' +
      '</div>';

    root.querySelectorAll('[data-imp-errors]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-imp-errors');
        if (liveBatches.open === id) { liveBatches.open = null; renderImportTasks(); return; }
        loadBatchErrors(id, function () { renderImportTasks(); });
      });
    });

    document.getElementById('imp-run').addEventListener('click', async function () {
      var btn = document.getElementById('imp-run');
      btn.disabled = true;
      var users = st.users || [];
      var stamp = Date.now();
      var rows = [
        { row: 1, name_ar: 'حسام الدين علي', email: 'hossam.' + stamp + '@miqat.local', phone: '0109988' + String(stamp).slice(-4) },
        { row: 2, name_ar: 'طارق العتيبي', email: 'tariq.cus@example.com', phone: '01033334001' },
        { row: 3, name_ar: '', email: '', phone: '' }
      ];
      function isDuplicate(r) {
        return users.some(function (u) {
          return (u.email && r.email && String(u.email).toLowerCase() === r.email.toLowerCase()) ||
                 (u.phone && r.phone && String(u.phone) === r.phone);
        });
      }
      function isInvalid(r) { return !r.name_ar || !r.email || !r.phone; }
      var invalid = rows.filter(isInvalid);
      var dup = rows.filter(function (r) { return !isInvalid(r) && isDuplicate(r); });
      var valid = rows.filter(function (r) { return !isInvalid(r) && !isDuplicate(r); });
      var base = '/api/admin/import-batches';
      try {
        var made = await AW.apiFetch(base, { method: 'POST', body: JSON.stringify({ file_name: 'batch_sample_' + stamp + '.csv', total_rows: rows.length }) });
        var batchId = made && made.batch && made.batch.id;
        if (!batchId) throw new Error('BATCH_NOT_CREATED');
        for (var i = 0; i < invalid.length; i++) {
          await AW.apiFetch(base + '/' + encodeURIComponent(batchId) + '/errors', { method: 'POST', body: JSON.stringify({
            row_number: invalid[i].row, column_name: 'name_ar,email,phone',
            message: en ? 'The name, the email and the phone are empty.' : 'الاسم والبريد والهاتف فارغة.',
            raw_line: ',,'
          }) });
        }
        await AW.apiFetch(base + '/' + encodeURIComponent(batchId) + '/validate', { method: 'POST', body: JSON.stringify({ valid_rows: valid.length, duplicate_rows: dup.length }) });
        await AW.apiFetch(base + '/' + encodeURIComponent(batchId) + '/commit', { method: 'POST', body: JSON.stringify({}) });
        AW.showToast(en
          ? ('Recorded batch: ' + valid.length + ' valid, ' + dup.length + ' duplicate, ' + invalid.length + ' rejected')
          : ('سُجّلت الدفعة: ' + valid.length + ' صالح، ' + dup.length + ' مكرر، ' + invalid.length + ' مرفوض'));
      } catch (err) {
        AW.showToast((en ? 'The batch was not recorded: ' : 'لم تُسجَّل الدفعة: ') + ((err && err.message) || '—'));
      }
      btn.disabled = false;
      liveBatches.loaded = false;
      liveBatches.open = null;
      liveBatches.errors = {};
      renderImportTasks();
    });

    root.querySelectorAll('.tsk-cb').forEach(function (cb) {
      cb.addEventListener('change', function () {
        cb.disabled = true;
        D.completeTask(cb.value).then(function (res) {
          cb.disabled = false;
          if (!res || !res.ok) {
            cb.checked = !cb.checked;
            AW.showToast((en ? 'Not completed: ' : 'لم تُكمل المهمة: ') + userFailureText(res && res.error, en));
            return;
          }
          renderImportTasks();
        });
      });
    });
  }

  // Open administration tasks, read from the tasks table.
  var liveTasks = { loaded: false, loading: false, items: null };
  function loadTasks(then) {
    if (liveTasks.loading) return;
    liveTasks.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/admin-tasks', { method: 'GET' }).then(function (r) {
      liveTasks.items = (r && r.success && Array.isArray(r.tasks)) ? r.tasks : [];
    }).catch(function () { liveTasks.items = []; }).then(function () {
      liveTasks.loaded = true;
      liveTasks.loading = false;
      window.MiqatUsersTasksLive = liveTasks.items !== null;
      if (typeof then === 'function') then();
    });
  }

  // Segregation-of-duties rules, read from the sod_rules table.
  var liveSod = { loaded: false, loading: false, items: null };
  function loadSod(then) {
    if (liveSod.loading) return;
    liveSod.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/sod-rules', { method: 'GET' }).then(function (r) {
      liveSod.items = (r && r.success && Array.isArray(r.rules)) ? r.rules : [];
    }).catch(function () { liveSod.items = []; }).then(function () {
      liveSod.loaded = true;
      liveSod.loading = false;
      window.MiqatUsersSodLive = liveSod.items !== null;
      if (typeof then === 'function') then();
    });
  }

  function dispatch() {
    if (route === 'admin-users-roles.html') renderRoles();
    else if (route === 'admin-users-security.html') renderSecurity();
    else if (route === 'admin-users-audit.html') renderAudit();
    else if (route === 'admin-users-requests.html') renderRequests();
    else if (route === 'admin-users-reports.html') renderReports();
    else if (route === 'admin-users-import-tasks.html') renderImportTasks();
  }

  window.AdminUsersShell.mountPage(route, dispatch);

  // Both cards on the import page read the database: the batch history from
  // import_batches with its rejected lines from import_batch_errors, and the
  // task list from tasks. Nothing on the page is held in the page's own state.
  // The active sessions card reads st.sessions, synced from /api/admin/users.
  if (window.MiqatCardSources) {
    ['الجلسات النشطة', 'Active Sessions'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['sessions'], prototype: [] });
    });
  }
})();
