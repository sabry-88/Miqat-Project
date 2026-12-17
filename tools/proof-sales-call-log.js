// WHAT THIS PROVES: the sales call log page logs a call. Before this run the page
// threw on an undefined formatter while seeding the external-call fields, which
// took every control below it down with it, so no call could be recorded at all.
// This drives the live-call buttons and the form and checks the row in the database.
// HOW TO RUN: node tools/proof-sales-call-log.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'salescall-')),PW='Miqat@Test1234';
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
 const tables=q("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%call%' OR name LIKE '%interaction%')").map(r=>r.name);
 out.tables=tables;
 const count=(t)=>{const r=q('SELECT count(*) c FROM "'+t+'"');return (r[0]&&r[0].c)||0;};
 out.before={}; tables.forEach(t=>out.before[t]=count(t));
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1000});
 const writes=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const m=r.request().method();if((m==='POST'||m==='PATCH')&&r.url().includes('/api/sales/')){let b='';try{b=(await r.text()).slice(0,200);}catch(_){}writes.push({method:m,url:r.url().replace(BASE,''),status:r.status(),body:b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379994',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
 await p.goto(BASE+'/sales-call-log.html',{waitUntil:'domcontentloaded'}); await sleep(3000);
 out.pageErrorsOnLoad=errs.slice();
 out.seeded={start:await p.evaluate(()=>{const e=document.getElementById('ext-start');return e?e.value:null;}),
             end:await p.evaluate(()=>{const e=document.getElementById('ext-end');return e?e.value:null;}),
             startIso:await p.evaluate(()=>{const e=document.getElementById('ext-start-iso');return e?e.value:null;}),
             calcDuration:await p.evaluate(()=>{const e=document.getElementById('ext-calc-dur');return e?e.textContent.trim():null;})};
 out.customers=await p.evaluate(()=>[...document.querySelectorAll('#call-customer option')].map(o=>({v:o.value,t:o.textContent.trim()})).slice(0,6));
 // The live-call buttons: start, connect, end. If the page threw while seeding, these
 // have no listeners and the pill never changes.
 const pill=()=>p.evaluate(()=>{const el=document.getElementById('live-call-state-pill');return el?el.textContent.trim():null;});
 out.pillBefore=await pill();
 await p.evaluate(()=>document.getElementById('btn-call-start').click()); await sleep(400);
 out.pillAfterStart=await pill();
 await p.evaluate(()=>document.getElementById('btn-call-connect').click()); await sleep(1200);
 out.pillAfterConnect=await pill();
 out.timerRunning=await p.evaluate(()=>{const el=document.getElementById('live-call-timer');return el?el.textContent.trim():null;});
 await p.evaluate(()=>document.getElementById('btn-call-end').click()); await sleep(400);
 out.pillAfterEnd=await pill();
 // The form: a customer, an outcome, notes, submit.
 await p.evaluate(()=>{const sel=document.getElementById('call-customer');if(sel&&sel.options.length>1)sel.selectedIndex=1;});
 await p.evaluate(()=>{const o=document.getElementById('call-outcome');if(o){o.value=o.options[1]?o.options[1].value:o.value;o.dispatchEvent(new Event('change',{bubbles:true}));}});
 await p.evaluate(()=>{const n=document.getElementById('call-notes');if(n){n.value='مكالمة إثبات: سأل عن برنامج العمرة وتحديد السعر.';n.dispatchEvent(new Event('input',{bubbles:true}));}});
 const wBefore=writes.length;
 await p.evaluate(()=>{const f=document.getElementById('call-form');if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}});
 await sleep(2500);
 out.submit=writes.slice(wBefore);
 out.statusLine=await p.evaluate(()=>{const s=document.getElementById('call-status');return s&&!s.hidden?s.textContent.trim():null;});
 out.after={}; tables.forEach(t=>out.after[t]=count(t));
 out.pageErrors=errs.slice();
 out.screenshot='/downloads/sales-call-log.png';
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
