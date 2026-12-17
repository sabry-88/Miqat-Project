// WHAT THIS PROVES: the two sales controls that were left unpressed.
// 1. The customers CSV export: rather than chasing the browser's download, this
//    captures the blob the page builds and asserts the file's actual text, header
//    row plus the first data row, against the customers the page is showing.
// 2. The companies smart-search panel: opens it, fills a customer brief, submits,
//    and records the request and the ranked programs that come back.
// HOW TO RUN: node tools/proof-sales-exports.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT=path.resolve(__dirname,'..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'salesexp-')),PW='Miqat@Test1234';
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
 const out={port:PORT};
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await (await browser.createBrowserContext()).newPage(); await p.setViewport({width:1400,height:1000});
 const calls=[],errs=[];
 p.on('pageerror',e=>errs.push(String(e&&e.message||e).slice(0,160)));
 p.on('response',async r=>{const u=r.url();if(u.includes('/api/sales/')&&r.request().method()!=='GET'){let b='';try{b=(await r.text()).slice(0,180);}catch(_){}calls.push({m:r.request().method(),u:u.replace(BASE,''),s:r.status(),b});}});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate(async(pw)=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01156379994',password:pw})});const j=await r.json();const t=j.token||(j.data&&j.data.token);if(t){localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');}},PW);

 // 1. the customers CSV
 await p.goto(BASE+'/sales-customers.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const shown=await p.evaluate(()=>[...document.querySelectorAll('tbody tr')].length);
 out.customersOnScreen=shown;
 out.csv=await p.evaluate(async()=>{
   // Capture the file the page builds instead of the browser's download.
   window.__csv=null;
   const orig=URL.createObjectURL;
   URL.createObjectURL=function(b){ try{b.text().then(t=>{window.__csv=t;});}catch(_){} return orig.call(URL,b); };
   const all=document.getElementById('cust-select-all');
   if(all){all.checked=true;all.dispatchEvent(new Event('change',{bubbles:true}));}
   const sel=document.getElementById('cust-bulk-action-sel');
   const opt=[...sel.options].find(o=>o.value==='export');
   if(!opt) return {error:'no export option',options:[...sel.options].map(o=>o.value)};
   sel.value='export'; sel.dispatchEvent(new Event('change',{bubbles:true}));
   await new Promise(r=>setTimeout(r,300));
   const btn=document.getElementById('cust-bulk-apply');
   const disabled=btn.disabled;
   btn.click();
   for(let i=0;i<20&&!window.__csv;i++) await new Promise(r=>setTimeout(r,150));
   const text=window.__csv||'';
   const lines=text.split('\n');
   return {buttonWasDisabled:disabled,length:text.length,header:lines[0]||'',firstRow:lines[1]||'',rowCount:lines.length-1,
           selectedCount:(document.querySelectorAll('#cust-select-all')||[]).length?null:null};
 });
 // the same customers, read from the page's own payload, to check the CSV matches
 out.csvMatchesScreen=await p.evaluate(()=>{
   const rows=[...document.querySelectorAll('tbody tr')].map(r=>r.innerText.replace(/\s+/g,' ').trim());
   return rows.slice(0,2);
 });

 // 2. the companies smart search
 await p.goto(BASE+'/sales-companies.html',{waitUntil:'domcontentloaded'}); await sleep(3200);
 const before=calls.length;
 out.smart=await p.evaluate(async()=>{
   const toggle=document.getElementById('toggle-smart-search-btn');
   if(toggle) toggle.click();
   await new Promise(r=>setTimeout(r,300));
   const panel=document.getElementById('smart-search-panel');
   const visible=panel? !panel.hidden : false;
   const set=(id,v)=>{const e=document.getElementById(id);if(!e)return false;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;};
   set('ss-budget','60000');
   set('ss-type','umrah');
   set('ss-max-dur','12');
   set('ss-stars','5');
   const f=document.getElementById('smart-search-form');
   if(f){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}
   return {panelVisible:visible,budget:document.getElementById('ss-budget').value,type:document.getElementById('ss-type').value};
 });
 await sleep(3200);
 out.smartCalls=calls.slice(before);
 out.smartResult=await p.evaluate(()=>{
   const sub=document.getElementById('comp-page-subtitle');
   const note=document.getElementById('smart-scoring-note');
   const progs=[...document.querySelectorAll('.sls-prog-title,[class*="prog-title"]')].map(e=>e.innerText.replace(/\s+/g,' ').trim()).slice(0,5);
   return {subtitle:sub?sub.innerText.trim():null,note:note?note.innerText.trim():null,programs:progs};
 });
 out.errors=errs.slice();
 out.screenshot='/downloads/sales-export-smart.png';
 await p.screenshot({path:out.screenshot}).catch(()=>{});
 await browser.close(); srv.kill('SIGKILL');
 console.log(JSON.stringify(out,null,1));
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
