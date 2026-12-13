/* ==========================================================================
   Miqat — development notices

   One gate for every line that tells us, while we work, which part of a card
   has tables behind it and which does not. Those lines are our bookkeeping, not
   the customer's: with MIQAT_ENV = 'production' they cannot render, whatever a
   page asks for.

   Use MiqatDevNotice('...') wherever such a line is drawn. It returns '' in
   production, so the markup is simply absent rather than hidden with CSS.
   A developer can switch them on for one browser without touching the build:
   localStorage.setItem('miqat_dev_notices', '1').
   ========================================================================== */
(function () {
  'use strict';

  function on() {
    try {
      var override = localStorage.getItem('miqat_dev_notices');
      if (override === '1') return true;
      if (override === '0') return false;
    } catch (e) { /* no storage: fall through to the build */ }
    return (window.MIQAT_ENV || 'production') !== 'production';
  }

  window.MiqatDevNoticeOn = on;
  window.MiqatDevNotice = function (text) {
    if (!text || !on()) return '';
    return '<span class="dev-notice" data-dev-notice="1" style="display:inline-block;font-size:0.72rem;color:var(--color-text-muted);">' +
      String(text) + '</span>';
  };
})();
