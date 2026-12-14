/**
 * MIQAT — a page harness that runs a page's real controllers against a
 * refused API and fails if anything measured appears on the screen.
 *
 * The invariant: with every API call refused, no script on the page may write
 * a figure or a table row. A figure the database never gave is the defect this
 * exists to catch, and it catches it by running the page rather than by
 * reading its source.
 *
 * Usage from the suite:
 *   const { runPage } = require('./page-harness');
 *   const out = runPage({ scripts: [...] , page: 'accounts-refunds.html' });
 *   out.figures   // strings written that look like a measured value
 *   out.rows      // writes that contain a table row
 *   out.errors    // exceptions the page threw while running
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FIGURE = /[٠-٩0-9][٠-٩0-9،,.\u066B\u066C]*/;
const ARABIC = /[؀-ۿ]/;
// Three English words in a row: a sentence, not a name or a code.
const ENGLISH_SENTENCE = /[A-Za-z]{3,}[^A-Za-z\u0600-\u06FF]{1,3}[A-Za-z]{3,}[^A-Za-z\u0600-\u06FF]{1,3}[A-Za-z]{3,}/;

function makeElement(tag, owner) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    nodeType: 1,
    children: [],
    childNodes: [],
    style: {},
    dataset: {},
    attributes: {},
    disabled: false,
    hidden: false,
    value: '',
    checked: false,
    options: [],
    selectedIndex: 0,
    offsetParent: null,
    ownerDocument: owner,
    writes: [],
    classList: {
      _set: {},
      add(c) { this._set[c] = true; },
      remove(c) { delete this._set[c]; },
      contains(c) { return Boolean(this._set[c]); },
      toggle(c) { this._set[c] = !this._set[c]; }
    },
    appendChild(c) { this.children.push(c); this.childNodes.push(c); return c; },
    insertBefore(c) { this.children.unshift(c); this.childNodes.unshift(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
    remove() {},
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
    removeAttribute(k) { delete this.attributes[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    focus() {},
    blur() {},
    click() {},
    scrollIntoView() {},
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementsByTagName() { return []; },
    getBoundingClientRect() { return { width: 200, height: 24, top: 0, left: 0, right: 200, bottom: 24 }; },
    insertAdjacentHTML(pos, html) { this.writes.push(String(html)); this.innerHTML = String(html); },
    contains() { return false; }
  };
  Object.defineProperty(el, 'textContent', {
    get() { return el._text || ''; },
    set(v) { el._text = v === null || v === undefined ? '' : String(v); el.writes.push(el._text); }
  });
  Object.defineProperty(el, 'innerText', {
    get() { return el._text || ''; },
    set(v) { el._text = v === null || v === undefined ? '' : String(v); el.writes.push(el._text); }
  });
  Object.defineProperty(el, 'innerHTML', {
    get() { return el._html || ''; },
    set(v) { el._html = v === null || v === undefined ? '' : String(v); el.writes.push(el._html); }
  });
  Object.defineProperty(el, 'className', {
    get() { return el._className || ''; },
    set(v) { el._className = String(v); }
  });
  return el;
}

function makeDocument(html) {
  const registry = {};
  const doc = {
    readyState: 'complete',
    title: 'harness',
    documentElement: makeElement('html'),
    listeners: {},
    getElementById(id) {
      if (!registry[id]) registry[id] = makeElement('div', doc);
      return registry[id];
    },
    createElement(tag) { return makeElement(tag, doc); },
    createTextNode(text) { return { nodeType: 3, textContent: String(text) }; },
    querySelector(sel) { return matchFromMarkup(sel); },
    querySelectorAll(sel) { const el = matchFromMarkup(sel); return el ? [el] : []; },
    getElementsByTagName() { return []; },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    removeEventListener() {},
    fire(type) {
      (this.listeners[type] || []).forEach((fn) => fn({ type: type, target: doc }));
    }
  };
  doc.body = makeElement('body', doc);
  // The pages are Arabic by default, and several controllers read the language
  // off the document element. Without this the harness runs them as an English
  // page and an English string looks like a defect of the page.
  doc.documentElement.dir = 'rtl';
  doc.documentElement.lang = 'ar';
  doc.documentElement.setAttribute('dir', 'rtl');
  doc.documentElement.setAttribute('lang', 'ar');
  // every id the page's markup carries exists, so a controller that paints a
  // real element paints this one
  const ids = html.match(/id="([^"]+)"/g) || [];
  ids.forEach((m) => { doc.getElementById(m.slice(4, -1)); });

  // A selector that the page's own markup satisfies resolves to an element.
  // A selector it does not satisfy resolves to null, which is the truth.
  const cache = {};
  const tags = [];
  (html.match(/<([a-z][a-z0-9-]*)([^>]*)>/gi) || []).forEach((raw) => {
    const tag = (raw.match(/^<([a-z][a-z0-9-]*)/i) || [])[1].toLowerCase();
    const idMatch = raw.match(/id="([^"]+)"/);
    const cls = (raw.match(/class="([^"]*)"/) || [])[1] || '';
    const attrs = {};
    (raw.match(/([a-zA-Z][a-zA-Z0-9-]*)="([^"]*)"/g) || []).forEach((a) => {
      const i = a.indexOf('=');
      attrs[a.slice(0, i)] = a.slice(i + 1).replace(/^"|"$/g, '');
    });
    tags.push({ tag, id: idMatch ? idMatch[1] : null, classes: cls.split(/\s+/).filter(Boolean), attrs });
  });
  // One compound selector: a tag, and any run of #id, .class and [attr] or
  // [attr="value"] parts, all of which must hold at once - the way the browser
  // reads `.ntf-tablist[role="tablist"]`. A selector this cannot parse resolves
  // to null, and a selector the markup does not satisfy resolves to null: the
  // harness never invents an element the page would not have found.
  function matchFromMarkup(sel) {
    if (!sel) return null;
    if (cache[sel] !== undefined) return cache[sel];
    const parts = String(sel).trim().match(/^([a-z][a-z0-9-]*)?((?:[#.][A-Za-z0-9_-]+|\[[^\]]+\])*)$/i);
    if (!parts) { cache[sel] = null; return null; }
    const tag = parts[1] ? parts[1].toLowerCase() : null;
    const rest = parts[2] || '';
    const ids = [];
    const classes = [];
    const attrs = [];
    const re = /#([A-Za-z0-9_-]+)|\.([A-Za-z0-9_-]+)|\[([A-Za-z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\]/g;
    let m;
    while ((m = re.exec(rest))) {
      if (m[1]) ids.push(m[1]);
      else if (m[2]) classes.push(m[2]);
      else if (m[3]) attrs.push({ name: m[3], value: m[4] !== undefined ? m[4] : (m[5] !== undefined ? m[5] : m[6]) });
    }
    const hit = tags.find((t) => (!tag || t.tag === tag) &&
      ids.every((id) => t.id === id) &&
      classes.every((c) => t.classes.indexOf(c) !== -1) &&
      attrs.every((a) => t.attrs && Object.prototype.hasOwnProperty.call(t.attrs, a.name) &&
        (a.value === undefined || t.attrs[a.name] === a.value))) || null;
    cache[sel] = hit ? makeElement(hit.tag, doc) : null;
    return cache[sel];
  }
  doc.registry = registry;
  return doc;
}

function runPage(options) {
  const uiDir = options.uiDir || path.resolve(__dirname, '..', 'Miqat UI-UX');
  const html = fs.readFileSync(path.join(uiDir, options.page), 'utf8');
  const doc = makeDocument(html);
  const errors = [];
  const store = {};
  const store2 = {};
  let timerDepth = 0;
  const sandbox = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout: (fn) => {
      // the timer runs at once, so a page that reschedules itself would recurse
      if (++timerDepth > 40) return 0;
      try { fn(); } catch (e) { errors.push('timeout: ' + e.message); }
      timerDepth--;
      return 0;
    },
    clearTimeout() {},
    setInterval() { return 0; },
    clearInterval() {},
    document: doc,
    location: {
      search: options.search || '',
      pathname: '/' + options.page,
      href: 'http://127.0.0.1/' + options.page,
      origin: 'http://127.0.0.1'
    },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    sessionStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store2, k) ? store2[k] : null; },
      setItem(k, v) { store2[k] = String(v); },
      removeItem(k) { delete store2[k]; }
    },
    URLSearchParams: URLSearchParams,
    Intl: Intl,
    Date: Date,
    JSON: JSON,
    Math: Math,
    Promise: Promise,
    XMLHttpRequest: function () {
      this.open = function () {};
      this.setRequestHeader = function () {};
      this.send = function () { this.status = 500; this.responseText = '{"error":"UNREACHABLE"}'; };
      this.addEventListener = function () {};
      this.readyState = 4;
    },
    fetch: function () { return Promise.reject(new Error('UNREACHABLE')); },
    MutationObserver: function () { this.observe = function () {}; this.disconnect = function () {}; },
    XLSX: { utils: { json_to_sheet() { return {}; }, book_new() { return {}; }, book_append_sheet() {} }, writeFile() {} },
    getComputedStyle() { return { getPropertyValue() { return ''; } }; },
    requestAnimationFrame(fn) { try { fn(); } catch (e) { errors.push('raf: ' + e.message); } return 0; },
    navigator: { language: 'ar-EG' },
    addEventListener(type, fn) { (this._listeners = this._listeners || {}); (this._listeners[type] = this._listeners[type] || []).push(fn); },
    removeEventListener() {},
    // the workspace shell is not what this harness measures: a stub keeps the
    // page's own controllers running without pulling in the whole app shell
    AccountsWorkspace: {
      formatCurrency(n) { return String(n); },
      formatNumber(n) { return String(n); },
      onRefresh() {},
      onPageRefresh() {},
      getCurrentLang() { return 'ar'; },
      t(key, fallback) { return fallback; }
    }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  for (const script of options.scripts) {
    const file = path.join(uiDir, script);
    if (!fs.existsSync(file)) { errors.push('missing script ' + script); continue; }
    try {
      vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: script });
    } catch (e) {
      errors.push(script + ': ' + e.message);
    }
  }
  try { doc.fire('DOMContentLoaded'); } catch (e) { errors.push('DOMContentLoaded: ' + e.message); }

  // What reached the screen: every string a script wrote to an element. A
  // figure is a number in the TEXT of that write, not in a tag: a failure row
  // carries colspan="13" and no figure, and one cell is not a data row.
  const figures = [];
  const rows = [];
  const english = [];
  Object.keys(doc.registry).forEach((id) => {
    doc.registry[id].writes.forEach((text) => {
      const clean = String(text).replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const plain = clean.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const cells = (clean.match(/<td/gi) || []).length;
      if (cells > 1 || /<tr[^>]*>\s*<td[^>]*>[^<]*\d/i.test(clean)) rows.push(id + ': ' + plain.slice(0, 80));
      // a string the page already carried in its own markup is not a figure
      // the scripts measured
      const shipped = plain && html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').indexOf(plain) !== -1;
      if (plain && !shipped && FIGURE.test(plain)) figures.push(id + ': ' + plain.slice(0, 90));
      // The pages speak the reader's language. A run of English words written
      // into the page with no Arabic beside it is a developer-facing string that
      // reached the screen; a name or a code is one word and does not match.
      const i18nKey = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/.test(plain);
      if (plain && !shipped && !i18nKey && !ARABIC.test(plain) && ENGLISH_SENTENCE.test(plain)) {
        english.push(id + ': ' + plain.slice(0, 100));
      }
    });
  });
  return { figures, rows, errors, english, written: Object.keys(doc.registry).filter((id) => doc.registry[id].writes.length).length };
}

