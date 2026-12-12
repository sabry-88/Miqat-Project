/* ==========================================================================
   Miqat Admin Workspace — Page 7: Central Ledger, Custody, Receipts & Corrections
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-pay-route') || '';
  var ledQ = '', ledDir = 'all';

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header"><div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1><p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div><div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  function renderLedger() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState();
    var list = st.transactions.filter(function (t) {
      if (ledDir !== 'all' && t.direction !== ledDir) return false;
      if (ledQ && (t.ref + ' ' + t.customer_ar + ' ' + t.customer_en + ' ' + t.company_ar).toLowerCase().indexOf(ledQ.toLowerCase()) < 0) return false;
      return true;
    });

    root.innerHTML =
      hdr('الدفتر المالي المركزي وحسابات الخزينة', 'Central Financial Ledger & Account Custody',
        'حركات الوارد والصادر والتحويلات والتصحيحات متعددة العملات مع حفظ السجل الأصلي دون حذف نهائي.',
        'Unified incoming, outgoing, and multi-currency ledger with non-destructive linked corrections.') +
      '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Account & Cash Custody Balances' : 'أرصدة الخزائن والبنوك والمحافظ') + '</h2><div class="adm-usr-2col">' +
        st.accounts.map(function (a) { return '<div class="adm-usr-feed-item"><strong>' + AW.esc(en ? a.name_en : a.name_ar) + '</strong><div style="font-size:1.05rem;font-weight:800;">' + AW.esc(SH.formatMoney(a.balance, en)) + '</div></div>'; }).join('') +
      '</div></section>' +
      '<section class="sls-card"><div class="adm-acc-row-actions" style="flex-wrap:wrap;gap:0.6rem;margin-bottom:0.85rem;">' +
        SH.renderSearchBox('led-q', ledQ, en ? 'Search ref, customer, company...' : 'ابحث بالمرجع، العميل، أو الشركة...') +
        '<select id="led-dir" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Directions' : 'كل الاتجاهات') + '</option><option value="incoming"' + (ledDir === 'incoming' ? ' selected' : '') + '>' + AW.esc(en ? 'Incoming' : 'وارد') + '</option><option value="outgoing"' + (ledDir === 'outgoing' ? ' selected' : '') + '>' + AW.esc(en ? 'Outgoing' : 'صادر') + '</option></select>' +
      '</div>' +
      '<div class="adm-usr-table-wrap" tabindex="0"><table class="adm-usr-table"><thead><tr><th>' + AW.esc(en ? 'Ref / Customer' : 'المرجع / العميل') + '</th><th>' + AW.esc(en ? 'Original Currency / EGP' : 'العملة الأصلية / المعادل') + '</th><th>' + AW.esc(en ? 'Responsible' : 'الموظف المسؤول') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Receipt' : 'السند') + '</th></tr></thead><tbody>' +
        list.map(function (t) {
          return '<tr><td data-label="' + AW.esc(en ? 'Ref' : 'المرجع') + '"><strong>' + AW.esc(t.ref) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((en ? t.customer_en : t.customer_ar) + ' • ' + (en ? t.company_en : t.company_ar)) + '</div></td>' +
            '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '">' + AW.esc(SH.formatMoney(t.orig_amount, en, t.orig_currency)) + ' → <strong>' + AW.esc(SH.formatMoney(t.amount_egp, en)) + '</strong></td>' +
            '<td data-label="' + AW.esc(en ? 'Employee' : 'الموظف') + '">' + AW.esc((en ? t.employee_en : t.employee_ar) || '—') + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(t.status, en) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Receipt' : 'السند') + '"><a href="admin-payments-transaction.html?id=' + t.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a></td></tr>';
        }).join('') +
      '</tbody></table></div></section>';

    document.getElementById('led-q').addEventListener('input', function (e) { ledQ = e.target.value; renderLedger(); });
    document.getElementById('led-dir').addEventListener('change', function (e) { ledDir = e.target.value; renderLedger(); });
  }

  function renderTransaction() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState(), qs = new URLSearchParams(window.location.search);
    var tid = qs.get('id') || st.transactions[0].id;
    var t = st.transactions.find(function (x) { return x.id === tid; }) || st.transactions[0];

    root.innerHTML =
      hdr((en ? 'Receipt: ' : 'تفاصيل السند المالي: ') + t.ref, 'Transaction Details: ' + t.ref,
        'عرض السند المالي والعملة الأصلية وسعر الصرف والأقساط وإنشاء قيد تصحيحي مرتبط دون حذف السجل الأصلي.',
        'Receipt preview, original currency & FX rate, installments, and Super Admin linked correction workflow.',
        '<a href="admin-payments-ledger.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Ledger' : 'العودة للدفتر') + '</a>') +
      '<section class="sls-card">' +
        '<div class="adm-usr-3col" style="margin-bottom:0.85rem;">' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Customer & Company' : 'العميل والشركة') + '</span><strong>' + AW.esc((en ? t.customer_en : t.customer_ar) + ' • ' + (en ? t.company_en : t.company_ar)) + '</strong></div>' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Original Amount & FX' : 'العملة الأصلية وسعر الصرف') + '</span><strong class="adm-money">' + AW.esc(SH.formatMoney(t.orig_amount, en, t.orig_currency)) + '</strong><span class="sls-card-desc" style="display:block;font-size:0.78rem;">' + AW.esc((en ? 'rate ' : 'سعر الصرف ') + t.fx_rate + ' → ' + SH.formatMoney(t.amount_egp, en)) + '</span></div>' +
          '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Responsible Employee' : 'الموظف المسؤول') + '</span><strong>' + AW.esc((en ? t.employee_en : t.employee_ar) || '—') + '</strong></div>' +
        '</div>' +
        (t.employee_id ? '' : '<p class="sls-card-desc" style="margin-bottom:0.85rem;">' + AW.esc(en ? 'No employee is recorded on this payment: it came in through the client portal.' : 'لم يُسجَّل موظف استلم هذه الدفعة: وصلت عبر بوابة العميل.') + '</p>') +
        ((t.notes_ar || t.notes_en) ? '<p class="sls-card-desc" style="margin-bottom:0.85rem;">' + AW.esc(en ? t.notes_en : t.notes_ar) + '</p>' : '') +
        '<div class="adm-acc-row-actions">' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="txn-cor-btn">' + AW.esc(en ? 'Create Linked Correction (Super Admin)' : 'إنشاء قيد تصحيحي مرتبط (المشرف العام)') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="txn-prt-btn">' + AW.esc(en ? 'Print Receipt' : 'طباعة الإيصال') + '</button>' +
        '</div>' +
      '</section>';

    document.getElementById('txn-prt-btn').addEventListener('click', function () { window.print(); });
    document.getElementById('txn-cor-btn').addEventListener('click', function () {
      SH.openModal(en ? 'Linked Financial Correction (Non-Destructive)' : 'إنشاء قيد تصحيحي مرتبط (يحفظ الأصل)',
        '<p class="sls-card-desc" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Original record is never deleted or overwritten.' : 'لا يُحذف السجل الأصلي أو يُستبدل أبداً؛ يتم ربط القيد التصحيحي به.') + '</p>' +
        '<input id="cor-amt" type="number" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-bottom:0.65rem;" value="' + t.amount_egp + '">' +
        '<textarea id="cor-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Mandatory correction reason...' : 'سبب التصحيح الإلزامي...') + '"></textarea>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="cor-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="cor-ok">' + AW.esc(en ? 'Approve & Create Correction' : 'اعتماد وإنشاء التصحيح') + '</button>',
        function (dlg) {
          dlg.querySelector('#cor-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#cor-ok').addEventListener('click', function () {
            var rsn = dlg.querySelector('#cor-rsn').value.trim();
            if (!rsn) { AW.showToast(en ? 'Reason is required.' : 'سبب التصحيح إلزامي.'); return; }
            D.createCorrection(t.id, dlg.querySelector('#cor-amt').value, rsn, SH.isSuperAdmin());
            SH.closeModal();
            AW.showToast(en ? 'Linked correction created.' : 'تم إنشاء القيد التصحيحي بنجاح.');
            renderTransaction();
          });
        }
      );
    });
  }

  function dispatch() {
    if (route === 'admin-payments-ledger.html') renderLedger();
    else if (route === 'admin-payments-transaction.html') renderTransaction();
  }

  window.AdminPaymentsShell.mountPage(route, dispatch);

  // The custody balances card reads st.accounts and st.transactions, both synced
  // from /api/admin/payments/overview.
  if (window.MiqatCardSources) {
    ['أرصدة الخزائن والبنوك والمحافظ', 'Account & Cash Custody Balances'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['accounts', 'transactions'], prototype: [] });
    });
  }
})();
