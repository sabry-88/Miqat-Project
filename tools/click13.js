// WHAT THIS PROVES: End-to-end proof: an employee files a request on their own page, an administrator decides it, both readings.
// HOW TO RUN: node tools/click13.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// End to end: an employee files a request on their own page, an admin decides it.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click13-')),PW='Miqat@Test1234';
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
 let db=new DatabaseSync(DB);
 const reopen=()=>{try{db.close();}catch(e){} db=new DatabaseSync(DB); return db;};
 const login=async(phone)=>{const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:PW})});const j=await r.json();return j.token||(j.data&&j.data.token);};
 const salesTok=await login('01156379994'), suTok=await login('01156379995');
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const mk=async(tok)=>{const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
   await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
   await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},tok); return p;};
 const out={port:PORT};
 // ---- the employee files it
 const p=await mk(salesTok);
 const net1=[]; p.on('response',async r=>{const u=r.url(); if(u.includes('employee-requests')) net1.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status());});
 await p.goto(BASE+'/sales-employee-requests.html',{waitUntil:'domcontentloaded'}); await sleep(2500);
 const marker='طلب إجازة من الواجهة '+Date.now();
 const filled=await p.evaluate((m)=>{
   const k=document.getElementById('erq-kind'); if(!k) return 'no-kind';
   k.value='leave'; k.dispatchEvent(new Event('change',{bubbles:true}));
   const t=document.getElementById('erq-title'); t.value=m; t.dispatchEvent(new Event('input',{bubbles:true}));
   const b=document.getElementById('erq-submit'); if(!b) return 'no-submit'; b.click(); return 'clicked';
 },marker);
 await sleep(2500);
 const row1=reopen().prepare('SELECT id, employee_id, kind, title_ar, status FROM employee_requests WHERE title_ar=?').get(marker);
 const statusText=await p.evaluate(()=>{const el=document.getElementById('erq-status'); return el?el.textContent.trim():null;});
 const inList=await p.evaluate((m)=>{const t=document.getElementById('erq-rows'); return t?t.innerText.includes(m):false;},marker);
 await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click13-employee-filed.png'});
 out.filed={filled,net:net1,row:row1||null,statusText,inList,dbOk:!!row1};
 // ---- the admin decides it
 if(row1){
   const q=await mk(suTok);
   const net2=[]; q.on('response',async r=>{const u=r.url(); if(u.includes('employee-requests')) net2.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status());});
   await q.goto(BASE+'/admin-sales-workflows.html',{waitUntil:'domcontentloaded'}); await sleep(3000);
   const clicked=await q.evaluate((id)=>{const b=document.querySelector('[data-req-id="'+id+'"][data-req-dec="approved"]')||document.querySelector('[data-req-id="'+id+'"]'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';},row1.id);
   await sleep(2500);
   const after=reopen().prepare('SELECT status, decided_by_user_id, decided_at FROM employee_requests WHERE id=?').get(row1.id);
   await q.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click13-employee-request-decided.png'});
   out.decided={clicked,net:net2,after,dbOk:!!(after&&after.status==='approved')};
 }
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
