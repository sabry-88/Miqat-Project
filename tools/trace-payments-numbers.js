// WHAT THIS PROVES: which numbers on a payments or profits page can be found in the
// payloads that page received, and which cannot. A number that is in no payload is
// either computed on the page (fine, if the arithmetic is visible) or invented
// (a defect). This tool does not decide which: it lists them per page so a person
// can look at a short list instead of a whole screen.
// HOW TO RUN: node tools/trace-payments-numbers.js payments|profits <filename-fragment>
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const UI=path.join(ROOT,'Miqat UI-UX');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'tracenum-')),PW='Miqat@Test1234';
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:path.join(SCRATCH,'m.db'),PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const GROUP=process.argv[2]||'payments';
const ONLY=process.argv[3]||'';
const AR='٠١٢٣٤٥٦٧٨٩';
const toLatin=(s)=>String(s).replace(/[٠-٩]/g,d=>String(AR.indexOf(d)));
const numsIn=(s)=>{const out=new Set();const m=toLatin(s).match(/-?\d[\d,]*(?:\.\d+)?/g)||[];m.forEach(x=>{const v=x.replace(/,/g,'');out.add(v);const i=String(Math.trunc(Number(v)));out.add(i);});return out;};
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let ok=false; for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){ok=true;break;}}catch(_){} await sleep(300);}
 if(!ok){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 const pages=fs.readdirSync(UI).filter(f=>new RegExp('^admin-'+GROUP+'-.*\\.html$').test(f) && (!ONLY||f.includes(ONLY))).sort();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const out={port:PORT,pages:[]};
 for(const f of pages){
   const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   const payloads=[]; const errs=[];
   p.on('pageerror',e=>errs.push(String(e.message).slice(0,100)));
   p.on('response',async r=>{const u=r.url(); if(u.includes('/api/')&&!u.includes('/api/auth/')&&!u.includes('/api/ui/')){try{payloads.push(await r.text());}catch(_){}}});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379995',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);
   await p.goto(BASE+'/'+f,{waitUntil:'domcontentloaded'}); await sleep(2500);
   // Only the figures that matter: money amounts, and the numbers in the card and
   // table cells a reader takes at face value. Ordinals and labels are noise.
   const text=await p.evaluate(()=>{
     const parts=[];
     document.querySelectorAll('.adm-acc-kpi-value, .adm-usr-kpi-value, .adm-money, td, .sls-card-desc, .adm-acc-kpi-trend').forEach(el=>{
       const t=(el.innerText||'').trim();
       if(t) parts.push(t);
     });
     return parts.join(' | ');
   });
   const shown=numsIn(text);
   const known=numsIn(payloads.join(' '));
   const untraced=[...shown].filter(n=>!known.has(n) && n!=='0' && n!=='1' && Math.abs(Number(n))>4);
   out.pages.push({page:f,shownCount:shown.size,knownCount:known.size,untraced:untraced.slice(0,14),errs:errs.slice(0,2)});
   await ctx.close();
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL');
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
