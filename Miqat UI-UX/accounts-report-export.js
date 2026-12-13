/**
 * MIQAT ACCOUNTS WORKSPACE — report export
 *
 * Generates a report the database can build: pick a kind and a period, the
 * server writes the file and returns the run, and the page shows what it wrote
 * with the download behind it. The runs already on record for that kind are
 * listed below, each with its own file.
 *
 * The typed catalogue of sample reports that used to sit here is gone.
 */
(function () {
  'use strict';

  var root = null;
  var state = { loaded: false, error: null, kinds: [], runs: [], result: null, busy: false, formError: null };

  function en() {
    try { return (localStorage.getItem('miqat_lang') || 'ar') === 'en'; } catch (e) { return false; }
  }
  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function token() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }
  function isoDay(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayLabel(iso) {
    if (!iso) return '—';
    var d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    if (isNaN(d.getTime())) return String(iso);
    try {
      return new Intl.DateTimeFormat(en() ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (e) { return String(iso).slice(0, 10); }
  }
  function when(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(en() ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }
  function size(bytes) {
    var n = Number(bytes || 0);
    if (!n) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function api(path, options) {
    var t = token();
    // A refused read is not an empty catalogue: the call rejects so the page
    // can say the database did not answer.
    return fetch(path, Object.assign({ headers: t ? { authorization: 'Bearer ' + t } : {} }, options || {}))
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status);
          return { status: r.status, body: j, data: j && j.data !== undefined ? j.data : j };
        });
      });
  }
  function card(inner) {
    return '<section class="acc-card" style="margin-bottom:1rem;"><div class="acc-card-body" style="padding:1rem 1.15rem;">' + inner + '</div></section>';
  }
  function line(ar, enText) {
    return '<p class="acc-card-desc" style="margin:0;">' + esc(en() ? enText : ar) + '</p>';
  }

  function renderForm() {
    var today = new Date();
    var from = isoDay(new Date(today.getFullYear(), today.getMonth(), 1));
    var to = isoDay(today);
    var options = state.kinds.map(function (k) {
      var title = en() ? (k.title_en || k.title_ar) : k.title_ar;
      return '<option value="' + esc(k.kind) + '">' + esc(title) + '</option>';
    }).join('');
    if (!options) {
      return card('<h1 class="acc-sec-title" style="margin:0 0 0.5rem;">' + esc(en() ? 'Generate a report' : 'إنشاء تقرير') + '</h1>' +
        line('دليل التقارير فارغ، فلا يوجد نوع يمكن إنشاءه.', 'The catalogue is empty, so there is no report kind to generate.'));
    }
    return card(
      '<h1 class="acc-sec-title" style="margin:0 0 0.4rem;">' + esc(en() ? 'Generate a report' : 'إنشاء تقرير') + '</h1>' +
      line('اختر نوع التقرير والفترة، والخادم يكتب الملف ويعيد رقمه وحجمه.',
        'Pick a report kind and a period. The server writes the file and returns its reference and size.') +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.7rem;margin-top:0.8rem;align-items:end;">' +
        '<label style="display:grid;gap:0.25rem;font-size:0.8rem;">' + esc(en() ? 'Report kind' : 'نوع التقرير') +
          '<select id="rep-exp-kind" class="acc-select" style="padding:0.45rem 0.6rem;border-radius:8px;border:1px solid var(--color-border-subtle);">' + options + '</select></label>' +
        '<label style="display:grid;gap:0.25rem;font-size:0.8rem;">' + esc(en() ? 'From' : 'من تاريخ') +
          window.MiqatDateField.markup('rep-exp-from', from, { withTime: false }) + '</label>' +
        '<label style="display:grid;gap:0.25rem;font-size:0.8rem;">' + esc(en() ? 'To' : 'إلى تاريخ') +
          window.MiqatDateField.markup('rep-exp-to', to, { withTime: false }) + '</label>' +
        '<button type="button" id="rep-exp-run" class="btn btn-primary btn-sm" style="height:2.3rem;"' + (state.busy ? ' disabled' : '') + '>' +
          esc(state.busy ? (en() ? 'Writing the file...' : 'جارٍ كتابة الملف...') : (en() ? 'Generate' : 'إنشاء')) + '</button>' +
      '</div>' +
      (state.formError ? '<p class="acc-card-desc" style="margin:0.7rem 0 0;color:var(--color-warning);">' + esc(state.formError) + '</p>' : '')
    );
  }

  function renderResult() {
    var r = state.result;
    if (!r) return '';
    var download = '/api/accounts/portal/reports/runs/' + encodeURIComponent(r.id) + '/download';
    return card(
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;">' +
        '<div><h1 class="acc-sec-title" style="margin:0 0 0.3rem;">' + esc(en() ? 'The file the server wrote' : 'الملف الذي كتبه الخادم') + '</h1>' +
        '<p class="acc-card-desc" style="margin:0;"><bdi dir="ltr">' + esc(r.reference) + '</bdi> • ' + esc(r.kind) + '</p></div>' +
        '<span class="acc-status-pill status-pill-navy">' + esc(r.status || '—') + '</span>' +
      '</div>' +
      '<div class="acc-kv-grid" style="margin-top:0.9rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.7rem;">' +
        '<div class="acc-kv-item"><span class="acc-kv-label">' + esc(en() ? 'Period' : 'الفترة') + '</span><span class="acc-kv-val">' +
          esc(r.period && r.period.from ? dayLabel(r.period.from) + ' → ' + dayLabel(r.period.to) : '—') + '</span></div>' +
        '<div class="acc-kv-item"><span class="acc-kv-label">' + esc(en() ? 'Rows' : 'عدد الصفوف') + '</span><span class="acc-kv-val">' +
          esc(r.row_count === null || r.row_count === undefined ? '—' : String(r.row_count)) + '</span></div>' +
        '<div class="acc-kv-item"><span class="acc-kv-label">' + esc(en() ? 'File size' : 'حجم الملف') + '</span><span class="acc-kv-val">' + esc(size(r.size_bytes)) + '</span></div>' +
        '<div class="acc-kv-item"><span class="acc-kv-label">' + esc(en() ? 'Written' : 'وقت الكتابة') + '</span><span class="acc-kv-val">' + esc(when(r.created_at)) + '</span></div>' +
      '</div>' +
      '<div style="margin-top:0.9rem;display:flex;gap:0.5rem;flex-wrap:wrap;">' +
        '<a class="btn btn-primary btn-sm" href="' + download + '">' + esc(en() ? 'Download the file' : 'تنزيل الملف') + '</a>' +
        '<a class="btn btn-secondary btn-sm" href="accounts-report-details.html?id=' + encodeURIComponent(r.reference) + '">' + esc(en() ? 'Open the report' : 'فتح التقرير') + '</a>' +
      '</div>'
    );
  }

  function renderRuns() {
    var rows = state.runs.map(function (r) {
      var download = '/api/accounts/portal/reports/runs/' + encodeURIComponent(r.id) + '/download';
      return '<tr>' +
        '<td><bdi dir="ltr">' + esc(r.reference) + '</bdi><div class="rep-table-subtext">' + esc(en() ? (r.title_en || r.title_ar) : r.title_ar) + '</div></td>' +
        '<td>' + esc(r.period && r.period.from ? dayLabel(r.period.from) + ' → ' + dayLabel(r.period.to) : '—') + '</td>' +
        '<td>' + esc(r.row_count === null || r.row_count === undefined ? '—' : String(r.row_count)) + '</td>' +
        '<td>' + esc(when(r.created_at)) + '</td>' +
        '<td><a class="btn btn-secondary btn-sm" href="' + download + '">' + esc(en() ? 'Download' : 'تنزيل') + '</a></td>' +
      '</tr>';
    }).join('');
    return card(
      '<h1 class="acc-sec-title" style="margin:0 0 0.6rem;">' + esc(en() ? 'Reports already written' : 'تقارير مكتوبة بالفعل') + '</h1>' +
      '<div class="acc-table-wrap"><table class="acc-table"><thead><tr>' +
        '<th>' + esc(en() ? 'Report' : 'التقرير') + '</th><th>' + esc(en() ? 'Period' : 'الفترة') + '</th>' +
        '<th>' + esc(en() ? 'Rows' : 'الصفوف') + '</th><th>' + esc(en() ? 'Written' : 'وقت الكتابة') + '</th><th></th>' +
      '</tr></thead><tbody>' +
      (rows || '<tr><td colspan="5">' + esc(en() ? 'No report has been written yet.' : 'لم يُكتب أي تقرير بعد.') + '</td></tr>') +
      '</tbody></table></div>'
    );
  }

  function draw() {
    if (!root) return;
    var crumb = document.getElementById('rep-exp-bc-current');
    if (crumb) crumb.textContent = en() ? 'Reports / Export' : 'التقارير / التصدير';
    if (!state.loaded) { root.innerHTML = card(line('جارٍ قراءة التقارير من قاعدة البيانات...', 'Reading the reports from the database...')); return; }
    if (state.error) { root.innerHTML = card(line('قاعدة البيانات لم تُجب، فلا تُعرض تقارير بدلاً منها.', 'The database did not answer, so no report is shown in its place.')); return; }
    root.innerHTML = renderResult() + renderForm() + renderRuns();
    bind();
  }

  function bind() {
    if (window.MiqatDateField) {
      window.MiqatDateField.bind('rep-exp-from');
      window.MiqatDateField.bind('rep-exp-to');
    }
    var btn = document.getElementById('rep-exp-run');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var kind = document.getElementById('rep-exp-kind');
      var fromIso = window.MiqatDateField ? window.MiqatDateField.iso('rep-exp-from') : '';
      var toIso = window.MiqatDateField ? window.MiqatDateField.iso('rep-exp-to') : '';
      var body = { kind: kind ? kind.value : '', from: fromIso, to: toIso };
      state.busy = true;
      state.formError = null;
      draw();
      api('/api/accounts/portal/reports/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (token() || '') },
        body: JSON.stringify(body)
      }).then(function (res) {
        state.busy = false;
        if (res.status === 201 && res.data) {
          state.result = res.data;
          return load();
        }
        var code = (res.body && res.body.error) || '';
        state.formError = code === 'REPORT_PERIOD_REQUIRED'
          ? (en() ? 'A report needs a period: fill both dates.' : 'التقرير يحتاج فترة: املأ التاريخين.')
          : (code === 'REPORT_PERIOD_INVERTED'
            ? (en() ? 'The period starts after it ends.' : 'الفترة تبدأ بعد نهايتها.')
            : (en() ? 'The report was not written: ' : 'لم يُكتب التقرير: ') + (code || (en() ? 'the server refused it' : 'رفضه الخادم')));
        draw();
      }).catch(function () {
        state.busy = false;
        state.formError = en() ? 'The server did not answer, so nothing was written.' : 'الخادم لم يُجب، فلم يُكتب شيء.';
        draw();
      });
    });
  }

  function load() {
    return Promise.all([
      api('/api/accounts/portal/reports/catalogue'),
      api('/api/accounts/portal/reports/runs')
    ]).then(function (res) {
      state.kinds = Array.isArray(res[0].data) ? res[0].data : [];
      state.runs = Array.isArray(res[1].data) ? res[1].data : [];
      state.loaded = true;
      draw();
    }).catch(function () {
      state.error = 'READ_FAILED';
      state.loaded = true;
      draw();
    });
  }

  function boot() {
    var container = document.querySelector('.acc-content-container');
    if (!container) return;
    root = container;
    draw();
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
