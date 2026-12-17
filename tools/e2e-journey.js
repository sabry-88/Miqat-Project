// WHAT THIS PROVES: the whole product as one journey, pressed through the screens in
// one continuous run. A customer enquires, the administrator assigns the work, the
// sales desk is asked whether it can see and open it, the customer buys a program and
// pays, the accounts desk is asked whether it has the money to collect, the
// administrator sends the contract, and the customer signs it. Each step is read back
// from the database, and every seam is recorded as it actually behaves.
// HOW TO RUN: node tools/e2e-journey.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'journey-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,steps:{}};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const mk=async(phone)=>{
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage();
   await p.setViewport({width:1400,height:1100});
   const w=[],errs=[];
   p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}w.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
   p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(ph,pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:ph,password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},phone,PW);
   return {p,w,errs};
 };
 const cust=await mk('01156379992'), admin=await mk('01156379995'), sales=await mk('01156379994'), acc=await mk('01156379993');

 // 1. the customer enquires from the programs page
 await cust.p.goto(BASE+'/programs.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 await cust.p.evaluate(()=>{const b=document.querySelector('[data-action="request-details"]');if(b)b.click();});
 await sleep(1200);
 await cust.p.evaluate(()=>{
   const set=(id,v)=>{const e=document.getElementById(id);if(!e)return;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
   set('reqCustomerName','أحمد محمود الشريف'); set('reqCustomerPhone','01156379992'); set('reqCustomerEmail','ahmed.customer@miqat.test');
   const gov=document.getElementById('reqCustomerGovernorate'); if(gov){const o=[...gov.options].find(x=>x.value);if(o){gov.value=o.value;gov.dispatchEvent(new Event('change',{bubbles:true}));}}
   const n=document.querySelector('#requestFormView textarea'); if(n){n.value='استفسار عمرة لعائلتين.';n.dispatchEvent(new Event('input',{bubbles:true}));}
   const b=document.getElementById('requestSubmitBtn'); if(b)b.click();
 });
 await sleep(3500);
 const req=(q('SELECT id,reference,status FROM requests ORDER BY rowid DESC LIMIT 1')[0]||{});
 out.steps[1]={name:'customer enquires',writes:cust.w.slice(),request:req,
   onScreen:await cust.p.evaluate(()=>{const e=document.getElementById('successRequestId');return e?e.textContent.trim():null;})};

 // 2. the administrator assigns it from the distribution page
 await admin.p.goto(BASE+'/admin-requests-distribution.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const wBefore=admin.w.length;
 await admin.p.evaluate((ref)=>{
   const rows=[...document.querySelectorAll('tr,div')];
   const row=rows.find(r=>r.innerText&&ref&&r.innerText.includes(ref));
   const b=(row||document).querySelector('[data-asg-btn]:not([disabled])');
   if(b)b.click();
 },req.reference);
 await sleep(3000);
 out.steps[2]={name:'administrator assigns',writes:admin.w.slice(wBefore),
   assignments:q('SELECT request_id,employee_user_id FROM lead_assignments')};

 // 3. the sales desk: can it see the work, and can it open it?
 await sales.p.goto(BASE+'/sales-dashboard.html',{waitUntil:'domcontentloaded'}); await sleep(3000);
 const dashHit=await sales.p.evaluate((ref)=>{
   const hits=[];
   document.querySelectorAll('*').forEach(el=>{if(el.children.length)return;const t=(el.textContent||'').trim();
     if(t.includes(ref)){const a=el.closest('a'),b=el.closest('button');hits.push({text:t.slice(0,90),link:a?a.getAttribute('href'):null,button:b?b.textContent.trim().slice(0,30):null});}});
   return hits.slice(0,3);
 },req.reference);
 await sales.p.goto(BASE+'/sales-notifications.html',{waitUntil:'domcontentloaded'}); await sleep(2600);
 const notifHit=await sales.p.evaluate((ref)=>{
   const hits=[];
   document.querySelectorAll('*').forEach(el=>{if(el.children.length)return;const t=(el.textContent||'').trim();
     if(t.includes(ref)){const a=el.closest('a'),b=el.closest('button');hits.push({text:t.slice(0,90),link:a?a.getAttribute('href'):null,button:b?b.textContent.trim().slice(0,30):null});}});
   return hits.slice(0,3);
 },req.reference);
 await sales.p.goto(BASE+'/sales-call-log.html',{waitUntil:'domcontentloaded'}); await sleep(2800);
 const picker=await sales.p.evaluate(async()=>{
   const sel=document.getElementById('call-customer'); if(!sel||!sel.options.length) return {noCustomers:true};
   const r=[]; for(const o of [...sel.options].slice(0,2)){
     sel.value=o.value; sel.dispatchEvent(new Event('change',{bubbles:true}));
     await new Promise(x=>setTimeout(x,900));
     const req=document.getElementById('call-request'), note=document.getElementById('call-request-note');
     r.push({customer:o.value,options:req?[...req.options].map(x=>x.textContent.trim()):null,note:note&&!note.hidden?note.textContent.trim():null});
   } return r;
 });
 out.steps[3]={name:'sales desk sees it',dashboard:dashHit,notifications:notifHit,callLogPicker:picker};

 // 4. the customer buys and pays through the checkout page
 await cust.p.goto(BASE+'/checkout.html?programId=umrah_economy',{waitUntil:'domcontentloaded'}); await sleep(4000);
 await cust.p.evaluate(()=>{const b=document.getElementById('btnProceedToCheckout');if(b)b.click();});
 await sleep(2500);
 const beforePay=cust.w.length;
 await cust.p.evaluate(()=>{const b=document.getElementById('submitPaymentBtn');if(b)b.click();});
 await sleep(6000);
 const booking=(q('SELECT id,reference,status FROM bookings ORDER BY rowid DESC LIMIT 1')[0]||{});
 const payment=(q('SELECT reference,amount_piastres,status,method FROM payments ORDER BY rowid DESC LIMIT 1')[0]||{});
 const contract=(q('SELECT id,contract_number,status FROM contracts ORDER BY rowid DESC LIMIT 1')[0]||{});
 out.steps[4]={name:'customer books and pays',writes:cust.w.slice(beforePay),url:cust.p.url().replace(BASE,''),
   booking,payment,contract};

 // 5. the accounts desk: does it have the money to collect on a screen?
 const ACC=['accounts-collections.html','accounts-dashboard.html'];
 const accSeen={};
 for(const page of ACC){
   await acc.p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(2800);
   accSeen[page]=await acc.p.evaluate((ref)=>{
     const t=document.body.innerText;
     return {showsPayment:Boolean(ref)&&t.includes(ref),textLength:t.replace(/\s+/g,' ').trim().length};
   },payment.reference||'');
 }
 out.steps[5]={name:'accounts desk sees the money',screens:accSeen};

 // 6. the administrator sends the contract
 await admin.p.goto(BASE+'/admin-profits-contracts.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const cBefore=admin.w.length;
 const sendPress=await admin.p.evaluate((cid)=>{
   const b=document.querySelector('[data-ctr-send="'+cid+'"]')||document.querySelector('[data-ctr-send]');
   if(!b) return {found:false,buttons:document.querySelectorAll('[data-ctr-send]').length};
   b.click(); return {found:true,contract:b.getAttribute('data-ctr-send')};
 },contract.id||'');
 await sleep(3000);
 out.steps[6]={name:'administrator sends the contract',pressed:sendPress,writes:admin.w.slice(cBefore),
   contract:q('SELECT id,contract_number,status FROM contracts ORDER BY rowid DESC LIMIT 1')};

 // 7. the customer signs it
 await cust.p.goto(BASE+'/my-account.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const sBefore=cust.w.length;
 // The signature needs the typed name and the terms box, and the page refuses
// without them, so the refusal is recorded first and then the real press is made.
 const signPress=await cust.p.evaluate(()=>{
   const b=document.querySelector('[data-contract-sign]');
   if(!b) return {found:false,blocks:document.querySelectorAll('[data-contract-slot]').length,text:document.body.innerText.replace(/\s+/g,' ').trim().slice(0,200)};
   const id=b.getAttribute('data-contract-sign');
   b.click();
   const guard=document.querySelector('#clientPortalError, .client-error, [id*="rror"]');
   const guardText=guard&&guard.offsetParent!==null?guard.textContent.trim():null;
   const name=document.querySelector('[data-contract-name="'+id+'"]');
   const terms=document.querySelector('[data-contract-terms="'+id+'"]');
   if(name){name.value='أحمد محمود الشريف';name.dispatchEvent(new Event('input',{bubbles:true}));}
   if(terms){terms.checked=true;terms.dispatchEvent(new Event('change',{bubbles:true}));}
   b.click();
   return {found:true,contract:id,refusedWithoutNameAndTerms:guardText,typedName:Boolean(name),termsChecked:Boolean(terms)};
 });
 await sleep(3500);
 out.steps[7]={name:'customer signs',pressed:signPress,writes:cust.w.slice(sBefore),
   contract:q('SELECT id,contract_number,status,signed_at,signature_method FROM contracts ORDER BY rowid DESC LIMIT 1')};
 out.errors={customer:cust.errs.slice(),admin:admin.errs.slice(),sales:sales.errs.slice(),accounts:acc.errs.slice()};
 out.screenshot='/downloads/e2e-journey-end.png';
 await cust.p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
