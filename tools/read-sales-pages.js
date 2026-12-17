// WHAT THIS PROVES: what each sales page actually draws, and where it draws it
// from. Signs in as the seeded sales user, opens every sales page in turn, and
// records the API calls the page makes, their statuses, any page error, and how
// many rows of data ended up on screen.
// HOW TO RUN: node tools/read-sales-pages.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'salesread-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const PAGES=[
 'sales-dashboard.html','sales-customers.html','sales-customer-details.html','sales-customer-edit.html',
 'sales-customer-cancel.html','sales-followups.html','sales-followup-form.html','sales-followup-details.html',
 'sales-lead-request.html','sales-employee-requests.html','sales-activity.html','sales-call-log.html',
 'sales-companies.html','sales-company-programs.html','sales-company-sync.html','sales-program-details.html',
 'sales-program-compare.html','sales-program-changelog.html','sales-program-report.html','sales-complaints.html',
 'sales-notifications.html','sales-profile.html','sales-profile-permission.html'
];
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const out={port:PORT,pages:{}};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:950});
 const errs=[],calls=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',r=>{const u=r.url();if(u.includes('/api/'))calls.push({u:u.replace(BASE,''),s:r.status()});});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 const lg=await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379994',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}return {ok:r.ok,role:(j.user&&j.user.role)||(j.data&&j.data.user&&j.data.user.role)||null};},PW);
 out.salesLogin=lg;
 for(const page of PAGES){
   errs.length=0; calls.length=0;
   await p.goto(BASE+'/'+page,{waitUntil:'domcontentloaded'}); await sleep(2600);
   const shape=await p.evaluate(()=>{
     const tr=document.querySelectorAll('tbody tr').length;
     const cards=document.querySelectorAll('.sls-card,.sls-item,[class*="card"]').length;
     const text=document.body.innerText.replace(/\s+/g,' ').trim();
     const empty=/لا يوجد|لا توجد|لا بيانات|لا شيء|فارغ|No data|Nothing yet|no records/i.test(text);
     return {rows:tr,cards,textLength:text.length,emptyState:empty,head:text.slice(0,150)};
   });
   out.pages[page]=Object.assign(shape,{
     api:calls.filter(c=>!c.u.startsWith('/api/auth/')).map(c=>c.u.split('?')[0]+' '+c.s),
     failures:calls.filter(c=>c.s>=400).map(c=>c.u.split('?')[0]+' '+c.s),
     errors:errs.slice()
   });
 }
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
