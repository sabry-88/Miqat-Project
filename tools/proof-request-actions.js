// WHAT THIS PROVES: the two row actions the requests desk actually has - log a
// call and log a WhatsApp message on a request's profile page - write to the
// database, and a first contact moves the request to contacted. Also presses the
// shift-window save on the operations panel.
// HOW TO RUN: node tools/proof-request-actions.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'reqactions-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,args=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...args);}catch(e){r=[{error:e.message}];}db.close();return r;};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT};
 const login=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379992',password:PW})})).json();
 const tok=login.token||(login.data&&login.data.token);
 const filed=await fetch(BASE+'/api/requests',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok},
   body:JSON.stringify({programId:'umrah_economy',travelersCount:2,notes:'طلب إثبات إجراءات الملف',customerGovernorate:'الجيزة'})});
 const fb=await filed.json().catch(()=>({}));
 const req=fb.request||{};
 out.filed={status:filed.status,id:req.id||null,reference:req.reference||null};
 out.customerName=req.customer_name||null;
 const actTables=q("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%activit%' OR name LIKE '%sla%' OR name LIKE '%shift%')").map(r=>r.name);
 out.tables=actTables;
 const countRows=(t)=>{const r=q('SELECT count(*) c FROM "'+t+'"');return (r[0]&&r[0].c)||0;};
 out.before={}; actTables.forEach(t=>out.before[t]=countRows(t));
 out.beforeRequest=q('SELECT id,status FROM requests WHERE id=?',[out.filed.id]);
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:950});
 const writes=[]; p.on('response',async r=>{const m=r.request().method();if((m==='POST'||m==='PATCH'||m==='PUT')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,160);}catch(_){}writes.push({method:m,url:r.url().replace(BASE,''),status:r.status(),body:b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 // The leads list: follow the product's own Profile link on the row that carries
 // the filed request's customer name.
 await p.goto(BASE+'/admin-daily-requests.html?view=leads',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const href=await p.evaluate((name)=>{
   const rows=[...document.querySelectorAll('tr, .adm-lead-card, [class*="card"]')];
   for(const row of rows){
     if(name && !row.innerText.includes(name)) continue;
     const a=row.querySelector('a[href*="admin-requests-profile.html"]');
     if(a) return a.getAttribute('href');
   }
   const any=document.querySelector('a[href*="admin-requests-profile.html"]');
   return any?any.getAttribute('href'):null;
 },out.customerName||'');
 out.profileHref=href;
 if(href){
   await p.goto(BASE+'/'+href.replace(/^\//,''),{waitUntil:'domcontentloaded'}); await sleep(3000);
   out.profileShowsCustomer=await p.evaluate((n)=>Boolean(n)&&document.body.innerText.includes(n),out.customerName||'');
   out.buttons=await p.evaluate(()=>[...document.querySelectorAll('#prof-log-call,#prof-log-wa')].map(b=>({id:b.id,text:b.textContent.trim()})));
   const press=async(sel)=>{const before=writes.length;const r=await p.evaluate((s)=>{const b=document.querySelector(s);if(!b)return false;b.click();return true;},sel);await sleep(2200);return {clicked:r,writes:writes.slice(before)};};
   out.logCall=await press('#prof-log-call');
   out.afterCall={request:q('SELECT id,status FROM requests WHERE id=?',[out.filed.id])};
   out.logWa=await press('#prof-log-wa');
   out.afterWa={request:q('SELECT id,status FROM requests WHERE id=?',[out.filed.id])};
   out.after={}; actTables.forEach(t=>out.after[t]=countRows(t));
   // The shift-window save. The operations panel renders on the distribution page,
   // not the daily dashboard, which is where the capability-gated controls live.
   await p.goto(BASE+'/admin-requests-distribution.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
   const hadPanel=await p.evaluate(()=>Boolean(document.querySelector('#adm-shift-window-save')));
   out.shiftPanelPresent=hadPanel;
   if(hadPanel){
     await p.evaluate(()=>{const f=document.querySelector('#adm-shift-window-from'),t=document.querySelector('#adm-shift-window-to');if(f)f.value='09:30';if(t)t.value='13:30';});
     const before=writes.length;
     await p.evaluate(()=>{const b=document.querySelector('#adm-shift-window-save');if(b)b.click();});
     await sleep(2500);
     out.shiftSave=writes.slice(before);
     out.shiftRuleRows=q("SELECT * FROM staff_shift_windows");
     out.capabilityControls=await p.evaluate(()=>[...document.querySelectorAll('[data-capability]')].map(e=>e.getAttribute('data-capability')));
     // The assignment rule: flip the automatic-distribution switch and set a
     // capacity, submit the panel's own form, then read the rule back from its GET.
     out.assignPanel=await p.evaluate(()=>Boolean(document.querySelector('#adm-assign-form')));
     if(out.assignPanel){
       await p.evaluate(()=>{const a=document.querySelector('#adm-assign-auto');if(a)a.checked=!a.checked;const c=document.querySelector('#adm-assign-cap');if(c)c.value='7';});
       const b2=writes.length;
       await p.evaluate(()=>{const s=document.querySelector('#adm-assign-save');if(s)s.click();});
       await sleep(2200);
       out.assignSave=writes.slice(b2);
       out.assignReadBack=await p.evaluate(async()=>{const r=await fetch('/api/admin/requests/assignment-rule',{credentials:'include'});return (await r.json());});
     }
     // The SLA targets panel: change both targets, submit, read them back.
     out.slaPanel=await p.evaluate(()=>Boolean(document.querySelector('#adm-sla-form')));
     if(out.slaPanel){
       await p.evaluate(()=>{const f=document.querySelector('#adm-sla-form input[name=first]');const r=document.querySelector('#adm-sla-form input[name=reassign]');if(f)f.value='90';if(r)r.value='30';});
       const b3=writes.length;
       await p.evaluate(()=>{const f=document.querySelector('#adm-sla-form');if(f)f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));});
       await sleep(2200);
       out.slaSave=writes.slice(b3);
       out.slaReadBack=await p.evaluate(async()=>{const r=await fetch('/api/admin/sla/settings',{credentials:'include'});return (await r.json());});
     }
   }
   // The reports and compare pages: they are read-only views, so what matters is
   // that they render with the requests this run created and say plainly when a
   // panel has nothing to measure yet, instead of drawing a zero.
   const pageErrors=[]; p.on('pageerror',e=>pageErrors.push(String(e&&e.message||e).slice(0,120)));
   out.readOnlyPages={};
   for(const page of ['admin-requests-reports.html','admin-requests-compare.html']){
     await p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(3000);
     out.readOnlyPages[page]=await p.evaluate(()=>({
       textLength:document.body.innerText.trim().length,
       emptyState:/لا توجد|لا يوجد|لا بيانات|فارغ|No data|Nothing|no requests/i.test(document.body.innerText),
       head:document.body.innerText.replace(/\s+/g,' ').trim().slice(0,220)
     }));
   }
   out.pageErrors=pageErrors;
 }
 out.screenshot='/downloads/req-actions.png';
 await p.screenshot({path:out.screenshot,fullPage:false}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
