/* ==========================================================================
   Miqat Admin Workspace — Page 6: Workspaces 02, 03, 07, 08, 09 & 10
   Revenue, Profitability, Settlements, Refunds, Contracts & Expenses
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-prf-route') || '';
  var revQ = '', revMethod = 'all';

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header">' +
      '<div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1>' +
      '<p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div>' +
      '<div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  function methodLabel(m, en) {
    var map = { bank_transfer: { ar: 'تحويل بنكي', en: 'Bank Transfer' }, instapay: { ar: 'إنستا باي', en: 'InstaPay' }, cash: { ar: 'نقدي', en: 'Cash' }, ewallet: { ar: 'محفظة إلكترونية', en: 'E-Wallet' } };
    return (map[m] && (en ? map[m].en : map[m].ar)) || m;
  }

  function renderRevenue() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    var list = st.revenues.filter(function (r) {
      if (revMethod !== 'all' && r.method !== revMethod) return false;
      if (revQ) {
        var hay = [r.id, r.booking_id, r.customer_ar, r.customer_en, r.company_ar, r.company_en, r.proof].join(' ').toLowerCase();
        if (hay.indexOf(revQ.toLowerCase()) < 0) return false;
      }
      return true;
    });

    root.innerHTML =
      hdr('مركز الإيرادات والتحصيل', 'Revenue & Income Center',
        'تسجيل وتوثيق جميع المتحصلات (بنك، إنستا باي، نقدي، محافظ) وربطها بالحجز والعقد وحساب الاستقبال.',
        'All incoming receipts across bank, InstaPay, cash, and e-wallets linked to bookings and receiving accounts.') +
      '<section class="sls-card">' +
        '<div class="adm-acc-row-actions" style="flex-wrap:wrap;gap:0.55rem;margin-bottom:0.85rem;">' +
          SH.renderSearchBox('rev-q', revQ, en ? 'Search receipt, customer, company, proof...' : 'ابحث بالإيصال، العميل، الشركة، أو رقم المرجع...') +
          '<select id="rev-mth" class="adm-usr-select" aria-label="Payment Method">' +
            '<option value="all">' + AW.esc(en ? 'All Methods' : 'كل وسائل الدفع') + '</option>' +
            ['bank_transfer', 'instapay', 'cash', 'ewallet'].map(function (m) {
              return '<option value="' + m + '"' + (revMethod === m ? ' selected' : '') + '>' + AW.esc(methodLabel(m, en)) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Revenue Table"><table class="adm-usr-table">' +
          '<thead><tr><th>' + AW.esc(en ? 'Customer / Company' : 'العميل / الشركة') + '</th><th>' + AW.esc(en ? 'Program / Employee' : 'البرنامج / الموظف') + '</th><th>' + AW.esc(en ? 'Method / Proof' : 'الوسيلة / الإثبات') + '</th><th>' + AW.esc(en ? 'Amount' : 'المبلغ') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Record' : 'التفاصيل') + '</th></tr></thead><tbody>' +
          list.map(function (r) {
            return '<tr><td data-label="' + AW.esc(en ? 'Customer' : 'العميل') + '"><strong>' + AW.esc(en ? r.customer_en : r.customer_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? r.company_en : r.company_ar) + '</div></td>' +
              '<td data-label="' + AW.esc(en ? 'Program' : 'البرنامج') + '">' + AW.esc(en ? r.program_en : r.program_ar) + '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? r.employee_en : r.employee_ar) + '</div></td>' +
              '<td data-label="' + AW.esc(en ? 'Method' : 'الوسيلة') + '">' + AW.esc(joinParts([methodLabel(r.method, en), r.proof])) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '"><strong>' + AW.esc(SH.formatMoney(r.amount, en)) + '</strong></td>' +
              '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(r.status, en) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Record' : 'التفاصيل') + '"><a href="admin-profits-record.html?type=revenue&id=' + r.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a></td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    var rq = document.getElementById('rev-q');
    if (rq) rq.addEventListener('input', function () { revQ = rq.value; renderRevenue(); });
    var rqc = document.getElementById('rev-q-clear');
    if (rqc) rqc.addEventListener('click', function () { revQ = ''; renderRevenue(); });
    var rm = document.getElementById('rev-mth');
    if (rm) rm.addEventListener('change', function () { revMethod = rm.value; renderRevenue(); });
  }

  function renderProfitability() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    // Rank sales employees by REALIZED NET PROFIT generated for Miqat (not gross volume alone)
    var empMap = {};
    st.contracts.forEach(function (c) {
      var k = c.employee_id;
      if (!empMap[k]) empMap[k] = { name_ar: c.employee_ar, name_en: c.employee_en, gross: 0, net_miqat: 0, comm: 0, refunds: 0 };
      empMap[k].gross += c.signed_value;
      empMap[k].comm += c.sales_commission;
      empMap[k].refunds += c.refunds;
      if (c.execution_status === 'completed' && c.miqat_commission_received) {
        empMap[k].net_miqat += (c.miqat_commission - c.sales_commission - c.expenses + c.adjustments);
      }
    });
    var emps = Object.keys(empMap).map(function (k) { return empMap[k]; }).sort(function (a, b) { return b.net_miqat - a.net_miqat; });

    root.innerHTML =
      hdr('تحليل الربحية الشامل', 'Profitability Analysis',
        'ترتيب موظفي المبيعات حسب صافي الربح المحقق فعلياً لميقات وليس إجمالي المبيعات فقط، مع تحليل الشركات والبرامج والعروض.',
        'Sales employee ranking prioritized by realized net profit generated for Miqat, plus Company, Program, and Contract profitability.') +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Sales Employees Ranked by Realized Net Profit' : 'ترتيب موظفي المبيعات حسب صافي الربح المحقق لميقات') + '</h2>' +
        '<div class="adm-usr-2col">' +
          emps.map(function (e, idx) {
            return '<div class="adm-usr-dir-card">' +
              '<div class="adm-usr-kpi-top"><strong>#' + (idx + 1) + ' ' + AW.esc(en ? e.name_en : e.name_ar) + '</strong><span class="status-pill status-pill-navy">' + AW.esc(SH.formatMoney(e.net_miqat, en)) + '</span></div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Gross Signed: ' + SH.formatMoney(e.gross, en) + ' • Sales Comm: ' + SH.formatMoney(e.comm, en)) : ('إجمالي العقود: ' + SH.formatMoney(e.gross, en) + ' • عمولات المبيعات: ' + SH.formatMoney(e.comm, en))) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';
  }

  function renderSettlements() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('تسويات وتحويلات الشركات', 'Company Settlements & Transfers',
        'تتطلب جميع تسويات وتحويلات الشركات موافقة مدير النظام الأعلى مع تتبع المبلغ المحول مقابل المؤكد من الشركة.',
        'Requires Super Admin approval; tracks expected, Miqat-transferred, and company-confirmed amounts separately.') +
      '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Settlements Table"><table class="adm-usr-table">' +
        '<thead><tr><th>' + AW.esc(en ? 'Company / Customer' : 'الشركة / العميل') + '</th><th>' + AW.esc(en ? 'Expected / Transferred / Confirmed' : 'المستحق / المحول / المؤكد') + '</th><th>' + AW.esc(en ? 'Prepared / Reviewed' : 'الإعداد / المراجعة') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Approval' : 'الاعتماد') + '</th></tr></thead><tbody>' +
        st.settlements.map(function (s) {
          return '<tr><td data-label="' + AW.esc(en ? 'Company' : 'الشركة') + '"><strong>' + AW.esc(en ? s.company_en : s.company_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(joinParts([en ? s.customer_en : s.customer_ar, s.booking_id])) + '</div></td>' +
            // The three amounts were squeezed into a cell too narrow to hold
            // them and the last one was cut off. The cell now keeps its line
            // whole and the table scrolls inside its own frame if it must.
            '<td data-label="' + AW.esc(en ? 'Amounts' : 'المبالغ') + '" style="white-space:nowrap;">' + AW.esc(SH.formatMoney(s.expected_amount, en)) + ' / <strong>' + AW.esc(SH.formatMoney(s.transferred_amount, en)) + '</strong> / ' + AW.esc(SH.formatMoney(s.company_confirmed_amount, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Staff' : 'الموظفون') + '">' + AW.esc(joinParts([en ? s.miqat_emp_en : s.miqat_emp_ar, en ? s.company_rep_en : s.company_rep_ar]).replace(' • ', ' ↔ ')) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(s.status, en) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Action' : 'الإجراء') + '">' + (s.db_status === 'prepared' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-set-app="' + s.id + '">' + AW.esc(en ? 'Super Admin Approve' : 'اعتماد مدير النظام الأعلى') + '</button>' : '<a href="admin-profits-record.html?type=settlement&id=' + s.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a>') + '</td></tr>';
        }).join('') +
      '</tbody></table></div></section>';

    root.querySelectorAll('[data-set-app]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        b.disabled = true;
        D.approveSettlement(b.getAttribute('data-set-app'), SH.isSuperAdmin(), 'Super Admin approval').then(function (res) {
          if (res && res.ok) AW.showToast(en ? 'Settlement approved.' : 'تم اعتماد تسوية الشركة.');
          else AW.showToast(decisionFailure(res && res.error, en));
          renderSettlements();
        });
      });
    });
  }

  function renderRefunds() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    var respAr = { company: 'الشركة', customer: 'العميل', sales_employee: 'موظف المبيعات', miqat: 'ميقات', external: 'سبب خارجي' };

    root.innerHTML =
      hdr('مركز المرتجعات والخسائر المالية', 'Refunds & Financial Losses Center',
        'مراجعة الأدلة وتقييم المسؤولية دون إسناد تلقائي، مع اشتراط موافقة مدير النظام الأعلى قبل أي صرف.',
        'Evidence-backed responsibility assessment with mandatory Super Admin approval before payout.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        st.refunds.map(function (r) {
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? r.customer_en : r.customer_ar) + '</strong>' + SH.statusPill(r.status, en) + '</div>' +
            '<div style="font-size:0.82rem;">' + AW.esc(en ? r.reason_en : r.reason_ar) + '</div>' +
            '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Requested: ' + SH.formatMoney(r.requested_amount, en) + (r.responsibility ? ' • Responsibility: ' + r.responsibility : '')) : ('المطلوب: ' + SH.formatMoney(r.requested_amount, en) + (r.responsibility ? ' • المسؤولية: ' + (respAr[r.responsibility] || r.responsibility) : ''))) + '</div>' +
            // The refunds table has no evidence column and no responsibility
            // column, so both are empty for a real row. An empty line is not
            // printed at all: «الدليل: null» is a word nothing measured.
            ((en ? r.evidence_en : r.evidence_ar) ? '<div style="font-size:0.76rem;">' + AW.esc((en ? 'Evidence: ' : 'الدليل: ') + (en ? r.evidence_en : r.evidence_ar)) + '</div>' : '') +
            // The refunds table allows requested, approved, rejected and paid:
            // there is no returned state, so the old Return button offered a
            // decision the database cannot hold. Approving here pays the
            // refund, which is what the accounts route does in one transaction.
            (r.db_status === 'requested' ? '<div class="adm-acc-row-actions">' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-ref="' + r.id + '" data-dec="approved">' + AW.esc(en ? 'Approve & Pay' : 'اعتماد وصرف') + '</button>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ref="' + r.id + '" data-dec="rejected">' + AW.esc(en ? 'Reject' : 'رفض') + '</button>' +
            '</div>' : '') +
          '</div>';
        }).join('') +
      '</div></section>';

    root.querySelectorAll('[data-ref]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        b.disabled = true;
        D.decideRefund(b.getAttribute('data-ref'), b.getAttribute('data-dec'), SH.isSuperAdmin(), 'Super Admin decision').then(function (res) {
          if (res && res.ok) AW.showToast(en ? 'Refund decision recorded.' : 'تم تسجيل قرار الاسترداد.');
          else AW.showToast(decisionFailure(res && res.error, en));
          renderRefunds();
        });
      });
    });
  }

  // The contract workspace reads the contracts endpoint next to the money
  // columns the profits overview already gives: status, how it was signed, and
  // how many versions exist. Actions post to the contract API and re-read.
  var ctrIndex = null;

  function ctrLoadIndex(done) {
    if (ctrIndex) { done(ctrIndex); return; }
    var AW = window.AdminWorkspace;
    AW.apiFetch('/api/admin/contracts', { method: 'GET' }).then(function (res) {
      var map = {};
      ((res && res.contracts) || []).forEach(function (c) { map[c.id] = c; });
      ctrIndex = map;
      done(map);
    }).catch(function () { ctrIndex = {}; done(ctrIndex); });
  }

  function ctrAct(path, body, okAr, okEn, after) {
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, en = AW.isEn();
    return AW.apiFetch(path, { method: 'POST', body: JSON.stringify(body || {}) }).then(function () {
      AW.showToast(en ? okEn : okAr);
      ctrIndex = null;
      return D.syncFromBackend();
    }).then(function () { if (after) after(); }).catch(function (err) {
      AW.showToast((en ? 'Error: ' : 'خطأ: ') + (err && err.message ? err.message : 'REQUEST_FAILED'));
    });
  }

  function ctrUploadScan(contractId, rerender, mode) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,image/png,image/jpeg,image/webp';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) { input.remove(); return; }
      var reader = new FileReader();
      reader.onload = function () {
        AW.apiFetch('/api/admin/contracts/upload', { method: 'POST', body: JSON.stringify({ data: reader.result, filename: file.name }) })
          .then(function (res) {
            if (mode === 'version') {
              return ctrAct('/api/admin/contracts/' + encodeURIComponent(contractId) + '/versions',
                { document_path: res.url, note: en ? 'Re-issued document' : 'مستند معاد إصداره' },
                'تم حفظ المستند كإصدار جديد', 'Saved as a new version', rerender);
            }
            return ctrAct('/api/admin/contracts/' + encodeURIComponent(contractId) + '/sign',
              { method: 'scanned_upload', document_path: res.url },
              'تم رفع النسخة الموقعة وربطها بالعقد', 'Signed scan uploaded and attached to the contract', rerender);
          })
          .catch(function (err) {
            AW.showToast((en ? 'Upload failed: ' : 'تعذر الرفع: ') + (err && err.message ? err.message : 'ERROR'));
          })
          .then(function () { input.remove(); });
      };
      reader.readAsDataURL(file);
    });
    input.click();
  }

  function ctrShowVersions(contractId, rerender) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    AW.apiFetch('/api/admin/contracts/' + encodeURIComponent(contractId), { method: 'GET' }).then(function (res) {
      var c = res.contract || {};
      var rows = (c.versions || []).map(function (v) {
        return '<tr><td>v' + AW.esc(AW.formatNumber(v.version)) + '</td><td>' + AW.esc(v.document_path || '—') + '</td><td>' + AW.esc(v.note || '—') + '</td><td>' + AW.esc(AW.formatDateTime ? AW.formatDateTime(v.created_at) : v.created_at) + '</td></tr>';
      }).join('');
      var body = '<div class="adm-usr-table-wrap"><table class="adm-usr-table"><thead><tr><th>' + AW.esc(en ? 'Version' : 'الإصدار') + '</th><th>' + AW.esc(en ? 'Document' : 'المستند') + '</th><th>' + AW.esc(en ? 'Note' : 'ملاحظة') + '</th><th>' + AW.esc(en ? 'When' : 'التاريخ') + '</th></tr></thead><tbody>' + (rows || '<tr><td colspan="4">' + AW.esc(en ? 'No versions yet.' : 'لا توجد إصدارات بعد.') + '</td></tr>') + '</tbody></table></div>';
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:2rem;';
      wrap.innerHTML = '<div class="sls-card" style="max-width:900px;width:100%;max-height:80vh;overflow:auto;">' +
        '<div class="adm-usr-kpi-top"><h2 class="sls-card-title">' + AW.esc(en ? 'Contract versions' : 'إصدارات العقد') + ' — ' + AW.esc(c.contract_number || '') + '</h2>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ctr-close="1">' + AW.esc(en ? 'Close' : 'إغلاق') + '</button></div>' + body + '</div>';
      document.body.appendChild(wrap);
      wrap.addEventListener('click', function (ev) {
        if (ev.target === wrap || ev.target.getAttribute('data-ctr-close')) { wrap.remove(); if (rerender) rerender(); }
      });
    }).catch(function () { AW.showToast(en ? 'Could not read the contract.' : 'تعذر قراءة العقد.'); });
  }

  function renderContracts() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    var rerender = function () { renderContracts(); };

    ctrLoadIndex(function (index) {
      var rows = st.contracts.map(function (c) {
        var live = index[c.id] || null;
        var status = live ? live.status : null;
        var versions = live ? Number(live.versions_count || 0) : null;
        var methodLabel = live && live.signature_method === 'electronic'
          ? (en ? 'Signed in the app' : 'توقيع إلكتروني')
          : (live && live.signature_method === 'scanned_upload' ? (en ? 'Signed scan' : 'نسخة موقعة مرفوعة') : (en ? 'Not signed' : 'غير موقّع'));
        var actions =
          (status === 'signed'
            ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ctr-versions="' + AW.esc(c.id) + '">' + AW.esc((en ? 'Versions' : 'الإصدارات') + ' (' + AW.formatNumber(versions || 0) + ')') + '</button>'
            : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ctr-send="' + AW.esc(c.id) + '">' + AW.esc(en ? 'Send' : 'إرسال') + '</button>' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="contracts.upload" data-ctr-scan="' + AW.esc(c.id) + '">' + AW.esc(en ? 'Upload signed scan' : 'رفع النسخة الموقعة') + '</button>') +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ctr-version-add="' + AW.esc(c.id) + '">' + AW.esc(en ? 'New version' : 'إصدار جديد') + '</button>';
        return '<tr><td data-label="' + AW.esc(en ? 'Contract' : 'العقد') + '"><strong>' + AW.esc(en ? c.customer_en : c.customer_ar) + '</strong>' +
            '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(joinParts([live ? live.contract_number : null, en ? c.company_en : c.company_ar, en ? c.program_en : c.program_ar])) + '</div></td>' +
          '<td data-label="' + AW.esc(en ? 'Values' : 'القيم') + '">' + AW.esc(SH.formatMoney(c.signed_value, en)) + ' / <strong>' + AW.esc(SH.formatMoney(c.collected_amount, en)) + '</strong> / ' + AW.esc(SH.formatMoney(c.signed_value - c.collected_amount, en)) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Commissions' : 'العمولات') + '">' + AW.esc(SH.formatMoney(c.miqat_commission, en)) + ' / ' + AW.esc(SH.formatMoney(c.sales_commission, en)) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Contract' : 'العقد') + '">' + (status ? SH.statusPill(status, en) : '—') + '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(methodLabel) + '</div></td>' +
          '<td data-label="' + AW.esc(en ? 'Actions' : 'الإجراءات') + '"><div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' + actions + '</div></td></tr>';
      }).join('');

      root.innerHTML =
        hdr('العقود والالتزامات المالية', 'Contracts & Financial Obligations',
          'عقد واحد لكل حجز: نسخة موقعة مرفوعة أو توقيع إلكتروني داخل التطبيق، وكل إعادة إصدار تُحفظ كإصدار جديد.',
          'One contract per booking: an uploaded signed scan or an electronic signature in the app, and every re-issue is kept as a new version.') +
        '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Contracts Table"><table class="adm-usr-table">' +
          '<thead><tr><th>' + AW.esc(en ? 'Contract / Customer' : 'العقد / العميل') + '</th><th>' + AW.esc(en ? 'Signed / Collected / Remaining' : 'الموقع / المحصل / المتبقي') + '</th><th>' + AW.esc(en ? 'Miqat / Sales Comm' : 'عمولة ميقات / المبيعات') + '</th><th>' + AW.esc(en ? 'Contract status' : 'حالة العقد') + '</th><th>' + AW.esc(en ? 'Actions' : 'الإجراءات') + '</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="5">' + AW.esc(en ? 'No contracts yet.' : 'لا توجد عقود بعد.') + '</td></tr>') +
        '</tbody></table></div></section>';

      root.querySelectorAll('[data-ctr-send]').forEach(function (b) {
        b.addEventListener('click', function () {
          ctrAct('/api/admin/contracts/' + encodeURIComponent(b.getAttribute('data-ctr-send')) + '/send', {},
            'تم إرسال العقد', 'Contract sent', rerender);
        });
      });
      root.querySelectorAll('[data-ctr-scan]').forEach(function (b) {
        b.addEventListener('click', function () { ctrUploadScan(b.getAttribute('data-ctr-scan'), rerender); });
      });
      root.querySelectorAll('[data-ctr-versions]').forEach(function (b) {
        b.addEventListener('click', function () { ctrShowVersions(b.getAttribute('data-ctr-versions'), rerender); });
      });
      root.querySelectorAll('[data-ctr-version-add]').forEach(function (b) {
        b.addEventListener('click', function () {
          ctrUploadScan(b.getAttribute('data-ctr-version-add'), rerender, 'version');
        });
      });
    });
  }

  // What a refused money decision says. The server's code is the truth; the
  // page only translates it. Every one of these says the row did not change,
  // because that is what a refusal means.
  var DECISION_FAIL = {
    SUPER_ADMIN_REQUIRED: { ar: 'الاعتماد من صلاحية مدير النظام الأعلى فقط، ولم يتغيّر شيء.', en: 'Super Admin approval only. Nothing changed.' },
    NO_API: { ar: 'تعذّر الوصول إلى الخادم، ولم يتغيّر شيء.', en: 'The server was unreachable. Nothing changed.' },
    REQUEST_FAILED: { ar: 'لم يقبل الخادم الطلب، ولم يتغيّر شيء.', en: 'The server refused the request. Nothing changed.' },
    AUTH_REQUIRED: { ar: 'انتهت الجلسة، ولم يتغيّر شيء.', en: 'The session ended. Nothing changed.' },
    SETTLEMENT_NOT_PREPARED: { ar: 'هذه التسوية ليست في مرحلة تنتظر الاعتماد.', en: 'This settlement is not waiting for approval.' },
    SETTLEMENT_NOT_FOUND: { ar: 'لا توجد تسوية بهذا الرقم.', en: 'No settlement with that number.' },
    REFUND_NOT_FOUND: { ar: 'لا يوجد طلب استرداد بهذا الرقم.', en: 'No refund with that number.' },
    REFUND_ALREADY_DECIDED: { ar: 'هذا الطلب حُسم من قبل، ولم يتغيّر شيء.', en: 'This request was already decided. Nothing changed.' },
    REFUND_DISPUTE_OPEN: { ar: 'على هذا الطلب اعتراض مفتوح، ولا يمكن اعتماده قبل حسمه.', en: 'This refund has an open dispute and cannot be approved before it is resolved.' },
    SELF_APPROVAL_FORBIDDEN: { ar: 'من أعدّ الطلب لا يعتمده.', en: 'Whoever prepared the request cannot approve it.' },
    EXPENSE_ALREADY_DECIDED: { ar: 'هذا المصروف حُسم من قبل، ولم يتغيّر شيء.', en: 'This expense was already decided. Nothing changed.' },
    NOT_FOUND: { ar: 'لا يوجد سجل بهذا الرقم.', en: 'No record with that number.' }
  };
  function decisionFailure(code, en) {
    var hit = DECISION_FAIL[code];
    if (hit) return en ? hit.en : hit.ar;
    return (en ? 'The request was refused (' : 'رُفض الطلب (') + (code || 'REQUEST_FAILED') + (en ? '). Nothing changed.' : ')، ولم يتغيّر شيء.');
  }

  function joinParts(parts) {
    var kept = [];
    for (var i = 0; i < parts.length; i++) {
      var v = parts[i];
      if (v === null || v === undefined) continue;
      var t = String(v).trim();
      if (!t || t === 'null' || t === 'undefined') continue;
      kept.push(t);
    }
    return kept.length ? kept.join(' • ') : '—';
  }

  function renderExpenses() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('المصروفات التشغيلية', 'Operating Expenses',
        'تتطلب جميع اعتمادات المصروفات موافقة مدير النظام الأعلى حصراً دون أي استثناء أو حد أدنى.',
        'All operating expense approvals strictly require Super Admin approval with zero threshold bypasses.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        st.expenses.map(function (ex) {
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? ex.category_en : ex.category_ar) + '</strong>' + SH.statusPill(ex.status, en) + '</div>' +
            '<div style="font-size:1.05rem;font-weight:800;">' + AW.esc(SH.formatMoney(ex.amount, en)) + '</div>' +
            '<div style="font-size:0.8rem;">' + AW.esc(en ? ex.reason_en : ex.reason_ar) + '</div>' +
            '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(joinParts([en ? ex.dept_en : ex.dept_ar, AW.formatDate(ex.date), ex.proof])) + '</div>' +
            ((ex.db_status === 'pending_approval' || ex.db_status === 'draft') ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-exp-app="' + ex.id + '">' + AW.esc(en ? 'Super Admin Approve' : 'اعتماد مدير النظام الأعلى') + '</button>' : '') +
          '</div>';
        }).join('') +
      '</div></section>';

    root.querySelectorAll('[data-exp-app]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        b.disabled = true;
        D.approveExpense(b.getAttribute('data-exp-app'), SH.isSuperAdmin(), 'Super Admin expense approval').then(function (res) {
          if (res && res.ok) AW.showToast(en ? 'Expense approved.' : 'تم اعتماد المصروف.');
          else AW.showToast(decisionFailure(res && res.error, en));
          renderExpenses();
        });
      });
    });
  }

  function dispatch() {
    if (route === 'admin-profits-revenue.html') renderRevenue();
    else if (route === 'admin-profits-profitability.html') renderProfitability();
    else if (route === 'admin-profits-settlements.html') renderSettlements();
    else if (route === 'admin-profits-refunds.html') renderRefunds();
    else if (route === 'admin-profits-contracts.html') renderContracts();
    else if (route === 'admin-profits-expenses.html') renderExpenses();
  }

  window.AdminProfitsShell.mountPage(route, dispatch);
})();
