// WHAT THIS PROVES: on each Super Admin company page, the write control the page
// offers actually changes the database. It presses one control per page and
// compares every table before and after, so a toast that says "recorded" over an
// unchanged row shows up as what it is. It also records the HTTP status of the
// write, so a refusal and a silent success cannot be confused.
// HOW TO RUN: node tools/proof-company-writes.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'companywrites-')),PW='Miqat@Test1234';
const SHOTS=process.env.SHOT_DIR || SCRATCH;
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));

// Every table, hashed. A fresh connection each time: a write made by the server
// is invisible to a connection that has not reopened since.
function snapshot(){
  const db=new DatabaseSync(DB,{readOnly:true});
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const out={};
  for(const t of tables){
    const rows=db.prepare('SELECT * FROM "'+t.name+'"').all();
    out[t.name]={n:rows.length,h:crypto.createHash('sha1').update(JSON.stringify(rows)).digest('hex').slice(0,12)};
  }
  db.close();
  return out;
}
function diff(a,b){
  const changed=[];
  Object.keys(b).forEach(k=>{ if(!a[k]||a[k].h!==b[k].h) changed.push({table:k,before:a[k]?a[k].n:null,after:b[k].n}); });
  return changed;
}

// One write per page. `act` presses it; `expect` is the table the page claims to
// write, checked separately from the diff so a write in the wrong table shows.
const STEPS=[
  {page:'admin-companies-dashboard.html', control:null,
   note:'read-only overview: no control on this page sends a write'},
  {page:'admin-companies-applications.html', control:'[data-app-dec]',
   act:async(p)=>p.evaluate(()=>{const b=document.querySelector('[data-app-dec]');if(!b)return null;const v=b.getAttribute('data-app-dec');b.click();return v;})},
  {page:'admin-companies-portfolio.html', control:'#cmp-open-add-modal -> #cmp-add-form',
   act:async(p)=>{
     await p.evaluate(()=>document.getElementById('cmp-open-add-modal').click());
     await sleep(300);
     return p.evaluate(()=>{
       const set=(id,v)=>{const e=document.getElementById(id);if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));return true;};
       const stamp=String(Date.now()).slice(-6);
       set('add-cmp-ar','شركة إثبات الكتابة '+stamp);
       set('add-cmp-en','Write Proof Co '+stamp);
       set('add-cmp-lic','WP-'+stamp);
       set('add-cmp-city','القاهرة');
       set('add-cmp-phone','010'+stamp+'11');
       set('add-cmp-email','wp'+stamp+'@miqat.test');
       set('add-cmp-pass','Miqat@Test1234');
       const f=document.getElementById('cmp-add-form');
       if(!f) return null;
       f.querySelector('button[type="submit"]').click();
       return 'WP-'+stamp;
     });
   }},
  {page:'admin-companies-programs.html', control:'#prg-open-add -> #prg-add-form',
   act:async(p)=>{
     await p.evaluate(()=>document.getElementById('prg-open-add').click());
     await sleep(300);
     return p.evaluate(()=>{
       const stamp=String(Date.now()).slice(-6);
       const t=document.getElementById('new-prg-title');
       const c=document.getElementById('new-prg-cmp');
       const h=document.getElementById('new-prg-hotel');
       if(!t||!c||!h) return null;
       t.value='برنامج إثبات الكتابة '+stamp; t.dispatchEvent(new Event('input',{bubbles:true}));
       if(c.options.length) c.selectedIndex=0;
       c.dispatchEvent(new Event('change',{bubbles:true}));
       h.value='فندق الإثبات'; h.dispatchEvent(new Event('input',{bubbles:true}));
       const f=document.getElementById('prg-add-form');
       if(!f) return null;
       f.querySelector('button[type="submit"]').click();
       return 'برنامج إثبات الكتابة '+stamp;
     });
   }},
  {page:'admin-companies-contracts.html', control:'[data-approve-agr]',
   note:'the approve control renders only for an agreement the register shows as pending approval, which is a draft row in the database. No code path in the product writes a draft agreement: the seed and the add-company route both write it already active, with a signature date. So the control has nothing to act on.',
   act:async(p)=>p.evaluate(()=>{const b=document.querySelector('[data-approve-agr]');if(!b)return null;const v=b.getAttribute('data-approve-agr');b.click();return v;})},
  {page:'admin-companies-governance.html?tab=risk', control:'#cmp-risk-recompute',
   act:async(p)=>{
     const done=await p.evaluate(()=>{const b=document.querySelector('[data-done-task]');if(!b)return null;const v=b.getAttribute('data-done-task');b.click();return v;});
     if(done) return 'task '+done;
     return p.evaluate(()=>{const b=document.getElementById('cmp-risk-recompute');if(!b)return null;b.click();return 'risk recompute';});
   }},
  {page:'admin-companies-branches-docs.html', control:'#adm-doc-upload-form then [data-doc-approve]',
   note:'the create path first: a file uploaded through the page\'s own form. The upload is a real write, but the row it makes is born review_status=approved with no reviewer and no reviewed_at, so the page\'s "start review" and "approve" controls (both gated on review_status=pending) never appear for a document the product itself created.',
   act:async(p)=>{
     const ap=await p.evaluate(()=>{const b=document.querySelector('[data-doc-approve]');if(!b)return null;const v=b.getAttribute('data-doc-approve');b.click();return 'approve '+v;});
     if(ap) return ap;
     // Nothing to approve yet: upload one through the form the page offers.
     const file=path.join(SCRATCH,'proof-upload.txt');
     fs.writeFileSync(file,'Miqat write proof. This file was uploaded by tools/proof-company-writes.js.\n');
     const input=await p.$('#adm-doc-file');
     if(!input) return null;
     await input.uploadFile(file);
     const chosen=await p.evaluate(()=>{
       const kind=document.getElementById('adm-doc-kind');
       const scope=document.getElementById('adm-doc-scope');
       if(scope&&scope.options.length>1) scope.selectedIndex=1;
       if(kind&&kind.options.length) kind.selectedIndex=kind.options.length-1;
       const s=document.getElementById('adm-doc-submit');
       if(!s) return null;
       s.click();
       return (scope?scope.value:'')+'/'+(kind?kind.value:'');
     });
     await sleep(2500);
     // A freshly uploaded document is waiting for review, so the row offers
     // "start review" first; approve appears once the review is recorded.
     const start=await p.evaluate(()=>{const b=document.querySelector('[data-doc-start]');if(!b)return null;const v=b.getAttribute('data-doc-start');b.click();return v;});
     if(start) await sleep(2000);
     const ap2=await p.evaluate(()=>{const b=document.querySelector('[data-doc-approve]');if(!b)return null;const v=b.getAttribute('data-doc-approve');b.click();return 'approve '+v;});
     return 'upload '+(chosen||'?')+(start?' then review '+start:'')+(ap2?' then '+ap2:' then nothing to approve');
   }}
];

