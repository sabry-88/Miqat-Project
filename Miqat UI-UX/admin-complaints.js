/* ==========================================================================
   Miqat Admin Workspace — Complaints desk
   --------------------------------------------------------------------------
   The complaints tables, the repo and the admin routes were built from the
   eight settled rules; this page is the desk that reads and moves them. Every
   number on it is computed by the repo (the breach against the desk's own
   three-day deadline, the fault decision written only at closure, the count
   against the company only for a closed complaint decided against it). Nothing
   here keeps a copy: each action posts to its route and the page re-reads.
   ========================================================================== */
(function () {
  'use strict';

  var state = {
    loaded: false,
    error: null,
    list: [],
    summary: {},
    filter: null,
    companies: [],
    customers: [],
    staff: []
  };

  var CATEGORY_AR = { service: 'خدمة', payment: 'دفع', delay: 'تأخير', conduct: 'سلوك', other: 'أخرى' };
  var CATEGORY_EN = { service: 'Service', payment: 'Payment', delay: 'Delay', conduct: 'Conduct', other: 'Other' };
  var TOPIC_AR = { booking: 'حجز', company: 'شركة', employee: 'موظف', unspecified: 'غير محدد' };
  var TOPIC_EN = { booking: 'Booking', company: 'Company', employee: 'Employee', unspecified: 'Unspecified' };
  var STATUS_AR = { new: 'جديدة', under_review: 'قيد المراجعة', resolved: 'مسوّاة', rejected: 'مرفوضة' };
  var STATUS_EN = { new: 'New', under_review: 'Under review', resolved: 'Resolved', rejected: 'Rejected' };

  function AW() { return window.AdminWorkspace; }
  function en() { return AW().isEn(); }
  function esc(v) { return AW().esc(v == null ? '' : String(v)); }

  function label(mapAr, mapEn, key) {
    if (!key) return '—';
    return en() ? (mapEn[key] || key) : (mapAr[key] || key);
  }

  function pill(text, cls) {
    return '<span class="status-pill ' + (cls || 'status-pill-slate') + '">' + esc(text) + '</span>';
  }

  function statusPill(row) {
    var cls = row.status === 'new' ? 'status-pill-blue'
      : row.status === 'under_review' ? 'status-pill-amber'
      : row.status === 'resolved' ? 'status-pill-navy' : 'status-pill-slate';
    return pill(label(STATUS_AR, STATUS_EN, row.status), cls);
  }

  function day(iso) {
    if (!iso) return '—';
    try { return AW().formatDate(iso); } catch (_) { return String(iso).slice(0, 10); }
  }

  function submitterOf(row) {
    if (row.submitter_kind === 'company') {
      return en() ? (row.submitter_company_en || row.submitter_company_ar || '—') : (row.submitter_company_ar || '—');
    }
    return row.submitter_name || '—';
  }

  function subjectCompany(row) {
    if (!row.subject_company_id) return en() ? 'Not recorded' : 'غير مسجلة';
    return en() ? (row.subject_company_ar || row.subject_company_en || '—') : (row.subject_company_ar || '—');
  }

  // ---------------------------------------------------------------- reads
  async function load() {
    state.error = null;
    try {
      var url = '/api/admin/complaints' + (state.filter ? '?status=' + encodeURIComponent(state.filter) : '');
      var res = await AW().apiFetch(url, { method: 'GET' });
      state.list = (res && res.data) || [];
      state.summary = (res && res.summary) || {};
      state.loaded = true;
    } catch (err) {
      state.loaded = false;
      state.list = [];
      state.summary = {};
      state.error = (err && err.message) || 'REQUEST_FAILED';
    }
    render();
  }

  async function loadPickers() {
    try {
      var comp = await AW().apiFetch('/api/admin/companies', { method: 'GET' });
      state.companies = (comp && comp.data) || [];
    } catch (_) { state.companies = []; }
    try {
      var users = await AW().apiFetch('/api/admin/users', { method: 'GET' });
      var all = (users && users.users) || [];
      state.customers = all.filter(function (u) { return u.role === 'customer'; });
      state.staff = all.filter(function (u) {
        return ['sales_employee', 'sales_agent', 'accounts_employee', 'accountant', 'admin', 'super_admin'].indexOf(u.role) !== -1;
      });
    } catch (_) { state.customers = []; state.staff = []; }
  }

  // ---------------------------------------------------------------- writes
  function post(url, body) {
    return AW().apiFetch(url, { method: 'POST', body: JSON.stringify(body || {}) })
      .then(function (res) { return { ok: true, res: res }; })
      .catch(function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  async function act(fn, okAr, okEn) {
    var out = await fn();
    if (!out.ok) {
      AW().showToast((en() ? 'Not done: ' : 'لم يتم: ') + out.error);
      return false;
    }
    AW().showToast(en() ? okEn : okAr);
    await load();
    return true;
  }

  // ---------------------------------------------------------------- modal
  function ensureModal() {
    var dlg = document.getElementById('cmp-modal');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'cmp-modal';
    dlg.className = 'adm-usr-dialog';
    dlg.innerHTML =
      '<div class="adm-usr-dialog-head">' +
        '<h1 class="sls-card-title" id="cmp-modal-title">--</h1>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="cmp-modal-x">&#10005;</button>' +
      '</div>' +
      '<div class="adm-usr-dialog-body" id="cmp-modal-body"></div>' +
      '<div class="adm-usr-dialog-foot" id="cmp-modal-foot"></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('#cmp-modal-x').addEventListener('click', function () { dlg.close(); });
    return dlg;
  }

  function openModal(title, body, foot, onMount) {
    var dlg = ensureModal();
    dlg.querySelector('#cmp-modal-title').textContent = title;
    dlg.querySelector('#cmp-modal-body').innerHTML = body;
    dlg.querySelector('#cmp-modal-foot').innerHTML = foot;
    if (typeof onMount === 'function') onMount(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
  }

  function field(labelText, inner) {
    return '<label class="adm-acc-label" style="display:block;margin:0.5rem 0 0.25rem;">' + esc(labelText) + '</label>' + inner;
  }

  function selectEl(id, options, selected) {
    return '<select id="' + id + '" class="adm-usr-search-input" style="padding-inline-start:0.75rem;">' +
      options.map(function (o) {
        return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(selected) ? ' selected' : '') + '>' + esc(o.text) + '</option>';
      }).join('') + '</select>';
  }

  function inputEl(id, type, value) {
    return '<input id="' + id + '" type="' + type + '" class="adm-usr-search-input" style="padding-inline-start:0.75rem;" value="' + esc(value || '') + '">';
  }

  // ---------------------------------------------------------------- record
  function openRecord() {
    var companyOptions = [{ value: '', text: en() ? 'Choose a company' : 'اختر شركة' }].concat(state.companies.map(function (c) {
      return { value: c.id, text: en() ? (c.name_en || c.name_ar) : c.name_ar };
    }));
    var customerOptions = [{ value: '', text: en() ? 'Choose a customer' : 'اختر عميلاً' }].concat(state.customers.map(function (u) {
      return { value: u.id, text: (u.name || '') + (u.phone ? ' — ' + u.phone : '') };
    }));
    var employeeOptions = [{ value: '', text: en() ? 'No employee named' : 'بدون موظف محدد' }].concat(state.staff.map(function (u) {
      return { value: u.id, text: (u.name || '') + ' — ' + (u.role || '') };
    }));
    var topicOptions = Object.keys(TOPIC_AR).map(function (k) { return { value: k, text: label(TOPIC_AR, TOPIC_EN, k) }; });
    var catOptions = Object.keys(CATEGORY_AR).map(function (k) { return { value: k, text: label(CATEGORY_AR, CATEGORY_EN, k) }; });

    var body =
      '<p class="sls-card-desc" style="margin-bottom:0.6rem;">' + esc(en()
        ? 'The complaint is recorded on the submitter\'s behalf. The first response falls due three calendar days after filing and counts against this desk, never against the company.'
        : 'الشكوى تُسجّل بالنيابة عن مقدّمها. الرد الأول يستحق بعد ثلاثة أيام تقويمية من التسجيل، ويُحتسب على المكتب لا على الشركة.') + '</p>' +
      field(en() ? 'Submitted by' : 'مقدّم الشكوى', selectEl('cmp-kind', [
        { value: 'customer', text: en() ? 'A customer' : 'عميل' },
        { value: 'company', text: en() ? 'A company' : 'شركة' }
      ], 'customer')) +
      '<div id="cmp-who-customer">' + field(en() ? 'Customer' : 'العميل', selectEl('cmp-person', customerOptions)) + '</div>' +
      '<div id="cmp-who-company" style="display:none;">' + field(en() ? 'Company' : 'الشركة', selectEl('cmp-company-submitter', companyOptions)) + '</div>' +
      field(en() ? 'Topic' : 'الموضوع', selectEl('cmp-topic', topicOptions, 'unspecified')) +
      field(en() ? 'Category' : 'التصنيف', selectEl('cmp-category', catOptions, 'service')) +
      field(en() ? 'What happened' : 'ما حدث', '<textarea id="cmp-details" class="adm-usr-search-input" style="padding:0.6rem 0.75rem;min-height:90px;"></textarea>') +
      field(en() ? 'Company responsible (optional)' : 'الشركة المسؤولة (اختياري)', selectEl('cmp-subject', companyOptions)) +
      field(en() ? 'Employee named (optional)' : 'الموظف المذكور (اختياري)', selectEl('cmp-employee', employeeOptions)) +
      field(en() ? 'Note for the record (optional)' : 'ملاحظة للسجل (اختياري)', inputEl('cmp-note', 'text', '')) +
      '<p class="sls-card-desc" style="margin-top:0.6rem;">' + esc(en()
        ? 'A complaint with no booking or payment link carries no responsible company until someone records one here, because how that company is identified without a link is not settled.'
        : 'الشكوى اللي مفيهاش ربط بحجز أو دفعة مش بتحمل شركة مسؤولة لحد ما حد يسجّلها هنا، لأن طريقة تحديد الشركة بدون رابط لسه غير محسومة.') + '</p>';

    openModal(en() ? 'Record a complaint' : 'تسجيل شكوى',
      body,
      '<button type="button" class="acc-btn acc-btn-secondary" id="cmp-rec-x">' + esc(en() ? 'Cancel' : 'إلغاء') + '</button>' +
      '<button type="button" class="acc-btn acc-btn-primary" id="cmp-rec-ok">' + esc(en() ? 'Record' : 'تسجيل') + '</button>',
      function (dlg) {
        var kind = dlg.querySelector('#cmp-kind');
        kind.addEventListener('change', function () {
          var isCompany = kind.value === 'company';
          dlg.querySelector('#cmp-who-customer').style.display = isCompany ? 'none' : 'block';
          dlg.querySelector('#cmp-who-company').style.display = isCompany ? 'block' : 'none';
        });
        dlg.querySelector('#cmp-rec-x').addEventListener('click', function () { dlg.close(); });
        dlg.querySelector('#cmp-rec-ok').addEventListener('click', async function () {
          var btn = dlg.querySelector('#cmp-rec-ok');
          var isCompany = kind.value === 'company';
          var payload = {
            submitter_kind: kind.value,
            person_id: isCompany ? null : dlg.querySelector('#cmp-person').value || null,
            company_id: isCompany ? dlg.querySelector('#cmp-company-submitter').value || null : null,
            topic: dlg.querySelector('#cmp-topic').value,
            category: dlg.querySelector('#cmp-category').value,
            details: dlg.querySelector('#cmp-details').value,
            subject_company_id: dlg.querySelector('#cmp-subject').value || null,
            subject_employee_user_id: dlg.querySelector('#cmp-employee').value || null,
            note: dlg.querySelector('#cmp-note').value || null
          };
          btn.disabled = true;
          var out = await post('/api/admin/complaints', payload);
          btn.disabled = false;
          if (!out.ok) { AW().showToast((en() ? 'Not recorded: ' : 'لم تُسجّل: ') + out.error); return; }
          dlg.close();
          AW().showToast(en() ? 'Complaint recorded.' : 'تم تسجيل الشكوى.');
          await load();
        });
      });
  }

  // ---------------------------------------------------------------- close
  function openClose(row) {
    var hasCompany = !!row.subject_company_id;
    var body =
      '<p class="sls-card-desc">' + esc(row.reference + ' — ' + submitterOf(row)) + '</p>' +
      field(en() ? 'Decision' : 'القرار', selectEl('cmp-decision', [
        { value: 'resolved', text: en() ? 'Resolved' : 'مسوّاة' },
        { value: 'rejected', text: en() ? 'Rejected' : 'مرفوضة' }
      ], 'resolved')) +
      (hasCompany
        ? field(en() ? 'Fault' : 'المسؤولية', selectEl('cmp-fault', [
            { value: 'none', text: en() ? 'No fault decision' : 'بدون قرار مسؤولية' },
            { value: 'company', text: en() ? 'Company is at fault' : 'الشركة مسؤولة' },
            { value: 'not_company', text: en() ? 'Company is not at fault' : 'الشركة غير مسؤولة' }
          ], 'none')) +
          '<p class="sls-card-desc">' + esc(en()
            ? 'Only a closed complaint decided against the company can ever count against it. Nothing here writes a compliance score, because none is built.'
            : 'الشكوى المقفولة واللي اتقرر إن الشركة مسؤولة فيها هي وحدها اللي ممكن تُحتسب على الشركة. الشاشة دي مش بتكتب أي تقييم التزام، لأنه غير مبني.') + '</p>'
        : '<p class="sls-card-desc">' + esc(en()
            ? 'No company is recorded on this complaint, so there is no fault decision to make: the decision belongs to a company.'
            : 'مفيش شركة مسجلة على الشكوى دي، فمفيش قرار مسؤولية يتاخد: القرار بيخص شركة.') + '</p>') +
      field(en() ? 'Note (optional)' : 'ملاحظة (اختياري)', inputEl('cmp-close-note', 'text', ''));

    openModal(en() ? 'Close the complaint' : 'إغلاق الشكوى',
      body,
      '<button type="button" class="acc-btn acc-btn-secondary" id="cmp-close-x">' + esc(en() ? 'Cancel' : 'إلغاء') + '</button>' +
      '<button type="button" class="acc-btn acc-btn-primary" id="cmp-close-ok">' + esc(en() ? 'Close it' : 'إغلاق') + '</button>',
      function (dlg) {
        dlg.querySelector('#cmp-close-x').addEventListener('click', function () { dlg.close(); });
        dlg.querySelector('#cmp-close-ok').addEventListener('click', async function () {
          var btn = dlg.querySelector('#cmp-close-ok');
          var payload = {
            decision: dlg.querySelector('#cmp-decision').value,
            note: dlg.querySelector('#cmp-close-note').value || null
          };
          var faultSel = dlg.querySelector('#cmp-fault');
          if (faultSel && faultSel.value !== 'none') payload.company_at_fault = faultSel.value === 'company';
          btn.disabled = true;
          var out = await post('/api/admin/complaints/' + encodeURIComponent(row.id) + '/close', payload);
          btn.disabled = false;
          if (!out.ok) { AW().showToast((en() ? 'Not closed: ' : 'لم تُغلق: ') + out.error); return; }
          dlg.close();
          AW().showToast(en() ? 'Complaint closed.' : 'تم إغلاق الشكوى.');
          await load();
        });
      });
  }

  // ---------------------------------------------------------------- render
  function kpi(labelText, value, note) {
    return '<article class="sls-card" style="padding:0.85rem 1rem;">' +
      '<div class="adm-usr-kpi-label">' + esc(labelText) + '</div>' +
      '<div style="font-size:1.5rem;font-weight:700;">' + esc(value) + '</div>' +
      (note ? '<div class="sls-card-desc" style="font-size:0.75rem;">' + esc(note) + '</div>' : '') +
      '</article>';
  }

  function rowActions(row) {
    var out = [];
    if (row.status === 'new') {
      out.push('<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-cmp-open="' + esc(row.id) + '">' +
        esc(en() ? 'Open for review' : 'فتح للمراجعة') + '</button>');
    }
    if (!row.first_response_at) {
      out.push('<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-cmp-answer="' + esc(row.id) + '">' +
        esc(en() ? 'Record first response' : 'تسجيل أول رد') + '</button>');
    }
    if (!row.closed) {
      out.push('<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-cmp-close="' + esc(row.id) + '">' +
        esc(en() ? 'Close' : 'إغلاق') + '</button>');
    }
    return out.join(' ') || '<span class="sls-card-desc">' + esc(en() ? 'Closed' : 'مغلقة') + '</span>';
  }

  function firstResponseCell(row) {
    if (row.first_response_at) {
      return '<div>' + esc(day(row.first_response_at)) + '</div>' +
        (row.first_response_breached ? pill(en() ? 'Late' : 'متأخر', 'status-pill-amber') : pill(en() ? 'In time' : 'في الموعد', 'status-pill-navy'));
    }
    return '<div>' + esc(en() ? 'Due ' : 'تستحق ') + esc(day(row.first_response_due_at)) + '</div>' +
      (row.first_response_breached ? pill(en() ? 'Breached' : 'تجاوز المدة', 'status-pill-amber') : pill(en() ? 'Open' : 'مفتوح', 'status-pill-blue'));
  }

  function render() {
    var root = document.getElementById('cmp-page-root');
    if (!root) return;
    if (!AW()) return;

    var s = state.summary || {};
    var filters = [
      { key: null, ar: 'الكل', en: 'All' },
      { key: 'new', ar: 'جديدة', en: 'New' },
      { key: 'under_review', ar: 'قيد المراجعة', en: 'Under review' },
      { key: 'resolved', ar: 'مسوّاة', en: 'Resolved' },
      { key: 'rejected', ar: 'مرفوضة', en: 'Rejected' }
    ];

    var head =
      '<section class="sls-card" style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;">' +
        '<div>' +
          '<h1 class="sls-card-title">' + esc(en() ? 'Complaints' : 'الشكاوى') + '</h1>' +
          '<p class="sls-card-desc" style="margin:0.35rem 0 0;">' + esc(en()
            ? 'Every row is read from the complaints table. The deadline is three calendar days from filing and counts against this desk; the fault decision is written only when a complaint is closed.'
            : 'كل صف مقروء من جدول الشكاوى. المهلة ثلاثة أيام تقويمية من التسجيل وبتُحتسب على المكتب، وقرار المسؤولية بيتكتب وقت الإغلاق فقط.') + '</p>' +
        '</div>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="cmp-record">' + esc(en() ? 'Record a complaint' : 'تسجيل شكوى') + '</button>' +
      '</section>' +
      '<div class="adm-usr-kpi-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0.75rem;margin:0.85rem 0;">' +
        kpi(en() ? 'Total' : 'الإجمالي', s.total == null ? 0 : s.total) +
        kpi(en() ? 'Open' : 'مفتوحة', s.open == null ? 0 : s.open, en() ? 'Not closed yet' : 'لم تُغلق بعد') +
        kpi(en() ? 'First response breached' : 'تجاوز مدة الرد الأول', s.breaches == null ? 0 : s.breaches, en() ? 'Counts against the desk' : 'تُحتسب على المكتب') +
        kpi(en() ? 'Decided against a company' : 'قرار ضد الشركة', s.against_company == null ? 0 : s.against_company, en() ? 'Closed, company at fault' : 'مغلقة والشركة مسؤولة') +
      '</div>' +
      '<section class="sls-card">' +
        '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.75rem;">' +
          filters.map(function (f) {
            var active = (state.filter || null) === f.key;
            return '<button type="button" class="acc-btn ' + (active ? 'acc-btn-primary' : 'acc-btn-secondary') + ' acc-btn-sm" data-cmp-filter="' + (f.key || '') + '">' +
              esc(en() ? f.en : f.ar) + '</button>';
          }).join('') +
        '</div>';

    var body;
    if (state.error) {
      body = '<p class="sls-card-desc" style="margin:0;">' + esc((en() ? 'The complaints could not be read: ' : 'تعذّر قراءة الشكاوى: ') + state.error) + '</p>';
    } else if (!state.loaded) {
      body = '<p class="sls-card-desc" style="margin:0;">' + esc(en() ? 'Reading the complaints...' : 'جارٍ قراءة الشكاوى...') + '</p>';
    } else if (!state.list.length) {
      body = '<p class="sls-card-desc" style="margin:0;">' + esc(en() ? 'No complaint is recorded under this filter.' : 'لا توجد شكاوى مسجلة تحت هذا الفلتر.') + '</p>';
    } else {
      body =
        '<div class="sls-table-wrap" style="overflow-x:auto;">' +
        '<table class="sls-table">' +
          '<thead><tr>' +
            '<th>' + esc(en() ? 'Reference' : 'المرجع') + '</th>' +
            '<th>' + esc(en() ? 'Submitted by' : 'مقدّم الشكوى') + '</th>' +
            '<th>' + esc(en() ? 'Topic / Category' : 'الموضوع / التصنيف') + '</th>' +
            '<th>' + esc(en() ? 'Company responsible' : 'الشركة المسؤولة') + '</th>' +
            '<th>' + esc(en() ? 'First response' : 'الرد الأول') + '</th>' +
            '<th>' + esc(en() ? 'Status' : 'الحالة') + '</th>' +
            '<th>' + esc(en() ? 'Actions' : 'إجراءات') + '</th>' +
          '</tr></thead><tbody>' +
          state.list.map(function (row) {
            return '<tr>' +
              '<td data-label="' + esc(en() ? 'Reference' : 'المرجع') + '"><strong>' + esc(row.reference) + '</strong><div class="sls-card-desc" style="font-size:0.72rem;">' + esc(day(row.created_at)) + '</div></td>' +
              '<td data-label="' + esc(en() ? 'Submitted by' : 'مقدّم الشكوى') + '">' + esc(submitterOf(row)) +
                '<div class="sls-card-desc" style="font-size:0.72rem;">' + esc(row.submitter_kind === 'company' ? (en() ? 'Company' : 'شركة') : (en() ? 'Customer' : 'عميل')) + '</div></td>' +
              '<td data-label="' + esc(en() ? 'Topic / Category' : 'الموضوع / التصنيف') + '">' + esc(label(TOPIC_AR, TOPIC_EN, row.topic)) + ' • ' + esc(label(CATEGORY_AR, CATEGORY_EN, row.category)) + '</td>' +
              '<td data-label="' + esc(en() ? 'Company responsible' : 'الشركة المسؤولة') + '">' + esc(subjectCompany(row)) +
                (row.company_at_fault == null ? '' : '<div style="margin-top:0.25rem;">' + pill(Number(row.company_at_fault) === 1 ? (en() ? 'At fault' : 'مسؤولة') : (en() ? 'Not at fault' : 'غير مسؤولة'), Number(row.company_at_fault) === 1 ? 'status-pill-amber' : 'status-pill-slate') + '</div>') + '</td>' +
              '<td data-label="' + esc(en() ? 'First response' : 'الرد الأول') + '">' + firstResponseCell(row) + '</td>' +
              '<td data-label="' + esc(en() ? 'Status' : 'الحالة') + '">' + statusPill(row) + '</td>' +
              '<td data-label="' + esc(en() ? 'Actions' : 'إجراءات') + '">' + rowActions(row) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>';
    }

    var notes =
      '<div style="display:grid;gap:0.4rem;margin-top:0.85rem;">' +
        '<p class="sls-card-desc" style="margin:0;">' + esc(en()
          ? 'What counts as the first response is not settled, so the button records the time it happened and claims nothing about what produced it.'
          : 'اللي بيتحسب «رد أول» لسه غير محسوم، فالزر بيسجل وقت الرد ومش بيدّعي حاجة عن اللي أنتجه.') + '</p>' +
        '<p class="sls-card-desc" style="margin:0;">' + esc(en()
          ? 'A customer files from the account page and a company from its dashboard, as itself. Those rows arrive here with the submitter recorded as themselves; the ones this desk records say so, and it is the desk that names a responsible company.'
          : 'العميل بيقدّم شكوته من صفحة حسابه، والشركة من لوحة تحكمها باسمها. الشكاوى دي بتوصل هنا ومقدّمها مسجّل بنفسه، واللي المكتب بيسجّلها بيبان إنها بالنيابة، والمكتب هو اللي بيحدد الشركة المسؤولة.') + '</p>' +
      '</div>';

    root.innerHTML = head + body + notes + '</section>';

    var rec = document.getElementById('cmp-record');
    if (rec) rec.addEventListener('click', openRecord);
    Array.prototype.forEach.call(root.querySelectorAll('[data-cmp-filter]'), function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-cmp-filter');
        state.filter = v || null;
        load();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-cmp-open]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-cmp-open');
        act(function () { return post('/api/admin/complaints/' + encodeURIComponent(id) + '/status', {}); },
          'تم فتح الشكوى للمراجعة.', 'Complaint opened for review.');
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-cmp-answer]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-cmp-answer');
        act(function () { return post('/api/admin/complaints/' + encodeURIComponent(id) + '/first-response', {}); },
          'تم تسجيل أول رد.', 'First response recorded.');
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-cmp-close]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-cmp-close');
        var row = state.list.filter(function (r) { return r.id === id; })[0];
        if (row) openClose(row);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!window.AdminWorkspace) return;
    try { await AW().init({ pageTitleAr: 'الشكاوى | مركز تحكم ميقات', pageTitleEn: 'Complaints | Miqat Admin' }); } catch (_) {}
    await loadPickers();
    await load();
    if (AW().onRefresh) AW().onRefresh(load);
  });
})();
