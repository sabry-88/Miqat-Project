/**
 * MIQAT — EMPLOYEE REQUESTS, LIVE
 *
 * The sales workspace's employee requests card used to list four prototype rows
 * held in localStorage. It now reads the employee_requests table through
 * /api/admin/employee-requests and sends the Approve / Reject decision to
 * /api/admin/employee-requests/:id/decide.
 *
 * The card shows a list, a status and two buttons, so that is all this file
 * carries. There is no create control on the page, so there is no create path
 * here either.
 */
(function () {
  'use strict';

  var D = window.AdminSalesData;
  if (!D) return;

  function token() {
    try { return localStorage.getItem('miqat_token') || sessionStorage.getItem('miqat_token') || ''; } catch (e) { return ''; }
  }

  function call(path, method, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return null; }
    xhr.setRequestHeader('Accept', 'application/json');
    var t = token();
    if (t) xhr.setRequestHeader('Authorization', 'Bearer ' + t);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return null; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    if (!(xhr.status >= 200 && xhr.status < 300)) return null;
    return json ? json.data : null;
  }

  D.getRequests = function () {
    var rows = call('/api/admin/employee-requests', 'GET');
    if (!Array.isArray(rows)) return [];
    return rows.map(function (r) {
      return {
        id: r.id,
        employee_id: r.employee_id,
        employee_name_ar: r.employee_name_ar || null,
        employee_name_en: r.employee_name_en || null,
        type: r.kind,
        title_ar: r.title_ar,
        title_en: r.title_en || r.title_ar,
        status: r.status,
        created_at: r.created_at,
        decided_at: r.decided_at,
        decision_note: r.decision_note
      };
    });
  };

  // The page awaits this and reads { ok, error }, the same shape the module's own
  // implementation returns. Returning the bare response body here made the click
  // handler throw after a successful write, so the row changed in the database and
  // the page reported a failure it had actually completed.
  D.actOnRequest = function (reqId, decision, note) {
    return Promise.resolve().then(function () {
      var out = call('/api/admin/employee-requests/' + encodeURIComponent(reqId) + '/decide', 'POST', {
        decision: decision,
        note: note || null
      });
      if (out === null) return { ok: false, error: 'REQUEST_FAILED' };
      return { ok: true };
    });
  };
})();
