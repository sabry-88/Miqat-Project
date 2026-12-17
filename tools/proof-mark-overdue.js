// WHAT THIS PROVES: the ledger's «تشغيل خطوة التأخير» control moves a past-due
// instalment to overdue, on a payment the product itself created.
// The instalment is real: a customer booking paid through the gateway routes.
// Only its due date is moved into the past, which is a clock, not a fake row.
// HOW TO RUN: node tools/proof-mark-overdue.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'overdue-')),PW='Miqat@Test1234';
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
 // 1. a booking and a deposit payment through the product's own routes
 const login=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379992',password:PW})})).json();
 const tok=login.token||(login.data&&login.data.token);
 const H={'content-type':'application/json',authorization:'Bearer '+tok};
 const bk=await (await fetch(BASE+'/api/client/bookings',{method:'POST',headers:H,body:JSON.stringify({programId:'umrah_economy',travelersCount:1,paymentOption:'deposit_30'})})).json();
 const bkg=(bk.data||bk);
 const pay=await (await fetch(BASE+'/api/client/bookings/'+bkg.id+'/pay',{method:'POST',headers:H,body:JSON.stringify({})})).json();
 const ref=((pay.data||pay).payment||{}).reference;
 if(ref) await fetch(BASE+'/api/payments/'+ref+'/process',{method:'POST',headers:H,body:JSON.stringify({scenario:'success'})});
 const schedules=q('SELECT id,status,due_date FROM payment_schedule ORDER BY due_date');
 // 2. move one unpaid instalment into the past, so the overdue step has work to do
 const target=schedules.find(s=>s.status!=='paid');
 if(!target){console.log('FAIL no instalment to age');srv.kill('SIGKILL');process.exit(1);}
 const dbw=new DatabaseSync(DB);
 dbw.prepare("UPDATE payment_schedule SET due_date = date('now','-5 day') WHERE id = ?").run(target.id);
 dbw.close();
 const before=q('SELECT id,status FROM payment_schedule WHERE id = ?',[target.id])[0];
 // 3. the administrator presses the control on the ledger page
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:950});
 const writes=[]; p.on('response',async r=>{if(r.request().method()==='POST'&&!r.url().includes('/api/auth/')){let b='';try{b=(await r.text()).slice(0,140);}catch(_){}writes.push({url:r.url().replace(BASE,''),status:r.status(),body:b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 await p.goto(BASE+'/admin-payments-ledger.html',{waitUntil:'domcontentloaded'}); await sleep(2600);
 const pressed=await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/خطوة التأخير/.test(x.innerText||''));if(!b)return null;b.click();return (b.innerText||'').trim().slice(0,50);});
 await sleep(2500);
 const toast=await p.evaluate(()=>{const t=document.getElementById('adm-toast-banner');return t?t.textContent:null;});
 const after=q('SELECT id,status FROM payment_schedule WHERE id = ?',[target.id])[0];
 console.log(JSON.stringify({port:PORT,payment:ref,instalment:target.id,pressed,toast,before,after,writes},null,1));
 await browser.close(); srv.kill('SIGKILL');
 if(!after||after.status==='pending') process.exit(2);
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
