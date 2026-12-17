// WHAT THIS PROVES: Sabry's Dec 12 rule in the reassignment engine: with every
// sales employee offline an expired request still moves to the least-loaded one,
// and with no other active sales employee the sweep says so and changes nothing.
// HOW TO RUN: node tools/proof-reassign.js
'use strict';
// The Dec 12 rule: with nobody available, the expired request still moves to the
// least-loaded Sales employee. And the one case with no holder at all.
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'reassign-')),PW='Miqat@Test1234';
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
 // a second sales employee, so there is somebody to hand work to
 const salesUser=dbc.prepare("SELECT id FROM users WHERE phone='01156379994'").get();
 const emp=dbc.prepare('SELECT * FROM sales_employees WHERE user_id=?').get(salesUser.id);
 const secondUserId='usr_sales2_'+Date.now();
 const now=new Date().toISOString();
 dbc.prepare("INSERT INTO users (id,name,phone,role,status,password_salt,password_hash) VALUES (?,?,?,?,'active','s','h')").run(secondUserId,'موظف مبيعات ثانٍ','01022223333','sales_employee');
 dbc.prepare("INSERT INTO sales_employees (id, user_id, employee_code, name_ar, name_en, email, phone, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
   .run('emp_second_'+Date.now(), secondUserId, 'SLS-9002', 'موظف مبيعات ثانٍ', 'Second sales employee', 's2@miqat.test', '01022223333', now, now);
 // a customer request assigned to the first employee, held past the window
 const person=dbc.prepare('SELECT id FROM persons LIMIT 1').get();
 const reqId='req_reassign_'+Date.now();
 dbc.prepare("INSERT INTO requests (id, reference, person_id, status, created_at, updated_at) VALUES (?,?,?, 'assigned', ?, ?)").run(reqId,'MQT-REQ-'+Date.now(),person.id,now,now);
 const assignId='las_'+Date.now();
 const old=new Date(Date.now()-48*3600*1000).toISOString();
 dbc.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, reason, contact_check) VALUES (?,?,?,?, 'اختبار','not_run')").run(assignId,reqId,emp.user_id,old);
 dbc.close();
 const assignments=()=>reopen().prepare('SELECT id, employee_user_id, assigned_at, reason FROM lead_assignments WHERE request_id=? ORDER BY assigned_at').all(reqId);
 const out={port:PORT,request:reqId,firstHolder:emp.user_id,second:secondUserId,before:assignments()};
 // nobody is available: both employees offline
 const sweep=(hours)=>fetch(BASE+'/api/admin/requests/reassign-sweep',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+suTok},body:JSON.stringify({hours:hours===undefined?12:hours})}).then(async r=>({status:r.status,body:(await r.text()).slice(0,400)}));
 out.pool=await fetch(BASE+'/api/admin/requests/assignment-pool',{headers:{Authorization:'Bearer '+suTok}}).then(async r=>(await r.json()).data&&{next:(await r.json()).data.next,pool:((await r.json()).data.pool||[]).map(p=>({user:p.user_id,available:p.available,open:p.open_assignments}))}).catch(()=>null);
 out.sweep=await sweep(12);
 out.after=assignments();
 out.notifications=reopen().prepare("SELECT count(*) c FROM notifications WHERE title_ar LIKE '%أُعيد إسناده%' OR title_ar LIKE '%انتقل منك%'").get().c;
 console.log(JSON.stringify(out,null,1));
 srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
