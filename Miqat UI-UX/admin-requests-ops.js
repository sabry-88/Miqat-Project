/* ==========================================================================
   Miqat Admin Workspace — Page 9: Distribution & SLA, Marketing, Automation & Integrations
   ========================================================================== */
(function () {
  'use strict';

  var DEMO_AR = 'بيانات تجريبية';
  var DEMO_EN = 'Demo data';
  function demoTag(en) {
    return '<span class="adm-demo-badge" title="' + (en ? 'This part still comes from the prototype list, not the database.' : 'هذا الجزء ما زال من القائمة التجريبية وليس قاعدة البيانات.') + '">' + (en ? DEMO_EN : DEMO_AR) + '</span>';
  }
  function liveTag(en) {
    return '<span class="adm-live-badge" title="' + (en ? 'This part is read from the database.' : 'هذا الجزء مقروء من قاعدة البيانات.') + '">' + (en ? 'Live data' : 'بيانات حقيقية') + '</span>';
  }
  function dashOr(v, fn) { return (v === null || v === undefined || v === '') ? '—' : fn(v); }

  // The employees the rule may choose from, read from the database once per page.
  var assignCandidates = [];
  var candidatesLoaded = false;

  function loadAssignCandidates(AW, rerender) {
    if (candidatesLoaded || !AW || typeof AW.apiFetch !== 'function') return;
    candidatesLoaded = true;
    AW.apiFetch('/api/admin/requests/assignment-rule').then(function (res) {
      assignCandidates = (res && res.data && res.data.candidates) || [];
      rerender();
    }).catch(function () { candidatesLoaded = false; });
  }

  // Who is working today and on which shift, from sales_work_sessions. A shift
  // is six continuous hours from the moment the employee starts it.
  function renderLiveShifts(el, AW, SH, en) {
    if (!el) return;
    var KIND_AR = { morning: 'صباحي', evening: 'مسائي' };
    var REASONS = {
      SHIFT_ALREADY_STARTED_TODAY: en ? 'That employee already started a shift today. Approve an exception for the day first.' : 'الموظف بدأ شيفت بالفعل النهاردة. لازم تعتمد استثناء لليوم ده الأول.',
      SHIFT_KIND_TIME_MISMATCH: en ? 'The shift kind does not match the time of day.' : 'نوع الشيفت مش مطابق للوقت الحالي من اليوم.',
      EXCEPTION_ALREADY_ACTIVE: en ? 'An active exception already covers that employee and day.' : 'فيه استثناء سارٍ بالفعل للموظف في اليوم ده.',
      EXCEPTION_NOT_FOUND: en ? 'That exception does not exist.' : 'الاستثناء غير موجود.',
      EXCEPTION_ALREADY_REVOKED: en ? 'That exception is already revoked.' : 'الاستثناء ملغي بالفعل.',
      EMPLOYEE_NOT_FOUND: en ? 'Choose an employee.' : 'اختر موظفاً.',
      INVALID_WINDOW: en ? 'Write both times as HH:MM, and they cannot be equal.' : 'اكتب الوقتين بالشكل HH:MM، ومش ممكن يكونوا نفس الوقت.',
      INVALID_DATE: en ? 'The date is not valid.' : 'التاريخ غير صحيح.',
      NO_OVERTIME: en ? 'This shift has no overtime to evaluate.' : 'الشيفت ده مفيش فيه وقت إضافي يتقيّم.',
      INVALID_AMOUNT: en ? 'Enter a bonus amount in pounds.' : 'اكتب مبلغ المكافأة بالجنيه.',
      SESSION_NOT_FOUND: en ? 'That shift no longer exists.' : 'الشيفت ده مش موجود.'
    };
    function reason(code) { return REASONS[code] || (en ? 'Not done: ' : 'لم يتم: ') + code; }
    function hm(seconds) {
      var s = Math.max(0, Math.floor(seconds || 0));
      var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
      return AW.formatNumber(h) + (en ? 'h ' : ' س ') + AW.formatNumber(m) + (en ? 'm' : ' د');
    }
    function pounds(piastres) { return AW.formatNumber(Math.round((piastres || 0) / 100)); }
    function clock(value) {
      return String(value || '').replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; });
    }
    function toast(message) { if (AW && typeof AW.showToast === 'function') AW.showToast(message); }

    Promise.all([
      AW.apiFetch('/api/admin/shifts/today', { method: 'GET' }).catch(function () { return {}; }),
      AW.apiFetch('/api/admin/workforce', { method: 'GET' }).catch(function () { return {}; })
    ]).then(function (both) {
      var d = (both[0] && both[0].data) || {};
      var rows = d.sessions || [];
      var sum = d.summary || {};
      var rules = d.rules || {};
      var exceptions = d.exceptions || [];
      var employees = ((both[1] && both[1].data) || {}).employees || [];
      var day = d.day || '';

      var employeeOptions = employees.map(function (e) {
        var name = en ? (e.name_en || e.name_ar || e.employee_id) : (e.name_ar || e.employee_id);
        return '<option value="' + AW.esc(e.employee_id) + '">' + AW.esc(name) + '</option>';
      }).join('');

      el.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.9rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Who is working today' : 'من يعمل اليوم وعلى أي شيفت') +
            ' <span class="adm-live-badge" title="' + AW.esc(en ? 'Read from sales_work_sessions.' : 'مقروء من جدول شيفتات العمل.') + '">' +
            AW.esc(en ? 'Live data' : 'بيانات مباشرة') + '</span></h2>' +
          '<p class="sls-card-desc">' + AW.esc(en
            ? AW.formatNumber(sum.sessions || 0) + ' shift(s) started today: ' + AW.formatNumber(sum.morning || 0) + ' morning, ' + AW.formatNumber(sum.evening || 0) + ' evening, ' + AW.formatNumber(sum.running || 0) + ' still running. Each counts six continuous hours from its start, with no break subtracted; nothing closes at six hours, time past it is overtime (' + hm(sum.overtime_seconds || 0) + ' today).'
            : AW.formatNumber(sum.sessions || 0) + ' شيفت بدأ اليوم: ' + AW.formatNumber(sum.morning || 0) + ' صباحي و' + AW.formatNumber(sum.evening || 0) + ' مسائي، و' + AW.formatNumber(sum.running || 0) + ' ما زال جارياً. كل شيفت ست ساعات متواصلة من بدايته دون خصم استراحة، ومفيش شيفت بيتقفل عند الست ساعات: اللي بعدها بيتحسب وقتاً إضافياً (' + hm(sum.overtime_seconds || 0) + ' النهاردة).') + '</p>' +

          // --- the window each shift kind belongs to
          '<div class="adm-crt-inner-card" style="display:flex;flex-wrap:wrap;gap:0.6rem;align-items:end;">' +
            '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'Morning shift from' : 'الشيفت الصباحي من') +
              '<input type="time" id="adm-shift-window-from" value="' + AW.esc(rules.morning_from || '') + '" style="padding:0.4rem;border:1px solid var(--color-border);border-radius:8px;">' +
            '</label>' +
            '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'to' : 'لـ') +
              '<input type="time" id="adm-shift-window-to" value="' + AW.esc(rules.morning_to || '') + '" style="padding:0.4rem;border:1px solid var(--color-border);border-radius:8px;">' +
            '</label>' +
            '<button type="button" class="btn btn-primary" id="adm-shift-window-save">' + AW.esc(en ? 'Save' : 'حفظ') + '</button>' +
            '<span id="adm-shift-window-state" style="font-size:0.85rem;color:var(--color-text-muted);">' +
              AW.esc(rules.active
                ? (en ? 'Active: the morning shift runs ' + rules.morning_from + ' to ' + rules.morning_to + ', everything else is evening. A start outside its window is refused.' : 'مفعّل: الشيفت الصباحي من ' + clock(rules.morning_from) + ' لـ ' + clock(rules.morning_to) + '، وأي وقت تاني شيفت مسائي. أي بداية بره نافذة نوعها بتترفض.')
                : (en ? 'Not set yet, so the time-of-day rule is not active. The platform does not guess a window.' : 'لسه مش متحدد، فقاعدة مطابقة نوع الشيفت للوقت مش مفعّلة. المنصة مش بتخمّن النافذة.')) +
            '</span>' +
          '</div>' +

          // --- exceptions for a second shift in the same day
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.6rem;">' +
            '<strong style="font-size:0.9rem;">' + AW.esc(en ? 'Approved second shift today' : 'استثناء شيفت تانٍ في نفس اليوم') + '</strong>' +
            '<p style="margin:0;font-size:0.82rem;color:var(--color-text-muted);">' + AW.esc(en
              ? 'A second shift in the same day is refused unless you approve it here for one employee and one day. Every approval and revocation is in the audit trail.'
              : 'الشيفت التاني في نفس اليوم بيترفض إلا لو اعتمدته من هنا لموظف معين في يوم معين. كل اعتماد أو إلغاء بيتسجل في سجل التدقيق.') + '</p>' +
            '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:end;">' +
              '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'Employee' : 'الموظف') +
                '<select id="adm-shift-exc-emp" class="adm-select" style="min-width:12rem;">' + employeeOptions + '</select></label>' +
              '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'Day' : 'اليوم') +
                '<input type="date" id="adm-shift-exc-date" value="' + AW.esc(day) + '" style="padding:0.4rem;border:1px solid var(--color-border);border-radius:8px;"></label>' +
              '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'Reason' : 'السبب') +
                '<input type="text" id="adm-shift-exc-reason" style="min-width:14rem;padding:0.4rem;border:1px solid var(--color-border);border-radius:8px;"></label>' +
              '<button type="button" class="btn btn-primary" id="adm-shift-exc-grant">' + AW.esc(en ? 'Approve' : 'اعتماد') + '</button>' +
            '</div>' +
            '<div id="adm-shift-exc-msg" style="font-size:0.85rem;color:var(--color-text-muted);"></div>' +
            (exceptions.length
              ? '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
                  '<th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th>' +
                  '<th>' + AW.esc(en ? 'Day' : 'اليوم') + '</th>' +
                  '<th>' + AW.esc(en ? 'Reason' : 'السبب') + '</th>' +
                  '<th>' + AW.esc(en ? 'Approved by' : 'اعتمده') + '</th>' +
                  '<th>' + AW.esc(en ? 'State' : 'الحالة') + '</th>' +
                  '<th></th>' +
                '</tr></thead><tbody>' +
                exceptions.map(function (x) {
                  return '<tr>' +
                    '<td><strong>' + AW.esc(x.employee_name || x.employee_id) + '</strong></td>' +
                    '<td>' + AW.esc(AW.formatDate(x.work_date)) + '</td>' +
                    '<td>' + AW.esc(x.reason || '—') + '</td>' +
                    '<td>' + AW.esc(x.granted_by_name || '—') + '</td>' +
                    '<td>' + AW.esc(x.revoked_at ? (en ? 'Revoked' : 'ملغي') : (en ? 'Active' : 'ساري')) + '</td>' +
                    '<td>' + (x.revoked_at ? '' : '<button type="button" class="btn btn-outline" data-exc-revoke="' + AW.esc(x.id) + '">' + AW.esc(en ? 'Revoke' : 'إلغاء') + '</button>') + '</td>' +
                  '</tr>';
                }).join('') +
                '</tbody></table></div>'
              : '<div style="font-size:0.85rem;color:var(--color-text-muted);">' + AW.esc(en ? 'No exception approved for this day.' : 'مفيش استثناء معتمد في اليوم ده.') + '</div>') +
          '</div>' +

          (rows.length
            ? '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
                '<th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th>' +
                '<th>' + AW.esc(en ? 'Shift' : 'الشيفت') + '</th>' +
                '<th>' + AW.esc(en ? 'Started' : 'البداية') + '</th>' +
                '<th>' + AW.esc(en ? 'Elapsed of 6h' : 'المنقضي من ٦ ساعات') + '</th>' +
                '<th>' + AW.esc(en ? 'Remaining' : 'المتبقي') + '</th>' +
                '<th>' + AW.esc(en ? 'Overtime' : 'الوقت الإضافي') + '</th>' +
                '<th>' + AW.esc(en ? 'Bonus' : 'المكافأة') + '</th>' +
                '<th>' + AW.esc(en ? 'State' : 'الحالة') + '</th>' +
              '</tr></thead><tbody>' +
              rows.map(function (r) {
                var state = !r.is_running
                  ? { cls: 'status-pill-neutral', label: (en ? 'Ended' : 'انتهى') }
                  : (r.six_hours_done
                    ? { cls: 'status-pill-navy', label: (en ? 'Six hours complete' : 'أكمل الست ساعات') }
                    : { cls: 'status-pill-gold', label: (en ? 'Running' : 'جارٍ') });
                var bonusCell = r.bonus_total_piastres > 0
                  ? '<strong>' + AW.esc(pounds(r.bonus_total_piastres)) + (en ? ' EGP' : ' ج.م') + '</strong>' +
                    '<div class="adm-acc-kpi-sub">' + AW.esc(en ? 'Recorded' : 'مسجلة') + '</div>'
                  : (r.overtime_seconds > 0
                    ? '<div style="display:flex;gap:0.35rem;align-items:center;">' +
                        '<input type="number" min="1" step="1" data-bonus-amount="' + AW.esc(r.id) + '" placeholder="' + AW.esc(en ? 'EGP' : 'جنيه') + '" style="width:5.5rem;padding:0.3rem;border:1px solid var(--color-border);border-radius:6px;">' +
                        '<button type="button" class="btn btn-outline" data-bonus-btn="' + AW.esc(r.id) + '">' + AW.esc(en ? 'Record' : 'تسجيل') + '</button>' +
                      '</div>'
                    : '<span style="color:var(--color-text-muted);">—</span>');
                return '<tr>' +
                  '<td><strong>' + AW.esc(en ? (r.employee_name_en || r.employee_name) : r.employee_name) + '</strong></td>' +
                  '<td>' + AW.esc(en ? r.shift_kind : (KIND_AR[r.shift_kind] || r.shift_kind)) + '</td>' +
                  '<td>' + AW.esc(AW.formatDateTime(r.started_at)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(hm(r.elapsed_seconds)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(hm(r.remaining_seconds)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(r.overtime_seconds > 0 ? hm(r.overtime_seconds) : '—') + '</td>' +
                  '<td>' + bonusCell + '</td>' +
                  '<td><span class="status-pill ' + state.cls + '">' + AW.esc(state.label) + '</span></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>'
            : '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'Nobody has started a shift today.' : 'لم يبدأ أحد شيفته اليوم.') + '</div>') +
        '</section>';

      function refresh() { renderLiveShifts(el, AW, SH, en); }

      var saveBtn = el.querySelector('#adm-shift-window-save');
      if (saveBtn) {
        saveBtn.addEventListener('click', function () {
          var fromField = el.querySelector('#adm-shift-window-from');
          var toField = el.querySelector('#adm-shift-window-to');
          var state = el.querySelector('#adm-shift-window-state');
          saveBtn.disabled = true;
          AW.apiFetch('/api/admin/shifts/rules', {
            method: 'POST',
            body: JSON.stringify({
              morningFrom: fromField ? fromField.value : '',
              morningTo: toField ? toField.value : ''
            })
          })
            .then(function () {
              toast(en ? 'Shift window saved and recorded.' : 'تم حفظ نافذة الشيفت وتسجيلها.');
              refresh();
            })
            .catch(function (err) {
              saveBtn.disabled = false;
              if (state) state.textContent = reason(err && err.message);
            });
        });
      }

      var grantBtn = el.querySelector('#adm-shift-exc-grant');
      if (grantBtn) {
        grantBtn.addEventListener('click', function () {
          var emp = el.querySelector('#adm-shift-exc-emp');
          var dayField = el.querySelector('#adm-shift-exc-date');
          var reasonField = el.querySelector('#adm-shift-exc-reason');
          var msg = el.querySelector('#adm-shift-exc-msg');
          if (!emp || !emp.value) { if (msg) msg.textContent = reason('EMPLOYEE_NOT_FOUND'); return; }
          grantBtn.disabled = true;
          AW.apiFetch('/api/admin/shifts/exceptions', {
            method: 'POST',
            body: JSON.stringify({
              employeeId: emp.value,
              workDate: dayField ? dayField.value : '',
              reason: reasonField ? reasonField.value : ''
            })
          }).then(function () {
            toast(en ? 'Exception approved and recorded.' : 'تم اعتماد الاستثناء وتسجيله.');
            refresh();
          }).catch(function (err) {
            grantBtn.disabled = false;
            if (msg) msg.textContent = reason(err && err.message);
          });
        });
      }

      el.querySelectorAll('[data-exc-revoke]').forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          AW.apiFetch('/api/admin/shifts/exceptions/' + encodeURIComponent(b.getAttribute('data-exc-revoke')) + '/revoke', { method: 'POST' })
            .then(function () {
              toast(en ? 'Exception revoked and recorded.' : 'تم إلغاء الاستثناء وتسجيله.');
              refresh();
            })
            .catch(function (err) {
              b.disabled = false;
              var msg = el.querySelector('#adm-shift-exc-msg');
              if (msg) msg.textContent = reason(err && err.message);
            });
        });
      });

      el.querySelectorAll('[data-bonus-btn]').forEach(function (b) {
        b.addEventListener('click', function () {
          var sessionId = b.getAttribute('data-bonus-btn');
          var field = el.querySelector('[data-bonus-amount="' + sessionId + '"]');
          var amount = field ? Number(field.value) : NaN;
          if (!amount || amount <= 0) {
            toast(en ? 'Enter the bonus amount in pounds.' : 'اكتب مبلغ المكافأة بالجنيه.');
            return;
          }
          b.disabled = true;
          AW.apiFetch('/api/admin/shifts/' + encodeURIComponent(sessionId) + '/bonus', {
            method: 'POST',
            body: JSON.stringify({ amountPiastres: Math.round(amount * 100), note: '' })
          }).then(function () {
            toast(en ? 'Bonus recorded on the overtime hours.' : 'تم تسجيل المكافأة على الوقت الإضافي.');
            refresh();
          }).catch(function (err) {
            b.disabled = false;
            toast(reason(err && err.message));
          });
        });
      });
    }).catch(function () {
      el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Could not read today\'s shifts.' : 'تعذر قراءة شيفتات اليوم.') + '</p></section>';
    });
  }

  function renderDistribution() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState(), perms = SH.getPermissions();
    loadAssignCandidates(AW, function () {
      if (document.body.getAttribute('data-req-route') === 'distribution') renderDistribution();
    });
    var unassigned = st.leads.filter(function (l) { return !l.owner_id; });
    var overdue = st.leads.filter(function (l) { return l.sla_overdue; });

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Lead Distribution Center & 2-Hour Working SLA' : 'مركز توزيع العملاء ومراقبة مهلة ساعتين عمل SLA') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'The request clock, the assignment rule and the live workforce card below are read from the database; the rule is off until you turn it on. The sales-team table above the workforce card is still a prototype and carries its own badge.' : 'ساعة الطلبات وقاعدة التوزيع التلقائي وبطاقة حمل العمل المباشرة أدناه مقروءة من قاعدة البيانات؛ والقاعدة معطّلة حتى تُفعّلها. جدول فريق المبيعات فوق بطاقة حمل العمل ما زال نموذجاً ويحمل شارة تجريبية.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-daily-requests.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</a></div>' +
      '</div>' +

      /* The request clock, read from request_sla by the same card the control centre uses. */
      '<div id="adm-sla-wrap"></div>' +

      /* The assignment rule, read from the same settings crmRepo assigns by. */
      '<div id="adm-assign-wrap"></div>' +

      /* Unassigned & Overdue Queues */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Unassigned Queue (' + unassigned.length + ')' : 'طابور الطلبات غير الموزعة (' + AW.formatNumber(unassigned.length) + ')') + liveTag(en) + '</h2>' +
          (unassigned.length === 0 ? '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'All leads assigned.' : 'جميع الطلبات موزعة حالياً.') + '</div>' :
          unassigned.map(function (l) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong>' + SH.statusPill(l.quality, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(D.getSourceLabel(l.source, en) + ' • ' + (en ? l.program_en : l.program_ar) + ' • ' + (l.potential_value == null ? '—' : SH.formatMoney(l.potential_value, en))) + '</div>' +
              (l.ai_owner_rec_ar || l.ai_owner_rec_en
                ? '<div style="font-size:0.76rem;color:var(--color-accent);">' + AW.esc(en ? l.ai_owner_rec_en : l.ai_owner_rec_ar) + '</div>'
                : '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(AW.formatNumber(l.travelers_count || 0) + (en ? ' travelers • created ' : ' أفراد • أُنشئ ') + AW.formatDateTime(l.created_at)) + '</div>') +
              (perms.canAssignLeads
                ? (assignCandidates.length
                  ? '<div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">' +
                      '<select class="adm-usr-select" style="flex:1;min-width:150px;" data-asg-emp="' + AW.esc(l.id) + '">' +
                        assignCandidates.map(function (c) { return '<option value="' + AW.esc(c.user_id) + '">' + AW.esc((en ? c.name_en : c.name_ar) + ' (' + AW.formatNumber(c.open) + (en ? ' open' : ' مفتوح') + ')') + '</option>'; }).join('') +
                      '</select>' +
                      '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-asg-btn="' + AW.esc(l.id) + '" data-asg-req="' + AW.esc(l.request_id || l.id) + '">' + AW.esc(en ? 'Assign Lead' : 'إسناد يدوي') + '</button>' +
                    '</div>'
                  : '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? 'No active employee in the database, so nobody can be assigned yet.' : 'لا يوجد موظف نشط في قاعدة البيانات، فلا يمكن الإسناد الآن.') + '</div>')
                : '') +
            '</div>';
          }).join('')) +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Overdue 2h SLA Queue (' + overdue.length + ')' : 'الطلبات المتجاوزة لمهلة ساعتين عمل (' + AW.formatNumber(overdue.length) + ')') + liveTag(en) + '</h2>' +
          (overdue.length === 0 ? '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No overdue leads.' : 'لا توجد طلبات متأخرة حالياً.') + '</div>' :
          overdue.map(function (l) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong>' + (l.sla_working_mins == null ? '<span class="status-pill status-pill-gold">' + AW.esc(en ? 'Overdue' : 'متأخر') + '</span>' : '<span class="status-pill status-pill-gold">' + AW.esc(AW.formatNumber(l.sla_working_mins) + (en ? 'm elapsed' : ' د عمل')) + '</span>') + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(dashOr(en ? l.last_activity_en : l.last_activity_ar, function (v) { return v; })) + '</div>' +
              (perms.canReclaimOverdue
                ? (assignCandidates.length
                  ? '<div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">' +
                      '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-rec-btn="' + AW.esc(l.id) + '" data-rec-req="' + AW.esc(l.request_id || l.id) + '">' + AW.esc(en ? 'Reclaim & Reassign by the rule' : 'استرداد وإعادة إسناد بالقاعدة') + '</button>' +
                    '</div>'
                  : '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? 'No active employee in the database, so nobody can take it yet.' : 'لا يوجد موظف نشط في قاعدة البيانات، فلا يمكن إعادة الإسناد الآن.') + '</div>')
                : '') +
            '</div>';
          }).join('')) +
        '</section>' +
      '</div>' +

      /* Workforce Table */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Sales Workforce Availability & Capacity' : 'حالة فريق المبيعات والسعة التشغيلية') + demoTag(en) + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th>' +
          '<th>' + AW.esc(en ? 'Availability' : 'الحالة') + '</th>' +
          '<th>' + AW.esc(en ? 'Workload' : 'الحمل الحالي') + '</th>' +
          '<th>' + AW.esc(en ? 'Contact / Conv' : 'التواصل / التحويل') + '</th>' +
          '<th>' + AW.esc(en ? 'Programs & Languages' : 'التخصص واللغات') + '</th>' +
          '<th>' + AW.esc(en ? 'Last Heartbeat' : 'آخر نبضة نشاط') + '</th>' +
        '</tr></thead><tbody>' +
          st.workforce.map(function (w) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? w.name_en : w.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(en ? w.team_en : w.team_ar) + '</div></td>' +
              '<td>' + SH.statusPill(w.status, en) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(w.active) + ' / ' + AW.formatNumber(w.capacity) + (w.overdue ? ' (' + AW.formatNumber(w.overdue) + (en ? ' overdue)' : ' متأخر)') : '') + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(w.contactedRate) + '% / ' + AW.formatNumber(w.convRate) + '%</td>' +
              '<td>' + AW.esc(w.programs.join(', ') + ' • [' + w.langs.join(', ') + ']') + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(AW.formatDateTime(w.lastHeartbeat)) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>' +

      /* Who is working today, from sales_work_sessions. */
      '<div id="adm-shifts-live"></div>' +

      /* The same workforce numbers the control centre reads, from /api/admin/workforce. */
      '<div id="adm-workforce-live-req"></div>';


    if (window.AdminSlaCard && typeof window.AdminSlaCard.mount === 'function') window.AdminSlaCard.mount();
    if (window.AdminAssignCard && typeof window.AdminAssignCard.mount === 'function') window.AdminAssignCard.mount();
    renderLiveShifts(document.getElementById('adm-shifts-live'), AW, SH, en);
    if (window.AdminWorkforceLive && typeof window.AdminWorkforceLive.mount === 'function') {
      window.AdminWorkforceLive.mount(document.getElementById('adm-workforce-live-req'));
    }

    // Both queues write to the database through the assignment endpoints. A
    // failure is said out loud; the row is never moved on screen alone.
    root.querySelectorAll('[data-asg-btn]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lid = b.getAttribute('data-asg-btn');
        var reqId = b.getAttribute('data-asg-req') || lid;
        var select = root.querySelector('[data-asg-emp="' + lid + '"]');
        var empId = select ? select.value : '';
        if (!empId) return;
        b.disabled = true;
        AW.apiFetch('/api/admin/requests/' + encodeURIComponent(reqId) + '/assign', {
          method: 'POST',
          body: JSON.stringify({ employeeUserId: empId, reason: en ? 'Manual assignment from the distribution centre' : 'توزيع يدوي من مركز التوزيع' })
        }).then(function () {
          SH.showToast(en ? 'Request assigned in the database' : 'تم إسناد الطلب في قاعدة البيانات');
          return D.syncFromBackend();
        }).then(function () {
          candidatesLoaded = false;
          renderDistribution();
        }).catch(function (err) {
          b.disabled = false;
          SH.showToast((en ? 'Not assigned: ' : 'لم يتم الإسناد: ') + (err && err.message ? err.message : ''));
        });
      });
    });

    root.querySelectorAll('[data-rec-btn]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lid = b.getAttribute('data-rec-btn');
        var reqId = b.getAttribute('data-rec-req') || lid;
        b.disabled = true;
        AW.apiFetch('/api/admin/requests/' + encodeURIComponent(reqId) + '/auto-assign', { method: 'POST' })
          .then(function () {
            SH.showToast(en ? 'Request reclaimed and given to the rule' : 'تم استرداد الطلب وإسناده بالقاعدة');
            return D.syncFromBackend();
          }).then(function () {
            candidatesLoaded = false;
            renderDistribution();
          }).catch(function (err) {
            b.disabled = false;
            SH.showToast((en ? 'Not reassigned: ' : 'لم تتم إعادة الإسناد: ') + (err && err.message ? err.message : ''));
          });
      });
    });
  }

  // Channels and campaigns the database holds. The prototype campaign table
  // below keeps its badge; these are the rows a reviewer can check.
  function renderLiveMarketing(el, AW, SH, en) {
    if (!el) return;
    var KIND_AR = { paid: 'مدفوع', organic: 'عضوي', direct: 'مباشر', referral: 'إحالة', offline: 'خارج الشبكة' };
    function money(v) { return v == null ? '—' : SH.formatMoney(v / 100, en); }
    AW.apiFetch('/api/admin/marketing/overview', { method: 'GET' }).then(function (res) {
      var data = (res && res.data) || {};
      var channels = data.channels || [];
      var campaigns = data.campaigns || [];
      el.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Campaigns in the database' : 'الحملات في قاعدة البيانات') +
            ' <span class="adm-live-badge">' + AW.esc(en ? 'Live data' : 'بيانات مباشرة') + '</span></h2>' +
          (campaigns.length
            ? '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
                '<th>' + AW.esc(en ? 'Campaign' : 'الحملة') + '</th>' +
                '<th>' + AW.esc(en ? 'Channel' : 'القناة') + '</th>' +
                '<th>' + AW.esc(en ? 'Budget' : 'الميزانية') + '</th>' +
                '<th>' + AW.esc(en ? 'Starts' : 'البداية') + '</th>' +
                '<th>' + AW.esc(en ? 'Ends' : 'النهاية') + '</th>' +
              '</tr></thead><tbody>' +
              campaigns.map(function (k) {
                return '<tr>' +
                  '<td><strong>' + AW.esc(k.name) + '</strong>' + (k.external_id ? '<div class="adm-acc-kpi-sub">' + AW.esc(k.external_id) + '</div>' : '') + '</td>' +
                  '<td>' + AW.esc(en ? (k.channel_name_en || k.channel_code || '—') : (k.channel_name_ar || k.channel_code || '—')) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(money(k.budget_piastres)) + '</td>' +
                  '<td>' + AW.esc(k.starts_on ? AW.formatDate(k.starts_on) : '—') + '</td>' +
                  '<td>' + AW.esc(k.ends_on ? AW.formatDate(k.ends_on) : '—') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>'
            : '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No campaign in the database yet.' : 'لا توجد حملات في قاعدة البيانات بعد.') + '</div>') +
        '</section>' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Channels in the database' : 'قنوات الاستحواذ في قاعدة البيانات') +
            ' <span class="adm-live-badge">' + AW.esc(en ? 'Live data' : 'بيانات مباشرة') + '</span></h2>' +
          '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
            '<th>' + AW.esc(en ? 'Channel' : 'القناة') + '</th>' +
            '<th>' + AW.esc(en ? 'Code' : 'الرمز') + '</th>' +
            '<th>' + AW.esc(en ? 'Kind' : 'النوع') + '</th>' +
            '<th>' + AW.esc(en ? 'Campaigns' : 'عدد الحملات') + '</th>' +
          '</tr></thead><tbody>' +
          channels.map(function (ch) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? (ch.name_en || ch.name_ar) : ch.name_ar) + '</strong></td>' +
              '<td><bdi dir="ltr">' + AW.esc(ch.code) + '</bdi></td>' +
              '<td>' + AW.esc(en ? ch.kind : (KIND_AR[ch.kind] || ch.kind)) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(ch.campaigns_count) + '</td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>' +
        '</section>';
    }).catch(function () {
      el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Could not read the marketing tables.' : 'تعذر قراءة جداول التسويق.') + '</p></section>';
    });
  }

  function renderMarketing() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Marketing & Campaign Management' : 'التسويق وإدارة الحملات والميزانيات') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Hierarchy: Campaign -> Ad Set -> Ad -> Creative, full budget lifecycle & verified ROAS.' : 'التسلسل: الحملة ← المجموعة الإعلانية ← الإعلان ← المحتوى، مع دورة الميزانية والعائد الموثق.') + '</p></div>' +

      /* Channels and campaigns from the tables. */
      '<div id="adm-mkt-live"></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-requests-ai.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'AI Diagnostics' : 'تشخيص الذكاء الاصطناعي') + '</a></div>' +
      '</div>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Campaigns, Budget Lifecycle & Verified Outcomes' : 'الحملات ودورة الميزانية والنتائج الموثقة') + demoTag(en) + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Campaign & Platform' : 'الحملة والمنصة') + '</th>' +
          '<th>' + AW.esc(en ? 'Budget (Approved / Spent)' : 'الميزانية (المعتمدة / المنفق)') + '</th>' +
          '<th>' + AW.esc(en ? 'Leads / Qualified' : 'الطلبات / المؤهل') + '</th>' +
          '<th>' + AW.esc(en ? 'Completed Bookings' : 'الحجوزات المكتملة') + '</th>' +
          '<th>' + AW.esc(en ? 'Attributed vs Verified' : 'المقدر مقابل الموثق') + '</th>' +
          '<th>' + AW.esc(en ? 'ROAS & Status' : 'العائد والحالة') + '</th>' +
        '</tr></thead><tbody>' +
          st.campaigns.map(function (c) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(c.platform + ' • ' + AW.formatDate(c.start) + ' → ' + AW.formatDate(c.end)) + '</div></td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(SH.formatMoney(c.budget.approved, en) + ' / ' + SH.formatMoney(c.budget.spent, en)) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(c.leads) + ' / ' + AW.formatNumber(c.qualified) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;"><strong>' + AW.formatNumber(c.completedBookings) + '</strong> (' + AW.formatNumber(c.bookings) + (en ? ' booked)' : ' مبدئي)') + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(SH.formatMoney(c.attributedRevenue, en) + ' / ') + '<strong>' + AW.esc(SH.formatMoney(c.verifiedRevenue, en)) + '</strong></td>' +
              '<td><strong>' + AW.formatNumber(c.roas) + 'x</strong> ' + SH.statusPill(c.status, en) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    renderLiveMarketing(document.getElementById('adm-mkt-live'), AW, SH, en);
  }

  // Follow-up tasks the database holds, from crm_followups. The prototype card
  // below keeps its badge; this is the list an administrator can act on.
  function renderLiveFollowups(el, AW, SH, en) {
    if (!el) return;
    var STATUS_AR = { pending: 'مجدولة', overdue: 'متأخرة', completed: 'مكتملة', cancelled: 'ملغاة' };
    function draw(res) {
      var rows = (res && res.data) || [];
      var sum = (res && res.summary) || {};
      el.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Follow-up tasks in the database' : 'مهام المتابعة في قاعدة البيانات') +
            ' <span class="adm-live-badge" title="' + AW.esc(en ? 'Read from crm_followups.' : 'مقروءة من جدول مهام المتابعة.') + '">' +
            AW.esc(en ? 'Live data' : 'بيانات مباشرة') + '</span></h2>' +
          '<p class="sls-card-desc">' + AW.esc(en
            ? AW.formatNumber(sum.open) + ' open, ' + AW.formatNumber(sum.overdue) + ' overdue, ' + AW.formatNumber(sum.completed) + ' completed. Overdue means still pending past its due time.'
            : AW.formatNumber(sum.open) + ' مفتوحة، ' + AW.formatNumber(sum.overdue) + ' متأخرة، ' + AW.formatNumber(sum.completed) + ' مكتملة. المتأخرة هي التي ما زالت مجدولة بعد وقت استحقاقها.') + '</p>' +
          (rows.length
            ? '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
                '<th>' + AW.esc(en ? 'Task' : 'المهمة') + '</th>' +
                '<th>' + AW.esc(en ? 'Customer / request' : 'العميل / الطلب') + '</th>' +
                '<th>' + AW.esc(en ? 'Owner' : 'المسؤول') + '</th>' +
                '<th>' + AW.esc(en ? 'Due' : 'الاستحقاق') + '</th>' +
                '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
                '<th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th>' +
              '</tr></thead><tbody>' +
              rows.map(function (f) {
                var open = f.status === 'pending' || f.status === 'overdue';
                return '<tr>' +
                  '<td>' + AW.esc(f.purpose || '—') + '</td>' +
                  '<td>' + AW.esc(f.customer_name || '—') + (f.request_reference ? '<div class="adm-acc-kpi-sub">' + AW.esc(f.request_reference) + '</div>' : '') + '</td>' +
                  '<td>' + AW.esc(en ? (f.owner_name_en || f.owner_name) : f.owner_name) + '</td>' +
                  '<td>' + AW.esc(AW.formatDateTime(f.due_at)) + '</td>' +
                  '<td>' + SH.statusPill(f.is_overdue ? 'attention_needed' : (open ? 'active' : 'archived'), en) +
                    '<div class="adm-acc-kpi-sub">' + AW.esc(en ? f.status : (STATUS_AR[f.status] || f.status)) + '</div></td>' +
                  '<td>' + (open
                    ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-fup-done="' + AW.esc(f.id) + '">' + AW.esc(en ? 'Complete' : 'إتمام') + '</button>'
                    : '—') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>'
            : '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No follow-up task in the database yet.' : 'لا توجد مهام متابعة في قاعدة البيانات بعد.') + '</div>') +
        '</section>';

      el.querySelectorAll('[data-fup-done]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-fup-done');
          b.disabled = true;
          AW.apiFetch('/api/admin/followups/' + encodeURIComponent(id) + '/complete', { method: 'POST', body: JSON.stringify({}) })
            .then(function () {
              AW.showToast(en ? 'Follow-up completed and recorded' : 'تم إتمام المتابعة وتسجيلها');
              return AW.apiFetch('/api/admin/followups', { method: 'GET' });
            })
            .then(function (res) { draw(res); })
            .catch(function (err) {
              b.disabled = false;
              AW.showToast((en ? 'Not completed: ' : 'لم تُكتمل: ') + (err && err.message ? err.message : ''));
            });
        });
      });
    }
    el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Reading the follow-up tasks…' : 'جارٍ قراءة مهام المتابعة…') + '</p></section>';
    AW.apiFetch('/api/admin/followups', { method: 'GET' })
      .then(draw)
      .catch(function () {
        el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Could not read the follow-up tasks.' : 'تعذر قراءة مهام المتابعة.') + '</p></section>';
      });
  }

  // Overdue instalments, read from the payment schedule. A row here is money
  // the customer owes past its date; the alert is recorded, not just shown.
  function renderLiveInstalments(el, AW, SH, en) {
    if (!el) return;
    var KIND_AR = { deposit: 'مقدم', balance: 'رصيد', installment: 'قسط' };
    var STATUS_AR = { due: 'مستحق', partially_paid: 'مسدد جزئياً', overdue: 'متأخر', paid: 'مسدد', waived: 'معفو', cancelled: 'ملغى' };
    function money(v) { return SH.formatMoney((v || 0) / 100, en); }
    function draw(res) {
      var rows = (res && res.data) || [];
      var sum = (res && res.summary) || {};
      el.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Overdue instalments' : 'الأقساط المتأخرة') +
            ' <span class="adm-live-badge" title="' + AW.esc(en ? 'Read from the payment schedule.' : 'مقروءة من جدول الدفعات.') + '">' +
            AW.esc(en ? 'Live data' : 'بيانات مباشرة') + '</span></h2>' +
          '<p class="sls-card-desc">' + AW.esc(en
            ? AW.formatNumber(sum.count) + ' instalment(s) past their date, ' + money(sum.total_due_piastres) + ' still owed across ' + AW.formatNumber(sum.customers) + ' customer(s).'
            : AW.formatNumber(sum.count) + ' قسط متأخر عن تاريخه، والمتبقي ' + money(sum.total_due_piastres) + ' على ' + AW.formatNumber(sum.customers) + ' عميل.') + '</p>' +
          (rows.length
            ? '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
                '<th>' + AW.esc(en ? 'Customer' : 'العميل') + '</th>' +
                '<th>' + AW.esc(en ? 'Booking' : 'الحجز') + '</th>' +
                '<th>' + AW.esc(en ? 'Kind' : 'النوع') + '</th>' +
                '<th>' + AW.esc(en ? 'Due' : 'الاستحقاق') + '</th>' +
                '<th>' + AW.esc(en ? 'Amount' : 'المبلغ') + '</th>' +
                '<th>' + AW.esc(en ? 'Paid' : 'المسدد') + '</th>' +
                '<th>' + AW.esc(en ? 'Remaining' : 'المتبقي') + '</th>' +
                '<th>' + AW.esc(en ? 'Owner' : 'المسؤول') + '</th>' +
                '<th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th>' +
              '</tr></thead><tbody>' +
              rows.map(function (r) {
                return '<tr>' +
                  '<td>' + AW.esc(r.customer_name || '—') + '</td>' +
                  '<td>' + AW.esc(r.booking_reference || '—') + '</td>' +
                  '<td>' + AW.esc(en ? r.kind : (KIND_AR[r.kind] || r.kind)) + '</td>' +
                  '<td>' + AW.esc(AW.formatDate(r.due_date)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(money(r.amount_piastres)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(money(r.paid_piastres)) + '</td>' +
                  '<td style="font-variant-numeric:tabular-nums;"><strong>' + AW.esc(money(r.remaining_piastres)) + '</strong></td>' +
                  '<td>' + AW.esc(en ? (r.owner_name_en || r.owner_name || '—') : (r.owner_name || '—')) +
                    '<div class="adm-acc-kpi-sub">' + AW.esc(en ? r.status : (STATUS_AR[r.status] || r.status)) + '</div></td>' +
                  '<td><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-inst-alert="' + AW.esc(r.id) + '">' + AW.esc(en ? 'Alert the owner' : 'تنبيه المسؤول') + '</button></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>'
            : '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'Nothing is overdue in the payment schedule.' : 'لا يوجد قسط متأخر في جدول الدفعات.') + '</div>') +
        '</section>';

      el.querySelectorAll('[data-inst-alert]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-inst-alert');
          b.disabled = true;
          AW.apiFetch('/api/admin/instalments/' + encodeURIComponent(id) + '/alert', { method: 'POST', body: JSON.stringify({}) })
            .then(function () {
              AW.showToast(en ? 'Alert sent and recorded' : 'تم إرسال التنبيه وتسجيله');
              b.disabled = false;
            })
            .catch(function (err) {
              b.disabled = false;
              AW.showToast((en ? 'Not sent: ' : 'لم يُرسل: ') + (err && err.message ? err.message : ''));
            });
        });
      });
    }
    el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Reading the payment schedule…' : 'جارٍ قراءة جدول الدفعات…') + '</p></section>';
    AW.apiFetch('/api/admin/instalments/overdue', { method: 'GET' })
      .then(draw)
      .catch(function () {
        el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Could not read the payment schedule.' : 'تعذر قراءة جدول الدفعات.') + '</p></section>';
      });
  }

  function renderAutomation() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Notifications, Tasks & Automation' : 'مركز الإشعارات والمهام والأتمتة') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'The notices card and the follow-up tasks card are read from the database and written by real events. The prototype notification list and prototype follow-up cards below them still carry their own badges.' : 'بطاقة التنبيهات وبطاقة مهام المتابعة تُقرآن من قاعدة البيانات وتُكتبان بأحداث فعلية. قائمة الإشعارات ومهام المتابعة النموذجية أسفلهما ما زالت نماذج تحمل شاراتها التجريبية.') + '</p></div>' +
      '</div>' +

      /* The real notices, read from /api/admin/notifications. */
      '<div id="adm-notif-wrap"></div>' +

      /* Follow-up tasks the database holds, from crm_followups. */
      '<div id="adm-followups-live"></div>' +

      /* Overdue instalments, from the payment schedule. */
      '<div id="adm-instalments-live"></div>' +
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Notification Center (' + st.notifications.length + ')' : 'مركز الإشعارات (' + AW.formatNumber(st.notifications.length) + ')') + demoTag(en) + '</h2>' +
          st.notifications.map(function (n) {
            return '<div class="adm-crt-inner-card" style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">' +
              '<div><strong style="font-size:0.82rem;">' + AW.esc(en ? n.en : n.ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(AW.formatDateTime(n.ts)) + '</div></div>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" disabled title="' + AW.esc(en ? 'Prototype list. The live notices card above is the one that records a read.' : 'قائمة نموذجية. بطاقة التنبيهات المباشرة أعلاه هي التي تسجّل القراءة.') + '">' + AW.esc(en ? 'Mark Read (prototype)' : 'تحديد كمقروء (نموذج)') + '</button>' +
            '</div>';
          }).join('') +
        '</section>' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Follow-Up Tasks (' + st.tasks.length + ')' : 'مهام المتابعة المجدولة (' + AW.formatNumber(st.tasks.length) + ')') + demoTag(en) + '</h2>' +
          st.tasks.map(function (t) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;">' +
              '<div style="display:flex;justify-content:space-between;"><strong>' + AW.esc(en ? t.title_en : t.title_ar) + '</strong>' + SH.statusPill(t.status === 'overdue' ? 'attention_needed' : 'active', en) + '</div>' +
              '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc((en ? t.owner_en : t.owner_ar) + ' • ' + AW.formatDate(t.due)) + '</div>' +
            '</div>';
          }).join('') +
        '</section>' +
      '</div>';

    // The prototype list keeps its own badge and its buttons stay disabled: a
    // read on this page is recorded by the live card above, not by page state.
    if (window.AdminNotifications && typeof window.AdminNotifications.mount === 'function') {
      window.AdminNotifications.mount(document.getElementById('adm-notif-wrap'));
    }
    renderLiveFollowups(document.getElementById('adm-followups-live'), AW, SH, en);
    renderLiveInstalments(document.getElementById('adm-instalments-live'), AW, SH, en);
  }

  function renderIntegrations() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Integrations, Historical Import & Security Audit' : 'التكاملات والاستيراد التاريخي وسجل التدقيق') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Honest integration readiness status, historical CSV/XLSX import reconciliation, and full audit trail.' : 'حالة ربط المنصات بوضوح وشفافية، استيراد ومطابقة البيانات التاريخية، وسجل التدقيق الأمني.') + '</p></div>' +
      '</div>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Platform Integrations Status' : 'حالة تكامل المنصات والقنوات') + demoTag(en) + '</h2>' +
        '<div class="adm-usr-2col">' +
          st.integrations.map(function (i) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? i.name_en : i.name_ar) + '</strong>' + SH.statusPill(i.state, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? i.detail_en : i.detail_ar) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Historical Data Import & Reconciliation' : 'استيراد ومطابقة البيانات التاريخية (Q10)') + demoTag(en) + '</h2>' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="int-sim-imp">' + AW.esc(en ? 'Simulate Historical Reconciliation' : 'محاكاة مطابقة ملف تاريخي') + '</button>' +
        '</div>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Timestamp' : 'الوقت') + '</th>' +
          '<th>' + AW.esc(en ? 'Actor' : 'المنفذ') + '</th>' +
          '<th>' + AW.esc(en ? 'Target' : 'الهدف') + '</th>' +
          '<th>' + AW.esc(en ? 'Action' : 'الإجراء') + '</th>' +
          '<th>' + AW.esc(en ? 'Reason' : 'السبب') + '</th>' +
        '</tr></thead><tbody>' +
          st.audit.map(function (a) {
            return '<tr><td>' + AW.esc(AW.formatDateTime(a.ts)) + '</td><td>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</td><td><strong>' + AW.esc(a.target) + '</strong></td><td>' + AW.esc(en ? a.action_en : a.action_ar) + '</td><td>' + AW.esc(en ? a.reason_en : a.reason_ar) + '</td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    document.getElementById('int-sim-imp').addEventListener('click', function () {
      st.audit.unshift({
        id: 'AUD-' + Date.now().toString().slice(-4),
        ts: new Date().toISOString().slice(0, 16).replace('T', ' '),
        actor_ar: 'مدير النظام', actor_en: 'System Admin',
        target: 'HIST-2026-Q3',
        action_ar: 'فحص جودة ومطابقة ٢٤٠ سجلاً تاريخياً (كشف ١٢ مكرر)',
        action_en: 'Validated & reconciled 240 historical records (12 duplicates flagged)',
        prev: 'raw', next: 'reconciled',
        reason_ar: 'توحيد الهويات ومنع الكتابة فوق السجلات القائمة',
        reason_en: 'Identity matching without silent overwrite'
      });
      D.saveState(st);
      SH.showToast(en ? 'Historical import reconciliation simulated & audited' : 'تمت محاكاة مطابقة البيانات التاريخية وتسجيلها');
      renderIntegrations();
    });
  }

  window.AdminRequestsShell.register('distribution', renderDistribution);
  window.AdminRequestsShell.register('marketing', renderMarketing);
  window.AdminRequestsShell.register('automation', renderAutomation);
  window.AdminRequestsShell.register('integrations', renderIntegrations);
})();
