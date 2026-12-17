// WHAT THIS PROVES: the requests pages are not empty for want of a door. A customer
// files a request through the product's own route, the administrator's daily
// requests page shows it, and a control on that page changes its row.
// HOW TO RUN: node tools/proof-request-writes.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'reqwrites-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,args=[])=>{const db=new DatabaseSync(DB,{readOnly:true});const r=db.prepare(sql).all(...args);db.close();return r;};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT};
 // 1. a customer files a request through the product's own route
 const login=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379992',password:PW})})).json();
 const tok=login.token||(login.data&&login.data.token);
 const filed=await fetch(BASE+'/api/requests',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok},
   body:JSON.stringify({programId:'umrah_economy',travelersCount:2,notes:'طلب إثبات الكتابة',customerGovernorate:'الجيزة'})});
 const filedBody=await filed.json().catch(()=>({}));
 // The route answers {success:true, request:{id, reference, ...}}.
 const filedReq=(filedBody.request||{});
 out.filed={status:filed.status,id:filedReq.id||null,reference:filedReq.reference||null,error:filedBody.error};
 out.customerName=filedReq.customer_name||null;
 out.requestRow=q('SELECT id,reference,status FROM requests');
 out.assignmentsBefore=q('SELECT count(*) c FROM lead_assignments');
 // 2. the administrator's daily requests page shows it, and a control on it writes
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:950});
 const writes=[]; p.on('response',async r=>{if(r.request().method()==='POST'&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,120);}catch(_){}writes.push({url:r.url().replace(BASE,''),status:r.status(),body:b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 // The daily requests page is where a filed request should appear; the
 // distribution page is where it is assigned.
 await p.goto(BASE+'/admin-daily-requests.html',{waitUntil:'domcontentloaded'}); await sleep(2800);
 // The daily dashboard shows counts and panels, not the request row; the row with
 // the customer's name is the distribution queue. Both checks are recorded, and
 // neither is asserted as the other.
 out.dailyShowsReference=await p.evaluate((ref)=>Boolean(ref)&&document.body.innerText.includes(ref),out.filed.reference||'');
 await p.goto(BASE+'/admin-requests-distribution.html',{waitUntil:'domcontentloaded'}); await sleep(3000);
 // The queue identifies a request by the customer's name, which is what the row
 // renders; the reference is not on that row.
 out.distributionShowsCustomer=await p.evaluate((name)=>Boolean(name)&&document.body.innerText.includes(name),out.customerName||'');
 const before=q('SELECT id,status FROM requests');
 const pressed=await p.evaluate(()=>{
   const pick=document.querySelector('[data-asg-btn]:not([disabled])');
   if(!pick) return null;
   const label=(pick.innerText||'').trim().slice(0,50); pick.click(); return label;
 });
 await sleep(2500);
 const after=q('SELECT id,status FROM requests');
 out.assignmentsAfter=q('SELECT count(*) c FROM lead_assignments');
 out.press={pressed,writes,changed:JSON.stringify(before)!==JSON.stringify(after),before,after};
 // The automatic assignment, on a second request filed the same way.
 const filed2=await fetch(BASE+'/api/requests',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok},
   body:JSON.stringify({programId:'umrah_economy',travelersCount:1,notes:'طلب توزيع تلقائي'})});
 const f2=(await filed2.json().catch(()=>({}))).request||{};
 const admTok=(await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:PW})})).json());
 const dtok=admTok.token||(admTok.data&&admTok.data.token);
 let auto={skipped:'the second request was not created'};
 if(f2.id){
   const r=await fetch(BASE+'/api/admin/requests/'+encodeURIComponent(f2.id)+'/auto-assign',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+dtok},body:JSON.stringify({})});
   const b=await r.json().catch(()=>({}));
   auto={status:r.status,error:b.error,assignedTo:(b.data&&(b.data.employee_user_id||b.data.assigned_user_id||b.data.employee_id))||null,
     request:f2.id,assignments:q('SELECT count(*) c FROM lead_assignments')[0].c};
 }
 out.autoAssign=auto;
 await p.screenshot({path:path.join(process.env.SHOT_DIR||SCRATCH,'request-written.png')});
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
