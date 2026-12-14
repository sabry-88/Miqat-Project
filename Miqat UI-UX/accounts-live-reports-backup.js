/**
 * MIQAT — ACCOUNTS DAILY REPORTS & BACKUP, LIVE
 *
 * The page used to draw a catalogue of invented reports, a backup history of
 * 2.8 GB files and a 10 TB storage panel. All of it now comes from the server:
 *
 *   GET  /api/accounts/portal/reports/runs        report runs, with real sizes
 *   GET  /api/accounts/portal/reports/catalogue   what the desk can produce
 *   POST /api/accounts/portal/reports/generate    writes a CSV and a row
 *   GET  /api/accounts/portal/reports/templates   scheduled reports
 *   POST /api/accounts/portal/reports/templates   create a schedule
 *   GET  /api/accounts/portal/backups             backup and restore rows
 *   POST /api/accounts/portal/backups             run a real backup
 *   POST /api/accounts/portal/backups/:id/restore read a backup back and verify
 *   GET  /api/accounts/portal/storage             file sizes and free space
 *
 * Sizes shown are the bytes the server measured on disk. Nothing here is a
 * plausible constant: an empty table draws an empty table and says so.
 */
(function () {
  'use strict';

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function token() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function request(method, path, body) {
    var xhr = new XMLHttpRequest();
    try { xhr.open(method, path, false); } catch (e) { return { ok: false, json: null }; }
    xhr.setRequestHeader('Accept', 'application/json');
    var t = token();
    if (t) xhr.setRequestHeader('Authorization', 'Bearer ' + t);
    var payload = null;
    if (body !== undefined && body !== null) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    try { xhr.send(payload); } catch (e) { return { ok: false, json: null }; }
    var json = null;
    try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
    return { ok: xhr.status >= 200 && xhr.status < 300, json: json, status: xhr.status };
  }

  function bytes(n) {
    var v = Number(n) || 0;
    if (v >= 1024 * 1024 * 1024) return (v / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (v >= 1024 * 1024) return (v / (1024 * 1024)).toFixed(2) + ' MB';
    if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
    return v + ' B';
  }

  function duration(ms) {
    var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    if (s < 60) return s + ' ث';
    return Math.floor(s / 60) + ' د ' + (s % 60) + ' ث';
  }

  function parts(stampText) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(stampText || ''));
    return { year: m ? Number(m[1]) : null, month: m ? Number(m[2]) : null, day: m ? Number(m[3]) : null };
  }

  var reportsRes = request('GET', '/api/accounts/portal/reports/runs');
  var runs = (reportsRes.ok && reportsRes.json && reportsRes.json.data) || [];

  var backupsRes = request('GET', '/api/accounts/portal/backups');
  var backupRows = (backupsRes.ok && backupsRes.json && backupsRes.json.data) || [];

  var storageRes = request('GET', '/api/accounts/portal/storage');
  var storage = (storageRes.ok && storageRes.json && storageRes.json.data) || null;

  var catRes = request('GET', '/api/accounts/portal/reports/catalogue');
  var catalogue = (catRes.ok && catRes.json && catRes.json.data) || [];

  var tplRes = request('GET', '/api/accounts/portal/reports/templates');
  var templates = (tplRes.ok && tplRes.json && tplRes.json.data) || [];

  // A refused read and an empty table are different answers. The page uses this
  // to say the data could not be read instead of printing zero reports, zero
  // backups and an empty catalogue as if that were what the database holds.
  var readFailed = !(reportsRes.ok && backupsRes.ok && storageRes.ok && catRes.ok && tplRes.ok);

  paintNote();

  var companiesRes = request('GET', '/api/accounts/portal/trip-changes');
  var companies = ((companiesRes.ok && companiesRes.json && companiesRes.json.data) || {}).companies || [];

  var KIND_LABEL = {
    overview: ['ملخص مالي وتشغيلي', 'Period overview'],
    bookings: ['سجل الحجوزات والتعاقدات', 'Bookings'],
    collections: ['التحصيلات والمدفوعات', 'Collections'],
    cash_receipts: ['سندات القبض والإيداع النقدي', 'Cash receipts'],
    settlements: ['تسويات شركات السياحة', 'Company settlements'],
    refunds: ['طلبات الاسترداد', 'Refunds'],
    cancellations: ['طلبات الإلغاء', 'Cancellations'],
    trip_changes: ['تعديلات البرامج والرحلات', 'Program and trip changes'],
    companies: ['شركات السياحة', 'Companies']
  };

  var reports = runs.map(function (r) {
    var label = KIND_LABEL[r.kind] || [r.title_ar, r.title_en];
    return {
      id: r.reference,
      raw_id: r.id,
      kind: r.kind,
      title_ar: r.title_ar,
      title_en: r.title_en,
      type_ar: label[0],
      type_en: label[1],
      scope: 'internal',
      category: r.kind,
      date: r.created_at,
      period_ar: r.period ? 'من ' + r.period.from + ' إلى ' + r.period.to : '—',
      period_en: r.period ? r.period.from + ' → ' + r.period.to : '—',
      size: bytes(r.size_bytes),
      size_bytes: r.size_bytes,
      rows: r.row_count,
      format: String(r.format || '').toUpperCase(),
      status_ar: r.status === 'ready' ? 'مكتمل ومتاح' : 'فشل',
      status_en: r.status === 'ready' ? 'Ready & Available' : 'Failed',
      status_badge: r.status === 'ready' ? 'status-pill-navy' : 'status-pill-amber',
      generated_by: r.generated_by_name || '—',
      download: r.file ? '/api/accounts/portal/reports/runs/' + encodeURIComponent(r.id) + '/download' : null,
      company_name_ar: null,
      company_name_en: null
    };
  });

  function mapBackup(b) {
    var d = parts(b.created_at);
    var manual = b.trigger_source === 'manual';
    return {
      id: b.reference,
      raw_id: b.id,
      date: b.created_at,
      year: d.year, month: d.month, day: d.day,
      type: manual ? 'manual' : 'auto',
      type_ar: manual ? 'يدوي' : 'تلقائي (مجدول)',
      type_en: manual ? 'Manual' : 'Scheduled',
      initiator: b.actor_name || (manual ? '—' : 'system'),
      initiator_ar: b.actor_name || (manual ? 'غير مسجّل' : 'مجدول النظام'),
      initiator_en: b.actor_name || (manual ? 'Not recorded' : 'System scheduler'),
      scope: 'full',
      scope_ar: 'قاعدة البيانات بالكامل',
      scope_en: 'Full database',
      size_gb: (Number(b.size_bytes) || 0) / (1024 * 1024 * 1024),
      size_str: bytes(b.size_bytes),
      status: b.status,
      status_ar: b.status === 'success' ? 'ناجح ومكتمل' : (b.status === 'failed' ? 'فشل' : 'قيد التشغيل'),
      status_en: b.status === 'success' ? 'Successful' : (b.status === 'failed' ? 'Failed' : 'Running'),
      status_badge: b.status === 'success' ? 'status-pill-navy' : 'status-pill-amber',
      integrity: b.integrity,
      integrity_ar: b.integrity === 'verified' ? 'متحقق (SHA-256)' : (b.integrity === 'mismatch' ? 'غير مطابق' : 'قيد الفحص'),
      integrity_en: b.integrity === 'verified' ? 'Verified (SHA-256)' : (b.integrity === 'mismatch' ? 'Mismatch' : 'Pending'),
      sha256: b.sha256 || '—',
      file: b.file || '—',
      duration: duration(b.duration_ms),
      duration_en: duration(b.duration_ms),
      restore_status: 'never',
      restore_status_ar: '—',
      restore_status_en: '—',
      failure_reason: b.failure_reason,
      retried: false
    };
  }

  var backups = backupRows.filter(function (b) { return b.kind === 'backup'; }).map(mapBackup);
  var byId = {};
  backupRows.forEach(function (b) { byId[b.id] = b; });

  var restores = backupRows.filter(function (b) { return b.kind === 'restore'; }).map(function (b) {
    var source = b.restored_from_id ? byId[b.restored_from_id] : null;
    return {
      id: b.reference,
      raw_id: b.id,
      source_bk_id: source ? source.reference : '—',
      date: b.created_at,
      executed_by: b.actor_name || '—',
      executed_by_en: b.actor_name || '—',
      target_env_ar: 'نسخة فحص على القرص (مش استبدال مباشر)',
      target_env_en: 'Staged copy on disk (no live swap)',
      scope_ar: 'قاعدة البيانات بالكامل',
      scope_en: 'Full database',
      status_ar: b.status === 'success' ? 'ناجح ومطابق' : 'فشل',
      status_en: b.status === 'success' ? 'Successful & Verified' : 'Failed',
      status_badge: b.status === 'success' ? 'status-pill-navy' : 'status-pill-amber',
      duration: duration(b.duration_ms),
      duration_en: duration(b.duration_ms),
      notes_ar: b.note || b.failure_reason || '—',
      notes_en: b.note || b.failure_reason || '—'
    };
  });

  function storageData() {
    if (!storage) {
      return {
        total_gb: 0, used_gb: 0, remaining_gb: 0, usage_percent: 0,
        thresholds: { early_warning: 70, high_usage: 85, critical: 95 },
        category_breakdown: [], time_breakdown: []
      };
    }
    var GB = 1024 * 1024 * 1024;
    var totalGb = storage.disk ? storage.disk.total_bytes / GB : 0;
    var freeGb = storage.disk ? storage.disk.free_bytes / GB : 0;
    var usedGb = Math.max(0, totalGb - freeGb);
    var usedPct = totalGb > 0 ? Number(((usedGb / totalGb) * 100).toFixed(1)) : 0;
    var cats = [
      { id: 'db', name_ar: 'قاعدة البيانات', name_en: 'Database', bytes: storage.database.bytes, color: 'var(--color-primary)' },
      { id: 'backups', name_ar: 'النسخ الاحتياطية', name_en: 'Backups', bytes: storage.backups.bytes, color: 'var(--color-accent)' },
      { id: 'docs', name_ar: 'المستندات', name_en: 'Documents', bytes: storage.documents.bytes, color: 'var(--color-secondary-blue)' },
      { id: 'reports', name_ar: 'ملفات التقارير', name_en: 'Report files', bytes: storage.reports.bytes, color: 'var(--color-text-muted)' }
    ];
    var sum = cats.reduce(function (n, c) { return n + c.bytes; }, 0) || 1;
    var breakdown = cats.map(function (c) {
      return {
        id: c.id,
        name_ar: c.name_ar,
        name_en: c.name_en,
        size_tb: c.bytes / (1024 * 1024 * 1024 * 1024),
        size_str: bytes(c.bytes),
        percent: Number(((c.bytes / sum) * 100).toFixed(1)),
        color: c.color,
        encryption: 'غير مسجّل',
        schedule_ar: 'غير مسجّل',
        schedule_en: 'Not recorded',
        integrity: 'SHA-256',
        last_snapshot: storage.last_backup ? storage.last_backup.at : '—'
      };
    });
    // Backups per month, from the rows themselves.
    var months = {};
    backups.forEach(function (b) {
      var key = String(b.date).slice(0, 7);
      if (!months[key]) months[key] = { count: 0, bytes: 0 };
      months[key].count += 1;
      months[key].bytes += (b.size_gb || 0) * GB;
    });
    var timeBreakdown = Object.keys(months).sort().reverse().slice(0, 4).map(function (key) {
      return {
        period_ar: key,
        period_en: key,
        count: months[key].count,
        size_gb: Number((months[key].bytes / GB).toFixed(2))
      };
    });
    return {
      total_gb: Number(totalGb.toFixed(1)),
      used_gb: Number(usedGb.toFixed(1)),
      remaining_gb: Number(freeGb.toFixed(1)),
      usage_percent: usedPct,
      thresholds: { early_warning: 70, high_usage: 85, critical: 95 },
      category_breakdown: breakdown,
      time_breakdown: timeBreakdown,
      counts: {
        backups: storage.backups.count,
        restores: storage.restores,
        reports: storage.reports.count,
        files: storage.backups.files + storage.reports.files + storage.documents.files
      }
    };
  }

  // The header pill said the whole page was illustrative. The report runs, the
  // backups, the restore checks and the storage numbers are all real now; the
  // one thing that is not built yet is a single-company report, and the note says
  // so instead of leaving the page looking finished.
  function paintNote() {
    var l = (function () { try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } })();
    var pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
      document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
    if (pill) {
      pill.removeAttribute('data-i18n');
    }
    var host = document.querySelector('.acc-page-body') || document.querySelector('main') || document.body;
    if (!host || host.querySelector('.acc-reports-note')) return;
    var note = document.createElement('div');
    note.className = 'acc-calc-note acc-reports-note';
    note.setAttribute('role', 'note');
    note.style.cssText = 'margin-bottom:16px;display:flex;gap:10px;align-items:flex-start;';
    var badge = document.createElement('span');
    badge.className = 'adm-badge-retired';
    badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);flex-shrink:0;margin-top:2px;';
    badge.textContent = l === 'ar' ? 'ناقص' : 'Missing';
    var text = document.createElement('span');
    text.textContent = l === 'ar'
      ? 'التقارير والنسخ الاحتياطية وسجل الاستعادة ولوحة التخزين تُقرأ من قاعدة البيانات ومن القرص. تقرير شركة سياحية واحدة لم يُبنَ بعد على مسار حقيقي، فهذا الاختيار يُرفض ويُذكر السبب.'
      : 'Reports, backups, the restore log and the storage panel are read from the database and the disk. A single tourism company report is not built on a real path yet, so that choice refuses and says why.';
    note.appendChild(badge);
    note.appendChild(text);
    var tabs = document.getElementById('rep-tabs');
    if (tabs && tabs.parentNode) tabs.parentNode.insertBefore(note, tabs);
    else host.insertBefore(note, host.firstElementChild || null);
  }

  // Every number on this page has to come from a row. The five cards over the
  // report table and the backup banner were static markup with invented figures
  // (142 reports, 18 schedules, a 12-hour automatic backup at 04:00). They are
  // rewritten from the rows now, and where nothing is recorded the card says so
  // instead of printing a plausible number.
  function setText(el, text) {
    if (!el) return;
    el.removeAttribute('data-i18n');
    el.textContent = text;
  }

  function paintCards() {
    var l = (function () { try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } })();
    var pane = document.getElementById('pane-reports-center');
    if (pane) {
      var cards = pane.querySelectorAll('.acc-kpi-card');
      var vals = pane.querySelectorAll('.acc-kpi-card .acc-kpi-val');
      var subs = pane.querySelectorAll('.acc-kpi-card .acc-kpi-sub');
      var titles = pane.querySelectorAll('.acc-kpi-card .acc-kpi-title');
      var kindsUntouched = (catalogue || []).filter(function (c) { return !c.run_count; }).length;
      var lastRun = reports[0] || null;

      // A refused read is not five zeroes. The cards say the data could not be
      // read and print no figure, instead of "0 rows in the report log".
      if (readFailed) {
        var dash = (l === 'ar' ? 'تعذّرت قراءة البيانات' : 'The data could not be read');
        [vals[0], vals[1], vals[2], vals[3], vals[4]].forEach(function (v) { if (v) setText(v, '—'); });
        [subs[0], subs[1], subs[2], subs[3], subs[4]].forEach(function (x) { if (x) setText(x, dash); });
        return;
      }

      if (titles[2]) setText(titles[2], l === 'ar' ? 'أنواع تقارير لم تُنفَّذ بعد' : 'Report kinds not run yet');
      if (vals[0]) setText(vals[0], String(reports.length));
      if (subs[0]) setText(subs[0], l === 'ar' ? 'صف في سجل التقارير' : 'rows in the report log');
      if (vals[1]) setText(vals[1], String((window.AccountsReportsLive.templates || []).length));
      if (subs[1]) setText(subs[1], l === 'ar' ? 'مسجلة. لا يوجد مجدول يرسل رسائل بعد' : 'Recorded. Nothing sends them yet');
      if (vals[2]) setText(vals[2], String(kindsUntouched));
      if (subs[2]) setText(subs[2], l === 'ar' ? 'من كتالوج التقارير' : 'of the report catalogue');
      if (vals[3]) setText(vals[3], lastRun ? lastRun.type_ar : (l === 'ar' ? 'لا يوجد تقرير بعد' : 'No report yet'));
      if (subs[3]) setText(subs[3], lastRun ? lastRun.date + ' • ' + lastRun.size : (l === 'ar' ? 'الجدول فاضي' : 'The log is empty'));
      if (vals[4]) setText(vals[4], l === 'ar' ? 'بيولّد عند الطلب' : 'Produced on demand');
      if (subs[4]) setText(subs[4], l === 'ar' ? 'لا توجد جدولة تلقائية مسجلة' : 'No automatic schedule is recorded');
    }

    // Backup tab banner: no scheduler exists, so it must not advertise one.
    var banner = document.getElementById('rep-auto-schedule-banner');
    if (banner) {
      var pills = banner.querySelectorAll('.acc-status-pill');
      var last = backups[0] || null;
      if (pills[0]) setText(pills[0], l === 'ar' ? 'لا يوجد جدول نسخ آلي مسجل' : 'No automatic backup schedule is recorded');
      if (pills[1]) setText(pills[1], last
        ? (l === 'ar' ? 'آخر نسخة: ' + last.integrity_ar : 'Last copy: ' + last.integrity_en)
        : (l === 'ar' ? 'لا توجد نسخ بعد' : 'No backups yet'));
      var title = banner.querySelector('.rep-auto-title');
      if (title) setText(title, l === 'ar' ? 'النسخ الاحتياطي: اللي اتسجل فعلاً' : 'Backups: what was actually recorded');
      var lastVal = document.getElementById('rep-auto-last-backup-val');
      if (lastVal) setText(lastVal, last
        ? (last.id + ' • ' + last.date + ' • ' + last.size_str)
        : (l === 'ar' ? 'لا توجد نسخة مسجلة' : 'No backup recorded'));
      var nextVal = document.getElementById('rep-auto-next-backup-val');
      if (nextVal) {
        nextVal.removeAttribute('data-i18n');
        nextVal.classList.remove('text-accent');
        setText(nextVal, l === 'ar' ? 'لا توجد جدولة آلية' : 'Nothing is scheduled');
      }
      var integrityVal = document.getElementById('rep-auto-integrity-val');
      if (integrityVal) setText(integrityVal, last
        ? (last.integrity === 'verified' ? (l === 'ar' ? 'متحقق SHA-256' : 'SHA-256 verified') : last.integrity_ar)
        : '—');
      var notice = banner.querySelector('.rep-permanent-notice span');
      if (notice) setText(notice, l === 'ar'
        ? 'لا توجد سياسة حذف تلقائي مسجلة في النظام. تبقى الملفات في مجلد النسخ حتى يحذفها أحد.'
        : 'No automatic deletion policy is recorded. Files stay in the backups folder until someone removes them.');
    }
  }

  window.AccountsReportsLive = {
    readFailed: readFailed,
    reports: reports,
    backups: backups,
    restores: restores,
    storage: storageData(),
    companies: companies.map(function (c) {
      return { id: c.id, name_ar: c.name_ar, name_en: c.name_en || c.name_ar, license: c.license || '—', city: '—' };
    }),
    catalogue: catalogue,
    templates: templates,
    generate: function (kind, from, to) {
      var res = request('POST', '/api/accounts/portal/reports/generate', { kind: kind, from: from, to: to });
      return res.ok ? res.json.data : { error: (res.json && res.json.error) || 'failed' };
    },
    runBackup: function () {
      var res = request('POST', '/api/accounts/portal/backups', {});
      return res.ok ? res.json.data : { error: (res.json && res.json.error) || 'failed' };
    },
    restore: function (backupId) {
      var res = request('POST', '/api/accounts/portal/backups/' + encodeURIComponent(backupId) + '/restore', {});
      return res.ok ? res.json.data : { error: (res.json && res.json.error) || 'failed' };
    },
    createTemplate: function (payload) {
      var res = request('POST', '/api/accounts/portal/reports/templates', payload);
      return res.ok ? res.json.data : { error: (res.json && res.json.error) || 'failed' };
    },
    setTemplateStatus: function (id, status) {
      var res = request('POST', '/api/accounts/portal/reports/templates/' + encodeURIComponent(id) + '/status', { status: status });
      return res.ok ? res.json.data : { error: (res.json && res.json.error) || 'failed' };
    },
    reload: function () { window.location.reload(); }
  };

  paintCards();
})();
