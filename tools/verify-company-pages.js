// WHAT THIS PROVES: each Super Admin company page loads with the session cookie
// the server actually guards on, shows its own name on screen, and reads the
// database rather than a prototype list: the seeded company appears by name on
// the pages that show companies, the seeded program title on the programs page,
// and a real onboarding application on the applications page.
// HOW TO RUN: node tools/verify-company-pages.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'companypages-')),PW='Miqat@Test1234';
const SHOTS=process.env.SHOT_DIR || SCRATCH;
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const db=new DatabaseSync(DB);
 const co=db.prepare('SELECT name_ar FROM companies LIMIT 1').get();
 const prog=db.prepare('SELECT title_ar FROM programs LIMIT 1').get() || {};
 const app=db.prepare('SELECT proposed_name_ar,status FROM company_applications LIMIT 1').get() || {};
 db.close();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const pages=['admin-companies-dashboard.html','admin-companies-applications.html','admin-companies-portfolio.html','admin-companies-programs.html','admin-companies-contracts.html','admin-companies-governance.html','admin-companies-branches-docs.html'];
 const out={port:PORT,company:co,program:prog.title_ar||null,application:app.proposed_name_ar||null,pages:[]};
 for(const f of pages){
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   const errs=[]; p.on('pageerror',e=>errs.push(String(e.message).slice(0,120)));
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   // Log in INSIDE the page: the server guards these documents on the session
   // cookie, so a localStorage token alone gets the restricted page back.
   await p.evaluate(async (phone,pw)=>{
     const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:pw})});
     const j=await r.json(); const t=j.token||(j.data&&j.data.token);
     if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}
     return r.status;
   }, '01156379995', PW);
   await p.goto(BASE+'/'+f,{waitUntil:'domcontentloaded'}); await sleep(2600);
   const info=await p.evaluate((name,progTitle,appName)=>{
     const t=document.body.innerText||'';
     return {title:document.title,restricted:/وصول مقيد|Restricted:/.test(t),
       showsCompany:t.includes(name),showsProgram:progTitle?t.includes(progTitle):null,
       showsApplication:appName?t.includes(appName):null,len:t.length};
   },co.name_ar,prog.title_ar||'',app.proposed_name_ar||'');
   // On the dashboard the KPI cards are the thing a reader takes at face value,
   // so read them back: a subtitle must not use a bullet (the Arabic-Indic zero
   // is itself a dot) and no card may print a rate over a zero denominator.
   if(f==='admin-companies-dashboard.html'){
     const cards=await p.evaluate(()=>[...document.querySelectorAll('.adm-acc-kpi-card')].map(c=>({
       label:(c.querySelector('.adm-acc-kpi-label')||{}).textContent||'',
       value:(c.querySelector('.adm-acc-kpi-value')||{}).textContent||'',
       trend:(c.querySelector('.adm-acc-kpi-trend')||{}).textContent||''})));
     out.kpiCards=cards;
     out.kpiProblems=cards.filter(c=>c.trend.includes('\u2022')||(/%/.test(c.trend)&&/^[\u0660-\u06690]+$/.test(c.value.trim())&&Number(c.value.trim().replace(/[\u0660-\u0669]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)))===0)).map(c=>c.label);
   }
   out.pages.push(Object.assign({page:f,errs:errs.slice(0,3)},info));
   await p.screenshot({path:path.join(SHOTS,'verify-'+f.replace('.html','')+'.png')});
   await ctx.close();
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});
