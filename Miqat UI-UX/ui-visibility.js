/* ==========================================================================
   What an administrator hid for this person.

   Reads GET /api/ui/visibility and acts on it:
   - a hidden page renders nothing at all: it is hidden before the first paint
     and its content is taken out of the document afterwards, so nothing shows
     and no placeholder is left behind;
   - a hidden element is hidden before the first paint and then removed from the
     document, and the rest of the page keeps working exactly as it did.

   The removal waits until the page's own scripts have run and bound their
   handlers: hiding a card must not pull the wiring out from under the controls
   that stay visible. Nothing here decides anything - the rows live in
   hidden_ui_items and the administrator's decision is the only input.

   Loaded by accounts-profile.html as the pilot. Every other page is untouched
   until the developer's review of the inventory lands.
   ========================================================================== */
(function () {
  'use strict';

  var pathOnly = window.location.pathname;
  var route = pathOnly + (window.location.search || '').replace(/([?&])cb=\d+&?/, '$1').replace(/[?&]$/, '');
  var payload = null;

  function token() {
    try { return window.localStorage.getItem('miqat_token'); } catch (e) { return null; }
  }

  function load() {
    if (payload) return payload;
    var xhr = new XMLHttpRequest();
    var t = token();
    // A visitor has no token, and the route answers 401 to anyone without one. The
    // public pages called it anyway and left a failed request in every console, so
    // with no token there is nothing to ask: the page renders as it is written.
    if (!t) return null;
    try { xhr.open('GET', '/api/ui/visibility', false); } catch (e) { return null; }
    xhr.setRequestHeader('Authorization', 'Bearer ' + t);
    try { xhr.send(null); } catch (e) { return null; }
    if (xhr.status < 200 || xhr.status >= 300) return null;
    try { payload = JSON.parse(xhr.responseText); } catch (e) { return null; }
    return payload;
  }

  function data() {
    var p = load();
    return (p && p.data) || { pages: [], elements: [] };
  }

  function samePage(stored, current) {
    if (!stored) return false;
    return stored === current || stored === pathOnly;
  }

  function pageHidden() {
    return (data().pages || []).some(function (p) { return samePage(p.route, route); });
  }

  function elementTargets() {
    return (data().elements || [])
      .filter(function (e) { return samePage(e.page_route, route); })
      .map(function (e) { return e.target; });
  }

  function styleSheet(rules) {
    var style = document.createElement('style');
    style.id = 'miqat-visibility-style';
    style.textContent = rules.join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  function removeTargets(targets) {
    targets.forEach(function (sel) {
      var nodes;
      try { nodes = document.querySelectorAll(sel); } catch (e) { return; }
      Array.prototype.forEach.call(nodes, function (n) {
        if (n.parentNode) n.parentNode.removeChild(n);
      });
    });
  }

  if (pageHidden()) {
    // Nothing renders: hidden before the first paint, then emptied out.
    styleSheet(['html[data-miqat-page-hidden],html[data-miqat-page-hidden] body{display:none !important;}']);
    document.documentElement.setAttribute('data-miqat-page-hidden', '1');
    var clear = function () {
      if (document.body && document.body.childNodes.length) document.body.innerHTML = '';
    };
    window.addEventListener('load', function () { clear(); setTimeout(clear, 50); setTimeout(clear, 600); });
    if (window.MutationObserver) {
      new MutationObserver(clear).observe(document.documentElement, { childList: true, subtree: true });
    }
    return;
  }

  // A hidden page also leaves the navigation: its entry is removed wherever the
  // sidebar shows it, on every page of the portal, not only on the page itself.
  function removeNavEntries() {
    var hidden = (data().pages || []).map(function (p) { return p.route; });
    if (!hidden.length) return;
    var links = document.querySelectorAll('a[href]');
    Array.prototype.forEach.call(links, function (a) {
      var path;
      try { path = new URL(a.getAttribute('href'), window.location.origin).pathname; } catch (e) { return; }
      if (hidden.indexOf(path) === -1) return;
      if (a.parentNode) a.parentNode.removeChild(a);
    });
  }

  removeNavEntries();
  document.addEventListener('DOMContentLoaded', removeNavEntries);
  window.addEventListener('load', function () {
    removeNavEntries();
    setTimeout(removeNavEntries, 60);
    setTimeout(removeNavEntries, 600);
    if (window.MutationObserver) {
      new MutationObserver(removeNavEntries).observe(document.documentElement, { childList: true, subtree: true });
    }
  });

  var targets = elementTargets();
  if (!targets.length) return;

  // Hidden before anything paints, so nothing flashes on screen.
  styleSheet(targets.map(function (sel) { return sel + '{display:none !important;}'; }));

  // Then out of the document, once the page has bound its own handlers.
  var remove = function () { removeTargets(targets); };
  window.addEventListener('load', function () {
    remove();
    setTimeout(remove, 60);
    setTimeout(remove, 700);
    // Watching starts only now, once the page has finished its first render and
    // bound its handlers; removing a card while the page is still filling it
    // would break the controls that are meant to stay.
    if (window.MutationObserver) {
      new MutationObserver(remove).observe(document.documentElement, { childList: true, subtree: true });
    }
  });
})();