/**
 * Figures the markup itself ships into a figure slot.
 *
 * The markup is what a person sees before any answer arrives, so a figure
 * there is a figure nothing measured. Only slots whose class says they hold a
 * figure are examined, and only when the whole text is a number or an amount:
 * «الخطوة 1 من 2» is copy, and a reference like TXN-2026-8801 is an
 * identifier, not a measurement.
 */
function markupFigures(html) {
  const out = [];
  const slot = /<[^>]*class="[^"]*(?:kpi|stat|metric|count|total|amount|balance)[^"]*"[^>]*id="([^"]*)"[^>]*>([^<]*)</gi;
  const slotAlt = /<[^>]*id="([^"]*)"[^>]*class="[^"]*(?:kpi|stat|metric|count|total|amount|balance)[^"]*"[^>]*>([^<]*)</gi;
  const figure = /^[\s\u066B\u066C]*(?:[0-9\u0660-\u0669][0-9\u0660-\u0669\u066B\u066C.,]*)(?:\s*(?:ج\.م|EGP|%))?[\s]*$/;
  [slot, slotAlt].forEach((re) => {
    let m;
    while ((m = re.exec(html))) {
      const text = String(m[2]).replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (figure.test(text)) out.push(m[1] + '=' + text);
    }
  });
  return out;
}

module.exports = { runPage, markupFigures };
