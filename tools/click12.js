// WHAT THIS PROVES: Click proof that an administrator decides an employee request, plus the server refusal.
// HOW TO RUN: node tools/click12.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// Employee requests: does the admin decision card actually write?
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click12-')),PW='Miqat@Test1234';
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
 const suTok=await login('01156379995');
 const dbc=reopen();
 const emp=dbc.prepare('SELECT id, name_ar FROM sales_employees LIMIT 1').get();
 const reqId='erq_test_'+Date.now(), now=new Date().toISOString();
 dbc.prepare("INSERT INTO employee_requests (id, employee_id, kind, title_ar, title_en, status, created_at, updated_at) VALUES (?,?,?,?,?,'pending',?,?)")
   .run(reqId, emp.id, 'leave', 'طلب إجازة لاختبار الواجهة', 'Leave request for a UI test', now, now);
 dbc.close();
 const row=()=>reopen().prepare('SELECT status, decided_by_user_id, decided_at, decision_note FROM employee_requests WHERE id=?').get(reqId);
 const before=row();
 // the server's own refusal: an invalid decision
 const bad=await fetch(BASE+'/api/admin/employee-requests/'+encodeURIComponent(reqId)+'/decide',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+suTok},body:JSON.stringify({decision:'maybe'})});
 const badBody=await bad.text();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},suTok);
 const net=[]; p.on('response',async r=>{const u=r.url(); if(u.includes('employee-requests')) net.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status());});
 await p.goto(BASE+'/admin-sales-workflows.html',{waitUntil:'domcontentloaded'}); await sleep(3500);
 const seen=await p.evaluate((id)=>{const b=document.querySelector('[data-req-id="'+id+'"]'); return b?{found:true,dec:b.getAttribute('data-req-dec'),text:(b.innerText||'').trim().slice(0,30)}:{found:false};},reqId);
 const clicked=await p.evaluate((id)=>{const b=document.querySelector('[data-req-id="'+id+'"][data-req-dec="approved"]')||document.querySelector('[data-req-id="'+id+'"]'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';},reqId);
 await sleep(2500);
 const after=row();
 await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click12-employee-request-decided.png'});
 console.log(JSON.stringify({port:PORT,employee:emp,request:reqId,before,badDecision:{status:bad.status,body:badBody.slice(0,140)},seen,clicked,net,after,dbOk:!!(after&&after.status==='approved')},null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
