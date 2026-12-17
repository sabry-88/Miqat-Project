/* ==========================================================================
   Miqat — one date-time field

   One control, one format. The field prints «12 Dec 2026, 12:10» (Arabic:
   «١٢ ديسمبر ٢٠٢٦، ١٢:١٠») and keeps the machine value in a hidden input beside
   it, so nothing a person reads is a raw ISO string and nothing the server gets
   is a human sentence.

   Use it everywhere a date is typed:
     markup(id, isoValue, { withTime: true|false })
     bind(id, onChange)          reformats on blur, syncs the hidden value
     read(id)                    Date or null, hidden value updated
     iso(id)                     the machine value, '' when unparseable
   ========================================================================== */
(function () {
  'use strict';

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function en() {
    try { return (localStorage.getItem('miqat_lang') || 'ar') === 'en'; } catch (e) { return false; }
  }
  function pad(n) { return String(n).padStart(2, '0'); }

  function format(d, withTime) {
    if (!d || isNaN(d.getTime())) return '';
    var day = d.getDate(), month = d.getMonth(), year = d.getFullYear();
    var label = en()
      ? day + ' ' + (EN_MONTHS[month].charAt(0).toUpperCase() + EN_MONTHS[month].slice(1)) + ' ' + year
      : day + ' ' + AR_MONTHS[month] + ' ' + year;
    if (withTime === false) return label;
    return label + (en() ? ', ' : '، ') + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function parse(text) {
    var v = String(text || '').trim();
    if (!v) return null;
    var iso = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4] || 0), Number(iso[5] || 0));
    // The Arabic form prints an Arabic comma before the time (17 ديسمبر 2026، 10:07),
    // so the separator has to accept it as well as the Latin one, or the time is
    // dropped and the field reads back midnight.
    var human = v.match(/^(\d{1,2})\s+([A-Za-z\u0600-\u06FF]+)\s+(\d{4})(?:[,\s\u060C]+(\d{1,2}):(\d{2}))?/);
    if (human) {
      var key = human[2].slice(0, 3).toLowerCase();
      var idx = EN_MONTHS.indexOf(key);
      if (idx === -1) idx = AR_MONTHS.findIndex(function (m) { return human[2].indexOf(m.slice(0, 3)) === 0; });
      if (idx >= 0) return new Date(Number(human[3]), idx, Number(human[1]), Number(human[4] || 0), Number(human[5] || 0));
    }
    return null;
  }

  function isoOfDate(d, withTime) {
    if (!d || isNaN(d.getTime())) return '';
    var day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    return withTime === false ? day : day + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function markup(id, isoValue, opts) {
    var withTime = !(opts && opts.withTime === false);
    var d = parse(isoValue);
    var shown = d ? format(d, withTime) : '';
    var machine = d ? isoOfDate(d, withTime) : '';
    return '<span class="miqat-date-field" style="display:inline-flex;flex-direction:column;gap:0.15rem;">' +
      '<input type="text" id="' + id + '" class="acc-filter-input" dir="ltr" autocomplete="off" ' +
        'placeholder="' + (withTime ? '12 Dec 2026, 12:10' : '12 Dec 2026') + '" ' +
        'value="' + shown.replace(/"/g, '&quot;') + '" data-miqat-date="1" data-with-time="' + (withTime ? '1' : '0') + '">' +
      '<input type="hidden" id="' + id + '-iso" value="' + machine + '">' +
    '</span>';
  }

  function read(id) {
    var el = document.getElementById(id);
    var hidden = document.getElementById(id + '-iso');
    if (!el) return null;
    var withTime = el.getAttribute('data-with-time') !== '0';
    var d = parse(el.value);
    if (hidden) hidden.value = d ? isoOfDate(d, withTime) : '';
    return d;
  }

  function iso(id) {
    read(id);
    var hidden = document.getElementById(id + '-iso');
    return hidden ? hidden.value : '';
  }

  function bind(id, onChange) {
    var el = document.getElementById(id);
    if (!el) return;
    var withTime = el.getAttribute('data-with-time') !== '0';
    el.addEventListener('blur', function () {
      var d = parse(el.value);
      el.value = d ? format(d, withTime) : '';
      read(id);
      if (typeof onChange === 'function') onChange(d);
    });
    el.addEventListener('change', function () {
      read(id);
      if (typeof onChange === 'function') onChange(parse(el.value));
    });
  }

  window.MiqatDateField = { markup: markup, bind: bind, read: read, iso: iso, format: format, parse: parse };
})();
