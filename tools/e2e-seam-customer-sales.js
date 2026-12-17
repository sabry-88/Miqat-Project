// WHAT THIS PROVES: the seam between the customer portal and the sales desk, pressed
// through the screens. A customer files a request on the programs page, the
// administrator assigns it from the distribution page, and then the sales desk is
// asked, screen by screen, whether it can see the work it was just given.
// HOW TO RUN: node tools/e2e-seam-customer-sales.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'seam2-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
const SALES_PAGES=['sales-dashboard.html','sales-customers.html','sales-followups.html','sales-call-log.html',
  'sales-activity.html','sales-notifications.html','sales-employee-requests.html','sales-lead-request.html'];
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const mk=async(phone,lang)=>{
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage();
   await p.setViewport({width:1400,height:1000});
   p.on('pageerror',()=>{});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(ph,pw,lg)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:ph,password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang',lg||'ar');}},phone,PW,lang);
   return p;
 };
 const writes=(p)=>{const w=[];p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,160);}catch(_){}w.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});return w;};

 // STEP 1: the customer files a request from the programs page
 const cust=await mk('01156379992'); const cw=writes(cust);
 await cust.goto(BASE+'/programs.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const opened=await cust.evaluate(()=>{
   const b=document.querySelector('[data-action="request-details"]');
   if(!b) return {found:false,cards:document.querySelectorAll('.program-card,[class*="card"]').length};
   const info={found:true,program:b.getAttribute('data-program-id'),title:b.getAttribute('data-program-title')};
   b.click(); return info;
 });
 await sleep(1200);
 const filled=await cust.evaluate(()=>{
   const set=(id,v)=>{const e=document.getElementById(id);if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;};
   const name=set('reqCustomerName','أحمد محمود الشريف');
   const phone=set('reqCustomerPhone','01156379992');
   const email=set('reqCustomerEmail','ahmed.customer@miqat.test');
   const gov=document.getElementById('reqCustomerGovernorate');
   let govSet=false;
   if(gov){const o=[...gov.options].find(x=>x.value);if(o){gov.value=o.value;gov.dispatchEvent(new Event('change',{bubbles:true}));govSet=gov.value;}}
   const notes=document.querySelector('#requestFormView textarea');
   if(notes){notes.value='استفسار رحلة عمرة لعائلتين.';notes.dispatchEvent(new Event('input',{bubbles:true}));}
   const btn=document.getElementById('requestSubmitBtn');
   if(btn) btn.click();
   return {name,phone,email,gov:govSet,submitted:Boolean(btn)};
 });
 await sleep(3500);
 out.steps.customerFiles={opened,filled,writes:cw.slice(),
   confirmation:await cust.evaluate(()=>{const e=document.getElementById('successRequestId');return e?e.textContent.trim():null;}),
   row:q('SELECT id,reference,status,program_id FROM requests ORDER BY rowid DESC LIMIT 1')};
 const reqRow=(out.steps.customerFiles.row[0]||{});
 const REF=reqRow.reference, RID=reqRow.id;
 out.request={id:RID,reference:REF};

 // STEP 2: the administrator assigns it from the distribution page
 const admin=await mk('01156379995'); const aw=writes(admin);
 await admin.goto(BASE+'/admin-requests-distribution.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const assigned=await admin.evaluate((ref)=>{
   const rows=[...document.querySelectorAll('tr,div')];
   const row=rows.find(r=>r.innerText&&ref&&r.innerText.includes(ref));
   const scope=row||document;
   const b=scope.querySelector('[data-asg-btn]:not([disabled])');
   if(!b) return {found:false};
   const info={found:true,request:b.getAttribute('data-asg-req'),lead:b.getAttribute('data-asg-btn')};
   b.click(); return info;
 },REF);
 await sleep(3000);
 out.steps.adminAssigns={assigned,writes:aw.slice(),
   assignments:q('SELECT request_id,employee_user_id,assigned_at FROM lead_assignments'),
   requestAfter:q('SELECT id,status FROM requests WHERE id=?',[RID])};

 // STEP 3: can the sales desk see it? every sales screen, and the call log's own
 // request dropdown for the employee the work was assigned to.
 const sales=await mk('01156379994');
 const seen={};
 for(const page of SALES_PAGES){
   await sales.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(2600);
   seen[page]=await sales.evaluate((ref,name)=>{
     const t=document.body.innerText;
     return {showsReference:Boolean(ref)&&t.includes(ref),showsCustomerName:t.includes(name),
             textLength:t.replace(/\s+/g,' ').trim().length};
   },REF,'أحمد محمود الشريف');
 }
 out.steps.salesSees={screens:seen};
 // the call log's request picker, which is the one place a request could surface per customer
 await sales.goto(BASE+'/sales-call-log.html',{waitUntil:'domcontentloaded'}); await sleep(2800);
 out.steps.salesSees.callLogRequestPicker=await sales.evaluate(async()=>{
   const sel=document.getElementById('call-customer');
   if(!sel||!sel.options.length) return {noCustomers:true};
   const out=[];
   for(const o of [...sel.options].slice(0,3)){
     sel.value=o.value; sel.dispatchEvent(new Event('change',{bubbles:true}));
     await new Promise(r=>setTimeout(r,900));
     const req=document.getElementById('call-request');
     const note=document.getElementById('call-request-note');
     out.push({customer:o.value,options:req?[...req.options].map(x=>x.textContent.trim()):null,
               note:note&&!note.hidden?note.textContent.trim():null});
   }
   return out;
 });
 // what the portal API itself returns, for the same employee, so the difference between
 // "the data is there" and "a screen draws it" is explicit
 out.steps.salesSees.portalApi=await sales.evaluate(async()=>{
   const g=async(u)=>{const r=await fetch(u,{credentials:'include'});return {status:r.status,body:(await r.json())};};
   const reqs=await g('/api/sales/portal/requests');
   return {requestsStatus:reqs.status,count:reqs.body&&reqs.body.count,
           first:reqs.body&&reqs.body.data&&reqs.body.data[0]?{id:reqs.body.data[0].id,reference:reqs.body.data[0].reference,status:reqs.body.data[0].status}:null};
 });
 out.screenshot='/downloads/e2e-sales-sees.png';
 await sales.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
