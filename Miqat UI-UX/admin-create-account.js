/* ==========================================================================
   Miqat Admin Workspace — Dedicated Create Account Page
   Restricted to authorized administrators; sensitive role assignment requires Super Admin.
   ========================================================================== */
(function () {
  'use strict';

  function isSuperAdmin() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    if (!u) return true; // Mock owner session ADM-1 defaults to Super Admin unless downgraded
    return u.id === 'ADM-1' || u.sub_type === 'super_admin' || u.is_super_admin === true || u.role === 'admin';
  }

  function render() {
    var root = document.getElementById('crt-page-root');
    if (!root || !window.AdminWorkspace || !window.AdminUsersData || !window.AdminUsersShell) return;
    var AW = window.AdminWorkspace;
    var D = window.AdminUsersData;
    var en = AW.isEn();
    var st = D.getState();
    var superAdmin = isSuperAdmin();

    if (!superAdmin) {
      root.innerHTML =
        '<section class="sls-card">' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Create Account — Restricted' : 'إنشاء حساب جديد — صلاحية مقيدة') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Only authorized Super Admin users can provision accounts and assign roles.' : 'هذه الصفحة مخصصة للمشرف العام (Super Admin) فقط لإنشاء الحسابات وتعيين الصلاحيات.') + '</p>' +
          '<a href="admin-users-dashboard.html" class="acc-btn acc-btn-primary acc-btn-sm" style="margin-top:0.75rem;">' + AW.esc(en ? 'Back to All Users' : 'العودة إلى جميع المستخدمين') + '</a>' +
        '</section>';
      return;
    }

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Create New Account' : 'إنشاء حساب جديد') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Provision an independent login account linked to a Person identity without merging existing accounts.' : 'إنشاء حساب دخول مستقل وربطه بهوية شخص دون دمج الحسابات القائمة.') + '</p>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-users-directory.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Directory' : 'العودة إلى الدليل') + '</a>' +
        '</div>' +
      '</div>' +
      '<section class="sls-card">' +
        '<form id="crt-acc-form" style="display:grid;gap:1rem;">' +
          '<div class="adm-usr-2col">' +
            '<div>' +
              '<label class="adm-usr-kpi-label" for="ca-person">' + AW.esc(en ? 'Link to Person Identity' : 'ربط بهوية شخص') + '</label>' +
              '<select id="ca-person" class="adm-usr-select" style="width:100%;margin-top:0.35rem;">' +
                '<option value="">' + AW.esc(en ? '+ Create New Person Identity' : '+ إنشاء هوية شخص جديدة') + '</option>' +
                st.persons.map(function (p) { return '<option value="' + p.id + '">' + AW.esc(en ? p.name_en : p.name_ar) + '</option>'; }).join('') +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label class="adm-usr-kpi-label" for="ca-cat">' + AW.esc(en ? 'Account Category' : 'فئة الحساب') + '</label>' +
              '<select id="ca-cat" class="adm-usr-select" style="width:100%;margin-top:0.35rem;">' +
                '<option value="customer">' + AW.esc(en ? 'Customer' : 'عميل') + '</option>' +
                '<option value="sales_employee">' + AW.esc(en ? 'Sales Employee' : 'موظف مبيعات') + '</option>' +
                '<option value="accounts_employee">' + AW.esc(en ? 'Accounts Employee' : 'موظف حسابات') + '</option>' +
                '<option value="company_rep">' + AW.esc(en ? 'Company Representative' : 'ممثل شركة') + '</option>' +
                '<option value="admin">' + AW.esc(en ? 'Admin Account' : 'حساب إداري') + '</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="adm-usr-3col">' +
            '<div><label class="adm-usr-kpi-label" for="ca-name-ar">' + AW.esc(en ? 'Full Name (Arabic)' : 'الاسم الكامل (عربي)') + '</label>' +
              '<input id="ca-name-ar" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-top:0.35rem;" placeholder="' + AW.esc(en ? 'Arabic name' : 'مثال: كريم سامي') + '"></div>' +
            '<div><label class="adm-usr-kpi-label" for="ca-phone">' + AW.esc(en ? 'Phone Number (Primary Login)' : 'رقم الهاتف (المعرف الأساسي)') + '</label>' +
              '<input id="ca-phone" type="tel" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-top:0.35rem;" placeholder="01012345678" required></div>' +
            '<div><label class="adm-usr-kpi-label" for="ca-email">' + AW.esc(en ? 'Email Address' : 'البريد الإلكتروني') + '</label>' +
              '<input id="ca-email" type="email" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-top:0.35rem;" placeholder="name@miqat.local"></div>' +
          '</div>' +
          '<div class="adm-usr-3col">' +
            '<div><label class="adm-usr-kpi-label" for="ca-name-en">' + AW.esc(en ? 'Full Name (English)' : 'الاسم الكامل (إنجليزي)') + '</label>' +
              '<input id="ca-name-en" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-top:0.35rem;" placeholder="' + AW.esc(en ? 'English name' : 'الاسم بالإنجليزية (اختياري)') + '"></div>' +
            '<div><label class="adm-usr-kpi-label" for="ca-password">' + AW.esc(en ? 'Initial Password (min 9 chars, letter + digit + symbol)' : 'كلمة المرور الأولية (٩+ أحرف، حرف + رقم + رمز)') + '</label>' +
              '<input id="ca-password" type="password" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-top:0.35rem;" required></div>' +
            '<div></div>' +
          '</div>' +
          '<div class="adm-usr-2col">' +
            '<div>' +
              '<label class="adm-usr-kpi-label" for="ca-role">' + AW.esc(en ? 'Assigned Role (Super Admin Only)' : 'الدور الوظيفي المعتمد (للمشرف العام)') + '</label>' +
              '<select id="ca-role" class="adm-usr-select" style="width:100%;margin-top:0.35rem;">' +
                st.roles.map(function (r) { return '<option value="' + r.id + '">' + AW.esc(en ? r.name_en : r.name_ar) + '</option>'; }).join('') +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label class="adm-usr-kpi-label" for="ca-status">' + AW.esc(en ? 'Initial Account Status' : 'الحالة الأولية للحساب') + '</label>' +
              '<select id="ca-status" class="adm-usr-select" style="width:100%;margin-top:0.35rem;">' +
                '<option value="pending_activation">' + AW.esc(en ? 'Pending Activation' : 'بانتظار التفعيل') + '</option>' +
                '<option value="active">' + AW.esc(en ? 'Active' : 'نشط') + '</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<label class="adm-usr-check-label"><input type="checkbox" id="ca-mfa" class="adm-usr-check" checked><span>' + AW.esc(en ? 'Require two-factor verification on first sign-in (Simulated)' : 'إلزام التحقق الثنائي عند أول تسجيل دخول (محاكاة)') + '</span></label>' +
          '<div><label class="adm-usr-kpi-label" for="ca-notes">' + AW.esc(en ? 'Administrative Notes' : 'ملاحظات إدارية') + '</label>' +
            '<textarea id="ca-notes" class="adm-usr-textarea" style="margin-top:0.35rem;" placeholder="' + AW.esc(en ? 'Optional notes...' : 'ملاحظات اختيارية حول إنشاء الحساب...') + '"></textarea></div>' +
          '<div class="adm-acc-row-actions">' +
            '<button type="submit" class="acc-btn acc-btn-primary">' + AW.esc(en ? 'Create Independent Account' : 'إنشاء الحساب المستقل') + '</button>' +
            '<a href="admin-users-dashboard.html" class="acc-btn acc-btn-secondary">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</a>' +
          '</div>' +
        '</form>' +
      '</section>';

    document.getElementById('crt-acc-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var pId = document.getElementById('ca-person').value;
      var nameAr = document.getElementById('ca-name-ar').value.trim();
      var nameEn = document.getElementById('ca-name-en').value.trim();
      var phoneVal = document.getElementById('ca-phone').value.trim();
      var passwordVal = document.getElementById('ca-password').value;
      var catVal = document.getElementById('ca-cat').value;
      var statusVal = document.getElementById('ca-status').value;

      if ((!pId && !nameAr) || !phoneVal || !passwordVal) {
        AW.showToast(en ? 'Name, phone number, and password are required.' : 'يرجى إدخال الاسم ورقم الهاتف وكلمة المرور.');
        return;
      }

      var roleBackendMap = {
        customer: 'customer',
        sales_employee: 'sales_employee',
        accounts_employee: 'accounts_employee',
        company_rep: 'company',
        admin: 'admin'
      };
      var mappedRole = roleBackendMap[catVal] || 'customer';
      var mappedStatus = statusVal === 'pending_activation' ? 'pending_review' : 'active';

      try {
        var apiRes = await AW.apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            name: nameAr || nameEn || phoneVal,
            nameEn: nameEn || nameAr || null,
            phone: phoneVal,
            email: document.getElementById('ca-email').value.trim() || null,
            role: mappedRole,
            status: mappedStatus,
            password: passwordVal
          })
        });
        if (apiRes && apiRes.success && apiRes.user) {
          await D.syncFromBackend();
          AW.showToast(en ? 'Account created in database successfully.' : 'تم إنشاء الحساب وحفظه في قاعدة البيانات بنجاح.');
          setTimeout(function () { window.location.href = 'admin-users-directory.html'; }, 450);
        }
      } catch (err) {
        AW.showToast((en ? 'Error creating account: ' : 'تعذر إنشاء الحساب: ') + (err && err.message ? err.message : 'ERROR'));
      }
    });
  }

  window.AdminUsersShell.mountPage('admin-create-account.html', render);
})();
