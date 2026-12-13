/* ==========================================================================
   Miqat Accounts Workspace — Page 10: Dedicated Notification Preferences Page
   ========================================================================== */
(function () {
  'use strict';

  var Data = window.AccountsNotificationsData;
  var WS = window.AccountsWorkspace;
  if (!Data || !WS) return;

  function t(key, fallback) {
    var val = WS.t ? WS.t('accounts_workspace.' + key) : null;
    if (!val || val === 'accounts_workspace.' + key) return fallback || key;
    return val;
  }

  function lang() {
    return (document.documentElement.lang || 'ar').toLowerCase() === 'en' ? 'en' : 'ar';
  }

  function loadPreferencesIntoForm() {
    var prefs = Data.getPreferences();
    document.getElementById('pref-sound').checked = Boolean(prefs.soundEnabled);
    document.getElementById('pref-hide-read').checked = Boolean(prefs.hideRead);
    // No sender exists, so this is never shown as on and never saved.
    var wa = document.getElementById('pref-whatsapp');
    if (wa) { wa.checked = false; wa.disabled = true; }
    document.getElementById('pref-default-tab').value = prefs.defaultTab || 'overview';

    var checks = document.querySelectorAll('#prefs-types-grid input[type="checkbox"]');
    checks.forEach(function (cb) {
      cb.checked = prefs.enabledTypes ? prefs.enabledTypes[cb.value] !== false : true;
    });
  }

  function handleSave(e) {
    e.preventDefault();
    var enabledTypes = {};
    document.querySelectorAll('#prefs-types-grid input[type="checkbox"]').forEach(function (cb) {
      enabledTypes[cb.value] = cb.checked;
    });

    Data.savePreferences({
      soundEnabled: document.getElementById('pref-sound').checked,
      hideRead: document.getElementById('pref-hide-read').checked,
      defaultTab: document.getElementById('pref-default-tab').value,
      enabledTypes: enabledTypes
    });

    var banner = document.getElementById('prefs-status-banner');
    var failed = window.__miqatPrefsSaveFailed === true;
    if (banner) {
      banner.textContent = failed
        ? (lang() === 'ar' ? 'مقدرناش نحفظ التفضيلات على حسابك. جرّب تاني.' : 'The settings did not save on your account. Try again.')
        : t('ntf_prefs_saved_toast');
      banner.classList.toggle('is-error', failed);
      banner.hidden = false;
    }
    if (WS.showToast) {
      WS.showToast(failed
        ? (lang() === 'ar' ? 'فشل الحفظ' : 'Save failed')
        : t('ntf_prefs_saved_toast'), failed ? 'error' : 'success');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadPreferencesIntoForm();
    document.getElementById('ntf-prefs-page-form').addEventListener('submit', handleSave);
    if (WS.onPageRefresh) {
      WS.onPageRefresh(function () {
        var banner = document.getElementById('prefs-status-banner');
        if (banner && !banner.hidden) {
          banner.textContent = t('ntf_prefs_saved_toast');
        }
      });
    }
  });
})();
