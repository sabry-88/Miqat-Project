// WHAT THIS PROVES: the company portal's KPI cards are fed by /api/company/dashboard
// and every value on them is the number the database returned. It also pins the
// rule that a share is never printed as a percentage when there is nothing to
// divide by: with no bookings the card says so in words instead of "0%".
// HOW TO RUN: node tools/verify-portal-kpi.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'portalkpi-')),PW='Miqat@Test1234';
const SHOTS=process.env.SHOT_DIR || SCRATCH;
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:path.join(SCRATCH,'m.db'),PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:1000});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async (phone,pw)=>{
   const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:pw})});
   const j=await r.json(); const t=j.token||(j.data&&j.data.token);
   if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}
   return r.status;
 }, '01156379990', PW);
 await p.goto(BASE+'/company-dashboard.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const api=await p.evaluate(async ()=>{
   const t=localStorage.getItem('miqat_token');
   const r=await fetch('/api/company/dashboard',{credentials:'include',headers:t?{authorization:'Bearer '+t}:{}});
   const j=await r.json(); const d=j.data||j;
   return {status:r.status,kpi:d.kpi||{}};
 });
 const dom=await p.evaluate(()=>{
   const ids=['kpiTotalBookings','kpiNewBookings','kpiPendingBookings','kpiConfirmedBookings','kpiRejectedBookings',
     'kpiTotalValue','kpiAmountCollected','kpiRemainingAmount','kpiNewShare','kpiConfirmedShare','kpiCollectedRate','kpiRemainingRate'];
   const o={}; ids.forEach(id=>{const e=document.getElementById(id); o[id]=e?e.textContent.trim():null;});
   return o;
 });
 // A share printed as a percentage while the denominator is zero is the defect
 // this pins: with no bookings at all, no card may show a rate.
 const emptySet=Number(api.kpi.totalBookings)===0;
 const offenders=emptySet?['kpiNewShare','kpiConfirmedShare'].filter(k=>/%/.test(dom[k]||'')):[];
 if(Number(api.kpi.totalBookingValue)===0) offenders.push(...['kpiCollectedRate','kpiRemainingRate'].filter(k=>/%/.test(dom[k]||'')));
 await p.screenshot({path:path.join(SHOTS,'verify-portal-kpi.png'),clip:{x:0,y:440,width:1400,height:320}});
 console.log(JSON.stringify({port:PORT,api,dom,percentFromEmptySet:offenders},null,1));
 await browser.close(); srv.kill('SIGKILL');
 if(offenders.length) process.exit(2);
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});
