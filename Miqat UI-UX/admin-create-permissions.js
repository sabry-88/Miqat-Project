/* ==========================================================================
   Miqat Admin Workspace — Page 8: Permission Builder & Live Preview
   Module -> Page -> Section -> Feature -> Action -> Field -> Scope -> Duration
   ========================================================================== */
(function () {
  'use strict';

  var permState = {
    templateId: 'TPL-SLS',
    type: 'sales_employee',
    actorMode: 'super_admin',
    modules: ['sales'],
    pages: ['admin-sales-dashboard.html', 'admin-sales-customers.html'],
    sections: ['targets', 'commissions', 'customer_directory'],
    actions: ['view', 'create', 'edit', 'share'],
    scope: 'assigned_customers',
    fieldStates: {
      phone_whatsapp: 'editable',
      salary_allowances: 'hidden',
      commissions_bonuses: 'readonly',
      company_contracts: 'hidden',
      customer_identity: 'editable',
      audit_reasons: 'hidden'
    },
    tempEnabled: false,
    tempStart: '2026-12-02T09:00',
    tempEnd: '2026-12-09T18:00',
    tempReason: '',
    customRoleName: ''
  };

  function applyTemplate(tplId) {
    var D = window.AdminCreateData;
    var tpl = D.getState().templates.find(function (t) { return t.id === tplId; });
    if (!tpl) return;
    permState.templateId = tpl.id;
    permState.type = tpl.type;
    permState.modules = tpl.modules.slice();
    permState.actions = tpl.actions.slice();
    permState.scope = tpl.scope;
    permState.fieldStates = Object.assign({}, tpl.fieldStates);
    permState.pages = [];
    permState.sections = [];
    D.CATALOG.modules.forEach(function (m) {
      if (permState.modules.indexOf(m.id) >= 0) {
        permState.pages = permState.pages.concat(m.pages);
        permState.sections = permState.sections.concat(m.sections);
      }
    });
  }

  function render() {
    var root = document.getElementById('crt-page-root');
    var AW = window.AdminWorkspace, D = window.AdminCreateData, SH = window.AdminCreateShell;
    if (!root || !AW || !D || !SH) return;

    var en = AW.isEn();
    var st = D.getState();
    var cat = D.CATALOG;
    var conflicts = D.detectPermissionConflicts(permState, permState.actorMode === 'super_admin');

    var visibleModules = cat.modules.filter(function (m) { return permState.modules.indexOf(m.id) >= 0; });
    var visiblePages = [];
    var visibleSections = [];
    visibleModules.forEach(function (m) {
      m.pages.forEach(function (p) { if (permState.pages.indexOf(p) >= 0) visiblePages.push(p); });
      m.sections.forEach(function (s) { if (permState.sections.indexOf(s) >= 0) visibleSections.push(s); });
    });

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Permission Builder & Live Preview' : 'منشئ الصلاحيات والمعاينة التفاعلية الحية') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Configure Module, Page, Section, Action, Field & Data Scope. Unauthorized pages and sections are completely hidden in the live preview.' : 'تكوين الصلاحيات من الوحدة إلى الحقل ونطاق البيانات. الصفحات والأقسام غير المصرح بها تُخفى تماماً في المعاينة الحية.') + '</p></div>' +
        '<div class="adm-usr-header-actions">' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="perm-save-tpl">' + AW.esc(en ? 'Save Role Template' : 'حفظ كقالب دور') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="perm-back-dash">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</button>' +
        '</div>' +
      '</div>' +

      (conflicts.length ? '<section class="sls-card" style="border-color:var(--color-warning);background:var(--color-accent-subtle);display:grid;gap:0.35rem;">' +
        conflicts.map(function (c) {
          return '<div style="font-size:0.82rem;font-weight:700;color:var(--color-warning);">' + AW.esc((c.severity === 'block' ? '⛔ ' : '⚠ ') + (en ? c.en : c.ar)) + '</div>';
        }).join('') +
      '</section>' : '') +

      '<div class="adm-crt-perm-grid">' +
        /* Left: Builder Controls */
        '<section class="sls-card" style="display:grid;gap:0.9rem;">' +
          '<div class="adm-crt-form-grid">' +
            '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="perm-tpl">' + AW.esc(en ? 'Role Template' : 'قالب الدور الجاهز') + '</label>' +
              '<select id="perm-tpl" class="adm-usr-select">' +
                st.templates.map(function (t) { return '<option value="' + t.id + '"' + (permState.templateId === t.id ? ' selected' : '') + '>' + AW.esc(en ? t.name_en : t.name_ar) + '</option>'; }).join('') +
              '</select></div>' +
            '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="perm-actor">' + AW.esc(en ? 'Granting Actor (Delegation Check)' : 'الجهة المانحة (فحص سقف التفويض)') + '</label>' +
              '<select id="perm-actor" class="adm-usr-select">' +
                '<option value="super_admin"' + (permState.actorMode === 'super_admin' ? ' selected' : '') + '>' + AW.esc(en ? 'Super Admin (Full Authority)' : 'مدير النظام الأعلى Super Admin (صلاحية كاملة)') + '</option>' +
                '<option value="exec_admin"' + (permState.actorMode === 'exec_admin' ? ' selected' : '') + '>' + AW.esc(en ? 'Executive Admin (Delegation Ceiling)' : 'مدير تنفيذي (مقيد بسقف التفويض)') + '</option>' +
              '</select></div>' +
          '</div>' +

          /* 1. Modules & Pages */
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.55rem;">' +
            '<strong style="font-size:0.86rem;">' + AW.esc(en ? '1. Modules, Pages & Sections' : '١. الوحدات والصفحات والأقسام') + '</strong>' +
            cat.modules.map(function (m) {
              var mOn = permState.modules.indexOf(m.id) >= 0;
              return '<div style="padding:0.45rem 0.6rem;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);display:grid;gap:0.35rem;">' +
                '<label class="adm-usr-check-label" style="display:flex;align-items:center;gap:0.45rem;width:auto;font-weight:700;">' +
                  '<input type="checkbox" class="adm-usr-check" data-perm-mod="' + m.id + '"' + (mOn ? ' checked' : '') + '>' +
                  '<span>' + AW.esc(en ? m.en : m.ar) + '</span>' +
                  (m.sensitive ? '<span class="status-pill status-pill-gold">' + AW.esc(en ? 'Sensitive' : 'حساس') + '</span>' : '') +
                '</label>' +
                (mOn ? '<div style="display:flex;flex-wrap:wrap;gap:0.4rem 0.75rem;padding-inline-start:1.3rem;font-size:0.76rem;">' +
                  m.pages.map(function (p) {
                    var pOn = permState.pages.indexOf(p) >= 0;
                    return '<label class="adm-usr-check-label" style="display:inline-flex;align-items:center;gap:0.3rem;width:auto;"><input type="checkbox" class="adm-usr-check" data-perm-page="' + p + '"' + (pOn ? ' checked' : '') + '><span>' + AW.esc(p.replace('.html', '')) + '</span></label>';
                  }).join('') +
                '</div>' : '') +
              '</div>';
            }).join('') +
          '</div>' +

          /* 2. Actions */
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.5rem;">' +
            '<strong style="font-size:0.86rem;">' + AW.esc(en ? '2. Action Permissions' : '٢. صلاحيات الإجراءات') + '</strong>' +
            '<div style="display:flex;flex-wrap:wrap;gap:0.45rem 0.85rem;">' +
              cat.actions.map(function (a) {
                return '<label class="adm-usr-check-label" style="display:inline-flex;align-items:center;gap:0.35rem;width:auto;"><input type="checkbox" class="adm-usr-check" data-perm-act="' + a.id + '"' + (permState.actions.indexOf(a.id) >= 0 ? ' checked' : '') + '><span>' + AW.esc(en ? a.en : a.ar) + '</span></label>';
              }).join('') +
            '</div>' +
          '</div>' +

          /* 3. Field-level Visibility */
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.5rem;">' +
            '<strong style="font-size:0.86rem;">' + AW.esc(en ? '3. Field-Level Access (Hidden / Read-Only / Editable)' : '٣. صلاحيات الحقول (مخفي / قراءة فقط / قابل للتعديل)') + '</strong>' +
            '<div class="adm-crt-form-grid">' +
              cat.fields.map(function (f) {
                var cur = permState.fieldStates[f.id] || 'readonly';
                return '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? f.en : f.ar) + '</label>' +
                  '<select class="adm-usr-select" data-perm-fld="' + f.id + '">' +
                    '<option value="hidden"' + (cur === 'hidden' ? ' selected' : '') + '>' + AW.esc(en ? 'Hidden' : 'مخفي') + '</option>' +
                    '<option value="readonly"' + (cur === 'readonly' ? ' selected' : '') + '>' + AW.esc(en ? 'Read-Only' : 'قراءة فقط') + '</option>' +
                    '<option value="editable"' + (cur === 'editable' ? ' selected' : '') + '>' + AW.esc(en ? 'Editable' : 'قابل للتعديل') + '</option>' +
                  '</select></div>';
              }).join('') +
            '</div>' +
          '</div>' +

          /* 4. Data Scope & Temporary Access */
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.55rem;">' +
            '<strong style="font-size:0.86rem;">' + AW.esc(en ? '4. Data Scope & Temporary Access' : '٤. نطاق البيانات والصلاحية المؤقتة') + '</strong>' +
            '<div class="adm-crt-form-grid">' +
              '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="perm-scope">' + AW.esc(en ? 'Data Scope' : 'نطاق البيانات') + '</label>' +
                '<select id="perm-scope" class="adm-usr-select">' +
                  '<option value="global"' + (permState.scope === 'global' ? ' selected' : '') + '>' + AW.esc(en ? 'Global (All Data)' : 'شامل (كل البيانات)') + '</option>' +
                  '<option value="organization"' + (permState.scope === 'organization' ? ' selected' : '') + '>' + AW.esc(en ? 'Organization' : 'المنظومة') + '</option>' +
                  '<option value="department"' + (permState.scope === 'department' ? ' selected' : '') + '>' + AW.esc(en ? 'Department Only' : 'القسم فقط') + '</option>' +
                  '<option value="assigned_customers"' + (permState.scope === 'assigned_customers' ? ' selected' : '') + '>' + AW.esc(en ? 'Assigned Customers Only' : 'العملاء المسندون فقط') + '</option>' +
                  '<option value="company_isolated"' + (permState.scope === 'company_isolated' ? ' selected' : '') + '>' + AW.esc(en ? 'Isolated Single Company' : 'شركة واحدة معزولة') + '</option>' +
                '</select></div>' +
              '<div class="adm-crt-field" style="align-self:end;"><label class="adm-usr-check-label" style="display:inline-flex;align-items:center;gap:0.4rem;width:auto;"><input type="checkbox" class="adm-usr-check" id="perm-temp-on"' + (permState.tempEnabled ? ' checked' : '') + '><span>' + AW.esc(en ? 'Temporary Timed Access (Auto-Expire)' : 'صلاحية مؤقتة بانتهاء تلقائي') + '</span></label></div>' +
            '</div>' +
            (permState.tempEnabled ? '<div class="adm-crt-form-grid">' +
              '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Start' : 'من') + '</label><input type="datetime-local" id="perm-t-start" class="adm-usr-input" value="' + AW.esc(permState.tempStart) + '"></div>' +
              '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Auto-Expire At' : 'تنتهي تلقائياً في') + '</label><input type="datetime-local" id="perm-t-end" class="adm-usr-input" value="' + AW.esc(permState.tempEnd) + '"></div>' +
            '</div>' : '') +
          '</div>' +
        '</section>' +

        /* Right: Live Interactive Permission Preview */
        '<section class="sls-card" id="crt-perm-preview" style="display:grid;gap:0.75rem;position:sticky;top:1rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">' +
            '<h2 class="sls-card-title">' + AW.esc(en ? 'Live Simulated User View' : 'المعاينة الحية لتجربة الحساب') + '</h2>' +
            '<span class="status-pill status-pill-navy">' + AW.esc(AW.formatNumber(visiblePages.length) + (en ? ' Pages Visible' : ' صفحات ظاهرة')) + '</span>' +
          '</div>' +
          '<p class="sls-card-subtitle" style="margin:0;">' + AW.esc(en ? 'Unauthorized pages, sections, and hidden fields are completely omitted from the simulated workspace.' : 'الصفحات والأقسام والحقول غير المصرح بها محذوفة تماماً من الواجهة المحاكاة أدناه.') + '</p>' +
          '<div class="adm-crt-preview-shell">' +
            '<div class="adm-crt-preview-nav">' +
              '<div style="font-size:0.72rem;font-weight:700;color:var(--color-text-muted);margin-bottom:0.25rem;">' + AW.esc(en ? 'Simulated Sidebar' : 'القائمة الجانبية المحاكاة') + '</div>' +
              (visiblePages.length === 0
                ? '<div style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc(en ? 'No pages accessible' : 'لا توجد صفحات متاحة') + '</div>'
                : visiblePages.map(function (p) {
                    return '<div style="font-size:0.74rem;padding:0.35rem 0.5rem;border-radius:var(--radius-sm);background:var(--color-surface-secondary);color:var(--color-text);font-weight:600;">' + AW.esc(p.replace('.html', '')) + '</div>';
                  }).join('')) +
            '</div>' +
            '<div style="padding:0.8rem;display:grid;gap:0.65rem;align-content:start;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.35rem;">' +
                '<strong style="font-size:0.84rem;">' + AW.esc(en ? 'Available Actions:' : 'الأزرار المتاحة:') + '</strong>' +
                '<div style="display:flex;flex-wrap:wrap;gap:0.3rem;">' +
                  permState.actions.map(function (a) {
                    var obj = cat.actions.find(function (x) { return x.id === a; });
                    return '<span class="status-pill status-pill-gold">' + AW.esc(obj ? (en ? obj.en : obj.ar) : a) + '</span>';
                  }).join('') +
                '</div>' +
              '</div>' +
              '<div style="font-size:0.78rem;"><strong>' + AW.esc(en ? 'Data Scope: ' : 'نطاق البيانات: ') + '</strong>' + AW.esc(D.translateEnum(permState.scope, en)) + '</div>' +
              '<div style="display:grid;gap:0.35rem;">' +
                '<strong style="font-size:0.8rem;">' + AW.esc(en ? 'Visible Fields (Hidden fields omitted):' : 'الحقول الظاهرة (المخفية محذوفة):') + '</strong>' +
                cat.fields.filter(function (f) { return permState.fieldStates[f.id] !== 'hidden'; }).map(function (f) {
                  var mode = permState.fieldStates[f.id] || 'readonly';
                  return '<div style="display:flex;justify-content:space-between;font-size:0.76rem;padding:0.32rem 0.55rem;border-radius:var(--radius-sm);background:var(--color-surface);border:1px solid var(--color-border);">' +
                    '<span>' + AW.esc(en ? f.en : f.ar) + '</span>' +
                    '<span class="status-pill status-pill-neutral">' + AW.esc(mode === 'editable' ? (en ? 'Editable' : 'قابل للتعديل') : (en ? 'Read-Only' : 'قراءة فقط')) + '</span>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    // Bind live reactivity
    document.getElementById('perm-back-dash').addEventListener('click', function () { SH.navigate('dashboard'); });
    document.getElementById('perm-tpl').addEventListener('change', function (e) { applyTemplate(e.target.value); render(); });
    document.getElementById('perm-actor').addEventListener('change', function (e) { permState.actorMode = e.target.value; render(); });
    document.getElementById('perm-scope').addEventListener('change', function (e) { permState.scope = e.target.value; render(); });
    document.getElementById('perm-temp-on').addEventListener('change', function (e) { permState.tempEnabled = e.target.checked; render(); });

    root.querySelectorAll('[data-perm-mod]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var id = cb.getAttribute('data-perm-mod');
        var mObj = cat.modules.find(function (m) { return m.id === id; });
        if (cb.checked) {
          if (permState.modules.indexOf(id) < 0) permState.modules.push(id);
          if (mObj) mObj.pages.forEach(function (p) { if (permState.pages.indexOf(p) < 0) permState.pages.push(p); });
        } else {
          permState.modules = permState.modules.filter(function (x) { return x !== id; });
        }
        render();
      });
    });

    root.querySelectorAll('[data-perm-page]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var p = cb.getAttribute('data-perm-page');
        if (cb.checked) { if (permState.pages.indexOf(p) < 0) permState.pages.push(p); }
        else permState.pages = permState.pages.filter(function (x) { return x !== p; });
        render();
      });
    });

    root.querySelectorAll('[data-perm-act]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var a = cb.getAttribute('data-perm-act');
        if (cb.checked) { if (permState.actions.indexOf(a) < 0) permState.actions.push(a); }
        else permState.actions = permState.actions.filter(function (x) { return x !== a; });
        render();
      });
    });

    root.querySelectorAll('[data-perm-fld]').forEach(function (s) {
      s.addEventListener('change', function () {
        permState.fieldStates[s.getAttribute('data-perm-fld')] = s.value;
        render();
      });
    });

    document.getElementById('perm-save-tpl').addEventListener('click', function () {
      var id = 'TPL-' + Date.now().toString().slice(-4);
      D.saveTemplate({
        id: id,
        name_ar: 'قالب مخصص (' + id + ')',
        name_en: 'Custom Role (' + id + ')',
        type: permState.type,
        sensitive: permState.modules.indexOf('accounts') >= 0 || permState.modules.indexOf('users_gov') >= 0,
        modules: permState.modules.slice(),
        actions: permState.actions.slice(),
        scope: permState.scope,
        fieldStates: Object.assign({}, permState.fieldStates)
      });
      permState.templateId = id;
      SH.showToast(en ? 'Role template saved' : 'تم حفظ قالب الصلاحيات المخصص');
      render();
    });
  }

  window.AdminCreateShell.register('permissions', render);
})();