(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const out={port:PORT,steps:[]};
 for(const step of STEPS){
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   const writes=[]; const errs=[];
   p.on('pageerror',e=>errs.push(String(e.message).slice(0,120)));
   p.on('response',async r=>{ const m=r.request().method(); if(m==='POST'||m==='PUT'||m==='PATCH'||m==='DELETE'){ let body=''; try{body=(await r.text()).slice(0,160);}catch(_){} writes.push({method:m,url:r.url().replace(BASE,''),status:r.status(),body}); }});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async (phone,pw)=>{
     const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:pw})});
     const j=await r.json(); const t=j.token||(j.data&&j.data.token);
     if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}
     return r.status;
   }, '01156379995', PW);
   await p.goto(BASE+'/'+step.page,{waitUntil:'domcontentloaded'}); await sleep(2800);
   const before=snapshot();
   let pressed=null;
   if(step.act){ try{ pressed=await step.act(p); }catch(e){ pressed='FAILED: '+e.message.slice(0,120); } }
   await sleep(2200);
   const toast=await p.evaluate(()=>{const t=document.getElementById('adm-toast-banner');return t?t.textContent:null;});
   const after=snapshot();
   await p.screenshot({path:path.join(SHOTS,'write-'+step.page.replace('.html','')+'.png')});
   out.steps.push({page:step.page,control:step.control,note:step.note||null,pressed,toast,
     httpWrites:writes,changedTables:diff(before,after),errs:errs.slice(0,3)});
   await ctx.close();
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
 const silent=out.steps.filter(s=>s.control && s.pressed && s.httpWrites.some(w=>w.status>=200&&w.status<300) && s.changedTables.length===0);
 if(silent.length) process.exit(2);
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,600));process.exit(1);});
