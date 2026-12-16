/**
 * MIQAT — ACCOUNTS TASKS, LIVE
 *
 * The task list on the accounts notifications page, the task details page and
 * the task form all read and write the tasks table through
 * /api/accounts/tasks, scoped to the accounts department - the same rows the
 * four counters count, so the list and the counters cannot disagree.
 *
 * The page's filter vocabulary is four statuses while the table stores eight.
 * The stored value is what the writes send; this file only decides which of the
 * page's four buckets a stored status is shown in (see TASK_STATUS_BUCKET on
 * the server), and it keeps the stored status when an edit does not change the
 * bucket, so opening a task and saving it never quietly moves it.
 */
(function () {
  'use strict';

  var Data = window.AccountsNotificationsData;
  if (!Data) return;

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function authToken() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function api(method, path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, status: 0, json: null }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var token = authToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    if (body !== undefined) xhr.setRequestHeader('Content-Type', 'application/json');
    try { xhr.send(body === undefined ? null : JSON.stringify(body)); } catch (e) { return { ok: false, status: 0, json: null }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: json };
  }

  var STATUS_BUCKET = {
    new: 'pending', reopened: 'pending', pending: 'pending',
    in_progress: 'in_progress', waiting_information: 'in_progress', waiting_approval: 'in_progress',
    completed: 'completed', cancelled: 'cancelled'
  };

  var PRIORITY_OUT = { low: 'low', normal: 'normal', high: 'important', urgent: 'urgent' };
  var PRIORITY_BACK = { low: 'low', normal: 'normal', important: 'high', urgent: 'urgent' };

  function cairoParts(date) {
    var f = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(date);
    var get = function (t) { return (f.find(function (p) { return p.type === t; }) || {}).value; };
    return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour'), mi: get('minute') };
  }

  function cairoStamp(date) {
    var p = cairoParts(date);
    return p.y + '-' + p.mo + '-' + p.d + ' ' + p.h + ':' + p.mi;
  }

  // A Cairo wall-clock date and time as the UTC instant the server stores.
  function wallToIso(dateStr, timeStr) {
    if (!dateStr) return null;
    var bits = String(dateStr).split('-').map(Number);
    var tb = String(timeStr || '09:00').split(':').map(Number);
    var guess = Date.UTC(bits[0], bits[1] - 1, bits[2], tb[0] || 0, tb[1] || 0, 0);
    for (var i = 0; i < 3; i++) {
      var p = cairoParts(new Date(guess));
      var asUtc = Date.UTC(Number(p.y), Number(p.mo) - 1, Number(p.d), Number(p.h), Number(p.mi), 0);
      var want = Date.UTC(bits[0], bits[1] - 1, bits[2], tb[0] || 0, tb[1] || 0, 0);
      if (asUtc === want) break;
      guess += (want - asUtc);
    }
    return new Date(guess).toISOString();
  }

  function toPage(row) {
    var l = lang();
    var due = row.due_at ? new Date(row.due_at) : null;
    var parts = due ? cairoParts(due) : null;
    return {
      id: row.id,
      status: STATUS_BUCKET[row.status] || row.status,
      status_raw: row.status,
      priority: PRIORITY_OUT[row.priority] || 'normal',
      priority_raw: row.priority,
      title_ar: row.title,
      title_en: row.title,
      description_ar: row.description || '',
      description_en: row.description || '',
      notes_ar: row.notes || '',
      notes_en: row.notes || '',
      taskDate: parts ? parts.y + '-' + parts.mo + '-' + parts.d : '',
      taskTime: parts ? parts.h + ':' + parts.mi : '',
      due_at: row.due_at || null,
      assigned_user_id: row.assigned_user_id || '',
      responsible_ar: row.assignee_name || (l === 'ar' ? 'غير مسند' : 'Unassigned'),
      responsible_en: row.assignee_name || 'Unassigned',
      createdAt: String(row.created_at || '').replace('T', ' ').slice(0, 16),
      linkedRecord: row.entity_id ? { type: row.entity_type || '', id: row.entity_id } : null
    };
  }

  var cache = null;

  function load(force) {
    if (cache && !force) return cache;
    var res = api('GET', '/api/accounts/tasks');
    cache = (res.ok && res.json && res.json.data) ? res.json.data.map(toPage) : [];
    return cache;
  }

  function refresh() { cache = null; load(true); }

  Data.getTasks = function () { return load().slice(); };

  Data.getTaskById = function (id) {
    if (!id) return null;
    var hit = load().filter(function (t) { return t.id === id; })[0];
    return hit || null;
  };

  Data.isTaskOverdue = function (task) {
    if (!task) return false;
    if (task.status === 'completed' || task.status === 'cancelled') return false;
    if (!task.taskDate) return false;
    return (task.taskDate + ' ' + (task.taskTime || '23:59')) < cairoStamp(new Date());
  };

  // No stored custom order: the list is the server's order.
  Data.isCustomTaskOrderActive = function () { return false; };

  function bodyFromPayload(payload) {
    var body = {};
    if (payload.title_ar !== undefined || payload.title_en !== undefined) {
      body.title = String(payload.title_ar || payload.title_en || '').trim();
    }
    if (payload.description_ar !== undefined || payload.description_en !== undefined) {
      body.description = String(payload.description_ar || payload.description_en || '');
    }
    if (payload.notes_ar !== undefined || payload.notes_en !== undefined) {
      body.notes = String(payload.notes_ar || payload.notes_en || '');
    }
    if (payload.priority !== undefined) body.priority = PRIORITY_BACK[payload.priority] || 'normal';
    if (payload.taskDate !== undefined) body.due_at = wallToIso(payload.taskDate, payload.taskTime);
    if (payload.responsible_ar !== undefined || payload.responsible_en !== undefined) {
      var who = String(payload.responsible_ar || payload.responsible_en || '').trim();
      if (/^usr_/.test(who)) body.assigned_user_id = who;
      else if (who) body.assignee = who;
      else body.assigned_user_id = null;
    }
    if (payload.linkedRecord !== undefined) {
      body.entity_type = payload.linkedRecord ? payload.linkedRecord.type || null : null;
      body.entity_id = payload.linkedRecord ? payload.linkedRecord.id || null : null;
    }
    return body;
  }

  Data.createTask = function (payload) {
    var body = bodyFromPayload(payload || {});
    if (payload && payload.status) body.status = payload.status;
    var res = api('POST', '/api/accounts/tasks', body);
    refresh();
    if (!res.ok || !res.json || !res.json.data) {
      if (window.AccountsWorkspace && window.AccountsWorkspace.showToast) {
        window.AccountsWorkspace.showToast(lang() === 'ar' ? 'تعذّر حفظ المهمة.' : 'The task could not be saved.', 'error');
      }
      return null;
    }
    return toPage(res.json.data);
  };

  Data.updateTask = function (id, payload) {
    var body = bodyFromPayload(payload || {});
    // Keep the stored status unless the edit actually changes the bucket.
    if (payload && payload.status) {
      var before = Data.getTaskById(id);
      if (!before || payload.status !== before.status) body.status = payload.status;
    }
    var res = api('PATCH', '/api/accounts/tasks/' + encodeURIComponent(id), body);
    refresh();
    if (!res.ok || !res.json || !res.json.data) {
      if (window.AccountsWorkspace && window.AccountsWorkspace.showToast) {
        window.AccountsWorkspace.showToast(lang() === 'ar' ? 'تعذّر حفظ التعديل.' : 'The change could not be saved.', 'error');
      }
      return null;
    }
    return toPage(res.json.data);
  };

  Data.setTaskStatus = function (id, status) {
    var res = api('POST', '/api/accounts/tasks/' + encodeURIComponent(id) + '/status', { status: status });
    refresh();
    if (!res.ok || !res.json || !res.json.data) {
      if (window.AccountsWorkspace && window.AccountsWorkspace.showToast) {
        window.AccountsWorkspace.showToast(lang() === 'ar' ? 'تعذّر تغيير حالة المهمة.' : 'The task status could not be changed.', 'error');
      }
      return null;
    }
    return toPage(res.json.data);
  };

  // The assignee box on the task form: a list of the accounts desk's own users,
  // so a task is never unassigned because a name was typed differently.
  var assigneeCache = null;

  function assigneeList() {
    if (assigneeCache) return assigneeCache;
    var res = api('GET', '/api/accounts/tasks/assignees');
    assigneeCache = (res.ok && res.json && res.json.data) ? res.json.data : null;
    return assigneeCache;
  }

  // The page's own form init writes the task's assignee *name* into the field
  // after this file has replaced it, which clears a select. Put the chosen user
  // back whenever the select is empty and we know who it should be.
  function applyAssigneeDefault(select, data) {
    if (!select || !data) return;
    if (select.value) return;
    var editing = false;
    var wanted = '';
    try {
      var idParam = new URLSearchParams(window.location.search).get('id');
      if (idParam) {
        editing = true;
        var task = Data.getTaskById(idParam);
        if (task && task.assigned_user_id) wanted = task.assigned_user_id;
      }
    } catch (e) { editing = false; }
    // Creating: default to the person filling the form. Editing: keep exactly
    // who the task has, including nobody.
    select.value = editing ? wanted : (data.default_assignee_id || '');
  }

  function upgradeAssigneeField() {
    var input = document.getElementById('tsk-f-assignee');
    if (input && input.tagName === 'SELECT') { applyAssigneeDefault(input, assigneeList()); return; }
    if (!input) return;
    var data = assigneeList();
    if (!data || !data.assignees || !data.assignees.length) return; // stays free text; reported, not hidden

    var l = lang();
    var select = document.createElement('select');
    select.id = input.id;
    select.name = input.name || 'assignee';
    select.className = input.className;
    select.setAttribute('aria-describedby', input.getAttribute('aria-describedby') || '');

    var blank = document.createElement('option');
    blank.value = '';
    blank.textContent = l === 'ar' ? '— بدون مسؤول —' : '— Unassigned —';
    select.appendChild(blank);
    data.assignees.forEach(function (a) {
      var opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      select.appendChild(opt);
    });

    input.parentNode.replaceChild(select, input);
    applyAssigneeDefault(select, data);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', upgradeAssigneeField);
  else upgradeAssigneeField();
  setTimeout(upgradeAssigneeField, 200);
  setTimeout(upgradeAssigneeField, 700);

  // One line on the pages that carry live task rows, so the reader knows the
  // rows and the buttons behind them are the database.
  function paintNote() {
    var l = lang();
    var anchor = document.getElementById('ntf-tasks-list');
    if (!anchor || document.getElementById('acc-tasks-live-note')) return;
    var p = document.createElement('p');
    p.id = 'acc-tasks-live-note';
    p.className = 'acc-live-note';
    p.textContent = l === 'ar'
      ? 'قائمة المهام دي من جدول المهام في قاعدة البيانات: الصفوف، وأزرار «بدء» و«إتمام» و«إعادة الفتح» و«إلغاء»، ونموذج «مهمة جديدة» كلها بتكتب في الجدول. المهمة الملغاة بتظهر في فلتر «ملغاة» ومش بتتحسب مستحقة ولا متأخرة.'
      : 'This task list reads the tasks table: the rows, the start/complete/reopen/cancel buttons and the «New task» form all write to it. A cancelled task shows under the cancelled filter and is neither due nor overdue.';
    anchor.parentNode.insertBefore(p, anchor);
  }

  // The header pill on these three pages still said the whole page was
  // illustrative; the task list, the form and the details page all read and
  // write the tasks table now.
  function paintPill() {
    var l = lang();
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (!pill) return;
    pill.removeAttribute('data-i18n');
    var host = pill.parentNode;
    if (host && host.setAttribute) {
      host.setAttribute('title', l === 'ar'
        ? 'المهام على هذه الصفحة تُقرأ من جدول المهام وتُكتب فيه.'
        : 'The tasks on this page are read from, and written to, the tasks table.');
    }
  }

  function paint() { paintPill(); paintNote(); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint);
  else paint();
  window.addEventListener('accounts-lang-changed', paint);
  setTimeout(paint, 400);
})();
