// WHAT THIS PROVES: Click proof of the settlement approve and transfer page (currently reports what it finds; the action buttons do not render).
// HOW TO RUN: node tools/click11.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// Money action: a company settlement approved and its bank transfer executed
// through the settlement page, both readings.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click11-')),PW='Miqat@Test1234';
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
 const suTok=await login('01156379995'), custTok=await login('01156379992');
 const bk=await fetch(BASE+'/api/client/bookings',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+custTok},body:JSON.stringify({programId:'umrah_economy',travelersCount:1,planType:'full'})}).then(r=>r.json()).catch(()=>({}));
 const bkId=bk&&(bk.data&&(bk.data.id||(bk.data.booking&&bk.data.booking.id)));
 const dbc=reopen();
 const booking=dbc.prepare('SELECT id, company_id, reference FROM bookings WHERE id=?').get(bkId)||{};
 const setlId='setl_test_'+Date.now(), now=new Date().toISOString();
 dbc.prepare("INSERT INTO company_settlements (id,reference,company_id,booking_id,sequence,customer_paid_piastres,miqat_commission_piastres,amount_piastres,status,created_at,updated_at) VALUES (?,?,?,?,1,120000,20000,100000,'prepared',?,?)")
   .run(setlId,'MQT-SET-TEST-'+Date.now(),booking.company_id,bkId,now,now);
 dbc.close();
 const row=()=>reopen().prepare('SELECT status,approved_by_user_id,executed_at,bank_reference FROM company_settlements WHERE id=?').get(setlId);
 const before=row();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},suTok);
 const net=[]; const errs=[]; p.on('pageerror',e=>errs.push('pageerror: '+String(e.message).slice(0,200))); p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text().slice(0,200));}); p.on('response',async r=>{const u=r.url(); if(u.includes('/settlements/')) net.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status()); if(r.status()===404) net.push('404: '+u.replace(BASE,''));});
 await p.goto(BASE+'/accounts-settlement-details.html?id='+encodeURIComponent(setlId),{waitUntil:'domcontentloaded'}); await sleep(3000);
 const buttons=await p.evaluate(()=>({approve:!!document.getElementById('btn-admin-approve'),execute:!!document.getElementById('btn-admin-execute-transfer'),prepare:!!document.getElementById('btn-accounts-prepare'),submit:!!document.getElementById('btn-accounts-submit')}));
 const approved=await p.evaluate(()=>{const b=document.getElementById('btn-admin-approve'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';});
 await sleep(2500);
 const afterApprove=row();
 const opened=await p.evaluate(()=>{const b=document.getElementById('btn-admin-execute-transfer'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';});
 await sleep(800);
 const filled=await p.evaluate(()=>{const r=document.getElementById('transfer-ref-input'); if(!r)return 'no-input'; r.value='SWIFT-TEST-'+Date.now(); r.dispatchEvent(new Event('input',{bubbles:true})); const c=document.getElementById('btn-confirm-transfer'); if(!c)return 'no-confirm'; c.click(); return 'clicked';});
 await sleep(3000);
 const afterExecute=row();
 await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click11-settlement-executed.png'});
 const apiStatus=await p.evaluate(async(id)=>{const t=localStorage.getItem('miqat_token');const r=await fetch('/api/accounts/portal/settlements/'+id,{headers:{Authorization:'Bearer '+t}});const j=await r.json();return j&&j.data?(j.data.status||null):null;},setlId).catch(()=>null);
 console.log(JSON.stringify({port:PORT,settlement:setlId,booking:bkId,apiStatus,buttons,approved,opened,filled,net,errs:errs.slice(0,6),before,afterApprove,afterExecute,dbOkApprove:!!(afterApprove&&afterApprove.status==='approved'),dbOkExecute:!!(afterExecute&&afterExecute.status==='executed'&&afterExecute.bank_reference)},null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});
