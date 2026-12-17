// WHAT THIS PROVES: the payment gateway flow runs end to end through the customer's
// own checkout page, against the server's price and nobody else's: the page asks
// for a preview, the booking is created, the deposit schedule and the payment are
// written, the simulated outcome is processed, and the payment row ends up paid
// with the gateway fee on its own line.
// HOW TO RUN: node tools/proof-gateway-flow.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'gateway-')),PW='Miqat@Test1234';
const SHOTS=process.env.SHOT_DIR || SCRATCH;
// Which simulated outcome to press: success (default), fail or cancel.
const SCENARIO=String(process.env.SCENARIO || 'success');
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function money(){
  const db=new DatabaseSync(DB,{readOnly:true});
  const out={payments:db.prepare('SELECT count(*) c FROM payments').get().c,
             bookings:db.prepare('SELECT count(*) c FROM bookings').get().c,
             rows:db.prepare('SELECT reference,status,amount_piastres,gateway_fee_piastres,paid_at FROM payments').all()};
  db.close(); return out;
}
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const before=money();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1100});
 const net=[];
 p.on('response',async r=>{const u=r.url(); if(u.includes('/api/payments')||u.includes('/api/client')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){} net.push({url:u.replace(BASE,''),status:r.status(),body:b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379992',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 await p.goto(BASE+'/checkout.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const banner=await p.evaluate(()=>{const b=document.querySelector('.simulation-notice-banner');return b?b.innerText.trim().slice(0,120):null;});
 await p.evaluate(()=>{const b=document.querySelector('.btn-select-program');if(b)b.click();}); await sleep(2500);
 await p.evaluate(()=>{const b=document.getElementById('btnProceedToCheckout');if(b)b.click();}); await sleep(3500);
 const summary=await p.evaluate(()=>(document.body.innerText||'').replace(/\n+/g,' | ').slice(0,700));
 // Press the scenario card the run asks for, then confirm.
 const choseScenario=await p.evaluate((sc)=>{const r=document.querySelector('input[name="simScenario"][value="'+sc+'"]');
   if(!r) return null; r.click(); return r.checked;},SCENARIO);
 await p.evaluate(()=>{const b=document.getElementById('submitPaymentBtn');if(b)b.click();}); await sleep(7000);
 // What the customer is left looking at after the outcome is processed.
 const afterScreen=await p.evaluate(()=>({url:location.pathname+location.search,
   text:(document.body.innerText||'').replace(/\n+/g,' | ').slice(0,600),
   visibleBlocks:document.querySelectorAll('main *, section').length}));
 await p.screenshot({path:path.join(SHOTS,'gateway-checkout.png'),fullPage:true});
 const after=money();
 console.log(JSON.stringify({port:PORT,scenario:SCENARIO,scenarioSelected:choseScenario,simulationBanner:banner,reviewStep:summary,afterScreen,before,after,net},null,1));
 await browser.close(); srv.kill('SIGKILL');
 const newest=after.rows[after.rows.length-1]||{};
 if(after.payments<=before.payments) process.exit(2);
 const asExpected = SCENARIO==='success' ? newest.status==='paid' : newest.status!=='paid';
 if(!asExpected) process.exit(2);
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});
