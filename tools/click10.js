// WHAT THIS PROVES: Click proof that the trip-change page approves an additional payment against the real route.
// HOW TO RUN: node tools/click10.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
// The additional-payment approve button on the trip-change page, wired to the
// payments route: both readings, and a screenshot.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const puppeteer=require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'click10-')),PW='Miqat@Test1234';
const DB=path.join(SCRATCH,'m.db');
const ENV=Object.assign({},process.env,{MIQAT_DB_PATH:DB,PORT,MIQAT_REASSIGN_SWEEP:'off',
 TEST_CUSTOMER_PASSWORD:PW,TEST_COMPANY_PASSWORD:PW,TEST_NEW_COMPANY_PASSWORD:PW,TEST_ACCOUNTS_EMPLOYEE_PASSWORD:PW,
 MIQAT_SALES_PASSWORD:PW,MIQAT_ADMIN_PASSWORD:PW,MIQAT_DOCUMENTS_DIR:path.join(SCRATCH,'d'),MIQAT_BACKUPS_DIR:path.join(SCRATCH,'b'),
 MIQAT_REPORTS_DIR:path.join(SCRATCH,'r'),MIQAT_ADMIN_PHONE:'01156379995',MIQAT_SALES_PHONE:'01156379994',MIQAT_SALES_EMAIL:'sales-test@miqat.test'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 spawnSync(process.execPath,['server/seed-demo.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 const srv=spawn(process.execPath,['server/server.js'],{cwd:ROOT,env:ENV,stdio:'ignore'});
 let healthy=false;
 for(let i=0;i<120;i++){try{const r=await fetch(BASE+'/api/health');if(r.ok){healthy=true;break;}}catch(_){} await sleep(300);}
 if(!healthy){console.log('FAIL no health');srv.kill('SIGKILL');process.exit(1);}
 let db=new DatabaseSync(DB);
 const reopen=()=>{try{db.close();}catch(e){} db=new DatabaseSync(DB); return db;};
 const login=async(phone)=>{const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:phone,password:PW})});const j=await r.json();return j.token||(j.data&&j.data.token);};
 const accTok=await login('01156379993'), custTok=await login('01156379992');
 // a booking with a payment waiting for the desk
 const bk=await fetch(BASE+'/api/client/bookings',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+custTok},body:JSON.stringify({programId:'umrah_economy',travelersCount:1,planType:'full'})}).then(r=>r.json());
 const bkId=bk&&(bk.data&&(bk.data.id||(bk.data.booking&&bk.data.booking.id)));
 const pay=await fetch(BASE+'/api/client/bookings/'+encodeURIComponent(bkId)+'/pay',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+custTok},body:JSON.stringify({method:'card'})}).then(r=>r.json());
 const payId=pay&&(pay.data&&((pay.data.payment&&pay.data.payment.id)||pay.data.id));
 const before=reopen().prepare('SELECT id,reference,status FROM payments WHERE id=?').get(payId);
 // a change request that points at that booking
 const reqId='inr_test_'+Date.now();
 const now=new Date().toISOString();
 const dbc=reopen();
 dbc.prepare("INSERT INTO internal_requests (id,reference,kind,booking_id,title,details,payload_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(
   reqId,'MQT-INT-TEST-'+Date.now(),'trip_change',bkId,'طلب تعديل رحلة لاختبار اعتماد دفعة إضافية','تفاصيل',JSON.stringify({new_program:'umrah_economy'}),'open',now,now);
 dbc.close();
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const ctx=await browser.createBrowserContext(); const p=await ctx.newPage(); await p.setViewport({width:1400,height:950});
 await p.goto(BASE+'/login.html',{waitUntil:'domcontentloaded'});
 await p.evaluate((t)=>{localStorage.setItem('miqat_token',t);localStorage.setItem('miqat_lang','ar');},accTok);
 const net=[]; p.on('response',async r=>{const u=r.url(); if(u.includes('/payments/')) net.push(r.request().method()+' '+u.replace(BASE,'')+' -> '+r.status());});
 await p.goto(BASE+'/accounts-trip-change-details.html?id='+encodeURIComponent(reqId),{waitUntil:'domcontentloaded'}); await sleep(3000);
 const buttons=await p.evaluate(()=>({approve:[...document.querySelectorAll('.btn-approve-payment')].map(b=>({ref:b.getAttribute('data-payment-id'),disabled:b.disabled})),confirmDisabled:(document.getElementById('btn-confirm-approve-payment')||{}).disabled,confirmExists:!!document.getElementById('btn-confirm-approve-payment')}));
 const clicked=await p.evaluate(()=>{const b=document.querySelector('.btn-approve-payment'); if(!b)return 'no-button'; if(b.disabled)return 'disabled'; b.click(); return 'clicked';});
 await sleep(800);
 const confirmed=await p.evaluate(()=>{const b=document.getElementById('btn-confirm-approve-payment'); if(!b)return 'no-confirm'; if(b.disabled)return 'confirm-disabled'; b.click(); return 'clicked';});
 await sleep(3500);
 const after=reopen().prepare('SELECT id,reference,status,verified_at,verified_by_user_id FROM payments WHERE id=?').get(payId);
 const screen=await p.evaluate(()=>document.body.innerText.match(/مؤكد|معتمد|بانتظار/g)||[]).catch(()=>[]);
 await p.screenshot({path:(process.env.SHOT_DIR || '/tmp') + '/click10-additional-payment-approved.png'});
 const out={port:PORT,request:reqId,payment:payId,buttons,clicked,confirmed,net,before,after,dbOk:!!(after&&after.status!=='initiated'&&after.status!==before.status),screenTokens:screen.slice(0,6)};
 fs.writeFileSync('/tmp/click10.json',JSON.stringify(out,null,1));
 console.log(JSON.stringify(out,null,1));
 await browser.close(); srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,500));process.exit(1);});
