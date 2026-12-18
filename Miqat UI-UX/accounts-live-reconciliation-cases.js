/**
 * MIQAT — RECONCILIATION CASES, OPENED BY HAND FROM THE ACCOUNTS CENTRE
 *
 * The owner's rule: the desk opens a reconciliation case by hand, behind a
 * permission it holds deliberately, and nothing opens one on its own.
 *
 * The route and the writer already existed before this file:
 *   POST /api/accounts/portal/reconciliation/cases  -> accountsPortal.createReconciliationCase
 *   GET  /api/accounts/portal/reconciliation        -> accountsPortal.listReconciliation
 * but no page ever called either of them, so the desk had no way to open a case
 * and no place to see the ones that exist. This file is that door and that list.
 *
 * It writes nothing locally. Every row on the screen comes from the GET, and the
 * only way a case appears is the POST answering 201. When the server refuses,
 * the server's own reason is shown; there is no local success message.
 */
(function () {
  'use strict';

  var CARD_ID = 'recon-cases-card';
  var LIST_PATH = '/api/accounts/portal/reconciliation';
  var CREATE_PATH = '/api/accounts/portal/reconciliation/cases';

  var KINDS = [
    { value: 'booking', ar: 'حجز', en: 'Booking' },
    { value: 'payment', ar: 'دفعة', en: 'Payment' },
    { value: 'transfer', ar: 'تحويل', en: 'Transfer' },
    { value: 'refund', ar: 'استرداد', en: 'Refund' },
    { value: 'expense', ar: 'مصروف', en: 'Expense' },
    { value: 'payroll', ar: 'رواتب', en: 'Payroll' }
  ];

  var STATUS = {
    open: { ar: 'مفتوحة', en: 'Open' },
    investigating: { ar: 'تحت التحقيق', en: 'Under investigation' },
    resolved: { ar: 'تم الحل', en: 'Resolved' },
    written_off: { ar: 'مشطوبة', en: 'Written off' }
  };

  // The refusals the route can answer with, in the desk's words. An unknown code
  // falls back to the server's own message rather than to a guess.
  var ERRORS = {
    CAPABILITY_NOT_GRANTED: { ar: 'ليس لديك صلاحية فتح حالة مطابقة. الصلاحية تُمنح من مدير النظام.', en: 'You do not hold the permission to open a reconciliation case.' },
    CASE_KIND_REQUIRED: { ar: 'اختر نوع الفرق أولاً.', en: 'Choose what the difference is against.' },
    CASE_DIFFERENCE_REQUIRED: { ar: 'اكتب فرقاً لا يساوي صفراً.', en: 'Enter a difference that is not zero.' },
    CASE_EXPLANATION_REQUIRED: { ar: 'اكتب شرحاً للفرق.', en: 'Write an explanation of the difference.' },
    BOOKING_NOT_FOUND: { ar: 'لا يوجد حجز بهذا المعرّف.', en: 'No booking with that id.' },
    PAYMENT_NOT_FOUND: { ar: 'لا توجد دفعة بهذا المعرّف.', en: 'No payment with that id.' },
    SETTLEMENT_NOT_FOUND: { ar: 'لا توجد تسوية بهذا المعرّف.', en: 'No settlement with that id.' }
  };

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function pick(map) {
    if (!map) return '';
    return lang() === 'en' ? map.en : map.ar;
  }

  function token() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, status: 0, json: null }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var t = token();
    if (t) xhr.setRequestHeader('Authorization', 'Bearer ' + t);
    if (body !== undefined) xhr.setRequestHeader('Content-Type', 'application/json');
    try { xhr.send(body === undefined ? null : JSON.stringify(body)); } catch (e) { return { ok: false, status: 0, json: null }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: json };
  }

  function money(piastres) {
    var v = Number(piastres || 0) / 100;
    return v.toLocaleString(lang() === 'en' ? 'en-EG' : 'ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (lang() === 'en' ? ' EGP' : ' ج.م');
  }

  function el(id) { return document.getElementById(id); }

  function text(node, value) { if (node) node.textContent = value; }

  function renderRows(cases) {
    var tbody = el('recon-cases-tbody');
    var empty = el('recon-cases-empty');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!cases.length) {
      if (empty) empty.style.display = '';
      return;
    }
    if (empty) empty.style.display = 'none';
    cases.forEach(function (c) {
      var tr = document.createElement('tr');
      var kind = KINDS.filter(function (k) { return k.value === c.kind; })[0];
      var status = STATUS[c.status] || { ar: c.status || '', en: c.status || '' };
      [
        c.id,
        kind ? pick(kind) : (c.kind || ''),
        money(c.difference_piastres),
        c.explanation || '',
        pick(status),
        c.created_at ? String(c.created_at).slice(0, 10) : ''
      ].forEach(function (value, i) {
        var td = document.createElement('td');
        td.textContent = value;
        if (i === 3) { td.style.maxWidth = '320px'; td.style.whiteSpace = 'normal'; }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function loadList() {
    var res = request('GET', LIST_PATH);
    if (!res.ok) {
      // A refused read paints nothing: no count, no rows, and no sentence about the
      // cases. The card keeps its title and its button, and says nothing it cannot back.
      var countLine = el('recon-cases-count-line');
      if (countLine) countLine.textContent = '';
      var emptyOnFail = el('recon-cases-empty');
      if (emptyOnFail) emptyOnFail.style.display = 'none';
      renderRows([]);
      return;
    }
    var rows = res.json && Array.isArray(res.json.data) ? res.json.data : [];
    var countOnRead = el('recon-cases-count-line');
    if (countOnRead) countOnRead.textContent = (lang() === 'en' ? 'Recorded cases: ' : 'العدد المسجل: ') + rows.length;
    renderRows(rows);
  }

  function showError(message) {
    var box = el('recon-case-error');
    if (!box) return;
    box.style.display = '';
    box.textContent = message;
  }

  function clearError() {
    var box = el('recon-case-error');
    if (!box) return;
    box.style.display = 'none';
    box.textContent = '';
  }

  function openDialog() {
    var modal = el('recon-case-modal');
    if (!modal) return;
    clearError();
    text(el('recon-case-result'), '');
    if (el('recon-case-result')) el('recon-case-result').style.display = 'none';
    modal.style.display = '';
    modal.setAttribute('aria-hidden', 'false');
    var first = el('recon-kind');
    if (first) first.focus();
  }

  function closeDialog() {
    var modal = el('recon-case-modal');
    if (!modal) return;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
  }

  function submit() {
    clearError();
    var kind = el('recon-kind') ? el('recon-kind').value : '';
    var amount = el('recon-difference') ? el('recon-difference').value : '';
    var explanation = el('recon-explanation') ? el('recon-explanation').value : '';
    var refType = el('recon-ref-type') ? el('recon-ref-type').value : '';
    var refId = el('recon-ref-id') ? String(el('recon-ref-id').value || '').trim() : '';

    var piastres = Math.round(Number(amount) * 100);
    var body = {
      kind: kind,
      differencePiastres: piastres,
      explanation: explanation
    };
    if (refType && refId) {
      if (refType === 'booking') body.bookingId = refId;
      else if (refType === 'payment') body.paymentId = refId;
      else if (refType === 'settlement') body.settlementId = refId;
    } else if (refId && !refType) {
      showError(lang() === 'en' ? 'Choose what the reference is, or clear it.' : 'اختر نوع المرجع، أو امسحه.');
      return;
    }

    var res = request('POST', CREATE_PATH, body);
    var code = res.json && (res.json.error || (res.json.data && res.json.data.code));
    if (!res.ok) {
      var known = ERRORS[code];
      showError(known ? pick(known) : ((res.json && res.json.message) || (lang() === 'en' ? 'The case was not opened (HTTP ' + res.status + ').' : 'الحالة لم تُفتح (HTTP ' + res.status + ').')));
      return;
    }
    var created = res.json && res.json.data && res.json.data.case;
    closeDialog();
    var result = el('recon-case-result');
    if (result) {
      result.style.display = '';
      text(result, (lang() === 'en' ? 'Case opened: ' : 'فُتحت الحالة: ') + ((created && created.id) || ''));
    }
    if (el('recon-difference')) el('recon-difference').value = '';
    if (el('recon-explanation')) el('recon-explanation').value = '';
    if (el('recon-ref-id')) el('recon-ref-id').value = '';
    if (el('recon-ref-type')) el('recon-ref-type').value = '';
    loadList();
  }

  function boot() {
    if (!el(CARD_ID)) return;
    var open = el('recon-open-case-btn');
    if (open) open.addEventListener('click', openDialog);
    var cancel = el('recon-case-cancel');
    if (cancel) cancel.addEventListener('click', closeDialog);
    var go = el('recon-case-submit');
    if (go) go.addEventListener('click', submit);
    var backdrop = el('recon-case-backdrop');
    if (backdrop) backdrop.addEventListener('click', closeDialog);
    loadList();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
