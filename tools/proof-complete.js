// WHAT THIS PROVES: the change-request completion rules end to end at the API: the
// assigned employee on their own request, the refusal without the grant, the same
// call after the Super Admin grants the capability, the Super Admin on any request,
// and the two refusals (bad outcome, already completed).
// HOW TO RUN: node tools/proof-complete.js
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs=require('fs'),os=require('os'),path=require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT=require('path').resolve(__dirname, '..');
const PORT=String(20000+Math.floor(Math.random()*20000));
const BASE='http://127.0.0.1:'+PORT;
const SCRATCH=fs.mkdtempSync(path.join(os.tmpdir(),'proof-')),PW='Miqat@Test1234';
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
 const accTok=await login('01156379993');
 const dbc=reopen();
 const accUser=dbc.prepare("SELECT id FROM users WHERE phone='01156379993'").get();
 const adminUser=dbc.prepare("SELECT id FROM users WHERE phone='01156379994'").get()||accUser;
 // an administrator account that is not the super admin, for the grant branch
 const adminId='usr_test_admin_'+Date.now();
 dbc.prepare("INSERT INTO users (id,name,phone,role,status,password_salt,password_hash) VALUES (?,?,?,?,'active','s','h')").run(adminId,'مدير اختبار','01011112222','admin');
 const now=new Date().toISOString();
 const mk=(id,status,assigned)=>dbc.prepare("INSERT INTO internal_requests (id,reference,kind,title,status,assigned_to_user_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)").run(id,'MQT-INT-'+id, 'trip_change','طلب '+id,status,assigned,now,now);
 mk('inr_a','open',accUser.id);
 mk('inr_b','open',null);
 mk('inr_c','open',null);
 mk('inr_d','open',null);
 dbc.close();
 const post=(tok,id,body)=>fetch(BASE+'/api/accounts/portal/change-requests/'+id+'/complete',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+tok},body:JSON.stringify(body)}).then(async r=>({status:r.status,body:await r.text()}));
 const out={};
 // 1. the assigned employee, on their own request
 out.assignedOwn=await post(accTok,'inr_a',{outcome:'executed'});
 out.assignedOwnStatus=reopen().prepare('SELECT status,closed_at FROM internal_requests WHERE id=?').get('inr_a');
 // 2. the same employee on a request that is not theirs
 out.notAssigned=await post(accTok,'inr_b',{outcome:'executed'});
 out.notAssignedStatus=reopen().prepare('SELECT status FROM internal_requests WHERE id=?').get('inr_b');
 // 3. an administrator with no grant
 const adminTok=(await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'01011112222',password:'x'})}).then(r=>r.json()).catch(()=>({})));
 // that account has no password we know: use the grant route through the super admin instead
 out.grantNoPassword=adminTok&&adminTok.success===false?'account created without a usable password, branch tested with the accounts employee instead':adminTok;
 // 3b. the grant branch: the same employee, not assigned, after an explicit grant
 const grantRes=await fetch(BASE+'/api/admin/permissions/grants',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+suTok},body:JSON.stringify({user_id:accUser.id,capability:'change_requests.complete'})}).then(async r=>({status:r.status,body:await r.text()}));
 out.grant={status:grantRes.status,body:grantRes.body.slice(0,160)};
 out.afterGrant=await post(accTok,'inr_b',{outcome:'executed'});
 out.afterGrantStatus=reopen().prepare('SELECT status FROM internal_requests WHERE id=?').get('inr_b');
 out.grantAudit=reopen().prepare("SELECT action,entity_id FROM audit_log WHERE action IN ('PERMISSION_GRANTED','PERMISSION_REVOKED')").all();

 // 4. the super admin on any request
 out.superAdmin=await post(suTok,'inr_c',{outcome:'rejected'});
 out.superAdminStatus=reopen().prepare('SELECT status FROM internal_requests WHERE id=?').get('inr_c');
 // 5. an outcome that is not one of the two
 out.badOutcome=await post(suTok,'inr_d',{outcome:'closed'});
 // 6. completing a finished request again
 out.alreadyDone=await post(suTok,'inr_c',{outcome:'executed'});
 // 7. the audit rows and activity written
 out.audit=reopen().prepare("SELECT action,before_json,after_json FROM audit_log WHERE action='CHANGE_REQUEST_COMPLETED' ORDER BY created_at").all();
 out.activity=reopen().prepare("SELECT action FROM activity_events WHERE entity_type='internal_request' ORDER BY created_at").all();
 console.log(JSON.stringify(out,null,1));
 srv.kill('SIGKILL'); db.close();
})().catch(e=>{console.log('FAIL '+e.stack.slice(0,400));process.exit(1);});
