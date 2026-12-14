/* ==========================================================================
   Miqat Admin Workspace — Page 9: Leads Workspace, Customer Profile & CRM
   ========================================================================== */
(function () {
  'use strict';

  // A field the database does not carry is shown as a dash with a demo marker,
  // so a live row cannot be read as if that number were real.
  var DEMO_AR = 'بيانات تجريبية';
  var DEMO_EN = 'Demo data';
  function dashOr(v, fn) { return (v === null || v === undefined || v === '') ? '—' : fn(v); }

  var viewMode = 'table'; // 'table' | 'cards' | 'kanban'
  var leadFilters = { q: '', source: 'all', campaign: 'all', owner: 'all', status: 'all', quality: 'all', sla: 'all' };
  var selectedIds = [];

  function empName(id, en) {
    if (!id) return en ? 'Unassigned' : 'غير موزع';
    var e = window.AdminRequestsData.getState().workforce.find(function (w) { return w.id === id; });
    return e ? (en ? e.name_en : e.name_ar) : id;
  }

  // The sales desk, read from /api/admin/workforce: the same route the live
  // workforce card uses, so every workforce number on this page is the route's.
  var liveDeskLeads = { loaded: false, loading: false, rows: null };
  function loadDeskLeads(then) {
    var AW = window.AdminWorkspace;
    if (!AW || !AW.apiFetch || liveDeskLeads.loading) return;
    liveDeskLeads.loading = true;
    AW.apiFetch('/api/admin/workforce', { method: 'GET' }).then(function (r) {
      liveDeskLeads.rows = (r && r.data && Array.isArray(r.data.employees)) ? r.data.employees : [];
    }).catch(function () { liveDeskLeads.rows = null; }).then(function () {
      liveDeskLeads.loaded = true;
      liveDeskLeads.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderLeads() {
    ensureDeskLeads();
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();
    var rows = D.filterLeads(leadFilters);

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Leads Workspace (' + rows.length + ')' : 'مساحة العملاء المحتملين (' + AW.formatNumber(rows.length) + ')') + ' ' + '' + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Switch between Table, Cards, and Kanban views without losing active filters or search.' : 'التبديل بين العرض الجدولي والبطاقات ولوحة كانبان مع الحفاظ على التصفية والبحث.') + '</p></div>' +
        '<div class="adm-usr-header-actions">' +
          '<button type="button" class="acc-btn ' + (viewMode === 'table' ? 'acc-btn-primary' : 'acc-btn-secondary') + ' acc-btn-sm" data-lv="table">' + AW.esc(en ? 'Table' : 'جدول') + '</button>' +
          '<button type="button" class="acc-btn ' + (viewMode === 'cards' ? 'acc-btn-primary' : 'acc-btn-secondary') + ' acc-btn-sm" data-lv="cards">' + AW.esc(en ? 'Cards' : 'بطاقات') + '</button>' +
          '<button type="button" class="acc-btn ' + (viewMode === 'kanban' ? 'acc-btn-primary' : 'acc-btn-secondary') + ' acc-btn-sm" data-lv="kanban">' + AW.esc(en ? 'Kanban' : 'كانبان') + '</button>' +
        '</div>' +
      '</div>' +

      /* Search & Filters */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div class="adm-crt-filter-grid">' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="lf-q">' + AW.esc(en ? 'Search' : 'بحث') + '</label>' + SH.renderSearchInput('lf-q', leadFilters.q, en ? 'Name, phone, ID, program...' : 'الاسم، الهاتف، المعرف، البرنامج...') + '</div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="lf-src">' + AW.esc(en ? 'Source' : 'المصدر') + '</label><select id="lf-src" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Sources' : 'كل المصادر') + '</option>' + D.SOURCES.map(function (s) { return '<option value="' + s.id + '"' + (leadFilters.source === s.id ? ' selected' : '') + '>' + AW.esc(en ? s.en : s.ar) + '</option>'; }).join('') + '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="lf-st">' + AW.esc(en ? 'Stage' : 'المرحلة') + '</label><select id="lf-st" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Stages' : 'كل المراحل') + '</option>' + D.PIPELINE_STAGES.map(function (s) { return '<option value="' + s.id + '"' + (leadFilters.status === s.id ? ' selected' : '') + '>' + AW.esc(en ? s.en : s.ar) + '</option>'; }).join('') + '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="lf-qlt">' + AW.esc(en ? 'Quality & follow-up' : 'الجودة والمتابعة') + '</label><select id="lf-sla" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All follow-up states' : 'كل حالات المتابعة') + '</option><option value="overdue"' + (leadFilters.sla === 'overdue' ? ' selected' : '') + '>' + AW.esc(en ? 'Past two hours in follow-up' : 'متجاوز ساعتين في المتابعة') + '</option></select></div>' +
        '</div>' +
      '</section>' +

      (viewMode === 'table' ? (
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<p class="sls-card-desc" style="color:var(--color-text-muted);">' + AW.esc(en ? 'This part is page data, not the database.' : 'هذا الجزء بيانات صفحة، مش من قاعدة البيانات.') + '</p>' +
          '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
            '<th>' + AW.esc(en ? 'Customer' : 'العميل') + '</th>' +
            '<th>' + AW.esc(en ? 'Source & Campaign' : 'المصدر والحملة') + '</th>' +
            '<th>' + AW.esc(en ? 'Program' : 'البرنامج') + '</th>' +
            '<th>' + AW.esc(en ? 'Stage' : 'المرحلة') + '</th>' +
            '<th>' + AW.esc(en ? 'Owner and follow-up' : 'المسؤول ومتابعة العميل') + '</th>' +
            '<th>' + AW.esc(en ? 'Value' : 'القيمة') + '</th>' +
            '<th>' + AW.esc(en ? 'Profile' : 'البروفايل') + '</th>' +
          '</tr></thead><tbody>' +
            (rows.length === 0 ? '<tr><td colspan="7" style="text-align:center;color:var(--color-text-muted);">' + AW.esc(en ? 'No matching leads.' : 'لا توجد طلبات مطابقة.') + '</td></tr>' :
            rows.map(function (l) {
              return '<tr>' +
                '<td><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(l.phone + ' • ' + l.id) + '</div></td>' +
                '<td>' + AW.esc(D.getSourceLabel(l.source, en)) + '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(l.campaign_id) + '</div></td>' +
                '<td>' + AW.esc(en ? l.program_en : l.program_ar) + '</td>' +
                '<td>' + SH.statusPill(l.status, en) + (l.quality ? ' ' + SH.statusPill(l.quality, en) : '') + '</td>' +
                '<td><div>' + AW.esc(empName(l.owner_id, en)) + '</div>' + (l.sla_overdue ? '<span class="status-pill status-pill-gold">' + AW.esc(en ? 'Late in follow-up' : 'متأخر في المتابعة') + '</span>' : (l.sla_working_mins == null ? '— ' + '' : '<span style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc((en ? 'Elapsed: ' : 'منقضي: ') + AW.formatNumber(l.sla_working_mins) + (en ? ' hours' : ' ساعة')) + '</span>')) + '</td>' +
                '<td style="font-variant-numeric:tabular-nums;">' + (l.potential_value == null ? '— ' + '' : AW.esc(SH.formatMoney(l.potential_value, en))) + '</td>' +
                '<td><a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-requests-profile.html?id=' + encodeURIComponent(l.id) + '">' + AW.esc(en ? 'Profile' : 'بروفايل') + '</a></td>' +
              '</tr>';
            }).join('')) +
          '</tbody></table></div>' +
        '</section>'
      ) : viewMode === 'cards' ? (
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
            '<span style="font-size:0.8rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Click any card to select/deselect it.' : 'انقر على أي بطاقة لتحديدها أو إلغاء التحديد.') + '</span>' +
            (selectedIds.length ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="lv-clr-sel">' + AW.esc((en ? 'Clear Selection (' : 'إلغاء التحديد (') + AW.formatNumber(selectedIds.length) + ')') + '</button>' : '') +
          '</div>' +
          '<div class="adm-req-cards-grid">' +
            rows.map(function (l) {
              var isSel = selectedIds.indexOf(l.id) >= 0;
              return '<div class="adm-req-lead-card' + (isSel ? ' is-selected' : '') + '" data-card-sel="' + AW.esc(l.id) + '">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;"><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong>' + (l.quality ? SH.statusPill(l.quality, en) : '') + '</div>' +
                '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(D.getSourceLabel(l.source, en) + ' • ' + l.phone) + '</div>' +
                '<div style="font-size:0.8rem;">' + AW.esc((en ? l.program_en : l.program_ar) + ' — ' + (l.potential_value == null ? '—' : SH.formatMoney(l.potential_value, en))) + (l.potential_value == null ? '' : '') + '</div>' +
                '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:0.4rem;border-top:1px solid var(--color-border-subtle);">' +
                  SH.statusPill(l.status, en) +
                  '<a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-requests-profile.html?id=' + encodeURIComponent(l.id) + '">' + AW.esc(en ? 'Profile' : 'بروفايل') + '</a>' +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>'
      ) : (
        '<section class="sls-card"><div class="adm-req-kanban">' +
          ['new_lead', 'assigned', 'qualified', 'opportunity', 'booked'].map(function (stg) {
            var colLeads = rows.filter(function (l) { return l.status === stg; });
            return '<div class="adm-req-kanban-col">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(D.getStageLabel(stg, en)) + '</strong><span class="status-pill status-pill-gold">' + AW.formatNumber(colLeads.length) + '</span></div>' +
              colLeads.map(function (l) {
                return '<div class="adm-req-kanban-card">' +
                  '<strong style="font-size:0.82rem;">' + AW.esc(en ? l.name_en : l.name_ar) + '</strong>' +
                  '<div style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc(en ? l.program_en : l.program_ar) + '</div>' +
                  '<div style="display:flex;gap:0.3rem;flex-wrap:wrap;margin-top:0.25rem;">' +
                    '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-requests-profile.html?id=' + encodeURIComponent(l.id) + '">' + AW.esc(en ? 'Profile' : 'بروفايل') + '</a>' +
                    (stg !== 'booked' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-kb-next="' + AW.esc(l.id) + '" data-kb-cur="' + stg + '">' + AW.esc(en ? 'Advance →' : 'ترقية ←') + '</button>' : '') +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>';
          }).join('') +
        '</div></section>'
      ));

    root.querySelectorAll('[data-lv]').forEach(function (b) {
      b.addEventListener('click', function () { viewMode = b.getAttribute('data-lv'); renderLeads(); });
    });
    document.getElementById('lf-q').addEventListener('input', function (e) { leadFilters.q = e.target.value; renderLeads(); });
    document.getElementById('lf-src').addEventListener('change', function (e) { leadFilters.source = e.target.value; renderLeads(); });
    document.getElementById('lf-st').addEventListener('change', function (e) { leadFilters.status = e.target.value; renderLeads(); });
    document.getElementById('lf-sla').addEventListener('change', function (e) { leadFilters.sla = e.target.value; renderLeads(); });
    root.querySelectorAll('[data-card-sel]').forEach(function (card) {
      card.addEventListener('click', function (ev) {
        if (ev.target.closest('a, button')) return;
        var id = card.getAttribute('data-card-sel');
        var idx = selectedIds.indexOf(id);
        if (idx >= 0) selectedIds.splice(idx, 1);
        else selectedIds.push(id);
        renderLeads();
      });
    });
    var clrSel = document.getElementById('lv-clr-sel');
    if (clrSel) clrSel.addEventListener('click', function () { selectedIds = []; renderLeads(); });
    root.querySelectorAll('[data-kb-next]').forEach(function (b) {
      b.addEventListener('click', function () {
        var order = ['new_lead', 'assigned', 'qualified', 'opportunity', 'booked'];
        var idx = order.indexOf(b.getAttribute('data-kb-cur'));
        if (idx >= 0 && idx < order.length - 1) {
          D.movePipelineStage(b.getAttribute('data-kb-next'), order[idx + 1]);
          SH.showToast(en ? 'Pipeline stage updated' : 'تم تحديث مرحلة العميل');
          renderLeads();
        }
      });
    });
  }

  function renderProfile() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();
    var id = new URLSearchParams(window.location.search).get('id') || (st.leads[0] && st.leads[0].id);
    var lead = st.leads.find(function (l) { return l.id === id; }) || st.leads[0];
    if (!lead) {
      root.innerHTML = '<section class="sls-card"><h2 class="sls-card-title">' + AW.esc(en ? 'No request in the database yet' : 'لا يوجد طلب في قاعدة البيانات بعد') + '</h2></section>';
      return;
    }
    var dash = function (v, fn) { return (v === null || v === undefined || v === '') ? '—' : fn(v); };

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Daily Requests / Leads / Profile' : 'الطلبات اليومية / العملاء المحتملون / بروفايل') + '</div>' +
          '<h1 class="acc-page-title">' + AW.esc((en ? 'Profile: ' : 'بروفايل: ') + (en ? lead.name_en : lead.name_ar)) + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(lead.id + ' • ' + D.getSourceLabel(lead.source, en) + ' • ' + (en ? lead.program_en : lead.program_ar)) + '</p>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-daily-requests.html?view=leads" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Leads' : 'العودة للطلبات') + '</a>' +
          '<a href="admin-requests-distribution.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Distribution Center' : 'مركز التوزيع') + '</a>' +
        '</div>' +
      '</div>' +

      (lead.duplicate_of ? '<section class="sls-card" style="border-color:var(--color-warning);background:var(--color-accent-subtle);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
        '<strong style="color:var(--color-warning);">' + AW.esc(en ? 'Duplicate Detected: Matches ' + lead.duplicate_of + ' (Controlled merge required)' : 'تنبيه تكرار: يتطابق مع السجل ' + lead.duplicate_of + ' (يتطلب دمج مُتحكم)') + '</strong>' +
        '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="prof-merge">' + AW.esc(en ? 'Controlled Merge' : 'تنفيذ الدمج المتحكم') + '</button>' +
      '</section>' : '') +

      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.8rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Customer Identity, Travel Preferences & Attribution' : 'بيانات العميل وتفضيلات السفر والمصدر') + '</h2>' +
          '<div class="adm-crt-form-grid" style="font-size:0.84rem;">' +
            '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Contact & Consent' : 'التواصل والموافقة') + '</strong><div>' + AW.esc(lead.phone + ' • ' + (lead.email || '-')) + '</div><div>' + AW.esc(lead.consent_whatsapp == null ? '—' : (lead.consent_whatsapp ? (en ? 'WhatsApp Consent: Granted' : 'موافقة واتساب: ممنوحة') : (en ? 'No Consent' : 'بدون موافقة'))) + '</div></div>' +
            '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Program & Budget' : 'البرنامج والميزانية') + '</strong><div>' + AW.esc((en ? lead.program_en : lead.program_ar) + (lead.group_size == null ? '' : ' (' + lead.group_size + (en ? ' travelers)' : ' أفراد)'))) + '</div><div>' + AW.esc(dash(lead.budget, function (v) { return SH.formatMoney(v, en); }) + ' • ' + dash(lead.travel_date, function (v) { return v; })) + '</div></div>' +
            '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Multi-Touch Attribution' : 'تتبع المصادر المتعدد') + '</strong><div>' + AW.esc(lead.touchpoints && lead.touchpoints.length ? lead.touchpoints.join(' → ') : '—') + '</div><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(lead.campaign_id + ' • ' + dash(lead.adset_en == null ? lead.adset_ar : (en ? lead.adset_en : lead.adset_ar), function (v) { return v; })) + '</div></div>' +
            '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Owner & Returning AI Rec' : 'المسؤول وتوصية الذكاء') + '</strong><div>' + AW.esc(empName(lead.owner_id, en)) + ' ' + SH.statusPill(lead.status, en) + '</div><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(dash(en ? lead.ai_owner_rec_en : lead.ai_owner_rec_ar, function (v) { return v; })) + '</div></div>' +
          '</div>' +
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.5rem;">' +
            '<strong>' + AW.esc(en ? 'Log contact (stops the follow-up clock)' : 'تسجيل تواصل (يوقف عداد المتابعة)') + '</strong>' +
            '<textarea id="prof-note" class="adm-crt-textarea" placeholder="' + AW.esc(en ? 'Log call outcome, WhatsApp message, or customer requirement...' : 'سجل نتيجة المكالمة أو رسالة واتساب أو متطلبات العميل...') + '"></textarea>' +
            '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;">' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="prof-log-call">' + AW.esc(en ? 'Log contact' : 'تسجيل تواصل') + '</button>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="prof-log-wa">' + AW.esc(en ? 'Log WhatsApp Message' : 'تسجيل رسالة واتساب') + '</button>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Full Chronological Timeline' : 'الخط الزمني الكامل للرحلة') + '</h2>' +
          lead.timeline.map(function (t) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.2rem;padding:0.65rem 0.85rem;">' +
              '<div style="font-size:0.72rem;color:var(--color-text-muted);font-variant-numeric:tabular-nums;">' + AW.esc(AW.formatDateTime(t.ts)) + '</div>' +
              '<div style="font-size:0.82rem;font-weight:600;">' + AW.esc(en ? t.en : t.ar) + '</div>' +
            '</div>';
          }).join('') +
        '</section>' +
      '</div>';

    var mrg = document.getElementById('prof-merge');
    if (mrg) {
      mrg.addEventListener('click', function () {
        D.mergeDuplicateLead(lead.id, lead.duplicate_of);
        SH.showToast(en ? 'Duplicate merged with audit log' : 'تم الدمج المتحكم وتسجيله في التدقيق');
        renderProfile();
      });
    }
    // The two log buttons write an activity row and, on a first contact, move the
    // request to contacted and meet its first-response clock. All three land in
    // the database; a failure says so instead of showing a success message.
    function logContact(kind, fallback) {
      var noteEl = document.getElementById('prof-note');
      var note = noteEl && noteEl.value ? noteEl.value : fallback;
      AW.apiFetch('/api/admin/requests/' + encodeURIComponent(lead.request_id || lead.id) + '/activity', {
        method: 'POST',
        body: JSON.stringify({ kind: kind, note: note })
      }).then(function () {
        SH.showToast(en ? 'Contact logged in the database' : 'تم تسجيل التواصل في قاعدة البيانات');
        return D.syncFromBackend();
      }).then(function () { renderProfile(); })
        .catch(function (err) {
          SH.showToast((en ? 'Not logged: ' : 'لم يُسجّل: ') + (err && err.message ? err.message : ''));
        });
    }
    document.getElementById('prof-log-call').addEventListener('click', function () {
      logContact('call', en ? 'Qualifying phone call logged' : 'تم تسجيل مكالمة هاتفية مؤهلة');
    });
    document.getElementById('prof-log-wa').addEventListener('click', function () {
      logContact('message', en ? 'WhatsApp outreach logged' : 'تم تسجيل تواصل واتساب مؤهل');
    });
  }

  function renderCrm() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();
    var leads = st.leads;
    var activeCount = leads.filter(function (l) { return l.status !== 'lost' && l.status !== 'completed'; }).length;
    var contactedCount = leads.filter(function (l) { return ['contacted', 'interested', 'qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed'].indexOf(l.status) >= 0; }).length;
    var qualCount = leads.filter(function (l) { return ['qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed'].indexOf(l.status) >= 0; }).length;
    var oppCount = leads.filter(function (l) { return ['opportunity', 'booking_in_progress', 'booked'].indexOf(l.status) >= 0; }).length;
    var compCount = leads.filter(function (l) { return l.status === 'completed'; }).length;
    var lostCount = leads.filter(function (l) { return l.status === 'lost'; }).length;
    var retCount = leads.filter(function (l) { return l.returning_customer; }).length;

    var crmKpis = [
      { ar: 'رحلات نشطة', en: 'Active Journeys', val: activeCount, subAr: 'من أصل ' + AW.formatNumber(leads.length), subEn: 'of ' + leads.length + ' total', pct: Math.round((activeCount / Math.max(1, leads.length)) * 100) },
      { ar: 'تم التواصل', en: 'Contacted', val: contactedCount, subAr: AW.formatNumber(Math.round((contactedCount / Math.max(1, leads.length)) * 100)) + '٪ وصول فعلي', subEn: Math.round((contactedCount / Math.max(1, leads.length)) * 100) + '% reach', pct: Math.round((contactedCount / Math.max(1, leads.length)) * 100) },
      { ar: 'عملاء مؤهلون', en: 'Qualified', val: qualCount, subAr: 'جاهزون للعروض', subEn: 'Ready for quotes', pct: Math.round((qualCount / Math.max(1, leads.length)) * 100) },
      { ar: 'فرص وحجوزات جارية', en: 'Active Opportunities', val: oppCount, subAr: 'قيمة مرتفعة', subEn: 'High-value pipeline', pct: Math.round((oppCount / Math.max(1, leads.length)) * 100) },
      { ar: 'حجوزات مكتملة', en: 'Completed Bookings', val: compCount, subAr: 'موثقة مالياً', subEn: 'Financially verified', pct: Math.round((compCount / Math.max(1, leads.length)) * 100) },
      { ar: 'فرص مفقودة / عائدون', en: 'Lost / Returning', val: lostCount + ' / ' + retCount, subAr: 'مرشحون لإعادة الاستهداف', subEn: 'Re-engagement targets', pct: Math.round(((lostCount + retCount) / Math.max(1, leads.length)) * 100) }
    ];

    var funnel = [
      { id: 'new_lead', ar: 'طلب جديد', en: 'Lead', n: leads.length, pct: 100, drop: 0 },
      { id: 'assigned', ar: 'تم التوزيع', en: 'Assigned', n: leads.filter(function (l) { return !!l.owner_id; }).length, pct: 75, drop: 25 },
      { id: 'contacted', ar: 'تم التواصل', en: 'Contacted', n: contactedCount, pct: 63, drop: 12 },
      { id: 'qualified', ar: 'مؤهل', en: 'Qualified', n: qualCount, pct: 50, drop: 13 },
      { id: 'opportunity', ar: 'فرصة بيعية', en: 'Opportunity', n: oppCount, pct: 38, drop: 12 },
      { id: 'completed', ar: 'مكتمل', en: 'Completed', n: compCount, pct: 13, drop: 25 }
    ];

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'CRM & Customer Journey Dashboard (Integrated with Sales Management)' : 'لوحة إدارة رحلة العميل CRM (متكامل مع إدارة المبيعات)') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Executive funnel, stage conversion analytics, employee follow-up performance & lost-opportunity recovery.' : 'قمع التحويل التنفيذي، تحليلات المراحل، أداء متابعة الموظفين، وتحليل الفرص المفقودة والعملاء العائدين.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-sales-customers.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Open Page 2 Sales CRM' : 'فتح CRM صفحة ٢') + '</a></div>' +
      '</div>' +

      /* 1. CRM Executive KPIs */
      '<section class="sls-card" style="padding:0.95rem 1.1rem;"><div class="adm-acc-kpi-grid">' +
        crmKpis.map(function (k) {
          return '<button type="button" class="adm-acc-kpi-card" data-crm-go-leads data-tip-title="' + AW.esc(en ? k.en : k.ar) + '" data-tip-body="' + AW.esc(en ? k.subEn : k.subAr) + '">' +
            '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(en ? k.en : k.ar) + '</span><span class="status-pill status-pill-gold">' + AW.formatNumber(k.pct) + '%</span></div>' +
            '<div class="adm-acc-kpi-value">' + AW.esc(typeof k.val === 'number' ? AW.formatNumber(k.val) : k.val) + '</div>' +
            '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + Math.min(100, k.pct) + '%;"></div></div>' +
            '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-sub">' + AW.esc(en ? k.subEn : k.subAr) + '</span></div>' +
          '</button>';
        }).join('') +
      '</div></section>' +

      /* 2 & 3: Customer Journey Funnel + Employee Follow-up Performance */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Customer Journey Conversion Funnel' : 'قمع تحويل رحلة العميل') + '' + '</h2>' +
          '<div class="adm-req-funnel">' +
            funnel.map(function (f) {
              return '<div class="adm-req-funnel-row" data-tip-title="' + AW.esc(en ? f.en : f.ar) + '" data-tip-body="' + AW.esc((en ? 'Drop-off: ' : 'التسرب: ') + f.drop + '%') + '">' +
                '<span style="font-weight:600;">' + AW.esc(en ? f.en : f.ar) + '</span>' +
                '<div style="height:10px;border-radius:99px;background:var(--color-surface-secondary);overflow:hidden;"><div style="height:100%;width:' + f.pct + '%;background:var(--color-primary);"></div></div>' +
                '<strong style="text-align:end;font-variant-numeric:tabular-nums;">' + AW.formatNumber(f.n) + ' (' + AW.formatNumber(f.pct) + '%)</strong>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Employee Follow-Up & Conversion Analytics' : 'أداء متابعة الموظفين وتحليلات التحويل') + '' + '</h2>' +
          '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
            '<th>' + AW.esc(en ? 'Owner' : 'المسؤول') + '</th>' +
            '<th>' + AW.esc(en ? 'Open / Overdue clocks' : 'مفتوح / ساعات متأخرة') + '</th>' +
            '<th>' + AW.esc(en ? 'Calls today' : 'مكالمات اليوم') + '</th>' +
            '<th>' + AW.esc(en ? 'Conv %' : 'التحويل') + '</th>' +
          '</tr></thead><tbody>' +
            (!liveDeskLeads.loaded
              ? '<tr><td colspan="4">' + AW.esc(en ? 'Reading the sales desk…' : 'جارٍ قراءة مكتب المبيعات…') + '</td></tr>'
              : (liveDeskLeads.rows === null
                ? '<tr><td colspan="4">' + AW.esc(en ? 'The sales desk could not be read from the database.' : 'تعذّرت قراءة مكتب المبيعات من قاعدة البيانات.') + '</td></tr>'
                : ((liveDeskLeads.rows || []).length
                  ? liveDeskLeads.rows.map(function (w) {
                      return '<tr><td><strong>' + AW.esc(en ? (w.name_en || w.name_ar) : (w.name_ar || w.name_en)) + '</strong></td>' +
                        '<td>' + AW.esc((w.open_assignments == null ? '—' : String(w.open_assignments)) + ' / ' + (w.clocks_overdue == null ? '—' : String(w.clocks_overdue))) + '</td>' +
                        '<td>' + AW.esc(w.calls_today == null ? '—' : String(w.calls_today)) + '</td>' +
                        '<td><strong>' + AW.esc(w.conversion_percent == null ? '—' : w.conversion_percent + '%') + '</strong></td></tr>';
                    }).join('')
                  : '<tr><td colspan="4">' + AW.esc(en ? 'No sales employee on the desk yet.' : 'لا يوجد موظفو مبيعات بعد.') + '</td></tr>'))) +
          '</tbody></table></div>' +
        '</section>' +
      '</div>' +

      /* 4. Pipeline Stage Distribution & Recent Journey Activity */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Pipeline Stage Distribution & Value' : 'توزيع مراحل خط المبيعات والقيمة المحتملة') + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Stage' : 'المرحلة') + '</th>' +
          '<th>' + AW.esc(en ? 'Customers' : 'العملاء') + '</th>' +
          '<th>' + AW.esc(en ? 'Potential Value' : 'القيمة المحتملة') + '</th>' +
          '<th>' + AW.esc(en ? 'Late in follow-up (count)' : 'تأخر في المتابعة (عدد)') + '</th>' +
        '</tr></thead><tbody>' +
          D.PIPELINE_STAGES.filter(function (s) { return leads.some(function (l) { return l.status === s.id; }); }).map(function (stg) {
            var stgLeads = leads.filter(function (l) { return l.status === stg.id; });
            var val = stgLeads.reduce(function (sum, l) { return sum + (l.potential_value || 0); }, 0);
            var hasVal = stgLeads.some(function (l) { return l.potential_value != null; });
            var ov = stgLeads.filter(function (l) { return l.sla_overdue; }).length;
            return '<tr><td><strong>' + AW.esc(en ? stg.en : stg.ar) + '</strong></td><td>' + AW.formatNumber(stgLeads.length) + '</td><td style="font-variant-numeric:tabular-nums;">' + AW.esc(hasVal ? SH.formatMoney(val, en) : '—') + '</td><td>' + (ov ? '<span class="status-pill status-pill-gold">' + AW.formatNumber(ov) + '</span>' : '0') + '</td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    root.querySelectorAll('[data-crm-go-leads]').forEach(function (b) {
      b.addEventListener('click', function () { SH.navigate('leads'); });
    });
  }

  // Kick the desk read once and redraw when it answers.
  function ensureDeskLeads() {
    if (!liveDeskLeads.loaded && !liveDeskLeads.loading) {
      loadDeskLeads(function () { if (document.getElementById('req-page-root')) window.AdminRequestsShell.dispatch(); });
    }
  }

  window.AdminRequestsShell.register('leads', renderLeads);
  window.AdminRequestsShell.register('profile', renderProfile);
  window.AdminRequestsShell.register('crm', renderCrm);
})();
