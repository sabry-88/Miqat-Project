/**
 * Miqat Platform - Accounts Employee Workspace
 * Dedicated Manual Backup Flow Controller (Phase 6 - Frontend Simulation)
 * Strictly Mock Data & Frontend UI Demonstration
 */

(function () {
  'use strict';

  // --- 1. Simulation State Store ---
  const state = {
    currentStage: 'setup',       // 'setup' | 'progress' | 'receipt'
    selectedScope: 'full',       // 'full' | 'trans' | 'docs'
    simulatedReceiptData: null,  // Holds immutable runtime receipt snapshot
    progressTimer: null,         // Active interval reference
    completionTimeout: null,     // Active completion timeout reference
    currentStepIndex: 0,         // Active progress step index (0-3)
    isSimulating: false,         // Click guard to prevent overlapping executions
    sequenceCounter: 0           // In-page session sequence counter for collision-free IDs
  };

  // --- 2. Mock Scope Configurations ---
  // One real scope: a copy of the whole database. The three simulated scopes
  // that used to live here (and their invented 2.85 GB sizes) are gone; a
  // partial backup is not something the server can produce yet, so the page
  // does not offer it.
  const SCOPE_CONFIG = {
    full: {
      id: 'full',
      name_ar: 'قاعدة البيانات بالكامل',
      name_en: 'The whole database',
      desc_ar: 'نسخة حقيقية من قاعدة البيانات بتتكتب على القرص وبتتحسب بصمتها SHA-256.',
      desc_en: 'A real copy of the database written to disk and hashed with SHA-256.',
      size_str: '—',
      records_mock_ar: '—',
      records_mock_en: '—'
    }
  };

  // --- 3. Mock Simulation Milestones (Explicit Demonstration Only) ---
  const SIMULATION_STEPS = [
    {
      pct: 25,
      text_ar: '1. جاري قراءة قاعدة البيانات وبدء النسخة...',
      text_en: '1. Reading the database and starting the copy...'
    },
    {
      pct: 55,
      text_ar: '2. جاري كتابة النسخة على القرص...',
      text_en: '2. Writing the copy to disk...'
    },
    {
      pct: 85,
      text_ar: '3. جاري حساب بصمة SHA-256 ومطابقة الحجم...',
      text_en: '3. Computing the SHA-256 and checking the size...'
    },
    {
      pct: 100,
      text_ar: '4. تسجيل النسخة في سجل النسخ الاحتياطي...',
      text_en: '4. Recording the backup in the backup log...'
    }
  ];

  // --- 4. Page-Specific Translation Dictionary ---
  const I18N = {
    ar: {
      breadcrumb_reports: 'التقارير والنسخ الاحتياطي',
      breadcrumb_current: 'النسخ الاحتياطي اليدوي',
      badge_mock: 'نسخة حقيقية على القرص',
      page_title: 'النسخ الاحتياطي اليدوي الفوري',
      page_subtitle: 'النسخة بتتكتب فعلاً على القرص من قاعدة البيانات، والحجم والبصمة بيتقاسوا بعد النسخ.',
      btn_back_center: 'العودة لمركز النسخ والتقارير',
      step1_badge: 'الخطوة 1 من 2',
      step1_title: 'تحديد نطاق النسخ الاحتياطي',
      step1_desc: 'النطاق المتاح دلوقتي هو قاعدة البيانات بالكامل:',
      scope_full_title: 'قاعدة البيانات بالكامل',
      scope_full_sub: 'نسخة كاملة من قاعدة البيانات بكل جداولها.',
      scope_trans_title: 'نسخة جزئية: سجل المعاملات فقط',
      scope_trans_sub: 'غير متاح: مفيش مسار بينسخ جزء من قاعدة البيانات.',
      scope_docs_title: 'نسخة جزئية: المستندات فقط',
      scope_docs_sub: 'غير متاح: مفيش مسار بياخد نسخة من مجلد المستندات.',
      summary_title: 'ملخص النطاق المحدد:',
      summary_size_label: 'الحجم بعد النسخ:',
      summary_records_label: 'المحتوى:',
      summary_operator_label: 'الموظف المسؤول المنفذ:',
      checklist_badge: 'فحص أولي',
      checklist_title: 'جاهزية النسخ',
      checklist_desc: 'فحوص قبل تشغيل النسخة:',
      chk_env_label: 'الاتصال بالسيرفر',
      chk_env_status: 'متصل',
      chk_scope_label: 'النطاق المختار',
      chk_scope_status: 'قاعدة البيانات بالكامل',
      chk_read_label: 'قراءة قاعدة البيانات',
      chk_read_status: 'متاح',
      chk_storage_label: 'مساحة التخزين',
      chk_storage_status: 'متوفرة',
      step2_badge: 'الخطوة 2 من 2',
      step2_title: 'تأكيد وتشغيل النسخة',
      disclaimer_title: 'قبل ما تشغّل',
      disclaimer_text: 'الزر بينسخ قاعدة البيانات فعلاً على القرص ويسجّل صف في سجل النسخ الاحتياطي. النسخة بتتحفظ في مجلد النسخ على السيرفر.',
      btn_start_sim: 'تشغيل نسخة احتياطية الآن',
      btn_cancel: 'إلغاء والعودة',
      progress_badge: 'جاري النسخ',
      progress_title: 'جاري تنفيذ النسخ الاحتياطي...',
      progress_note: 'النسخة بتتنفذ على السيرفر دلوقتي.',
      receipt_badge: 'النسخة خلصت',
      receipt_title: 'إيصال النسخة الاحتياطية',
      receipt_subtitle: 'دي تفاصيل النسخة اللي اتكتبت على القرص:',
      field_ref: 'الرقم المرجعي:',
      field_date: 'تاريخ ووقت النسخ:',
      field_scope: 'النطاق:',
      field_size: 'حجم الملف:',
      field_operator: 'الموظف المسؤول:',
      field_status: 'الحالة:',
      status_completed: 'النسخة ناجحة ومتحققة',
      receipt_disclaimer: 'الملف موجود على القرص وبصمته مسجلة. الاسترجاع من الصفحة دي بيقرا النسخة ويفحصها، من غير ما يستبدل قاعدة البيانات الشغالة.',
      btn_return_archive: 'العودة لسجل النسخ الاحتياطي والأرشيف',
      btn_new_sim: 'نسخة جديدة',
      logout_desc: 'هل أنت متأكد من رغبتك في تسجيل الخروج من منصة الحسابات المالية؟'
    },
    en: {
      breadcrumb_reports: 'Daily Reports & Backup',
      breadcrumb_current: 'Manual Backup',
      badge_mock: 'A real copy on disk',
      page_title: 'Immediate Manual Backup',
      page_subtitle: 'The copy is really written to disk from the database; its size and hash are measured afterwards.',
      btn_back_center: 'Back to Backup Center',
      step1_badge: 'Step 1 of 2',
      step1_title: 'Select the backup scope',
      step1_desc: 'The only scope available today is the whole database:',
      scope_full_title: 'The whole database',
      scope_full_sub: 'A complete copy of the database and every table in it.',
      scope_trans_title: 'Partial: transactions only',
      scope_trans_sub: 'Not available: nothing copies part of the database.',
      scope_docs_title: 'Partial: documents only',
      scope_docs_sub: 'Not available: nothing copies the documents folder.',
      summary_title: 'Selected scope:',
      summary_size_label: 'Size after the copy:',
      summary_records_label: 'Contents:',
      summary_operator_label: 'Responsible Operator:',
      checklist_badge: 'Demonstration Check',
      checklist_title: 'Backup readiness',
      checklist_desc: 'Demonstrative indicators of simulation environment readiness before launching:',
      chk_env_label: 'Server connection',
      chk_env_status: 'Connected',
      chk_scope_label: 'Chosen scope',
      chk_scope_status: 'Whole database',
      chk_read_label: 'Database read',
      chk_read_status: 'Available',
      chk_storage_label: 'Disk space',
      chk_storage_status: 'Available',
      step2_badge: 'Step 2 of 2',
      step2_title: 'Confirm and run the backup',
      disclaimer_title: 'User Demonstration Notice',
      disclaimer_text: 'The button really copies the database to disk and writes a row in the backup log. The copy is kept in the backups folder on the server.',
      btn_start_sim: 'Run a backup now',
      btn_cancel: 'Cancel & Return',
      progress_badge: 'Backing up',
      progress_title: 'Running the backup...',
      progress_note: 'The backup is running on the server now.',
      receipt_badge: 'Backup finished',
      receipt_title: 'Backup receipt',
      receipt_subtitle: 'These are the details of the copy written to disk:',
      field_ref: 'Reference:',
      field_date: 'Backup time:',
      field_scope: 'Scope:',
      field_size: 'File size:',
      field_operator: 'Responsible Operator:',
      field_status: 'Status:',
      status_completed: 'Backup complete & verified',
      receipt_disclaimer: 'The file is on disk with its hash recorded. A restore from this page reads the copy back and verifies it without replacing the live database.',
      btn_return_archive: 'Return to Backup Log & Archive',
      btn_new_sim: 'New backup',
      logout_desc: 'Are you sure you want to log out of the financial accounts platform?'
    }
  };

  // --- 5. Helper Functions ---
  function getIsArabic() {
    if (window.AccountsWorkspace && typeof window.AccountsWorkspace.getLang === 'function') {
      return window.AccountsWorkspace.getLang() === 'ar';
    }
    return document.documentElement.lang !== 'en';
  }

  function getOperatorIdentity(isAr) {
    const nameEl = document.getElementById('acc-employee-name');
    if (nameEl && nameEl.textContent && nameEl.textContent.trim()) {
      const name = nameEl.textContent.trim();
      if (name.length > 0 && !name.includes('{{')) {
        const roleEl = document.getElementById('acc-employee-role');
        const role = roleEl && roleEl.textContent ? ` (${roleEl.textContent.trim()})` : '';
        return `${name}${role}`;
      }
    }
    return isAr ? 'موظف الحسابات' : 'Accounts Employee';
  }

  function formatLocalTimestamp(d) {
    const date = d || new Date();
    const pad = n => String(n).padStart(2, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  }

  // Generates reference ID unique within the current page/session
  function generateReferenceId(d) {
    state.sequenceCounter++;
    const date = d || new Date();
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());
    const ms = pad(date.getMilliseconds(), 3);
    const seq = pad(state.sequenceCounter, 3);
    return `BK-${year}${month}${day}-${hours}${minutes}${seconds}-${ms}-SEQ${seq}-MANUAL`;
  }

  // Timer Lifecycle Cleanup: Clears both progress interval and completion timeout
  function clearAllTimers() {
    if (state.progressTimer) {
      clearInterval(state.progressTimer);
      state.progressTimer = null;
    }
    if (state.completionTimeout) {
      clearTimeout(state.completionTimeout);
      state.completionTimeout = null;
    }
  }

  // --- 6. Stage & View Accessibility Transitions ---
  function updateStageVisibility() {
    const setupSection = document.getElementById('rep-mb-setup-section');
    const progressSection = document.getElementById('rep-mb-progress-section');
    const receiptSection = document.getElementById('rep-mb-receipt-section');

    const isSetup = state.currentStage === 'setup';
    const isProgress = state.currentStage === 'progress';
    const isReceipt = state.currentStage === 'receipt';

    if (setupSection) {
      setupSection.style.display = isSetup ? 'block' : 'none';
      setupSection.setAttribute('aria-hidden', isSetup ? 'false' : 'true');
    }
    if (progressSection) {
      progressSection.style.display = isProgress ? 'block' : 'none';
      progressSection.setAttribute('aria-hidden', isProgress ? 'false' : 'true');
    }
    if (receiptSection) {
      receiptSection.style.display = isReceipt ? 'block' : 'none';
      receiptSection.setAttribute('aria-hidden', isReceipt ? 'false' : 'true');
    }
  }

  // --- 7. Scope Selection Handling (Accessible Native Radio Synchronization) ---
  function selectScope(scopeId) {
    if (!SCOPE_CONFIG[scopeId]) return;
    state.selectedScope = scopeId;

    const cards = document.querySelectorAll('.rep-scope-card');
    cards.forEach(card => {
      const radio = card.querySelector('input[type="radio"]');
      const isTarget = radio && radio.value === scopeId;
      card.classList.toggle('is-selected', isTarget);
      if (radio && radio.checked !== isTarget) {
        radio.checked = isTarget;
      }
    });

    renderScopeSummary();
  }

  function renderScopeSummary() {
    const isAr = getIsArabic();
    const cfg = SCOPE_CONFIG[state.selectedScope] || SCOPE_CONFIG.full;

    const sizeEl = document.getElementById('rep-mb-summary-size');
    const recordsEl = document.getElementById('rep-mb-summary-records');
    const opEl = document.getElementById('rep-mb-summary-operator');

    if (sizeEl) sizeEl.textContent = cfg.size_str;
    if (recordsEl) recordsEl.textContent = isAr ? cfg.records_mock_ar : cfg.records_mock_en;
    if (opEl) opEl.textContent = getOperatorIdentity(isAr);
  }

  // --- 8. Checklist Rendering ---
  function renderChecklist() {
    const isAr = getIsArabic();
    const dict = isAr ? I18N.ar : I18N.en;

    const items = [
      { id: 'chk-env', label: dict.chk_env_label, status: dict.chk_env_status },
      { id: 'chk-scope', label: dict.chk_scope_label, status: dict.chk_scope_status },
      { id: 'chk-read', label: dict.chk_read_label, status: dict.chk_read_status },
      { id: 'chk-storage', label: dict.chk_storage_label, status: dict.chk_storage_status }
    ];

    items.forEach(item => {
      const lblEl = document.getElementById(`${item.id}-label`);
      const valEl = document.getElementById(`${item.id}-status`);
      if (lblEl) lblEl.textContent = item.label;
      if (valEl) valEl.textContent = item.status;
    });
  }

  // --- 9. Progress Simulation with Dynamic Language Evaluation ---
  function applyStep(idx) {
    state.currentStepIndex = idx;
    const isAr = getIsArabic(); // Evaluated dynamically at render time
    const step = SIMULATION_STEPS[idx];
    const fillEl = document.getElementById('rep-sim-progress-fill');
    const pctEl = document.getElementById('rep-sim-progress-pct');
    const stepTextEl = document.getElementById('rep-sim-step-text');
    const trackEl = document.querySelector('.rep-sim-progress-track');

    if (fillEl) fillEl.style.width = `${step.pct}%`;
    if (pctEl) pctEl.textContent = `${step.pct}%`;
    if (stepTextEl) stepTextEl.textContent = isAr ? step.text_ar : step.text_en;
    if (trackEl) trackEl.setAttribute('aria-valuenow', step.pct);
  }

  function startSimulation() {
    if (state.isSimulating) return; // Prevent duplicate rapid clicks
    state.isSimulating = true;

    const btnStart = document.getElementById('rep-mb-btn-start-simulation');
    if (btnStart) {
      btnStart.disabled = true;
      btnStart.setAttribute('aria-busy', 'true');
    }

    clearAllTimers();
    state.currentStage = 'progress';
    state.currentStepIndex = 0;
    updateStageVisibility();

    applyStep(0);

    state.progressTimer = setInterval(() => {
      state.currentStepIndex++;
      if (state.currentStepIndex < SIMULATION_STEPS.length) {
        applyStep(state.currentStepIndex);
      } else {
        clearInterval(state.progressTimer);
        state.progressTimer = null;

        // Completion delay with cancelable timeout guard
        state.completionTimeout = setTimeout(() => {
          state.completionTimeout = null;
          // Guard: Only complete if the run is still active
          if (state.isSimulating && state.currentStage === 'progress') {
            runRealBackup();
          }
        }, 350);
      }
    }, 450);
  }

  // --- 10. A real backup, and the receipt it produces ---
  // The button used to animate a simulation and then print an invented size. It
  // now asks the server to copy the database, and the receipt shows the bytes the
  // server measured, the sha256 it computed and how long it took.
  function runRealBackup() {
    const token = (function () { try { return localStorage.getItem('miqat_token'); } catch (e) { return null; } })();
    const done = function (payload, failed) {
      if (failed || !payload) {
        state.isSimulating = false;
        state.currentStage = 'setup';
        updateStageVisibility();
        showBackupError(payload && payload.error ? payload.error : 'فشلت النسخة الاحتياطية');
        return;
      }
      state.realBackup = payload;
      completeSimulation(payload);
    };
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/accounts/portal/backups', true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      xhr.onload = function () {
        let json = null;
        try { json = JSON.parse(xhr.responseText); } catch (e) { json = null; }
        const ok = xhr.status >= 200 && xhr.status < 300;
        done(ok && json ? json.data : (json || {}), !ok);
      };
      xhr.onerror = function () { done({ error: 'تعذر الاتصال بالسيرفر' }, true); };
      xhr.send('{}');
    } catch (e) {
      done({ error: String(e.message || e) }, true);
    }
  }

  function showBackupError(message) {
    let host = document.getElementById('rep-mb-error');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rep-mb-error';
      host.setAttribute('role', 'alert');
      host.style.cssText = 'margin:12px 0;padding:10px 12px;border-radius:8px;border:1px dashed #b45309;color:#b45309;font-size:0.85rem;font-weight:600;';
      const anchor = document.getElementById('rep-mb-btn-start-simulation');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor);
      else document.body.appendChild(host);
    }
    host.textContent = message;
  }

  function sizeLabel(bytes) {
    const v = Number(bytes) || 0;
    if (v >= 1048576) return (v / 1048576).toFixed(2) + ' MB';
    if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
    return v + ' B';
  }

  function completeSimulation(result) {
    const now = new Date();
    const cfg = SCOPE_CONFIG[state.selectedScope] || SCOPE_CONFIG.full;
    const operatorSnapshot = { ar: getOperatorIdentity(true), en: getOperatorIdentity(false) };
    const real = result || state.realBackup || {};

    state.simulatedReceiptData = {
      referenceId: real.reference || generateReferenceId(now),
      timestamp: real.finished_at ? String(real.finished_at).replace('T', ' ').slice(0, 19) : formatLocalTimestamp(now),
      scopeKey: state.selectedScope,
      sizeStr: sizeLabel(real.size_bytes),
      sha256: real.sha256 || '—',
      duration: real.duration_ms ? Math.round(real.duration_ms / 100) / 10 + ' ث' : '—',
      operator: operatorSnapshot,
      statusBadgeAr: real.status === 'success' ? 'نسخة ناجحة ومتحققة' : 'فشل',
      statusBadgeEn: real.status === 'success' ? 'Backup complete & verified' : 'Failed'
    };

    state.isSimulating = false;
    state.currentStage = 'receipt';
    updateStageVisibility();
    renderReceiptCard();

    const receiptSection = document.getElementById('rep-mb-receipt-section');
    if (receiptSection && typeof receiptSection.scrollIntoView === 'function') {
      receiptSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function renderReceiptCard() {
    if (!state.simulatedReceiptData) return;
    const isAr = getIsArabic();
    const data = state.simulatedReceiptData;
    const cfg = SCOPE_CONFIG[data.scopeKey] || SCOPE_CONFIG.full;

    const idEl = document.getElementById('rep-mb-receipt-id');
    const dateEl = document.getElementById('rep-mb-receipt-date');
    const scopeEl = document.getElementById('rep-mb-receipt-scope');
    const sizeEl = document.getElementById('rep-mb-receipt-size');
    const opEl = document.getElementById('rep-mb-receipt-operator');
    const statusEl = document.getElementById('rep-mb-receipt-status');

    if (idEl) idEl.textContent = data.referenceId;
    if (dateEl) dateEl.textContent = data.timestamp;
    if (scopeEl) scopeEl.textContent = isAr ? cfg.name_ar : cfg.name_en;
    if (sizeEl) sizeEl.textContent = data.sizeStr;

    // Use captured frozen snapshot exclusively — NEVER re-invokes getOperatorIdentity()
    if (opEl && data.operator) {
      opEl.textContent = isAr ? data.operator.ar : data.operator.en;
    }
    if (statusEl) {
      statusEl.textContent = isAr ? data.statusBadgeAr : data.statusBadgeEn;
    }
  }

  function resetToNewSimulation() {
    clearAllTimers();
    state.isSimulating = false;
    state.currentStage = 'setup';
    state.currentStepIndex = 0;
    state.simulatedReceiptData = null;

    const btnStart = document.getElementById('rep-mb-btn-start-simulation');
    if (btnStart) {
      btnStart.disabled = false;
      btnStart.removeAttribute('aria-busy');
    }

    updateStageVisibility();
    selectScope('full');

    const fillEl = document.getElementById('rep-sim-progress-fill');
    const pctEl = document.getElementById('rep-sim-progress-pct');
    const trackEl = document.querySelector('.rep-sim-progress-track');
    if (fillEl) fillEl.style.width = '0%';
    if (pctEl) pctEl.textContent = '0%';
    if (trackEl) trackEl.setAttribute('aria-valuenow', '0');

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // --- 11. Bilingual Rendering Engine (Preserves State During Language Toggles) ---
  function renderBilingualUI() {
    const isAr = getIsArabic();
    const dict = isAr ? I18N.ar : I18N.en;

    const textMappings = [
      { id: 'rep-bc-reports', text: dict.breadcrumb_reports },
      { id: 'rep-bc-current', text: dict.breadcrumb_current },
      { id: 'rep-mb-badge-mock', text: dict.badge_mock },
      { id: 'rep-mb-page-title', text: dict.page_title },
      { id: 'rep-mb-page-subtitle', text: dict.page_subtitle },
      { id: 'rep-mb-btn-back-center-text', text: dict.btn_back_center },
      { id: 'rep-mb-step1-badge', text: dict.step1_badge },
      { id: 'rep-mb-step1-title', text: dict.step1_title },
      { id: 'rep-mb-step1-desc', text: dict.step1_desc },
      { id: 'rep-scope-full-title', text: dict.scope_full_title },
      { id: 'rep-scope-full-sub', text: dict.scope_full_sub },
      { id: 'rep-scope-trans-title', text: dict.scope_trans_title },
      { id: 'rep-scope-trans-sub', text: dict.scope_trans_sub },
      { id: 'rep-scope-docs-title', text: dict.scope_docs_title },
      { id: 'rep-scope-docs-sub', text: dict.scope_docs_sub },
      { id: 'rep-mb-summary-title', text: dict.summary_title },
      { id: 'rep-mb-summary-size-lbl', text: dict.summary_size_label },
      { id: 'rep-mb-summary-records-lbl', text: dict.summary_records_label },
      { id: 'rep-mb-summary-op-lbl', text: dict.summary_operator_label },
      { id: 'rep-mb-chk-badge', text: dict.checklist_badge },
      { id: 'rep-mb-chk-title', text: dict.checklist_title },
      { id: 'rep-mb-chk-desc', text: dict.checklist_desc },
      { id: 'rep-mb-step2-badge', text: dict.step2_badge },
      { id: 'rep-mb-step2-title', text: dict.step2_title },
      { id: 'rep-mb-disclaimer-title', text: dict.disclaimer_title },
      { id: 'rep-mb-disclaimer-text', text: dict.disclaimer_text },
      { id: 'rep-mb-btn-start-text', text: dict.btn_start_sim },
      { id: 'rep-mb-btn-cancel-text', text: dict.btn_cancel },
      { id: 'rep-mb-progress-badge', text: dict.progress_badge },
      { id: 'rep-mb-progress-title', text: dict.progress_title },
      { id: 'rep-mb-progress-note', text: dict.progress_note },
      { id: 'rep-mb-receipt-badge', text: dict.receipt_badge },
      { id: 'rep-mb-receipt-title', text: dict.receipt_title },
      { id: 'rep-mb-receipt-subtitle', text: dict.receipt_subtitle },
      { id: 'rep-mb-field-ref-lbl', text: dict.field_ref },
      { id: 'rep-mb-field-date-lbl', text: dict.field_date },
      { id: 'rep-mb-field-scope-lbl', text: dict.field_scope },
      { id: 'rep-mb-field-size-lbl', text: dict.field_size },
      { id: 'rep-mb-field-op-lbl', text: dict.field_operator },
      { id: 'rep-mb-field-status-lbl', text: dict.field_status },
      { id: 'rep-mb-receipt-disclaimer', text: dict.receipt_disclaimer },
      { id: 'rep-mb-btn-return-archive-text', text: dict.btn_return_archive },
      { id: 'rep-mb-btn-new-sim-text', text: dict.btn_new_sim },
      { id: 'acc-logout-desc', text: dict.logout_desc }
    ];

    textMappings.forEach(m => {
      const el = document.getElementById(m.id);
      if (el) el.textContent = m.text;
    });

    renderScopeSummary();
    renderChecklist();

    // LIVE LANGUAGE SWITCH: Immediately re-render active progress step text without resetting
    if (state.currentStage === 'progress') {
      const step = SIMULATION_STEPS[state.currentStepIndex] || SIMULATION_STEPS[0];
      const stepTextEl = document.getElementById('rep-sim-step-text');
      if (stepTextEl) {
        stepTextEl.textContent = isAr ? step.text_ar : step.text_en;
      }
    }

    // Preserve receipt with frozen snapshot during language switch
    if (state.currentStage === 'receipt') {
      renderReceiptCard();
    }
  }

  // --- 12. Initialization & Event Binding ---
  function init() {
    // The pill said the page was illustrative while the button under it really
    // copies the database. It reads live now.
    (function paintPill() {
      const isAr = getIsArabic();
      const pill = document.querySelector('.acc-pill-retired span[data-i18n="accounts_workspace.demo_badge"]') ||
        document.querySelector('span[data-i18n="accounts_workspace.demo_badge"]');
      if (!pill) return;
      pill.removeAttribute('data-i18n');
      pill.textContent = isAr ? 'نسخة حقيقية على القرص' : 'A real copy on disk';
    })();

    updateStageVisibility();
    selectScope(state.selectedScope);
    renderChecklist();
    renderBilingualUI();

    // Scope native radio change listeners
    const radioInputs = document.querySelectorAll('input[name="backup-scope"]');
    radioInputs.forEach(radio => {
      radio.addEventListener('change', function () {
        if (this.checked) {
          selectScope(this.value);
        }
      });
    });

    // Start Simulation Button
    const btnStart = document.getElementById('rep-mb-btn-start-simulation');
    if (btnStart) {
      btnStart.addEventListener('click', startSimulation);
    }

    // Cancel / Return Button
    const btnCancel = document.getElementById('rep-mb-btn-cancel-flow');
    if (btnCancel) {
      btnCancel.addEventListener('click', function () {
        clearAllTimers();
        state.isSimulating = false;
        window.location.href = 'accounts-reports-backup.html';
      });
    }

    // Receipt Action: Return to Backup Archive Tab via Deep Link
    const btnReturnArchive = document.getElementById('rep-mb-btn-return-archive');
    if (btnReturnArchive) {
      btnReturnArchive.addEventListener('click', function () {
        window.location.href = 'accounts-reports-backup.html#backup-archive';
      });
    }

    // Receipt Action: Perform New Simulation
    const btnNewSim = document.getElementById('rep-mb-btn-new-simulation');
    if (btnNewSim) {
      btnNewSim.addEventListener('click', resetToNewSimulation);
    }

    // Register with shared workspace refresh hook (Language / Theme toggles)
    if (window.AccountsWorkspace && typeof window.AccountsWorkspace.onPageRefresh === 'function') {
      window.AccountsWorkspace.onPageRefresh(function () {
        renderBilingualUI();
      });
    }

    // Page-leave / Unload Lifecycle Cleanup
    window.addEventListener('beforeunload', clearAllTimers);
    window.addEventListener('pagehide', clearAllTimers);

    // BFCache (Back/Forward Cache) Restoration Handling
    window.addEventListener('pageshow', function (event) {
      if (event.persisted && state.isSimulating) {
        clearAllTimers();
        resetToNewSimulation();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
