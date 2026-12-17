// WHAT THIS PROVES: the company page group (quality, risk, branches and documents,
// governance), read and then pressed. Each page's calls are recorded with their
// statuses, so a route that cannot answer shows up as a failed call rather than as a
// quiet empty card, and every write the group offers is pressed and read back.
// HOW TO RUN: node tools/proof-company-pages.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'compgrp-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const q=(sql,a=[])=>{const db=new DatabaseSync(DB,{readOnly:true});let r=[];try{r=db.prepare(sql).all(...a);}catch(e){r=[{error:e.message}];}db.close();return r;};
const PAGES=['admin-companies-portfolio.html','admin-companies-branches-docs.html','admin-companies-contracts.html','admin-companies-governance.html','admin-companies-programs.html','admin-companies-applications.html'];
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,pages:{},presses:{}};
 out.tables=q("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%compan%' OR name LIKE '%document%' OR name LIKE '%agree%' OR name LIKE 'admin_task%')").map(r=>r.name);
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1050});
 const calls=[],errs=[],writes=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const u=r.url();if(!u.includes('/api/'))return;const m=r.request().method();
   if(m!=='GET'){let b='';try{b=(await r.text()).slice(0,180);}catch(_){}writes.push({m,u:u.replace(BASE,''),s:r.status(),b});}
   calls.push({m,u:u.replace(BASE,'').split('?')[0],s:r.status()});});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);

 for(const page of PAGES){
   calls.length=0; errs.length=0;
   await p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(3200);
   const shape=await p.evaluate(()=>{
     const root=document.getElementById('cmp-page-root');
     const t=root?root.innerText.replace(/\s+/g,' ').trim():'';
     return {textLength:t.length,head:t.slice(0,240),
       buttons:[...document.querySelectorAll('[data-doc-start],[data-doc-approve],[data-upd-dec],[data-approve-agr],[data-done-task],#risk-recompute')].map(b=>b.id||b.getAttribute('data-doc-start')||b.getAttribute('data-doc-approve')||b.getAttribute('data-upd-dec')||b.getAttribute('data-approve-agr')||b.getAttribute('data-done-task')||'risk').slice(0,8),
       saysNoTable:/لا يوجد جدول|لا توجد بيانات|غير مسجل|not recorded|no table/i.test(t)};
   });
   out.pages[page]=Object.assign(shape,{calls:calls.slice(),failed:calls.filter(c=>c.s>=400).map(c=>c.m+' '+c.u+' '+c.s),errors:errs.slice()});
 }

 // the risk recompute, which writes the ratings the governance page reads
 const govCalls=()=>calls;
 calls.length=0;
 await p.goto(BASE+'/admin-companies-governance.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const w1=writes.length;
 // the risk tab holds the compute control; it is #cmp-risk-recompute
 const riskPressed=await p.evaluate(()=>{
   const tab=document.querySelector('[data-gov-tab="risk"]')||document.querySelector('[data-tab="risk"]');
   if(tab) tab.click();
   const b=document.getElementById('cmp-risk-recompute');
   if(!b) return {found:false};
   b.click(); return {found:true,text:b.textContent.trim().slice(0,40)};
 });
 await sleep(3500);
 out.presses.riskRecompute={pressed:riskPressed,writes:writes.slice(w1),
   ratings:q('SELECT company_id,window_days,rating,computed_at FROM company_risk_ratings ORDER BY computed_at DESC LIMIT 3'),
   failed:calls.filter(c=>c.s>=400).map(c=>c.m+' '+c.u+' '+c.s)};

 // every other write control the group renders, pressed where a row exists
 const press=(sel)=>p.evaluate((s)=>{const b=document.querySelector(s);if(!b)return false;b.click();return true;},sel);
 for(const [name,sel] of [['docStart','[data-doc-start]'],['docApprove','[data-doc-approve]'],['updDecision','[data-upd-dec]'],['agreementApprove','[data-approve-agr]'],['taskComplete','[data-done-task]']]){
   const page=name.startsWith('doc')?'admin-companies-branches-docs.html':(name==='agreementApprove'?'admin-companies-contracts.html':'admin-companies-governance.html');
   await p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(3000);
   const w=writes.length;
   const clicked=await press(sel);
   await sleep(2600);
   out.presses[name]={page,clicked,writes:writes.slice(w)};
 }
 out.errors=errs.slice();
 out.screenshot='/downloads/company-group.png';
 await p.goto(BASE+'/admin-companies-governance.html',{waitUntil:'domcontentloaded'}); await sleep(2600);
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
