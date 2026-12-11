/**
 * MIQAT — COMPANY DOCUMENTS (live API)
 *
 * The company's own files: the licence, the commercial register, the signed
 * contract, a transfer receipt. Every row and every upload goes through
 * /api/company/documents, where the owner is the company of the session, so a
 * company can only ever see and upload its own documents.
 */
(function () {
  'use strict';

  var KIND_AR = {
    license: 'رخصة', commercial_registry: 'سجل تجاري', passport: 'جواز سفر', visa: 'تأشيرة',
    contract: 'عقد', receipt: 'إيصال', transfer_proof: 'إثبات تحويل',
    expense_invoice: 'فاتورة مصروف', program_document: 'مستند برنامج', other: 'أخرى'
  };

  function token() {
    try { return localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function api(method, path, body) {
    var headers = { Accept: 'application/json' };
    var tok = token();
    if (tok) headers.Authorization = 'Bearer ' + tok;
    var options = { method: method, headers: headers, credentials: 'include' };
    if (body !== undefined && body !== null) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch(path, options).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok) {
          var err = new Error((json && (json.error || json.message)) || ('HTTP ' + res.status));
          err.code = json && json.error;
          throw err;
        }
        return json;
      });
    });
  }

  function formatWhen(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric', month: 'long', year: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo'
      }).format(d);
    } catch (e) {
      return '—';
    }
  }

  function formatSize(bytes) {
    if (bytes === null || bytes === undefined) return '—';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' ميجابايت';
    return Math.max(1, Math.round(bytes / 1024)) + ' كيلوبايت';
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('READ_FAILED')); };
      reader.readAsDataURL(file);
    });
  }

  function download(id, name) {
    var headers = {};
    var tok = token();
    if (tok) headers.Authorization = 'Bearer ' + tok;
    fetch('/api/company/documents/' + encodeURIComponent(id) + '/file', { headers: headers, credentials: 'include' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.blob();
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name || 'document';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      })
      .catch(function () {
        var msg = document.getElementById('companyDocMsg');
        if (msg) msg.textContent = 'تعذر فتح الملف.';
      });
  }

  function render(host) {
    api('GET', '/api/company/documents').then(function (res) {
      var rows = (res && res.data) || [];
      if (!rows.length) {
        host.innerHTML = '<p style="color:var(--color-text-muted);margin:0;">لا توجد مستندات مرفوعة لشركتكم بعد. ارفع الرخصة أو السجل التجاري من النموذج أدناه.</p>';
        return;
      }
      var pendingCount = rows.filter(function (r) { return r.review_status === 'pending'; }).length;
      host.innerHTML =
        '<p style="margin:0;font-size:0.85rem;color:var(--color-text-muted);">' +
          'المستند بيبقى معتمد بعد ما إدارة ميقات تعتمده. اللي لسه قيد الاعتماد بيظهر كده، وملفاته محفوظة زي ما هي.' +
          (pendingCount ? ' <strong>(' + esc(pendingCount) + ' مستند قيد الاعتماد)</strong>' : '') +
        '</p>' +
        '<div class="adm-acc-table-wrap" style="overflow-x:auto;">' +
          '<table class="adm-acc-table" style="width:100%;border-collapse:collapse;">' +
            '<thead><tr>' +
              '<th>المستند</th><th>الملف</th><th>الحجم</th><th>رفعه</th><th>تاريخ الرفع</th><th>الحالة</th><th>فتح</th>' +
            '</tr></thead><tbody>' +
            rows.map(function (row) {
              var name = String(row.file_path || '').split('/').pop();
              var approved = row.review_status !== 'pending';
              var state = approved
                ? '<span class="status-pill status-pill-navy">معتمد</span>' +
                  (row.reviewed_at ? '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + esc(formatWhen(row.reviewed_at)) + '</div>' : '')
                : '<span class="status-pill status-pill-gold">قيد الاعتماد</span>' +
                  '<div style="font-size:0.78rem;color:var(--color-text-muted);">بانتظار اعتماد الإدارة</div>';
              return '<tr>' +
                '<td><strong>' + esc(KIND_AR[row.kind] || row.kind) + '</strong></td>' +
                '<td><bdi dir="ltr">' + esc(name) + '</bdi></td>' +
                '<td>' + esc(formatSize(row.byte_size)) + '</td>' +
                '<td>' + esc(row.uploader_name || '—') + '</td>' +
                '<td>' + esc(formatWhen(row.created_at)) + '</td>' +
                '<td>' + state + '</td>' +
                '<td><button type="button" class="btn btn-outline" data-company-doc-dl="' + esc(row.id) + '" data-company-doc-name="' + esc(name) + '">تحميل</button></td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>';
      host.querySelectorAll('[data-company-doc-dl]').forEach(function (button) {
        button.addEventListener('click', function () {
          download(button.getAttribute('data-company-doc-dl'), button.getAttribute('data-company-doc-name'));
        });
      });
    }).catch(function () {
      host.innerHTML = '<p style="color:var(--color-text-muted);margin:0;">تعذر قراءة مستندات الشركة.</p>';
    });
  }

  function wire() {
    var host = document.getElementById('companyDocsLive');
    var form = document.getElementById('companyDocUploadForm');
    if (!host) return;
    render(host);
    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var kindField = document.getElementById('companyDocKind');
      var fileField = document.getElementById('companyDocFile');
      var submit = document.getElementById('companyDocSubmit');
      var msg = document.getElementById('companyDocMsg');
      var file = fileField && fileField.files && fileField.files[0];
      if (!file) {
        if (msg) msg.textContent = 'اختر ملفاً أولاً.';
        return;
      }
      if (submit) submit.disabled = true;
      if (msg) msg.textContent = 'جارٍ الرفع…';

      readAsDataUrl(file).then(function (dataUrl) {
        return api('POST', '/api/company/documents', {
          kind: kindField ? kindField.value : 'other',
          filename: file.name,
          data: dataUrl
        });
      }).then(function () {
        if (msg) msg.textContent = 'تم رفع المستند، وهو قيد اعتماد الإدارة.';
        if (fileField) fileField.value = '';
        if (submit) submit.disabled = false;
        render(host);
      }).catch(function (err) {
        if (submit) submit.disabled = false;
        var reasons = {
          UNSUPPORTED_FILE_TYPE: 'نوع هذا الملف غير مقبول.',
          FILE_TOO_LARGE: 'حجم الملف أكبر من ١٠ ميجابايت.',
          EMPTY_FILE: 'الملف فارغ.',
          INVALID_FILE_DATA: 'تعذر قراءة الملف.',
          INVALID_KIND: 'اختر نوع المستند.',
          AUTH_REQUIRED: 'انتهت الجلسة. سجّل الدخول من جديد.',
          COMPANY_NOT_LINKED: 'هذا الحساب غير مرتبط بشركة.'
        };
        var code = (err && (err.code || err.message)) || '';
        if (msg) msg.textContent = reasons[code] || ('لم يتم الرفع: ' + code);
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
