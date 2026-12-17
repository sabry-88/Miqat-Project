// WHAT THIS PROVES: the customer-to-accounts seam, pressed through the screens. A
// signed-in customer takes a program through the checkout page to a paid booking,
// and then the accounts desk is asked whether the money it should collect is on a
// screen it can work from.
// HOW TO RUN: node tools/e2e-seam-customer-accounts.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'seam3-')),PW='Miqat@Test1234';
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
 const mk=async(phone,lang)=>{
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage();
   await p.setViewport({width:1400,height:1100});
   const w=[]; p.on('response',async r=>{const m=r.request().method();if(m!=='GET'&&r.url().includes('/api/')&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}w.push({m,u:r.url().replace(BASE,''),s:r.status(),b});}});
   const errs=[]; p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(ph,pw,lg)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:ph,password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang',lg||'ar');}},phone,PW,lang);
   return {p,w,errs};
 };
 // STEP 1: the customer takes a program through checkout
 const cust=await mk('01156379992');
 await cust.p.goto(BASE+'/checkout.html?programId=umrah_economy',{waitUntil:'domcontentloaded'}); await sleep(4000);
 const prep=await cust.p.evaluate(()=>{
   const btn=document.getElementById('btnProceedToCheckout');
   const pay=document.getElementById('submitPaymentBtn');
   return {proceedPresent:Boolean(btn),payPresent:Boolean(pay),
           proceedText:btn?btn.textContent.trim():null,
           travelers:document.getElementById('prepTravelersSelect')?document.getElementById('prepTravelersSelect').value:null,
           method:document.getElementById('prepGatewayMethod')?document.getElementById('prepGatewayMethod').value:null,
           payableNow:document.getElementById('prepSummaryPayableNow')?document.getElementById('prepSummaryPayableNow').textContent.trim():null};
 });
 await cust.p.evaluate(()=>{const b=document.getElementById('btnProceedToCheckout');if(b)b.click();});
 await sleep(2500);
 const execView=await cust.p.evaluate(()=>{
   const v=document.getElementById('checkoutExecutionView');
   const pay=document.getElementById('submitPaymentBtn');
   return {executionVisible:v?getComputedStyle(v).display!=='none':false,payPresent:Boolean(pay),payText:pay?pay.textContent.trim():null,
           scenario:[...document.querySelectorAll('input[name="simScenario"]')].map(i=>({v:i.value,checked:i.checked}))};
 });
 const beforeSubmit=cust.w.length;
 await cust.p.evaluate(()=>{const b=document.getElementById('submitPaymentBtn');if(b)b.click();});
 await sleep(6000);
 out.steps.customerCheckout={prep,execView,writes:cust.w.slice(beforeSubmit),
   urlAfter:cust.p.url().replace(BASE,''),
   screen:await cust.p.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').trim().slice(0,300)),
   bookings:q('SELECT id,reference,status,total_piastres,program_id FROM bookings ORDER BY rowid DESC LIMIT 2'),
   payments:q('SELECT id,reference,amount_piastres,status,method FROM payments ORDER BY rowid DESC LIMIT 3'),
   errors:cust.errs.slice()};
 // STEP 2: can the accounts desk see the money it now has to collect?
 const acc=await mk('01156379993');
 const ACC_PAGES=['accounts-collections.html','accounts-dashboard.html','accounts-bookings.html','accounts-live-collections.html'];
 const seen={};
 const bookingRef=((out.steps.customerCheckout.bookings[0]||{}).reference)||'';
 const payRef=((out.steps.customerCheckout.payments[0]||{}).reference)||'';
 for(const page of ACC_PAGES){
   await acc.p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}).catch(()=>{}); await sleep(2600);
   seen[page]=await acc.p.evaluate((bref,pref)=>{
     const t=document.body.innerText;
     return {exists:true,showsBooking:Boolean(bref)&&t.includes(bref),showsPayment:Boolean(pref)&&t.includes(pref),
             textLength:t.replace(/\s+/g,' ').trim().length};
   },bookingRef,payRef).catch(e=>({error:String(e.message).slice(0,120)}));
 }
 out.steps.accountsSees={bookingRef,payRef,screens:seen,errors:acc.errs.slice()};
 out.screenshot='/downloads/e2e-accounts-sees.png';
 await acc.p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
