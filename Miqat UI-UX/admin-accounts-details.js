/* ==========================================================================
   Miqat Admin Workspace — Page 2: Accounts Independent Details Controller
   Supports: ?entity=operation|employee|customer|company&id=...

   Every figure on this page comes from the route the accounts area already
   reads: /api/accounts/team for a person, /api/accounts/operations for an
   operation, /api/accounts/overview for the customer rows and the company list.
   A record the database does not hold says so; the page never falls back to a
   catalogue row to fill the screen.
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  if (!AW) return;

  var params = new URLSearchParams(window.location.search);
  var entity = params.get('entity') || 'operation';
  var id = params.get('id') || '';

  var live = { team: null, operations: null, overview: null, loaded: false, error: null };

  function en() { return AW.isEn(); }
  function dash(v, fn) {
    if (v === null || v === undefined || v === '') return en() ? 'not recorded' : 'غير مسجل';
    return fn(v);
  }
  function money(piastres) {
    return AW.formatNumber(Math.round(Number(piastres || 0)) / 100) + ' ' + (en() ? 'EGP' : 'ج.م');
  }
  function backBar() {
    return '<div class="adm-acc-emp-foot" style="margin-bottom:1rem;">' +
      '<a href="admin-accounts-dashboard.html" class="acc-btn acc-btn-secondary acc-btn-sm">' +
        (en() ? '← Back to Accounts Dashboard' : '→ العودة إلى لوحة الحسابات') +
      '</a>' +
    '</div>';
  }
  function setCrumb(text) {
    var bc = document.getElementById('adm-det-breadcrumb');
    if (bc) bc.textContent = text || '—';
  }
  function notFound(ar, enT) {
    return backBar() +
      '<section class="sls-card">' +
        '<h1 class="sls-card-title">' + AW.esc(en() ? enT : ar) + '</h1>' +
        '<p class="sls-card-desc">' + AW.esc(en()
          ? 'This record is not in the database, so there is nothing to show for it.'
          : 'هذا السجل غير موجود في قاعدة البيانات، فلا يوجد ما يُعرض عنه.') + '</p>' +
      '</section>';
  }
  function kv(label, valueHtml) {
    return '<div class="adm-det-kv"><span>' + AW.esc(label) + '</span><strong>' + valueHtml + '</strong></div>';
  }
  function statusPill(text) {
    return '<span class="status-pill status-pill-slate">' + AW.esc(text || '—') + '</span>';
  }

  // ---------------------------------------------------------------- operation
  var OP_KIND = {
    collection: { ar: 'تحصيل', en: 'Collection' },
    refund: { ar: 'استرداد', en: 'Refund' },
    settlement: { ar: 'تسوية', en: 'Settlement' },
    reconciliation: { ar: 'مطابقة', en: 'Reconciliation' },
    adjustment: { ar: 'تسوية يدوية', en: 'Adjustment' }
  };

  function renderOperation(op) {
    var kind = OP_KIND[op.kind] || { ar: op.kind, en: op.kind };
    setCrumb(op.reference);
    return backBar() +
      '<div class="adm-det-grid">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head">' +
            '<div>' +
              '<h1 class="sls-card-title">' + AW.esc(en() ? (op.title_en || op.title_ar) : op.title_ar) + '</h1>' +
              '<p class="sls-card-desc">' + AW.esc(op.reference) + ' • ' + AW.esc(op.id) + '</p>' +
            '</div>' +
            statusPill(op.status) +
          '</div>' +
          '<div class="adm-det-kv-grid">' +
            kv(en() ? 'Amount' : 'القيمة المالية', AW.esc(money(op.amount_piastres))) +
            kv(en() ? 'Kind' : 'النوع', AW.esc(en() ? kind.en : kind.ar)) +
            kv(en() ? 'Accounts operation deadline' : 'مهلة عملية الحسابات', AW.esc(op.sla_due_at ? AW.formatDateTime(op.sla_due_at) : (en() ? 'not set' : 'غير محددة'))) +
            kv(en() ? 'Customer' : 'العميل', AW.esc(op.customer_name || '—')) +
            kv(en() ? 'Partner Company' : 'الشركة الشريكة', AW.esc((en() ? op.company_name_en : op.company_name_ar) || '—')) +
            kv(en() ? 'Created' : 'أُنشئت', AW.esc(op.created_at ? AW.formatDateTime(op.created_at) : '—')) +
          '</div>' +
        '</section>' +
        '<aside class="sls-card">' +
          '<h2 class="sls-card-title">' + AW.esc(en() ? 'Decision' : 'القرار') + '</h2>' +
          '<p class="sls-card-desc">' + AW.esc(en()
            ? 'No route records a decision on an accounts operation yet, so this page offers none rather than a button that saves nothing.'
            : 'لا يوجد مسار يسجل قراراً على عملية حسابات بعد، فالصفحة لا تعرض زراً لا يحفظ شيئاً.') + '</p>' +
        '</aside>' +
      '</div>';
  }

  // ----------------------------------------------------------------- employee
  function renderEmployee(t) {
    var ops = (live.operations || []).filter(function (o) { return o.assigned_user_id === t.id; });
    setCrumb(en() ? t.name_en : t.name_ar);
    var opsList = ops.length
      ? '<ul class="adm-det-checklist">' + ops.map(function (o) {
          return '<li><a class="adm-acc-link" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(o.id) + '">' + AW.esc(o.reference) + ' — ' + AW.esc(en() ? (o.title_en || o.title_ar) : o.title_ar) + '</a>' +
            statusPill(o.status) + '</li>';
        }).join('') + '</ul>'
      : '<p class="sls-card-desc">' + AW.esc(en() ? 'No operation in the queue is assigned to this person.' : 'لا توجد عملية في الطابور مسندة لهذا الشخص.') + '</p>';

    return backBar() +
      '<div class="adm-det-grid">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head">' +
            '<div>' +
              '<h1 class="sls-card-title">' + AW.esc(en() ? (t.name_en || t.name_ar) : t.name_ar) + '</h1>' +
              '<p class="sls-card-desc">' + AW.esc(t.role || '') + (t.employee_code ? ' • ' + AW.esc(t.employee_code) : '') + '</p>' +
            '</div>' +
            statusPill(t.online ? (en() ? 'Online' : 'متصل') : (en() ? 'Offline' : 'غير متصل')) +
          '</div>' +
          '<div class="adm-det-kv-grid">' +
            kv(en() ? 'Completed today' : 'المنجز اليوم', AW.formatNumber(Number(t.completed_today) || 0)) +
            kv(en() ? 'Average recorded task duration' : 'متوسط زمن المهام المسجلة', AW.esc(dash(t.avg_exec_min, function (v) { return AW.formatNumber(v) + (en() ? ' min' : ' دقيقة'); }))) +
            kv(en() ? 'Request deadline compliance' : 'الالتزام بمهلة الطلب', AW.esc(dash(t.sla_compliance_pct, function (v) { return AW.formatNumber(v) + '%'; }))) +
            kv(en() ? 'Operational error rate' : 'معدل الأخطاء', AW.esc(dash(t.error_rate_pct, function (v) { return AW.formatNumber(v) + '%'; }))) +
            kv(en() ? 'Active tasks' : 'المهام الجارية', AW.formatNumber(Number(t.active_tasks) || 0)) +
          '</div>' +
          '<h2 class="adm-acc-chart-title" style="margin:1rem 0 0.55rem;">' + AW.esc(en() ? 'Assigned operations' : 'العمليات المسندة') + '</h2>' +
          opsList +
        '</section>' +
        '<aside class="sls-card">' +
          '<h2 class="sls-card-title">' + AW.esc(en() ? 'Where these figures come from' : 'من أين جاءت هذه الأرقام') + '</h2>' +
          '<p class="sls-card-desc">' + AW.esc(en()
            ? 'The duration figures are the measured duration of tasks that have a recorded start and finish; they are not hours worked, and a task with no recorded interval shows nothing rather than a zero. The queue depth comes from accounts_operations. An accounts employee has no fixed shift, so no shift window is shown here.'
            : 'أرقام الزمن هي زمن المهام التي لها بداية ونهاية مسجلتان، وليست ساعات عمل؛ والمهمة بلا فترة مسجلة لا تُعرض لها قيمة بدل صفر. عمق الطابور من accounts_operations. موظف الحسابات ليس له وردية ثابتة، لذلك لا تُعرض وردية هنا.') + '</p>' +
        '</aside>' +
      '</div>';
  }

  // ------------------------------------------------------- customer & company
  function renderCustomer(row) {
    setCrumb(row.customer_name || row.name_ar || row.name);
    return backBar() +
      '<section class="sls-card">' +
        '<div class="sls-card-head">' +
          '<div>' +
            '<h1 class="sls-card-title">' + AW.esc(row.customer_name || row.name_ar || row.name || row.id) + '</h1>' +
            '<p class="sls-card-desc">' + AW.esc(row.phone || '—') + '</p>' +
          '</div>' +
          statusPill(row.status) +
        '</div>' +
        '<div class="adm-det-kv-grid">' +
          kv(en() ? 'Request reference' : 'رقم الطلب', AW.esc(row.reference || row.id || '—')) +
          kv(en() ? 'Program' : 'البرنامج', AW.esc(row.program_name || row.program || '—')) +
          kv(en() ? 'Request status' : 'حالة الطلب', AW.esc(row.status || '—')) +
          kv(en() ? 'Value' : 'القيمة', AW.esc(row.amount_piastres === undefined ? '—' : money(row.amount_piastres))) +
        '</div>' +
        '<p class="sls-card-desc" style="margin-top:0.8rem;">' + AW.esc(en()
          ? 'A customer has no separate accounts record: the rows shown are the request rows the accounts area reads from the requests table.'
          : 'لا يوجد سجل حسابات منفصل للعميل: الصفوف المعروضة هي صفوف الطلبات التي تقرأها مساحة الحسابات من جدول الطلبات.') + '</p>' +
      '</section>';
  }

  function renderCompany(c) {
    setCrumb(en() ? (c.company_name_en || c.name_ar) : (c.name_ar || c.company_name));
    return backBar() +
      '<section class="sls-card">' +
        '<div class="sls-card-head">' +
          '<div>' +
            '<h1 class="sls-card-title">' + AW.esc((en() ? (c.company_name_en || c.name_ar) : (c.name_ar || c.company_name)) || c.id) + '</h1>' +
            '<p class="sls-card-desc">' + AW.esc(c.governorate || '—') + '</p>' +
          '</div>' +
          statusPill(c.status) +
        '</div>' +
        '<div class="adm-det-kv-grid">' +
          kv(en() ? 'Phone' : 'الهاتف', AW.esc(c.phone || '—')) +
          kv(en() ? 'Status' : 'الحالة', AW.esc(c.status || '—')) +
          kv(en() ? 'Agreement status' : 'حالة الاتفاقية', AW.esc(c.contract_status || (en() ? 'not recorded' : 'غير مسجلة'))) +
          kv(en() ? 'Application' : 'طلب الانضمام', AW.esc(c.application_status || '—')) +
        '</div>' +
        '<p class="sls-card-desc" style="margin-top:0.8rem;">' + AW.esc(en()
          ? 'These are the company rows the accounts overview returns. Volume and payouts are counted on the profits pages, from their own tables.'
          : 'هذه صفوف الشركات التي يرجعها ملخص الحسابات. حجم المبيعات والمستحقات تُحسب في صفحات الأرباح من جداولها.') + '</p>' +
      '</section>';
  }

  // -------------------------------------------------------------------- draw
  function draw() {
    var box = document.getElementById('adm-det-container');
    if (!box) return;
    document.title = en() ? 'Accounts Details | Miqat Control Center' : 'تفاصيل الحسابات | مركز تحكم ميقات';

    if (!live.loaded) {
      box.innerHTML = backBar() + '<section class="sls-card"><p class="sls-card-desc">' +
        AW.esc(en() ? 'Reading the record from the database...' : 'جارٍ قراءة السجل من قاعدة البيانات...') + '</p></section>';
      return;
    }
    if (live.error) {
      box.innerHTML = backBar() + '<section class="sls-card"><p class="sls-card-desc">' +
        AW.esc(en() ? 'The database did not answer, so nothing is shown rather than a stand-in record.' : 'قاعدة البيانات لم تُجب، فما يُعرض شيء بدلاً منها.') + '</p></section>';
      return;
    }

    if (entity === 'employee') {
      var person = (live.team || []).filter(function (t) { return t.id === id; })[0];
      box.innerHTML = person ? renderEmployee(person) : notFound('الموظف غير موجود في قاعدة البيانات', 'This person is not in the database');
    } else if (entity === 'customer') {
      var rows = (live.overview && live.overview.requests) || [];
      var req = rows.filter(function (r) {
        return (r.id && r.id === id) || (r.customer_id && r.customer_id === id) || (r.person_id && r.person_id === id);
      })[0];
      box.innerHTML = req ? renderCustomer(req) : notFound('العميل غير موجود في قاعدة البيانات', 'This customer is not in the database');
    } else if (entity === 'company') {
      var comps = (live.overview && live.overview.companies) || [];
      var comp = comps.filter(function (c) { return c.id === id; })[0];
      box.innerHTML = comp ? renderCompany(comp) : notFound('الشركة غير موجودة في قاعدة البيانات', 'This company is not in the database');
    } else {
      var op = (live.operations || []).filter(function (o) { return o.id === id; })[0];
      box.innerHTML = op ? renderOperation(op) : notFound('العملية غير موجودة في قاعدة البيانات', 'This operation is not in the database');
    }
  }

  function load() {
    var AW = window.AdminWorkspace;
    return Promise.all([
      AW.apiFetch('/api/accounts/team', { method: 'GET' }).catch(function () { return null; }),
      AW.apiFetch('/api/accounts/operations?limit=200', { method: 'GET' }).catch(function () { return null; }),
      AW.apiFetch('/api/accounts/overview', { method: 'GET' }).catch(function () { return null; })
    ]).then(function (res) {
      var team = res[0], ops = res[1], overview = res[2];
      if (!team && !ops && !overview) { live.error = 'READ_FAILED'; }
      live.team = (team && team.team) || [];
      live.operations = (ops && ops.operations) || [];
      live.overview = overview || null;
      live.loaded = true;
      draw();
    }).catch(function () {
      live.error = 'READ_FAILED';
      live.loaded = true;
      draw();
    });
  }

  AW.init().then(function () {
    draw();
    load();
    AW.onRefresh(function () { load(); });
  }).catch(function () {});
})();
