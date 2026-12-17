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

  // The instalments the schedule table holds: due date, amount, status and the
  // date the status changed, plus the one button that runs the named overdue step.
  // Nothing is totalled or filtered here: the card shows rows, not arithmetic.
  function instalmentsHtml(en, st) {
    var AW = window.AdminWorkspace, SH = window.AdminPaymentsShell;
    var list = st.installments || [];
    var head = '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' +
      AW.esc(en ? 'Payment Schedule & Overdue Step' : 'جدول الأقساط وخطوة التأخير') + '</h2>' +
      '<div class="adm-acc-row-actions" style="margin-bottom:0.75rem;">' +
        '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="ins-overdue-btn">' +
          AW.esc(en ? 'Run the overdue step' : 'تشغيل خطوة التأخير') + '</button>' +
        '<span class="sls-card-desc" id="ins-overdue-note">' +
          AW.esc(en ? 'Moves every unpaid instalment whose due date has passed to «overdue» and records the date it moved.'
                     : 'بينقل كل قسط غير مدفوع فات معاده إلى «متأخر» وبيسجل تاريخ النقل.') + '</span>' +
      '</div>';
    if (!list.length) {
      return head + '<p class="sls-card-desc" style="margin:0;">' +
        AW.esc(en ? 'No instalment is unpaid in the schedule.' : 'مفيش قسط غير مدفوع في الجدول.') + '</p></section>';
    }
    return head +
      '<div class="adm-usr-table-wrap" tabindex="0"><table class="adm-usr-table"><thead><tr>' +
        '<th>' + AW.esc(en ? 'Due date' : 'تاريخ الاستحقاق') + '</th>' +
        '<th>' + AW.esc(en ? 'Amount' : 'المبلغ') + '</th>' +
        '<th>' + AW.esc(en ? 'Paid' : 'المدفوع') + '</th>' +
        '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
        '<th>' + AW.esc(en ? 'Status since' : 'الحالة من') + '</th>' +
      '</tr></thead><tbody>' +
      list.map(function (i) {
        return '<tr><td data-label="' + AW.esc(en ? 'Due date' : 'تاريخ الاستحقاق') + '">' + AW.esc(i.due_date || '—') + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '">' + AW.esc(SH.formatMoney(i.total, en)) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Paid' : 'المدفوع') + '">' + AW.esc(SH.formatMoney(i.paid, en)) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(i.status, en) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Status since' : 'الحالة من') + '">' + AW.esc(i.status_changed_at ? AW.formatDateTime(i.status_changed_at) : '—') + '</td></tr>';
      }).join('') +
      '</tbody></table></div></section>';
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
            '<td data-label="' + AW.esc(en ? 'Receipt' : 'السند') + '"><a href="admin-payments-transaction.html?id=' + AW.esc(t.type === 'correction' && t.corrected_from ? t.corrected_from : t.id) + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a></td></tr>';
        }).join('') +
      '</tbody></table></div></section>' +
      instalmentsHtml(en, st);

    var insBtn = document.getElementById('ins-overdue-btn');
    // Moving instalments to overdue is a reserved decision: the button is not offered
    // to an account that cannot take it.
    if (insBtn && window.AdminWorkspace && window.AdminWorkspace.can && !window.AdminWorkspace.can('instalments.mark_overdue')) {
      insBtn.style.display = 'none';
      insBtn.setAttribute('data-capability-hidden', '1');
    }
    if (insBtn) {
      insBtn.addEventListener('click', function () {
        var note = document.getElementById('ins-overdue-note');
        insBtn.disabled = true;
        D.markOverdueInstalments().then(function (res) {
          insBtn.disabled = false;
          if (res && res.ok) {
            var msg = en ? ('Moved ' + res.moved + ' instalment(s) to overdue.') : ('اتنقل ' + AW.formatNumber(res.moved) + ' قسط إلى «متأخر».');
            if (note) note.textContent = msg;
            AW.showToast(msg);
            renderLedger();
            return;
          }
          var code = (res && res.error) || '';
          var fail = en ? 'The overdue step did not run.' : 'خطوة التأخير ماشتغلتش.';
          if (code === 'CAPABILITY_HIDDEN') fail = en ? 'This step is not available to this account.' : 'الخطوة دي مش متاحة للحساب ده.';
          if (note) note.textContent = fail;
          AW.showToast(fail);
        });
      });
    }

    document.getElementById('led-q').addEventListener('input', function (e) { ledQ = e.target.value; renderLedger(); });
    document.getElementById('led-dir').addEventListener('change', function (e) { ledDir = e.target.value; renderLedger(); });
  }

  // The corrections recorded against one payment. Each is a record of its own
  // that points at this payment, so the receipt shows them beside the original
  // amount instead of the page carrying a list nothing wrote.
  function correctionsOf(paymentId) {
    var D = window.AdminPaymentsData, st = D.getState();
    return (st.transactions || []).filter(function (x) {
      return x.type === 'correction' && x.corrected_from === paymentId;
    });
  }

  function correctionsHtml(t, en) {
    var AW = window.AdminWorkspace, SH = window.AdminPaymentsShell;
    var list = correctionsOf(t.id);
    if (!list.length) return '';
    return '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' +
        AW.esc(en ? 'Linked Corrections' : 'القيود التصحيحية المرتبطة') + '</h2>' +
      '<div class="adm-usr-table-wrap" tabindex="0"><table class="adm-usr-table"><thead><tr><th>' +
        AW.esc(en ? 'Correction' : 'القيد') + '</th><th>' + AW.esc(en ? 'Corrected Amount' : 'المبلغ المصحح') + '</th><th>' +
        AW.esc(en ? 'Reason' : 'السبب') + '</th><th>' + AW.esc(en ? 'Recorded By' : 'سجّله') + '</th></tr></thead><tbody>' +
      list.map(function (c) {
        return '<tr><td data-label="' + AW.esc(en ? 'Correction' : 'القيد') + '"><strong>' + AW.esc(c.ref) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(c.date || '') + '</div></td>' +
          '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '">' + AW.esc(SH.formatMoney(c.amount_egp, en)) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Reason' : 'السبب') + '">' + AW.esc(en ? c.notes_en : c.notes_ar) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Recorded By' : 'سجّله') + '">' + AW.esc((en ? c.employee_en : c.employee_ar) || '—') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  // The screen labels the correction a Super Admin action; this holds the same
  // line here, so an administrator without the tier is told the rule instead of
  // posting and reading a refusal code.
  function isSuperAdminTier() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    return Boolean(u) && u.role === 'super_admin';
  }

  function renderTransaction() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState(), qs = new URLSearchParams(window.location.search);
    // The page needs a receipt to show. With no ledger rows there is nothing to
    // read, and reaching into an empty list is what threw and left the page blank.
    var rows = st.transactions || [];
    if (!rows.length) {
      root.innerHTML = hdr((en ? 'Receipt: ' : 'تفاصيل السند المالي: '), 'Transaction Details',
        'عرض السند المالي والعملة الأصلية وسعر الصرف والأقساط وإنشاء قيد تصحيحي مرتبط دون حذف السجل الأصلي.',
        'Receipt preview, original currency & FX rate, installments, and Super Admin linked correction workflow.',
        '<a href="admin-payments-ledger.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Ledger' : 'العودة للدفتر') + '</a>') +
        '<section class="sls-card"><p class="sls-card-desc" style="margin:0;">' + AW.esc(en
          ? 'No payment is recorded in the ledger yet, so there is no receipt to open.'
          : 'لا توجد دفعة مسجلة في الدفتر بعد، فلا يوجد سند لعرضه.') + '</p></section>';
      return;
    }
    var tid = qs.get('id') || rows[0].id;
    var t = rows.find(function (x) { return x.id === tid; }) || rows[0];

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
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="txn-cor-btn">' + AW.esc(en ? 'Create Linked Correction (Super Admin)' : 'إنشاء قيد تصحيحي مرتبط (مدير النظام الأعلى)') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="txn-prt-btn">' + AW.esc(en ? 'Print Receipt' : 'طباعة الإيصال') + '</button>' +
        '</div>' +
      '</section>' +
      correctionsHtml(t, en);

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
            var btn = dlg.querySelector('#cor-ok');
            var rsn = dlg.querySelector('#cor-rsn').value.trim();
            if (!rsn) { AW.showToast(en ? 'Reason is required.' : 'سبب التصحيح إلزامي.'); return; }
            var amt = Number(dlg.querySelector('#cor-amt').value);
            if (!isFinite(amt) || amt <= 0) {
              AW.showToast(en ? 'The corrected amount must be more than zero.' : 'المبلغ المصحح لازم يكون أكبر من صفر.');
              return;
            }
            if (!isSuperAdminTier()) {
              AW.showToast(en ? 'Recording a linked correction is a Super Admin action.' : 'تسجيل القيد التصحيحي المرتبط من صلاحية مدير النظام الأعلى.');
              return;
            }
            if (btn) btn.disabled = true;
            D.createCorrection(t.id, amt, rsn).then(function (res) {
              if (res && res.ok) {
                SH.closeModal();
                AW.showToast(en ? 'Linked correction recorded.' : 'تم تسجيل القيد التصحيحي المرتبط.');
                renderTransaction();
                return;
              }
              if (btn) btn.disabled = false;
              var code = (res && res.error) || '';
              var msg = en ? 'The correction was not recorded.' : 'لم يتم تسجيل القيد التصحيحي.';
              if (code === 'SUPER_ADMIN_REQUIRED') {
                msg = en ? 'Recording a linked correction is a Super Admin action.' : 'تسجيل القيد التصحيحي المرتبط من صلاحية مدير النظام الأعلى.';
              } else if (code === 'PAYMENT_NOT_FOUND') {
                msg = en ? 'The original payment is not in the database.' : 'السند الأصلي مش موجود في قاعدة البيانات.';
              } else if (code === 'CAPABILITY_HIDDEN') {
                msg = en ? 'This action is not available to this account.' : 'الإجراء ده مش متاح للحساب ده.';
              } else if (code === 'REASON_REQUIRED') {
                msg = en ? 'Reason is required.' : 'سبب التصحيح إلزامي.';
              } else if (code === 'INVALID_AMOUNT') {
                msg = en ? 'The corrected amount must be more than zero.' : 'المبلغ المصحح لازم يكون أكبر من صفر.';
              }
              AW.showToast(msg);
            });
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
