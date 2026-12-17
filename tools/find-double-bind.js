// WHAT THIS FINDS: binders that run on every render and attach a listener to an element that
// the page owns once (an id written in the .html, not one the render creates). Every re-render
// adds another listener, so one press sends two requests. The settlement page's execute button
// did exactly that. Guards are `dataset.bound`.
'use strict';
const fs = require('fs');
const path = require('path');
const UI = path.join('/home/sandbox/Miqat-Project', 'Miqat UI-UX');

const jsFiles = fs.readdirSync(UI).filter((f) => f.endsWith('.js'));
const htmlById = {};
for (const f of fs.readdirSync(UI).filter((f) => f.endsWith('.html'))) {
  const src = fs.readFileSync(path.join(UI, f), 'utf8');
  htmlById[f] = new Set(Array.from(src.matchAll(/id="([\w-]+)"/g)).map((m) => m[1]));
}

function functions(src) {
  const out = [];
  const re = /function\s+(\w+)\s*\([^)]*\)\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 1, i = m.index + m[0].length;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    out.push({ name: m[1], body: src.slice(m.index + m[0].length, i), start: m.index, end: i });
  }
  return out;
}

const findings = [];
for (const f of jsFiles) {
  const src = fs.readFileSync(path.join(UI, f), 'utf8');
  const html = f.replace(/\.js$/, '.html');
  const staticIds = htmlById[html];
  if (!staticIds) continue;
  for (const fn of functions(src)) {
    const bound = Array.from(fn.body.matchAll(/getElementById\(['"]([\w-]+)['"]\)/g)).map((m) => m[1]);
    const binds = fn.body.includes('.addEventListener(');
    if (!binds || !bound.length) continue;
    const onStatic = bound.filter((id) => staticIds.has(id));
    if (!onStatic.length) continue;
    const calledFromRender = new RegExp('function\\s+render\\w*\\([^)]*\\)\\s*\\{[\\s\\S]{0,6000}?' + fn.name + '\\(').test(src)
      || new RegExp(fn.name + '\\(\\);[\\s\\S]{0,200}?function\\s+render').test(src);
    const guarded = fn.body.includes('dataset.bound');
    if (calledFromRender && !guarded) findings.push({ file: f, fn: fn.name, ids: onStatic });
  }
}
console.log('static-id binders that run on every render, unguarded: ' + findings.length);
for (const x of findings) console.log('  ' + x.file + ' :: ' + x.fn + ' -> ' + x.ids.join(', '));
fs.writeFileSync('/tmp/double-bind.json', JSON.stringify(findings, null, 1));
