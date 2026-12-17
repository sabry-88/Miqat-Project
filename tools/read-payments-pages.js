// WHAT THIS PROVES: what each payments and profits page actually does when an
// administrator opens it: whether it draws, whether it calls the API, and whether
// it throws. A page that draws nothing or calls nothing is a page with no data
// behind it, and this says so by page rather than by impression.
// HOW TO RUN: node tools/read-payments-pages.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const UI=path.join(ROOT,'Miqat UI-UX');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'paypages-')),PW='Miqat@Test1234';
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
 // The group argument picks which family of pages to read.
 const FAMILY={
   payments: /^admin-payments-.*\.html$/,
   profits: /^admin-profits-.*\.html$/,
   requests: /^(admin-requests-.*|admin-daily-requests|admin-users-requests)\.html$/,
   all: /^admin-(payments|profits)-.*\.html$/
 };
 const group=process.argv[2]||'all';
 const pattern=FAMILY[group]||FAMILY.all;
 const pages=fs.readdirSync(UI).filter(f=>pattern.test(f)).sort();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const out={port:PORT,pages:[]};
 for(const f of pages){
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   const errs=[]; const api=[];
   p.on('pageerror',e=>errs.push(String(e.message).slice(0,120)));
   p.on('response',r=>{const u=r.url(); if(u.includes('/api/')&&!u.includes('/api/auth/')&&!u.includes('/api/ui/visibility')) api.push(u.replace(BASE,''));});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
   await p.goto(BASE+'/'+f,{waitUntil:'domcontentloaded'}); await sleep(2400);
   const info=await p.evaluate(()=>({
     title:document.title,
     restricted:/وصول مقيد|Restricted:/.test(document.body.innerText||''),
     len:(document.body.innerText||'').length,
     tables:document.querySelectorAll('table').length,
     cards:document.querySelectorAll('.adm-usr-dir-card,.sls-card,.acc-card').length,
     emptyStates:(document.body.innerText||'').match(/لا توجد|لا يوجد|مفيش|No .{0,20}(yet|records|rows)/g)?.length||0
   }));
   out.pages.push(Object.assign({page:f,errs:errs.slice(0,2),apiCalls:[...new Set(api)].slice(0,4),apiCount:[...new Set(api)].length},info));
   if(process.env.SHOTS==='1') await p.screenshot({path:path.join(SHOTS,'pay-'+f.replace('.html','')+'.png')});
   await ctx.close();
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
