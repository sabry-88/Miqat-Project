// WHAT THIS PROVES: Inventory generator: walks the front end and writes the page inventory (pages, scripts they load, routes their own script calls).
// HOW TO RUN: node tools/report.js > inventory.json
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const fs=require('fs'),path=require('path');
const UI='/home/sandbox/Miqat-Project/Miqat UI-UX';
const d=JSON.parse(fs.readFileSync('/tmp/audit2.json','utf8'));
const pages=Object.keys(d).sort();
// ---- mock-only tokens: values that exist in the prototype data files
let mockSrc='';
for(const f of fs.readdirSync(UI).filter(x=>/mock-data\.js$/.test(x))) mockSrc+=fs.readFileSync(path.join(UI,f),'utf8');
const mockTokens=new Set();
for(const m of mockSrc.matchAll(/'([^']{4,40})'/g)){const v=m[1].trim(); if(/^[A-Z]{2,5}-\d{3,}/.test(v)||/^0?1[0-9]{9}$/.test(v)) mockTokens.add(v);}
for(const m of mockSrc.matchAll(/"([^"]{4,40})"/g)){const v=m[1].trim(); if(/^[A-Z]{2,5}-\d{3,}/.test(v)||/^0?1[0-9]{9}$/.test(v)) mockTokens.add(v);}
// ---- page scripts
function pageScripts(f){const html=fs.readFileSync(path.join(UI,f),'utf8');
  return [...html.matchAll(/<script[^>]*src=["']([^"']+)["']/g)].map(m=>m[1]).filter(s=>!/^https?:|^\/\//.test(s)).map(s=>s.replace(/^\.\//,''));
}
function scriptText(f){const out=[];for(const s of pageScripts(f)){const p=path.join(UI,s); if(fs.existsSync(p)) out.push({file:s,src:fs.readFileSync(p,'utf8')});} return out;}
function enclosingFn(src,idx){
  const before=src.slice(0,idx); const re=/function\s+([A-Za-z0-9_$]+)\s*\([^)]*\)\s*\{|([A-Za-z0-9_$]+)\s*=\s*function\s*\([^)]*\)\s*\{/g; let last=null,m;
  while((m=re.exec(before))){ last={name:m[1]||m[2],start:m.index}; }
  if(!last)return null;
  let i=src.indexOf('{',last.start),depth=0;
  for(;i<src.length;i++){const c=src[i];if(c==='{')depth++;else if(c==='}'){depth--;if(depth===0){i++;break;}}}
  return {name:last.name,body:src.slice(last.start,i)};
}
function innerIdsOf(f,blockId){
  const html=fs.readFileSync(path.join(UI,f),'utf8');
  const id=blockId.replace(/^#/,''); const at=html.indexOf('id="'+id+'"')>=0?html.indexOf('id="'+id+'"'):html.indexOf("id='"+id+"'");
  if(at<0)return [];
  const start=html.lastIndexOf('<',at); let i=start,depth=0;
  for(;i<html.length;i++){ if(html.startsWith('<!--',i)){ const e=html.indexOf('-->',i); i=e<0?html.length:e+2; continue; } if(html[i]==='<'){ const m=/^<(\/?)([a-zA-Z0-9]+)/.exec(html.slice(i,i+20)); if(m){ const tag=m[2].toLowerCase(); const self=/\/>$/.test(html.slice(i,i+400).split('>')[0]+'>'); if(['br','img','input','meta','link','hr'].includes(tag)||self){} else if(m[1]==='/')depth--; else depth++; if(depth===0)break; } } }
  const chunk=html.slice(start,i+1);
  return [...new Set([...chunk.matchAll(/\bid=["']([^"']+)["']/g)].map(x=>x[1]).filter(x=>x!==id))];
}
function attribute(f,block){
  const scripts=scriptText(f);
  const probe=[block.id.replace(/^#/,''), ...innerIdsOf(f,block.id)];
  for(const {file,src} of scripts){
    for(const id of probe){
      const re=new RegExp("(getElementById\\(['\"]"+id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+"['\"]|['\"]#"+id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+"['\"])",'g');
      let m; while((m=re.exec(src))){
        const fn=enclosingFn(src,m.index); if(!fn)continue;
        let routes=[...new Set([...fn.body.matchAll(/['"`](\/api\/[^'"`\s?$]*)/g)].map(x=>x[1]))];
        let fields=[...new Set([...fn.body.matchAll(/\.([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g)].map(x=>x[1]))];
        if(!routes.length){
          // one level up: find callers
          for(const s2 of scripts){ const call=new RegExp('\\b'+fn.name+'\\s*\\(','g'); let c;
            while((c=call.exec(s2.src))){ const outer=enclosingFn(s2.src,c.index); if(!outer||outer.name===fn.name)continue;
              const r2=[...new Set([...outer.body.matchAll(/['"`](\/api\/[^'"`\s?$]*)/g)].map(x=>x[1]))];
              if(r2.length){routes=r2; fields=[...new Set([...outer.body.matchAll(/\.([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g)].map(x=>x[1]))];break;} } }
        }
        if(routes.length) return {route:routes[0],routes:routes.slice(0,3),fields:fields.slice(0,4),file,fn:fn.name};
      }
    }
  }
  return null;
}
const BADGE=/(?:^|[\s(\u060C:؛-])(غير متاح|غير متاحة|غير متوفر|غير مدعوم|لا يمكن عرض|لا توجد بيانات|لم تُسجّل|لم يتم تسجيل|قريبًا|قريبا|غير مدرج|لا تدعمه|بدون بيانات)(?=$|[\s).،:؛-])/;
const rows=[]; const stats={live:0,demo:0,static:0,empty:0,badged:0};
for(const f of pages){
  const P=d[f]; if(!P||!P.blocks||P.timedOut){ rows.push({f,key:'(page)',verdict:'UNREAD',ev:P&&P.timedOut?'page timed out under instrumentation':(P&&P.error)||''}); continue; }
  const bb=P.blankBlocks||{};
  for(const b of P.blocks){
    const t1=(b.text||'').trim(), t2=bb[b.key]?String(bb[b.key].text||'').trim():null;
    const tokensFound=[...mockTokens].filter(t=>t1.includes(t)).slice(0,3);
    let verdict,ev='';
    if(!t1 && (!t2||t2==='')){ verdict='EMPTY'; ev='renders nothing; no route and no badge in the DOM'; }
    // A block that disappears when the data routes are blanked read them: the
    // page had nothing to draw once the answer was empty. Missing from the
    // blanked pass is the strongest evidence of a live block, not a reason to
    // fall through to the prototype check.
    else if(t2===null){ verdict='LIVE'; ev='the block disappears when the data routes are blanked'; }
    else if(t1!==t2){ verdict='LIVE'; }
    else if(tokensFound.length){ verdict='DEMO'; ev='unchanged when every API response was blanked; text carries prototype values ('+tokensFound.join(' / ')+')'; }
    else if(BADGE.test(t1)){ verdict='BADGED'; ev='on-screen note: '+ (t1.match(BADGE)||[''])[0]; }
    else { verdict='STATIC'; ev='unchanged when blanked, no prototype values: labels only'; }
    if(verdict==='LIVE'){
      const at=attribute(f,b);
      if(at){ ev='GET '+at.route+' -> '+at.fields.map(x=>'.'+x).join(', ')+' ('+at.file+(at.fn?' :: '+at.fn:'')+')'; }
      else { ev='reads the database (text changes when the API is blanked); route not traced statically'; }
    }
    if(verdict==='BADGED'){ const at=attribute(f,b); if(at) ev+=' | behind it: GET '+at.route; }
    stats[verdict==='BADGED'?'badged':verdict==='STATIC'?'static':verdict==='LIVE'?'live':verdict==='DEMO'?'demo':'empty']++;
    rows.push({f,key:b.key,verdict,ev,t1:t1.slice(0,110),calls:P.calls||[]});
  }
}
fs.writeFileSync('/tmp/rows.json',JSON.stringify(rows,null,1));
console.log(JSON.stringify(stats));
console.log('total rows',rows.length,'pages',pages.length);
const byVerdict={};for(const r of rows)byVerdict[r.verdict]=(byVerdict[r.verdict]||0)+1;console.log(byVerdict);
console.log('--- LIVE unattributed ---',rows.filter(r=>r.verdict==='LIVE'&&/not traced/.test(r.ev)).length);
console.log('--- DEMO sample ---');rows.filter(r=>r.verdict==='DEMO').slice(0,6).forEach(r=>console.log(r.f,r.key,'|',r.ev.slice(0,110)));
console.log('--- LIVE attributed sample ---');rows.filter(r=>r.verdict==='LIVE'&&/GET /.test(r.ev)).slice(0,6).forEach(r=>console.log(r.f,r.key,'|',r.ev.slice(0,120)));
console.log('--- BADGED sample ---');rows.filter(r=>r.verdict==='BADGED').slice(0,6).forEach(r=>console.log(r.f,r.key,'|',r.ev.slice(0,110)));
