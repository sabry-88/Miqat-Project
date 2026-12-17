// WHAT THIS PROVES: for each administrator payments and profits page, whether the
// numbers on it could have come from the database. It records the prototype ids
// that live in the page data files (CNT-501, BKG-901, CMP-NOUR and the rest) and
// fails a page that shows one, because those ids exist nowhere in the schema.
// It also records which API routes the page actually called.
// HOW TO RUN: node tools/read-payments-numbers.js [payments|profits|all] [filename-fragment]
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const UI=path.join(ROOT,'Miqat UI-UX');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'paynums-')),PW='Miqat@Test1234';
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:path.join(SCRATCH,'m.db'),PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const GROUP=process.argv[2] || 'all';
const ONLY=process.argv[3] || '';
// The prototype ids the page data files carry. None of them can exist in the
// schema: ids there are minted as newId('...') with a timestamp and a suffix.
const PROTOTYPE_IDS=['CNT-501','CNT-502','CNT-503','CNT-504','BKG-901','BKG-902','BKG-903','BKG-904',
  'COM-301','COM-302','COM-303','COM-304','PAY-401','PAY-402','PAY-403','REF-701','REF-702','REF-TRX-701',
  'SET-601','SET-602','CMP-NOUR','CMP-RAHMA','CMP-MARWA','EMP-SLS-01','EMP-SLS-02'];
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const pattern=GROUP==='all' ? /^admin-(payments|profits)-.*\.html$/ : new RegExp('^admin-'+GROUP+'-.*\\.html$');
 const pages=fs.readdirSync(UI).filter(f=>pattern.test(f) && (!ONLY || f.includes(ONLY))).sort();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const out={port:PORT,pages:[]};
 for(const f of pages){
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   const errs=[],api=[];
   p.on('pageerror',e=>errs.push(String(e.message).slice(0,100)));
   p.on('response',r=>{const u=r.url(); if(u.includes('/api/')&&!u.includes('/api/auth/')&&!u.includes('/api/ui/')) api.push(u.replace(BASE,''));});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
   await p.goto(BASE+'/'+f,{waitUntil:'domcontentloaded'}); await sleep(2600);
   const text=await p.evaluate(()=>(document.body.innerText||''));
   const found=PROTOTYPE_IDS.filter(id=>text.includes(id));
   out.pages.push({page:f,prototypeIds:found,apiCalls:[...new Set(api)],errs:errs.slice(0,2),len:text.length});
   await ctx.close();
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
 const bad=out.pages.filter(x=>x.prototypeIds.length);
 if(bad.length) process.exit(2);
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
