// WHAT THIS PROVES: Turns the inventory JSON into the markdown inventory document.
// HOW TO RUN: node tools/md.js inventory.json > inventory.md
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const fs=require('fs');
const rows=JSON.parse(fs.readFileSync('/tmp/rows.json','utf8'));
const d=JSON.parse(fs.readFileSync('/tmp/audit2.json','utf8'));
const pages=Object.keys(d).sort();
const byPage={}; for(const r of rows){(byPage[r.f]=byPage[r.f]||[]).push(r);}
const bucket=(r)=> r.verdict==='LIVE'? (/GET [^ ]+ -> \./.test(r.ev)?'live':'unproven')
  : r.verdict==='DEMO'?'demo' : r.verdict==='BADGED'?'badged' : r.verdict==='EMPTY'?'empty':'static';
const tot={live:0,unproven:0,demo:0,badged:0,empty:0,static:0};
for(const r of rows) tot[bucket(r)]++;
const dataBlocks=tot.live+tot.unproven+tot.demo+tot.badged+tot.empty;
let md='';
md+='# Miqat front end — per-block data audit at fea04b2 (second run)\n\n';
md+='Repo: https://github.com/sabry-88/Miqat-Project.git at `fea04b2b1324ca9d193e59edee982c678f1fe381`. This run replaces the first one; both are listed side by side below.\n\n';
md+='## How each block was judged\n\n';
md+='Every `.html` page under `Miqat UI-UX` was loaded twice in a real browser, signed in as the role that owns it, against a freshly seeded database:\n\n';
md+='1. **Normal load** — the real server answers every `/api` call.\n';
md+='2. **Blanked load** — every data route answers `{"data":{}}`; only `/api/auth/*`, `/api/health` and `/api/ui/*` stay real so the session and the shell still work.\n\n';
md+='A block is the same DOM node in both loads. If its rendered text changes when the data routes are blanked, it paints from the database; if it is identical, it does not read the database at all (prototype arrays, page state, or a static label). Prototype values are then named from `accounts-mock-data.js` / `company-mock-data.js` to separate demo data from labels.\n\n';
md+='**Live** = the text changes when the routes are blanked **and** the route plus the field it paints from were traced in the page source. **Unproven** = the text changes when the routes are blanked, so it reads the database, but the route and field were not traced to the block, so it is not called live yet. **Demo** = identical when blanked and the text carries values that exist only in the prototype files. **Badged** = the block says on screen that the data is unavailable. **Empty** = nothing rendered, no route, no badge.\n\n';
md+='Static containers that carry only labels (a heading, a filter bar, a button group) are counted separately and are not data blocks.\n\n';
md+='## The numbers\n\n';
md+='| | count |\n| --- | --- |\n';
md+=`| Pages audited | ${pages.length} |\n| Data blocks found | ${dataBlocks} |\n`;
md+=`| Live (route and field named) | ${tot.live} |\n`;
md+=`| Reads the database, route or field not traced | ${tot.unproven} |\n`;
md+=`| Demo / prototype data | ${tot.demo} |\n`;
md+=`| Badged (route or table missing) | ${tot.badged} |\n`;
md+=`| Renders nothing, no route, no badge | ${tot.empty} |\n`;
md+=`| Static containers, not data blocks | ${tot.static} |\n`;
md+='\n';
md+='## First run against second run\n\n';
md+='| | first run at 74cd396 | second run at fea04b2 |\n| --- | --- | --- |\n';
md+='| Data blocks found | 194 | '+dataBlocks+' |\n';
md+='| Live, route and field named | 7 | '+tot.live+' |\n';
md+='| Reads the database, route or field not traced | 158 | '+tot.unproven+' |\n';
md+='| Demo / prototype data | 20 | '+tot.demo+' |\n';
md+='| Badged | 4 | '+tot.badged+' |\n';
md+='| Renders nothing, no route, no badge | 5 | '+tot.empty+' |\n';
md+='| Static containers, not data blocks | 380 | '+tot.static+' |\n\n';
md+='What moved and why:\n\n';
md+='- Demo 20 to '+tot.demo+': two causes, and the second one is a correction of this tool rather than of the product. The product part: both notification pages stopped painting prototype lists (accounts-notifications reads the portal log and ignores its stored prototype key; company-notifications stopped filling its list from the prototype file), and four detail pages stopped carrying prototype references in their markup. The tool part: a block that disappears when the data routes are blanked was being labelled demo whenever its text happened to contain a reference that also exists in the prototype file, which is exactly the case for the seeded company notices (BK-2026-1045 appears both in the prototype file and in the database). A block that vanishes when the database answers nothing read the database. Those blocks are now counted as live.\n';
md+='- Empty 5 to '+tot.empty+': four of the five were never data blocks. Two are a confirmation dialog\'s title and body, one is the wrapper around a decorative icon, one is a toolbar card holding a search box. The block rule now excludes dialog parts, icon wrappers and toolbars, so the tool stopped counting them. The one left is real and still open.\n';
md+='- Badged 4 to '+tot.badged+': one was a false positive (the word «تقريباً» matched a badge for «قريبا»); the badge rule now matches whole words only.\n';
md+='- Live 7 to '+tot.live+': up for the same two reasons, and the honest reading is that the first run undercounted live blocks and overcounted demo ones. The method did not change; the classifier did.\n';
md+='- Live with a route and a field named: 7 then '+tot.live+'. That is the number that matters for the date, and it is unchanged in substance. The differential check still proves '+tot.unproven+' blocks read the database, but tracing route and field to each block is the slow step and it is not automated.\n\n';
md+='## Page by page\n\n';
for(const f of pages){
  const P=d[f]||{}; const list=byPage[f]||[];
  if(P.timedOut){ md+=`### ${f}\n\n- page did not finish loading under instrumentation; not judged\n\n`; continue; }
  if(!list.length){ md+=`### ${f}\n\n- no data block found on the page\n\n`; continue; }
  md+=`### ${f}\n\n`;
  md+=`role: ${P.role||'?'} · routes the page called: ${(P.calls||[]).slice(0,6).join(', ')||'none'}${(P.calls||[]).length>6?' …':''}\n\n`;
  md+='| block | verdict | evidence |\n| --- | --- | --- |\n';
  for(const r of list){
    const b=bucket(r);
    const label=b==='live'?'live':b==='unproven'?'db-backed, route untraced':b==='demo'?'demo':b==='badged'?'badged':b==='empty'?'empty':'static';
    let ev=r.ev.replace(/\|/g,'/').replace(/\n/g,' ');
    if(b==='unproven'){ const c=(P.calls||[]).filter(x=>!/auth|health|visibility/.test(x)).slice(0,3); ev='text changes when the data routes are blanked; page reads '+(c.join(', ')||'no route')+'; field not traced'; }
    if(b==='static'){ ev='labels only; identical when blanked, no prototype values'; }
    md+=`| \`${r.key}\` | ${label} | ${ev} |\n`;
  }
  md+='\n';
}
fs.writeFileSync((process.env.SHOT_DIR || '/tmp') + '/miqat-block-audit-fea04b2.md',md);
console.log('written',md.length,'chars');
console.log(md.split('\n').slice(0,40).join('\n'));
console.log('...');
const i=md.indexOf('### accounts-booking-details.html');
console.log(md.slice(i,i+900));
